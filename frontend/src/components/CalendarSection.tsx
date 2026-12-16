import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Copy, Eye, MapPin, Pencil, Trash2 } from 'lucide-react';
import {
  CalendarEventType,
  Semester,
  UnifiedCalendarFeed,
  UnifiedCalendarItem,
} from '../types';
import { api } from '../api/client';
import {
  Button,
  Card,
  Chip,
  DatePicker,
  Drawer,
  EmptyNotice,
  ListRow,
  TimePicker,
} from './ui';
import { ConfirmModal } from './ConfirmModal';
import { getLocalIsoDate } from '../utils/date';

interface CalendarSectionProps {
  viewedSemester: Semester | null;
  isReadOnly?: boolean;
  onRefreshData: () => Promise<void>;
  onOpenSourceRecord?: (item: UnifiedCalendarItem) => void;
  onNotify: (kind: 'success' | 'error', title: string, msg?: string) => void;
}

export const CalendarSection: React.FC<CalendarSectionProps> = ({
  viewedSemester,
  isReadOnly = false,
  onRefreshData,
  onOpenSourceRecord,
  onNotify,
}) => {
  const todayIso = getLocalIsoDate();
  const [calMonth, setCalMonth] = useState<Date>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [calendarFeed, setCalendarFeed] = useState<UnifiedCalendarFeed | null>(null);
  const [eventDrawerOpen, setEventDrawerOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [detailEventItem, setDetailEventItem] = useState<UnifiedCalendarItem | null>(null);
  const [deleteEventTarget, setDeleteEventTarget] = useState<UnifiedCalendarItem | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    item: UnifiedCalendarItem;
    x: number;
    y: number;
  } | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState({
    title: '',
    event_date: todayIso,
    end_date: '',
    event_type: 'personal' as CalendarEventType,
    is_all_day: true,
    start_time: '09:00',
    end_time: '10:00',
    location: '',
    description: '',
    color: '#2F3A8F',
  });

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setContextMenu(null);
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [contextMenu]);

  const loadCalendar = useCallback(async () => {
    if (!viewedSemester?.id) return;
    const first = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1);
    const last = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 0);
    try {
      const feed = await api.calendar.feed({
        semester_id: viewedSemester.id,
        date_from: getLocalIsoDate(first),
        date_to: getLocalIsoDate(last),
      });
      setCalendarFeed(feed);
    } catch {
      setCalendarFeed(null);
    }
  }, [viewedSemester?.id, calMonth]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const gridStart = new Date(year, month, 1 - startOffset);
    const cells: Array<{ date: Date; iso: string; inMonth: boolean; dayNum: number }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push({
        date: d,
        iso: getLocalIsoDate(d),
        inMonth: d.getMonth() === month,
        dayNum: d.getDate(),
      });
    }
    return cells;
  }, [calMonth]);

  const selectedDayItems = useMemo(() => {
    if (!calendarFeed) return [];
    return calendarFeed.items.filter((item) => {
      const start = item.start_date || item.date;
      const end = item.end_date || start;
      return selectedDayIso >= start && selectedDayIso <= end;
    });
  }, [calendarFeed, selectedDayIso]);

  const openCreateEvent = (dateIso: string) => {
    setEditingEventId(null);
    setEventError(null);
    setEventForm({
      title: '',
      event_date: dateIso,
      end_date: '',
      event_type: 'personal',
      is_all_day: true,
      start_time: '09:00',
      end_time: '10:00',
      location: '',
      description: '',
      color: '#2F3A8F',
    });
    setEventDrawerOpen(true);
  };

  const openEditEvent = (item: UnifiedCalendarItem) => {
    if (!item.is_editable || !item.source_id) return;
    setEditingEventId(item.source_id);
    setEventError(null);
    setEventForm({
      title: item.title,
      event_date: item.start_date || item.date,
      end_date: item.end_date && item.end_date !== (item.start_date || item.date) ? item.end_date : '',
      event_type: (item.category as CalendarEventType) || 'personal',
      is_all_day: item.is_all_day,
      start_time: item.start_time || '09:00',
      end_time: item.end_time || '10:00',
      location: item.location || '',
      description: item.description || '',
      color: item.color || '#2F3A8F',
    });
    setDetailEventItem(null);
    setEventDrawerOpen(true);
  };

  const handleDuplicateEvent = async (item: UnifiedCalendarItem) => {
    if (!viewedSemester?.id || !item.is_editable) return;
    try {
      await api.calendar.createEvent({
        semester_id: viewedSemester.id,
        title: `${item.title} (Copy)`,
        event_type: (item.category as CalendarEventType) || 'personal',
        event_date: item.start_date || item.date,
        end_date: item.end_date || null,
        is_all_day: item.is_all_day,
        start_time: item.is_all_day ? null : item.start_time || null,
        end_time: item.is_all_day ? null : item.end_time || null,
        location: item.location || null,
        description: item.description || null,
        color: item.color || '#2F3A8F',
      });
      onNotify('success', 'Event duplicated', `"${item.title} (Copy)" added.`);
      await loadCalendar();
      await onRefreshData();
    } catch (err: any) {
      onNotify('error', 'Failed to duplicate event', err?.message);
    }
  };

  const handleDeleteEventConfirm = async () => {
    if (!deleteEventTarget?.source_id) return;
    try {
      await api.calendar.deleteEvent(deleteEventTarget.source_id);
      const deletedTitle = deleteEventTarget.title;
      setDeleteEventTarget(null);
      setDetailEventItem(null);
      onNotify('success', 'Event deleted', `"${deletedTitle}" removed.`);
      await loadCalendar();
      await onRefreshData();
    } catch (err: any) {
      onNotify('error', 'Failed to delete event', err?.message);
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h2 className="font-display text-[20px] font-bold text-[var(--ink)]">
              {calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="compact"
                onClick={() => {
                  const nowD = new Date();
                  setCalMonth(new Date(nowD.getFullYear(), nowD.getMonth(), 1));
                  setSelectedDayIso(todayIso);
                }}
              >
                Today
              </Button>
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))
                }
                className="w-10 h-10 rounded-full border border-[var(--border)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--ink)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))
                }
                className="w-10 h-10 rounded-full border border-[var(--border)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--ink)]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)] mb-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell) => {
              const itemsOnDay = (calendarFeed?.items || []).filter((it) => {
                const start = it.start_date || it.date;
                const end = it.end_date || start;
                return cell.iso >= start && cell.iso <= end;
              });
              const hasExam = itemsOnDay.some((i) => i.category === 'exam');
              const hasAssign = itemsOnDay.some((i) => i.category === 'assignment');
              const hasEvent = itemsOnDay.some(
                (i) => i.category !== 'exam' && i.category !== 'assignment'
              );
              const isSelected = cell.iso === selectedDayIso;
              const isToday = cell.iso === todayIso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDayIso(cell.iso)}
                  className={`min-h-[64px] p-2 rounded-[14px] flex flex-col items-center justify-between border transition-colors ${
                    isSelected
                      ? 'bg-[var(--primary-bg)] border-[var(--primary)] text-[var(--ink)]'
                      : isToday
                      ? 'bg-[var(--surface-soft)] border-[var(--border-strong)] text-[var(--ink)]'
                      : 'border-transparent hover:bg-[var(--surface-soft)]'
                  } ${!cell.inMonth ? 'opacity-40' : ''}`}
                >
                  <span
                    className={`text-[13px] font-semibold tabular-nums ${
                      isToday ? 'text-[var(--primary)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  <div className="flex items-center gap-1 h-2">
                    {hasEvent && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
                    )}
                    {hasAssign && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--saffron)]" aria-hidden="true" />
                    )}
                    {hasExam && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--risk)]" aria-hidden="true" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        <Card
          title={selectedDayIso === todayIso ? "Today's agenda" : `Agenda · ${selectedDayIso}`}
          headerRight={
            !isReadOnly ? (
              <button
                type="button"
                onClick={() => openCreateEvent(selectedDayIso)}
                className="text-[13px] font-semibold text-[var(--primary)] hover:underline"
              >
                + Event
              </button>
            ) : null
          }
        >
          {selectedDayItems.length === 0 ? (
            <EmptyNotice message="Nothing scheduled for this day." />
          ) : (
            <div className="space-y-2">
              {selectedDayItems.map((ev) => (
                <div
                  key={ev.uid}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({
                      item: ev,
                      x: Math.min(e.clientX, window.innerWidth - 220),
                      y: Math.min(e.clientY, window.innerHeight - 210),
                    });
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <ListRow
                      title={ev.title}
                      subjectLabel={
                        ev.source === 'custom_event'
                          ? ev.location || ev.category.replace(/_/g, ' ')
                          : `${ev.source.replace(/_/g, ' ')} · linked record`
                      }
                      onClick={() => setDetailEventItem(ev)}
                      rightText={ev.is_all_day ? 'All day' : ev.start_time || ev.category}
                      rightVariant={
                        ev.category === 'exam'
                          ? 'risk'
                          : ev.category === 'assignment'
                          ? 'saffron'
                          : 'primary'
                      }
                    />
                  </div>
                  {!isReadOnly && (ev.is_editable || ev.source === 'exam' || ev.source === 'assignment') && (
                    <button
                      type="button"
                      aria-label={`Edit ${ev.title}`}
                      title={`Edit ${ev.title}`}
                      onClick={() => {
                        if (ev.is_editable) {
                          openEditEvent(ev);
                        } else {
                          onOpenSourceRecord?.(ev);
                        }
                      }}
                      className="w-10 h-10 rounded-[12px] shrink-0 flex items-center justify-center bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--ink-2)] transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {contextMenu && (
        <div
          role="menu"
          aria-label={`Actions for ${contextMenu.item.title}`}
          style={{
            top: `${contextMenu.y}px`,
            left: `${contextMenu.x}px`,
            boxShadow: 'var(--shadow-pop)',
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] p-1.5 campus-dropdown-enter"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setDetailEventItem(contextMenu.item);
              setContextMenu(null);
            }}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] flex items-center gap-2.5"
          >
            <Eye className="w-4 h-4 text-[var(--muted)]" />
            <span>View event</span>
          </button>

          {contextMenu.item.is_editable && !isReadOnly && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  openEditEvent(target);
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] flex items-center gap-2.5"
              >
                <Pencil className="w-4 h-4 text-[var(--muted)]" />
                <span>Edit event</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  handleDuplicateEvent(target);
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] flex items-center gap-2.5"
              >
                <Copy className="w-4 h-4 text-[var(--muted)]" />
                <span>Duplicate event</span>
              </button>

              <div className="my-1 border-t border-[var(--border)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  setDeleteEventTarget(target);
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--risk)] hover:bg-[var(--risk-bg)] flex items-center gap-2.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete event</span>
              </button>
            </>
          )}

          {!contextMenu.item.is_editable &&
            !isReadOnly &&
            (contextMenu.item.source === 'exam' ||
              contextMenu.item.source === 'assignment' ||
              contextMenu.item.source === 'timetable') && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  onOpenSourceRecord?.(target);
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] flex items-center gap-2.5"
              >
                <Pencil className="w-4 h-4 text-[var(--muted)]" />
                <span>Edit original {contextMenu.item.source.replace(/_/g, ' ')}</span>
              </button>
            )}
        </div>
      )}

      <Drawer
        isOpen={detailEventItem !== null}
        onClose={() => setDetailEventItem(null)}
        title={detailEventItem?.title || 'Event details'}
        subtitle={
          detailEventItem?.source === 'custom_event'
            ? detailEventItem.category.replace(/_/g, ' ')
            : `Linked ${detailEventItem?.source.replace(/_/g, ' ') || 'record'}`
        }
        footer={
          detailEventItem?.is_editable && !isReadOnly ? (
            <div className="flex items-center justify-between w-full gap-2">
              <Button
                variant="danger"
                size="compact"
                onClick={() => setDeleteEventTarget(detailEventItem)}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => handleDuplicateEvent(detailEventItem)}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </Button>
                <Button size="compact" onClick={() => openEditEvent(detailEventItem)}>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit event</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between w-full gap-2">
              <Button variant="secondary" size="compact" onClick={() => setDetailEventItem(null)}>
                Close
              </Button>
              {!isReadOnly &&
                detailEventItem &&
                (detailEventItem.source === 'exam' ||
                  detailEventItem.source === 'assignment' ||
                  detailEventItem.source === 'timetable') && (
                  <Button
                    size="compact"
                    onClick={() => {
                      const target = detailEventItem;
                      setDetailEventItem(null);
                      onOpenSourceRecord?.(target);
                    }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit {detailEventItem.source.replace(/_/g, ' ')}</span>
                  </Button>
                )}
            </div>
          )
        }
      >
        {detailEventItem && (
          <div className="space-y-4">
            <div className="p-4 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Chip variant="primary">{detailEventItem.category.replace(/_/g, ' ')}</Chip>
                <span className="text-[13px] font-medium text-[var(--muted)] tabular-nums">
                  {detailEventItem.start_date || detailEventItem.date}
                  {detailEventItem.end_date &&
                  detailEventItem.end_date !== (detailEventItem.start_date || detailEventItem.date)
                    ? ` → ${detailEventItem.end_date}`
                    : ''}
                  {detailEventItem.is_all_day
                    ? ' · All day'
                    : detailEventItem.start_time
                    ? ` · ${detailEventItem.start_time}${
                        detailEventItem.end_time ? ` – ${detailEventItem.end_time}` : ''
                      }`
                    : ''}
                </span>
              </div>
              {detailEventItem.location && (
                <div className="flex items-center gap-2 text-[13px] text-[var(--ink-2)]">
                  <MapPin className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  <span>{detailEventItem.location}</span>
                </div>
              )}
              {detailEventItem.description && (
                <p className="text-[13px] text-[var(--ink-2)] whitespace-pre-wrap pt-1 border-t border-[var(--border)]">
                  {detailEventItem.description}
                </p>
              )}
            </div>

            {!detailEventItem.is_editable && (
              <p className="text-[12px] text-[var(--muted)]">
                This item comes from your{' '}
                <strong className="text-[var(--ink-2)]">
                  {detailEventItem.source.replace(/_/g, ' ')}
                </strong>{' '}
                records. Edit it directly from the source record.
              </p>
            )}
          </div>
        )}
      </Drawer>

      <Drawer
        isOpen={eventDrawerOpen}
        onClose={() => setEventDrawerOpen(false)}
        title={editingEventId ? 'Edit calendar event' : 'Add calendar event'}
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setEventDrawerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="cal-event-form" size="compact">
              {editingEventId ? 'Save changes' : 'Save event'}
            </Button>
          </>
        }
      >
        <form
          id="cal-event-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!viewedSemester?.id || !eventForm.title.trim()) return;
            setEventError(null);

            const startDate = eventForm.event_date;
            const endDate = eventForm.end_date || startDate;
            if (!startDate) {
              setEventError('Please enter a valid start date.');
              return;
            }
            if (endDate < startDate) {
              setEventError('End date cannot be earlier than start date.');
              return;
            }
            if (!eventForm.is_all_day) {
              if (!eventForm.start_time) {
                setEventError('Please enter a valid start time or enable All-day event.');
                return;
              }
              if (
                endDate === startDate &&
                eventForm.end_time &&
                eventForm.end_time < eventForm.start_time
              ) {
                setEventError('End time cannot be earlier than start time.');
                return;
              }
            }

            const payload = {
              title: eventForm.title.trim(),
              event_type: eventForm.event_type,
              event_date: startDate,
              end_date: eventForm.end_date ? eventForm.end_date : null,
              is_all_day: eventForm.is_all_day,
              start_time: eventForm.is_all_day ? null : eventForm.start_time || null,
              end_time: eventForm.is_all_day ? null : eventForm.end_time || null,
              location: eventForm.location.trim() || null,
              description: eventForm.description.trim() || null,
              color: eventForm.color,
            };

            try {
              if (editingEventId) {
                await api.calendar.updateEvent(editingEventId, payload);
                onNotify('success', 'Event updated', `"${payload.title}" saved.`);
              } else {
                await api.calendar.createEvent({
                  semester_id: viewedSemester.id,
                  ...payload,
                });
                onNotify('success', 'Event created', `"${payload.title}" added to calendar.`);
              }
              setEventDrawerOpen(false);
              await loadCalendar();
              await onRefreshData();
            } catch (err: any) {
              setEventError(err?.message || 'Failed to save event.');
            }
          }}
          className="space-y-4"
        >
          {eventError && (
            <div
              role="alert"
              className="p-3 rounded-[14px] bg-[var(--risk-bg)] text-[var(--risk)] text-[13px] font-medium"
            >
              {eventError}
            </div>
          )}

          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Event name
            </label>
            <input
              type="text"
              required
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              placeholder="e.g. Department Seminar"
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start date
              </label>
              <DatePicker
                value={eventForm.event_date}
                onChange={(iso) => setEventForm({ ...eventForm, event_date: iso })}
                ariaLabel="Event start date"
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End date (optional)
              </label>
              <DatePicker
                value={eventForm.end_date}
                onChange={(iso) => setEventForm({ ...eventForm, end_date: iso })}
                ariaLabel="Event end date"
              />
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] cursor-pointer">
            <span className="text-[13px] font-semibold text-[var(--ink)]">All-day event</span>
            <input
              type="checkbox"
              checked={eventForm.is_all_day}
              onChange={(e) => setEventForm({ ...eventForm, is_all_day: e.target.checked })}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>

          {!eventForm.is_all_day && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                  Start time
                </label>
                <TimePicker
                  value={eventForm.start_time}
                  onChange={(hhmm) => setEventForm({ ...eventForm, start_time: hhmm })}
                  ariaLabel="Event start time"
                />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                  End time
                </label>
                <TimePicker
                  value={eventForm.end_time}
                  onChange={(hhmm) => setEventForm({ ...eventForm, end_time: hhmm })}
                  ariaLabel="Event end time"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Category
              </label>
              <select
                value={eventForm.event_type}
                onChange={(e) =>
                  setEventForm({
                    ...eventForm,
                    event_type: e.target.value as CalendarEventType,
                  })
                }
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="personal">Personal</option>
                <option value="holiday">Holiday</option>
                <option value="milestone">Academic Milestone</option>
                <option value="exam">Exam Prep</option>
                <option value="cancelled_session">Cancelled Session</option>
              </select>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Location
              </label>
              <input
                type="text"
                value={eventForm.location}
                onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                placeholder="Optional room or link"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Notes (optional)
            </label>
            <textarea
              rows={3}
              value={eventForm.description}
              onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              placeholder="Extra context, agenda, or reminder..."
              className="w-full p-3 text-[14px] app-input"
            />
          </div>
        </form>
      </Drawer>

      <ConfirmModal
        isOpen={deleteEventTarget !== null}
        title="Delete calendar event"
        message={`Delete "${deleteEventTarget?.title}"? Linked assignments, exams, and timetable sessions are not affected.`}
        confirmText="Delete event"
        onConfirm={handleDeleteEventConfirm}
        onCancel={() => setDeleteEventTarget(null)}
        isDanger
      />
    </>
  );
};
