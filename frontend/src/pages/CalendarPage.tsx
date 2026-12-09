import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  ExternalLink,
  AlertCircle,
  Clock,
  MapPin,
  Trash2,
  Edit2,
  X,
  Globe,
  Filter,
} from 'lucide-react';
import { api } from '../api/client';
import {
  CalendarEvent,
  CalendarEventType,
  Semester,
  Subject,
  UnifiedCalendarFeed,
  UnifiedCalendarItem,
} from '../types';
import { AcademicLoader } from '../components/AcademicLoader';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';

interface CalendarPageProps {
  viewedSemesterId: number | null;
  viewedSemester: Semester | null;
  subjects: Subject[];
  isReadOnly?: boolean;
  onNavigate: (page: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onChanged?: () => void;
}

type CalendarViewMode = 'month' | 'week' | 'agenda';

const CATEGORY_OPTIONS: Array<{ key: string; label: string; dotClass: string }> = [
  { key: 'timetable', label: 'Classes', dotClass: 'bg-indigo-500' },
  { key: 'assignment', label: 'Assignments', dotClass: 'bg-blue-500' },
  { key: 'exam', label: 'Exams', dotClass: 'bg-red-500' },
  { key: 'assessment', label: 'Assessments', dotClass: 'bg-sky-500' },
  { key: 'holiday', label: 'Holidays', dotClass: 'bg-rose-500' },
  { key: 'personal', label: 'Personal', dotClass: 'bg-violet-500' },
  { key: 'milestone', label: 'Milestones', dotClass: 'bg-amber-500' },
  { key: 'semester', label: 'Term Dates', dotClass: 'bg-emerald-500' },
];

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getMondayOfWeek(d: Date): Date {
  const clone = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const jsDay = clone.getDay(); // 0=Sun..6=Sat
  const diff = jsDay === 0 ? -6 : 1 - jsDay;
  clone.setDate(clone.getDate() + diff);
  return clone;
}

function computeDateRange(anchor: Date, mode: CalendarViewMode): { from: string; to: string; days: Date[] } {
  if (mode === 'week') {
    const mon = getMondayOfWeek(anchor);
    const days: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const x = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      days.push(x);
    }
    return { from: toLocalIsoDate(days[0]), to: toLocalIsoDate(days[6]), days };
  }

  if (mode === 'agenda') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const days: Date[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      days.push(new Date(d));
    }
    return { from: toLocalIsoDate(start), to: toLocalIsoDate(end), days };
  }

  // Month grid (Monday start, 35 or 42 cells)
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const gridStart = getMondayOfWeek(firstOfMonth);
  const gridDays: Date[] = [];
  const cursor = new Date(gridStart);
  while (cursor <= lastOfMonth || gridDays.length % 7 !== 0) {
    gridDays.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
    if (gridDays.length >= 42) break;
  }
  return {
    from: toLocalIsoDate(gridDays[0]),
    to: toLocalIsoDate(gridDays[gridDays.length - 1]),
    days: gridDays,
  };
}

function formatHumanDate(iso: string): string {
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const CalendarPage: React.FC<CalendarPageProps> = ({
  viewedSemesterId,
  viewedSemester,
  subjects,
  isReadOnly = false,
  onNavigate,
  onNotify,
  onChanged,
}) => {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [allSemesters, setAllSemesters] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    CATEGORY_OPTIONS.map((c) => c.key)
  );
  const [feed, setFeed] = useState<UnifiedCalendarFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedItem, setSelectedItem] = useState<UnifiedCalendarItem | null>(null);

  // Event creation / edit modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formData, setFormData] = useState({
    title: '',
    event_type: 'personal' as CalendarEventType,
    event_date: toLocalIsoDate(new Date()),
    end_date: '',
    is_all_day: true,
    start_time: '09:00',
    end_time: '10:00',
    subject_id: '',
    location: '',
    description: '',
    color: '',
  });

  const { from, to, days } = computeDateRange(anchorDate, viewMode);
  const todayIso = toLocalIsoDate(new Date());

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const catParam =
        selectedCategories.length === CATEGORY_OPTIONS.length
          ? undefined
          : [...selectedCategories, ...(selectedCategories.includes('holiday') ? ['cancelled_session'] : [])].join(',');
      const res = await api.calendar.feed({
        semester_id: viewedSemesterId,
        all_semesters: allSemesters,
        date_from: from,
        date_to: to,
        categories: catParam,
      });
      setFeed(res);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load unified academic calendar.');
    } finally {
      setLoading(false);
    }
  }, [viewedSemesterId, allSemesters, from, to, selectedCategories]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  const shiftPeriod = (dir: -1 | 1) => {
    setAnchorDate((prev) => {
      if (viewMode === 'week') {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + dir * 7);
      }
      return new Date(prev.getFullYear(), prev.getMonth() + dir, 1);
    });
  };

  const toggleCategory = (key: string) => {
    setSelectedCategories((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const openCreateModal = (defaultDate?: string) => {
    setEditingEventId(null);
    setFormData({
      title: '',
      event_type: 'personal',
      event_date: defaultDate || todayIso,
      end_date: '',
      is_all_day: true,
      start_time: '09:00',
      end_time: '10:00',
      subject_id: '',
      location: '',
      description: '',
      color: '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditCustomEvent = async (item: UnifiedCalendarItem) => {
    if (!item.source_id || item.source !== 'custom_event') return;
    try {
      const events: CalendarEvent[] = await api.calendar.listEvents({
        semester_id: item.semester_id,
      });
      const match = events.find((e) => e.id === item.source_id);
      if (!match) {
        onNotify('error', 'Event Not Found', 'This calendar entry may have been removed.');
        return;
      }
      setEditingEventId(match.id);
      setFormData({
        title: match.title,
        event_type: match.event_type,
        event_date: match.event_date,
        end_date: match.end_date || '',
        is_all_day: match.is_all_day,
        start_time: match.start_time || '09:00',
        end_time: match.end_time || '10:00',
        subject_id: match.subject_id ? String(match.subject_id) : '',
        location: match.location || '',
        description: match.description || '',
        color: match.color || '',
      });
      setSelectedItem(null);
      setFormError('');
      setIsModalOpen(true);
    } catch (err: any) {
      onNotify('error', 'Failed to Load Event', err?.message || 'Unable to edit event.');
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      setFormError('Event title is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        semester_id: viewedSemesterId ?? undefined,
        subject_id: formData.subject_id ? parseInt(formData.subject_id, 10) : null,
        title: formData.title.trim(),
        event_type: formData.event_type,
        event_date: formData.event_date,
        end_date: formData.end_date.trim() || null,
        is_all_day: formData.is_all_day,
        start_time: formData.is_all_day ? null : formData.start_time,
        end_time: formData.is_all_day ? null : formData.end_time,
        location: formData.location.trim() || null,
        description: formData.description.trim() || null,
        color: formData.color.trim() || null,
      };
      if (editingEventId) {
        await api.calendar.updateEvent(editingEventId, payload);
        onNotify('success', 'Calendar Event Updated', `"${payload.title}" updated.`);
      } else {
        await api.calendar.createEvent(payload);
        onNotify('success', 'Calendar Event Added', `"${payload.title}" added.`);
      }
      setIsModalOpen(false);
      await fetchFeed();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save calendar event.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await api.calendar.deleteEvent(deleteTargetId);
      setDeleteTargetId(null);
      setSelectedItem(null);
      onNotify('info', 'Event Removed', 'Calendar event deleted.');
      await fetchFeed();
      onChanged?.();
    } catch (err: any) {
      setDeleteTargetId(null);
      onNotify('error', 'Delete Failed', err?.message || 'Unable to remove event.');
    }
  };

  const itemsByDate = new Map<string, UnifiedCalendarItem[]>();
  for (const item of feed?.items || []) {
    const list = itemsByDate.get(item.date) || [];
    list.push(item);
    itemsByDate.set(item.date, list);
  }

  const periodHeading =
    viewMode === 'week'
      ? `${parseLocalDate(from).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} — ${parseLocalDate(to).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : anchorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
            Academic Calendar
          </h2>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Unified view of timetable classes, assignments, exams, internal assessments, holidays, and personal events.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setAllSemesters((v) => !v)}
            className={`inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              allSemesters
                ? 'bg-accent-subtle text-accent-text border-accent/30'
                : 'bg-surface-elevated text-txt-secondary border-border-subtle hover:text-txt-primary'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{allSemesters ? 'All Semesters' : 'This Semester'}</span>
          </button>

          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => openCreateModal()}
            title={isReadOnly ? 'Archived semester is read-only' : 'Add personal event, holiday, or cancelled class'}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Event / Holiday</span>
          </button>
        </div>
      </div>

      {/* Timetable recurrence guard banner */}
      {feed?.timetable_notice && (
        <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-txt-secondary">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
            <span>{feed.timetable_notice}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('semesters')}
            className="text-accent-text hover:underline font-medium self-start sm:self-auto shrink-0"
          >
            Configure Semester Dates →
          </button>
        </div>
      )}

      {/* Navigation + Category Filter Bar */}
      <div className="app-panel rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              className="p-1.5 rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
              aria-label="Previous period"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              className="p-1.5 rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
              aria-label="Next period"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h3 className="text-sm sm:text-base font-medium text-txt-primary ml-2">{periodHeading}</h3>
          </div>

          <div className="inline-flex rounded-lg bg-surface-elevated p-0.5 border border-border-subtle text-xs">
            {(['month', 'week', 'agenda'] as CalendarViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1 rounded-md capitalize transition-colors ${
                  viewMode === m
                    ? 'bg-accent text-white font-medium'
                    : 'text-txt-secondary hover:text-txt-primary'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-subtle">
          <span className="inline-flex items-center text-[11px] text-txt-muted mr-1">
            <Filter className="w-3 h-3 mr-1" /> Show:
          </span>
          {CATEGORY_OPTIONS.map((cat) => {
            const active = selectedCategories.includes(cat.key);
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => toggleCategory(cat.key)}
                className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                  active
                    ? 'bg-surface border-border-default text-txt-primary'
                    : 'bg-surface-elevated/40 border-border-subtle text-txt-muted opacity-60'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${cat.dotClass}`} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      {loadError ? (
        <div className="p-6 rounded-xl bg-semantic-danger-subtle border border-semantic-danger/20 text-xs text-semantic-danger flex items-center justify-between">
          <span>{loadError}</span>
          <button type="button" onClick={fetchFeed} className="underline font-medium">
            Retry
          </button>
        </div>
      ) : loading && !feed ? (
        <div className="min-h-[40vh] flex items-center justify-center">
          <AcademicLoader module="timetable" size="lg" message="Loading academic calendar..." />
        </div>
      ) : viewMode === 'agenda' ? (
        <div className="app-panel rounded-xl p-4 space-y-3">
          {(!feed || feed.items.length === 0) ? (
            <EmptyState
              icon={CalendarIcon}
              title="No calendar events in this month"
              description="Add a holiday or personal event, or check semester dates for timetable recurrence."
              actionText={isReadOnly ? undefined : 'Add Event'}
              onAction={isReadOnly ? undefined : () => openCreateModal()}
            />
          ) : (
            <div className="divide-y divide-border-subtle">
              {(() => {
                const seenMulti = new Set<string>();
                const agendaItems = feed.items.filter((item) => {
                  const sDate = item.start_date || item.date;
                  if (item.source === 'custom_event' && item.source_id && item.end_date && item.end_date > sDate) {
                    const key = `ce-${item.source_id}`;
                    if (seenMulti.has(key)) return false;
                    seenMulti.add(key);
                  }
                  return true;
                });
                return agendaItems.map((item) => {
                  const sDate = item.start_date || item.date;
                  const isMulti = Boolean(item.end_date && item.end_date > sDate);
                  return (
                    <button
                      key={item.uid}
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="w-full py-2.5 px-2 flex items-center justify-between text-left hover:bg-surface-elevated/50 rounded-lg transition-colors"
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-txt-primary truncate">{item.title}</p>
                          <p className="text-[11px] text-txt-muted truncate">
                            {isMulti && item.end_date
                              ? `${formatHumanDate(sDate)} – ${formatHumanDate(item.end_date)}`
                              : formatHumanDate(sDate)}
                            {!item.is_all_day && item.start_time ? ` · ${item.start_time}${item.end_time ? `-${item.end_time}` : ''}` : ' · All day'}
                            {item.subject_code ? ` · ${item.subject_code}` : ''}
                            {allSemesters && item.semester_name ? ` · ${item.semester_name}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary ml-2 shrink-0">
                        {item.category}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          )}
        </div>
      ) : viewMode === 'week' ? (
        <div className="app-panel rounded-xl overflow-hidden">
          {/* Week Column Headers */}
          <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-border-subtle bg-surface-elevated">
            <div className="py-2 px-2 text-[10px] font-mono text-txt-muted text-right border-r border-border-subtle">
              Time
            </div>
            {days.map((d, idx) => {
              const dIso = toLocalIsoDate(d);
              const isToday = dIso === todayIso;
              return (
                <button
                  key={dIso}
                  type="button"
                  onClick={() => !isReadOnly && openCreateModal(dIso)}
                  className="py-2 px-2 text-center border-r last:border-r-0 border-border-subtle hover:bg-surface-hover/50 transition-colors"
                  title={!isReadOnly ? `Add event on ${formatHumanDate(dIso)}` : undefined}
                >
                  <div className="text-[11px] font-medium text-txt-secondary">{WEEKDAY_HEADERS[idx]}</div>
                  <div
                    className={`inline-block mt-0.5 text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      isToday ? 'bg-accent text-white font-medium' : 'text-txt-primary'
                    }`}
                  >
                    {d.getDate()}
                  </div>
                </button>
              );
            })}
          </div>

          {/* All-Day & Multi-Day Area */}
          {(() => {
            const weekStartIso = toLocalIsoDate(days[0]);
            const weekEndIso = toLocalIsoDate(days[days.length - 1]);
            const multiBars: Array<{ item: UnifiedCalendarItem; startCol: number; span: number }> = [];
            const seenMulti = new Set<string>();
            for (const item of feed?.items || []) {
              const sDate = item.start_date || item.date;
              const eDate = item.end_date || sDate;
              if (item.source === 'custom_event' && eDate > sDate && sDate <= weekEndIso && eDate >= weekStartIso) {
                const key = `${item.source_id || item.uid}`;
                if (seenMulti.has(key)) continue;
                seenMulti.add(key);
                const cS = sDate < weekStartIso ? weekStartIso : sDate;
                const cE = eDate > weekEndIso ? weekEndIso : eDate;
                const sIdx = days.findIndex((wd) => toLocalIsoDate(wd) === cS);
                const eIdx = days.findIndex((wd) => toLocalIsoDate(wd) === cE);
                if (sIdx >= 0 && eIdx >= sIdx) {
                  multiBars.push({ item, startCol: sIdx + 1, span: eIdx - sIdx + 1 });
                }
              }
            }
            return (
              <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-border-subtle bg-surface">
                <div className="py-2 px-2 text-[10px] text-txt-muted text-right border-r border-border-subtle">
                  All day
                </div>
                <div className="col-span-7 p-1 space-y-1">
                  {multiBars.length > 0 && (
                    <div className="grid grid-cols-7 gap-1">
                      {multiBars.map((bar) => (
                        <button
                          key={`${bar.item.uid}-wbar`}
                          type="button"
                          onClick={() => setSelectedItem(bar.item)}
                          style={{
                            gridColumn: `${bar.startCol} / span ${bar.span}`,
                            backgroundColor: `${bar.item.color}22`,
                            borderLeft: `3px solid ${bar.item.color}`,
                            color: 'var(--text-primary)',
                          }}
                          className="text-left px-2 py-0.5 rounded text-[10px] font-medium truncate"
                        >
                          {bar.item.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-7 gap-1">
                    {days.map((d) => {
                      const dIso = toLocalIsoDate(d);
                      const allDayItems = (itemsByDate.get(dIso) || []).filter((it) => {
                        const sDate = it.start_date || it.date;
                        const eDate = it.end_date || sDate;
                        const isMulti = it.source === 'custom_event' && eDate > sDate;
                        return !isMulti && (it.is_all_day || !it.start_time);
                      });
                      return (
                        <div key={`ad-${dIso}`} className="space-y-0.5 min-h-[20px]">
                          {allDayItems.map((it) => (
                            <button
                              key={it.uid}
                              type="button"
                              onClick={() => setSelectedItem(it)}
                              style={{
                                backgroundColor: `${it.color}18`,
                                borderLeft: `2px solid ${it.color}`,
                                color: 'var(--text-primary)',
                              }}
                              className="w-full text-left px-1.5 py-0.5 rounded text-[10px] truncate block"
                            >
                              {it.title}
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Hourly Time Grid (07:00 - 20:00) */}
          <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] max-h-[540px] overflow-y-auto bg-surface">
            <div className="border-r border-border-subtle">
              {Array.from({ length: 14 }, (_, i) => i + 7).map((hr) => (
                <div key={hr} className="h-11 pr-2 pt-1 text-right text-[10px] font-mono tabular-nums text-txt-muted border-b border-border-subtle">
                  {String(hr).padStart(2, '0')}:00
                </div>
              ))}
            </div>
            {days.map((d) => {
              const dIso = toLocalIsoDate(d);
              const timedItems = (itemsByDate.get(dIso) || []).filter(
                (it) => !it.is_all_day && Boolean(it.start_time)
              );
              return (
                <div key={`col-${dIso}`} className="relative border-r last:border-r-0 border-border-subtle">
                  {Array.from({ length: 14 }, (_, i) => i + 7).map((hr) => (
                    <div
                      key={hr}
                      onClick={() => !isReadOnly && openCreateModal(dIso)}
                      className={`h-11 border-b border-border-subtle ${!isReadOnly ? 'hover:bg-surface-elevated/40 cursor-pointer' : ''}`}
                    />
                  ))}
                  {timedItems.map((it) => {
                    const [sh, sm] = (it.start_time || '09:00').split(':').map(Number);
                    const [eh, em] = (it.end_time || `${Math.min(20, (sh || 9) + 1)}:00`).split(':').map(Number);
                    const startMins = Math.max(7 * 60, (sh || 9) * 60 + (sm || 0));
                    const endMins = Math.max(startMins + 30, Math.min(21 * 60, (eh || 10) * 60 + (em || 0)));
                    const topPx = ((startMins - 7 * 60) / 60) * 44;
                    const heightPx = Math.max(22, ((endMins - startMins) / 60) * 44);
                    return (
                      <button
                        key={it.uid}
                        type="button"
                        onClick={() => setSelectedItem(it)}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          backgroundColor: `${it.color}24`,
                          borderLeft: `3px solid ${it.color}`,
                          color: 'var(--text-primary)',
                        }}
                        className="absolute left-1 right-1 px-1.5 py-0.5 rounded text-left text-[10px] leading-tight overflow-hidden shadow-sm hover:opacity-95"
                        title={`${it.title} (${it.start_time}${it.end_time ? `–${it.end_time}` : ''})`}
                      >
                        <div className="font-medium truncate">{it.title}</div>
                        <div className="text-[9px] font-mono text-txt-secondary truncate">
                          {it.start_time}{it.end_time ? `–${it.end_time}` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="app-panel rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-border-subtle bg-surface-elevated">
            {WEEKDAY_HEADERS.map((wd) => (
              <div key={wd} className="py-2 px-2 text-center text-[11px] font-medium text-txt-secondary">
                {wd}
              </div>
            ))}
          </div>
          <div className="divide-y divide-border-subtle">
            {Array.from({ length: Math.ceil(days.length / 7) }, (_, wIdx) => {
              const weekDays = days.slice(wIdx * 7, wIdx * 7 + 7);
              const weekStartIso = toLocalIsoDate(weekDays[0]);
              const weekEndIso = toLocalIsoDate(weekDays[weekDays.length - 1]);
              const weekMultiBars: Array<{ item: UnifiedCalendarItem; startCol: number; span: number }> = [];
              const seenWeekIds = new Set<string>();
              for (const item of feed?.items || []) {
                const sDate = item.start_date || item.date;
                const eDate = item.end_date || sDate;
                if (item.source === 'custom_event' && eDate > sDate && sDate <= weekEndIso && eDate >= weekStartIso) {
                  const key = `${item.source_id || item.uid}`;
                  if (seenWeekIds.has(key)) continue;
                  seenWeekIds.add(key);
                  const clampedS = sDate < weekStartIso ? weekStartIso : sDate;
                  const clampedE = eDate > weekEndIso ? weekEndIso : eDate;
                  const sIdx = weekDays.findIndex((wd) => toLocalIsoDate(wd) === clampedS);
                  const eIdx = weekDays.findIndex((wd) => toLocalIsoDate(wd) === clampedE);
                  if (sIdx >= 0 && eIdx >= sIdx) {
                    weekMultiBars.push({ item, startCol: sIdx + 1, span: eIdx - sIdx + 1 });
                  }
                }
              }

              return (
                <div key={weekStartIso} className="relative">
                  {weekMultiBars.length > 0 && (
                    <div className="grid grid-cols-7 gap-1 px-1 pt-1 bg-surface">
                      {weekMultiBars.map((bar) => (
                        <button
                          key={`${bar.item.uid}-bar-${wIdx}`}
                          type="button"
                          onClick={() => setSelectedItem(bar.item)}
                          style={{
                            gridColumn: `${bar.startCol} / span ${bar.span}`,
                            backgroundColor: `${bar.item.color}22`,
                            borderLeft: `3px solid ${bar.item.color}`,
                            color: 'var(--text-primary)',
                          }}
                          className="text-left px-2 py-0.5 rounded text-[10px] font-medium truncate hover:opacity-90 transition-opacity"
                          title={`${bar.item.title} (${formatHumanDate(bar.item.start_date || bar.item.date)} – ${formatHumanDate(bar.item.end_date || bar.item.date)})`}
                        >
                          {bar.item.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-7 divide-x divide-border-subtle">
                    {weekDays.map((d) => {
                      const dIso = toLocalIsoDate(d);
                      const isCurrentMonth = d.getMonth() === anchorDate.getMonth();
                      const isToday = dIso === todayIso;
                      const dayItems = (itemsByDate.get(dIso) || []).filter((it) => {
                        const sDate = it.start_date || it.date;
                        const eDate = it.end_date || sDate;
                        return !(it.source === 'custom_event' && eDate > sDate);
                      });
                      const maxChips = 3;
                      return (
                        <div
                          key={dIso}
                          onClick={(e) => {
                            if (!isReadOnly && e.target === e.currentTarget) openCreateModal(dIso);
                          }}
                          className={`p-1.5 sm:p-2 flex flex-col justify-between min-h-[96px] ${
                            !isCurrentMonth ? 'bg-surface-elevated/30 opacity-60' : 'bg-surface'
                          } ${!isReadOnly ? 'cursor-pointer' : ''}`}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <button
                                type="button"
                                onClick={() => !isReadOnly && openCreateModal(dIso)}
                                className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                                  isToday ? 'bg-accent text-white font-medium' : 'text-txt-secondary hover:bg-surface-elevated'
                                }`}
                              >
                                {d.getDate()}
                              </button>
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => openCreateModal(dIso)}
                                  className="opacity-0 hover:opacity-100 focus:opacity-100 p-0.5 rounded text-txt-muted hover:text-txt-primary"
                                  title={`Add event on ${dIso}`}
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            <div className="space-y-1">
                              {dayItems.slice(0, maxChips).map((item) => (
                                <button
                                  key={item.uid}
                                  type="button"
                                  onClick={() => setSelectedItem(item)}
                                  className="w-full text-left px-1.5 py-0.5 rounded text-[10px] leading-tight truncate border border-transparent hover:border-border-default transition-colors flex items-center space-x-1"
                                  style={{
                                    backgroundColor: `${item.color}18`,
                                    color: 'var(--text-primary)',
                                  }}
                                  title={`${item.title}${item.start_time ? ` (${item.start_time})` : ''}`}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: item.color }}
                                  />
                                  <span className="truncate">
                                    {!item.is_all_day && item.start_time ? `${item.start_time} ` : ''}
                                    {item.title}
                                  </span>
                                </button>
                              ))}
                              {dayItems.length > maxChips && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAnchorDate(d);
                                    setViewMode('agenda');
                                  }}
                                  className="text-[10px] text-accent-text hover:underline px-1"
                                >
                                  +{dayItems.length - maxChips} more
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Event Details Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center space-x-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: selectedItem.color }}
                />
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase text-txt-muted">
                    {selectedItem.category.replace('_', ' ')}
                    {selectedItem.semester_name ? ` · ${selectedItem.semester_name}` : ''}
                  </span>
                  <h3 className="text-sm font-medium text-txt-primary truncate">{selectedItem.title}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-txt-muted hover:text-txt-primary p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-txt-secondary">
              <div className="flex items-center space-x-2">
                <Clock className="w-3.5 h-3.5 text-txt-muted" />
                <span>
                  {formatHumanDate(selectedItem.start_date || selectedItem.date)}
                  {selectedItem.end_date && selectedItem.end_date !== (selectedItem.start_date || selectedItem.date)
                    ? ` – ${formatHumanDate(selectedItem.end_date)}`
                    : ''}
                  {!selectedItem.is_all_day && selectedItem.start_time
                    ? ` · ${selectedItem.start_time}${selectedItem.end_time ? ` - ${selectedItem.end_time}` : ''}`
                    : ' · All day'}
                </span>
              </div>
              {selectedItem.subject_name && (
                <p>
                  Course: <span className="text-txt-primary font-medium">{selectedItem.subject_code} — {selectedItem.subject_name}</span>
                </p>
              )}
              {selectedItem.location && (
                <div className="flex items-center space-x-2">
                  <MapPin className="w-3.5 h-3.5 text-txt-muted" />
                  <span>{selectedItem.location}</span>
                </div>
              )}
              {selectedItem.status && (
                <p>
                  Status: <span className="capitalize text-txt-primary">{selectedItem.status.replace('_', ' ')}</span>
                </p>
              )}
              {selectedItem.description && (
                <p className="p-2.5 rounded-lg bg-surface-elevated border border-border-subtle text-txt-primary whitespace-pre-wrap">
                  {selectedItem.description}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-border-subtle flex items-center justify-between gap-2">
              {selectedItem.deep_link_tab !== 'calendar' ? (
                <button
                  type="button"
                  onClick={() => {
                    const tab = selectedItem.deep_link_tab;
                    setSelectedItem(null);
                    onNavigate(tab);
                  }}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-accent text-white hover:bg-accent-hover"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in {selectedItem.deep_link_tab.replace('-', ' ')}</span>
                </button>
              ) : (
                <div className="flex items-center space-x-2">
                  {selectedItem.is_editable && selectedItem.source === 'custom_event' && selectedItem.source_id && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditCustomEvent(selectedItem)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(selectedItem.source_id!)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs rounded-lg bg-semantic-danger-subtle text-semantic-danger border border-semantic-danger/20"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated text-txt-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Custom Calendar Event Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-md w-full p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">
                {editingEventId ? 'Edit Calendar Event' : 'Add Calendar Event / Holiday'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-txt-muted hover:text-txt-primary p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-3 p-2.5 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveEvent} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs text-txt-secondary mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder={viewedSemester ? `e.g. Mid-Term Break (${viewedSemester.name})` : 'e.g. Institutional Holiday'}
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Event Type</label>
                  <select
                    value={formData.event_type}
                    onChange={(e) =>
                      setFormData({ ...formData, event_type: e.target.value as CalendarEventType })
                    }
                    className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
                  >
                    <option value="personal">Personal Event</option>
                    <option value="holiday">Holiday (Pauses Classes)</option>
                    <option value="milestone">Academic Milestone</option>
                    <option value="cancelled_session">Cancelled Class (Single Date)</option>
                    <option value="exam">Custom Exam / Jury</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Course (Optional)</label>
                  <select
                    value={formData.subject_id}
                    onChange={(e) => setFormData({ ...formData, subject_id: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
                  >
                    <option value="">All / General</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={formData.event_date}
                    onChange={(e) => setFormData({ ...formData, event_date: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">End Date (Optional)</label>
                  <input
                    type="date"
                    value={formData.end_date}
                    onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                  />
                </div>
              </div>

              <label className="inline-flex items-center space-x-2 text-xs text-txt-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.is_all_day}
                  onChange={(e) => setFormData({ ...formData, is_all_day: e.target.checked })}
                />
                <span>All-day event</span>
              </label>

              {!formData.is_all_day && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-txt-secondary mb-1">Start Time</label>
                    <input
                      type="time"
                      value={formData.start_time}
                      onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-txt-secondary mb-1">End Time</label>
                    <input
                      type="time"
                      value={formData.end_time}
                      onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-txt-secondary mb-1">Location (Optional)</label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  placeholder="e.g. Main Auditorium"
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs text-txt-secondary mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-border-subtle flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated text-txt-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-accent hover:bg-accent-hover text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingEventId ? 'Save Changes' : 'Add Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={deleteTargetId !== null}
        title="Delete Calendar Event"
        message="Are you sure you want to remove this calendar event?"
        confirmText="Delete Event"
        isDanger
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
