import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Clock, Copy, Eye, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  AcademicRegulationProfile,
  Assignment,
  AttendanceRecord,
  AttendanceStatus,
  CalendarEventType,
  ClassSession,
  Exam,
  Note,
  OverallAttendanceSummary,
  PeriodTiming,
  ScheduleSessionReassignment,
  Semester,
  SemesterSchedule,
  Subject,
  SubjectInternalBreakdown,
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
  HeroCard,
  ListRow,
  MeterBar,
  NoticeCard,
  PeriodSlot,
  SegmentedTabs,
  TimePicker,
} from '../components/ui';
import { ConfirmModal } from '../components/ConfirmModal';
import { PeriodScheduleEditor } from '../components/PeriodScheduleEditor';
import { CalendarSection } from '../components/CalendarSection';

export type ClassesTab = 'timetable' | 'subjects' | 'attendance' | 'semesters' | 'calendar';

interface ClassesPageProps {
  activeTab: ClassesTab;
  onChangeTab: (tab: ClassesTab) => void;
  viewedSemester: Semester | null;
  semesters?: Semester[];
  subjects: Subject[];
  sessions: ClassSession[];
  periodTimings: PeriodTiming[];
  semesterSchedule?: SemesterSchedule;
  assignments: Assignment[];
  exams: Exam[];
  notes: Note[];
  attendanceRecords: AttendanceRecord[];
  attendanceSummary: OverallAttendanceSummary | null;
  internalBreakdowns: SubjectInternalBreakdown[];
  isReadOnly?: boolean;
  selectedSubjectId?: number | null;
  onSelectSubject?: (subjectId: number | null) => void;
  onCreateSession: (data: any) => Promise<void>;
  onUpdateSession: (id: number, data: any) => Promise<void>;
  onDeleteSession: (id: number) => Promise<void>;
  onSaveTimings: (timings: PeriodTiming[]) => Promise<void>;
  onSaveSchedule?: (payload: {
    semester_id?: number | null;
    day_of_week?: number | null;
    timings?: PeriodTiming[];
    clear_override?: boolean;
    is_non_teaching?: boolean;
    reassignments?: ScheduleSessionReassignment[];
  }) => Promise<SemesterSchedule>;
  onCopySemesterSchedule?: (sourceSemesterId: number, targetSemesterId: number) => Promise<SemesterSchedule>;
  onCreateSubject: (data: any) => Promise<void>;
  onUpdateSubject: (id: number, data: any) => Promise<void>;
  onDeleteSubject: (id: number) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onOpenSourceRecord?: (item: UnifiedCalendarItem) => void;
  onCreateAttendance?: (data: {
    subject_id: number;
    date: string;
    status: AttendanceStatus;
    session_name?: string;
  }) => Promise<void>;
  onUpdateAttendance?: (id: number, data: { status: AttendanceStatus }) => Promise<void>;
  onDeleteAttendance?: (id: number) => Promise<void>;
  onOpenAttendanceAnalytics?: () => void;
  semestersContent?: React.ReactNode;
  onNotify: (kind: 'success' | 'error', title: string, msg?: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SUBJECT_SORT_OPTIONS = [
  ['name-asc', 'Name (A–Z)'],
  ['name-desc', 'Name (Z–A)'],
  ['code-asc', 'Code (A–Z)'],
  ['code-desc', 'Code (Z–A)'],
  ['credits-asc', 'Credits (low to high)'],
  ['credits-desc', 'Credits (high to low)'],
] as const;
type SubjectSort = typeof SUBJECT_SORT_OPTIONS[number][0];

const SUBJECT_COLORS = ['#2F3A8F', '#2E7D5B', '#B45309', '#C2410C', '#0F766E', '#6D28D9'];

function toLocalIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getInitials(name?: string | null): string {
  if (!name) return '';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export const ClassesPage: React.FC<ClassesPageProps> = ({
  activeTab,
  onChangeTab,
  viewedSemester,
  semesters = [],
  subjects,
  sessions,
  periodTimings,
  semesterSchedule,
  assignments,
  exams,
  notes,
  attendanceRecords,
  attendanceSummary,
  internalBreakdowns,
  isReadOnly = false,
  selectedSubjectId = null,
  onSelectSubject,
  onCreateSession,
  onUpdateSession,
  onDeleteSession,
  onSaveTimings,
  onSaveSchedule,
  onCopySemesterSchedule,
  onCreateSubject,
  onUpdateSubject,
  onDeleteSubject,
  onRefreshData,
  onOpenSourceRecord,
  onCreateAttendance,
  onUpdateAttendance,
  onDeleteAttendance,
  onOpenAttendanceAnalytics,
  semestersContent,
  onNotify,
}) => {
  const todayIso = toLocalIso(new Date());
  const todayDow = (new Date().getDay() + 6) % 7;
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

  // Timetable mobile day picker
  const [mobileDay, setMobileDay] = useState<number>(Math.min(5, todayDow));

  // Class Slot Drawer
  const [slotDrawerOpen, setSlotDrawerOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ClassSession | null>(null);
  const [slotForm, setSlotForm] = useState({
    subject_id: subjects[0]?.id || 0,
    day_of_week: 0,
    start_time: '09:00',
    end_time: '09:50',
    room: '',
    session_type: 'Lecture',
  });
  const [savingSlot, setSavingSlot] = useState(false);

  // Period Schedule Drawer
  const [timingsDrawerOpen, setTimingsDrawerOpen] = useState(false);

  const effectiveSchedule: SemesterSchedule = useMemo(
    () =>
      semesterSchedule ?? {
        semester_id: viewedSemester?.id ?? null,
        default_timings: periodTimings,
        day_overrides: {},
        non_teaching_days: [],
        effective_by_day: {},
      },
    [semesterSchedule, viewedSemester?.id, periodTimings]
  );

  const [subjectSort, setSubjectSort] = useState<SubjectSort>(() => {
    try {
      const saved = localStorage.getItem('campusos_subject_sort');
      if (SUBJECT_SORT_OPTIONS.some(([value]) => value === saved)) return saved as SubjectSort;
    } catch { /* Storage unavailable */ }
    return 'name-asc';
  });
  useEffect(() => {
    try { localStorage.setItem('campusos_subject_sort', subjectSort); } catch { /* Storage unavailable */ }
  }, [subjectSort]);
  const sortedSubjects = useMemo(() => {
    const compareText = (a: string, b: string) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    const direction = subjectSort.endsWith('-desc') ? -1 : 1;
    return [...subjects].sort((a, b) => {
      const comparison = subjectSort.startsWith('credits')
        ? a.credits - b.credits
        : subjectSort.startsWith('code')
          ? compareText(a.code, b.code)
          : compareText(a.name, b.name);
      return direction * comparison || compareText(a.name, b.name) || a.id - b.id;
    });
  }, [subjects, subjectSort]);

  // Subject Drawer & Delete Confirm
  const [subjectDrawerOpen, setSubjectDrawerOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    name: '',
    code: '',
    short_name: '',
    subject_type: 'theory',
    instructor: '',
    credits: '3',
    color: SUBJECT_COLORS[0],
  });
  const [savingSubject, setSavingSubject] = useState(false);
  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<Subject | null>(null);

  // Subject Detail inner tab
  const [detailTab, setDetailTab] = useState<'overview' | 'attendance' | 'marks' | 'assignments' | 'notes'>('overview');

  // Calendar state
  const [calMonth, setCalMonth] = useState<Date>(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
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
      event_type: (item.category as any) || 'personal',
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
        event_type: (item.category as any) || 'personal',
        event_date: item.start_date || item.date,
        end_date: item.end_date || null,
        is_all_day: item.is_all_day,
        start_time: item.is_all_day ? null : item.start_time || null,
        end_time: item.is_all_day ? null : item.end_time || null,
        location: item.location || null,
        description: item.description || null,
        color: item.color || '#2F3A8F',
      });
      await loadCalendar();
      await onRefreshData();
      onNotify('success', 'Event duplicated', `"${item.title} (Copy)" created.`);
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
      await loadCalendar();
      await onRefreshData();
      onNotify('success', 'Event deleted', `"${deletedTitle}" removed from calendar.`);
    } catch (err: any) {
      onNotify('error', 'Failed to delete event', err?.message);
    }
  };

  const loadCalendar = useCallback(async () => {
    if (!viewedSemester?.id || activeTab !== 'calendar') return;
    const first = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1);
    const last = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 0);
    try {
      const feed = await api.calendar.feed({
        semester_id: viewedSemester.id,
        date_from: toLocalIso(first),
        date_to: toLocalIso(last),
      });
      setCalendarFeed(feed);
    } catch {
      setCalendarFeed(null);
    }
  }, [viewedSemester?.id, activeTab, calMonth]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const hasSaturday =
    !effectiveSchedule.non_teaching_days.includes(5) &&
    (sessions.some((s) => s.day_of_week === 5) || Boolean(effectiveSchedule.day_overrides[5]));
  const hasSunday =
    !effectiveSchedule.non_teaching_days.includes(6) &&
    (sessions.some((s) => s.day_of_week === 6) || Boolean(effectiveSchedule.day_overrides[6]));
  const visibleDays = [
    0,
    1,
    2,
    3,
    4,
    ...(hasSaturday ? [5] : []),
    ...(hasSunday ? [6] : []),
  ];

  const openCreateSlot = (day: number, startTime: string, endTime: string) => {
    if (isReadOnly) return;
    setEditingSlot(null);
    setSlotForm({
      subject_id: subjects[0]?.id || 0,
      day_of_week: day,
      start_time: startTime,
      end_time: endTime,
      room: '',
      session_type: 'Lecture',
    });
    setSlotDrawerOpen(true);
  };

  const openEditSlot = (slot: ClassSession) => {
    if (isReadOnly) return;
    setEditingSlot(slot);
    setSlotForm({
      subject_id: slot.subject_id,
      day_of_week: slot.day_of_week,
      start_time: slot.start_time,
      end_time: slot.end_time,
      room: slot.room || '',
      session_type: slot.session_type,
    });
    setSlotDrawerOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotForm.subject_id) return;
    setSavingSlot(true);
    try {
      if (editingSlot) {
        await onUpdateSession(editingSlot.id, slotForm);
      } else {
        await onCreateSession(slotForm);
      }
      setSlotDrawerOpen(false);
    } catch (err: any) {
      onNotify('error', 'Could not save class slot', err?.message);
    } finally {
      setSavingSlot(false);
    }
  };

  const openCreateSubject = () => {
    if (isReadOnly) return;
    setEditingSubject(null);
    setSubjectForm({
      name: '',
      code: '',
      short_name: '',
      subject_type: 'theory',
      instructor: '',
      credits: '3',
      color: SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length],
    });
    setSubjectDrawerOpen(true);
  };

  const openEditSubject = (subj: Subject) => {
    if (isReadOnly) return;
    setEditingSubject(subj);
    setSubjectForm({
      name: subj.name,
      code: subj.code,
      short_name: subj.short_name || '',
      subject_type: (subj.subject_type as string) || 'theory',
      instructor: subj.instructor || '',
      credits: String(subj.credits),
      color: subj.color || SUBJECT_COLORS[0],
    });
    setSubjectDrawerOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSubject(true);
    try {
      const payload = {
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim().toUpperCase(),
        short_name: subjectForm.short_name.trim() || null,
        subject_type: subjectForm.subject_type,
        instructor: subjectForm.instructor.trim() || null,
        credits: Number(subjectForm.credits),
        color: subjectForm.color,
      };
      if (editingSubject) {
        await onUpdateSubject(editingSubject.id, payload);
      } else {
        await onCreateSubject(payload);
      }
      setSubjectDrawerOpen(false);
    } catch (err: any) {
      onNotify('error', 'Could not save subject', err?.message);
    } finally {
      setSavingSubject(false);
    }
  };

  // Calendar grid days
  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string; dayNum: number; inMonth: boolean }> = [];
    for (let i = 0; i < startOffset; i += 1) {
      const d = new Date(year, month, 1 - (startOffset - i));
      cells.push({ iso: toLocalIso(d), dayNum: d.getDate(), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dt = new Date(year, month, d);
      cells.push({ iso: toLocalIso(dt), dayNum: d, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1];
      const dt = new Date(last.iso + 'T12:00:00');
      dt.setDate(dt.getDate() + 1);
      cells.push({ iso: toLocalIso(dt), dayNum: dt.getDate(), inMonth: false });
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

  const subjectDrawer = (
    <Drawer
      isOpen={subjectDrawerOpen}
      onClose={() => setSubjectDrawerOpen(false)}
      title={editingSubject ? 'Edit subject' : 'Add subject'}
      footer={
        <>
          <Button variant="secondary" size="compact" onClick={() => setSubjectDrawerOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="subject-form" size="compact" disabled={savingSubject}>
            {savingSubject ? 'Saving...' : 'Save subject'}
          </Button>
        </>
      }
    >
      <form id="subject-form" onSubmit={handleSaveSubject} className="space-y-4">
        <div>
          <label htmlFor="subject-name" className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
            Subject name
          </label>
          <input id="subject-name"
            type="text"
            required
            value={subjectForm.name}
            onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
            placeholder="e.g. Operating Systems"
            className="w-full px-3.5 text-[14px] app-input"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="subject-code" className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Course code
            </label>
            <input id="subject-code"
              type="text"
              required
              value={subjectForm.code}
              onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
              placeholder="e.g. CS501"
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div>
            <label htmlFor="subject-short-name" className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Short name
            </label>
            <input id="subject-short-name"
              type="text"
              value={subjectForm.short_name}
              onChange={(e) => setSubjectForm({ ...subjectForm, short_name: e.target.value })}
              placeholder="e.g. OS"
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="subject-credits" className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Credits
            </label>
            <input id="subject-credits"
              type="number"
              step="0.001"
              min="0"
              max="30"
              required
              value={subjectForm.credits}
              onChange={(e) => setSubjectForm({ ...subjectForm, credits: e.target.value })}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div>
            <label htmlFor="subject-type" className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Type
            </label>
            <select id="subject-type"
              value={subjectForm.subject_type}
              onChange={(e) => setSubjectForm({ ...subjectForm, subject_type: e.target.value })}
              className="w-full px-3.5 text-[14px] app-input"
            >
              <option value="theory">Theory</option>
              <option value="lab">Lab</option>
            </select>
          </div>
        </div>
        <p className="text-[12px] text-[var(--muted)]">A course code can be shared by one theory subject and one lab.</p>
        <div>
          <label htmlFor="subject-faculty" className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
            Faculty
          </label>
          <input id="subject-faculty"
            type="text"
            value={subjectForm.instructor}
            onChange={(e) => setSubjectForm({ ...subjectForm, instructor: e.target.value })}
            placeholder="e.g. Dr. Elena Vance"
            className="w-full px-3.5 text-[14px] app-input"
          />
        </div>
        <div>
          <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
            Subject colour
          </label>
          <div className="flex items-center gap-2">
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSubjectForm({ ...subjectForm, color: c })}
                aria-label={`Select colour ${c}`}
                className={`w-8 h-8 rounded-full border-2 transition-transform ${
                  subjectForm.color === c ? 'border-[var(--ink)] scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
      </form>
    </Drawer>
  );

  // Subject Detail view
  const detailSubject = selectedSubjectId ? subjects.find((s) => s.id === selectedSubjectId) || null : null;
  if (detailSubject) {
    const subjAtt = attendanceSummary?.subjects.find((a) => a.subject_id === detailSubject.id);
    const subjMarks = internalBreakdowns.find((b) => b.subject_id === detailSubject.id);
    const subjAssignments = assignments.filter((a) => a.subject_id === detailSubject.id);
    const subjNotes = notes.filter((n) => n.subject_id === detailSubject.id);
    const subjAttRecords = attendanceRecords.filter((r) => r.subject_id === detailSubject.id);
    const subjSessions = sessions.filter((s) => s.subject_id === detailSubject.id);
    const targetPct = attendanceSummary?.warning_threshold ?? 75;

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Button
            variant="secondary"
            size="compact"
            onClick={() => onSelectSubject?.(null)}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to subjects</span>
          </Button>
          {!isReadOnly && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="compact" onClick={() => openEditSubject(detailSubject)}>
                Edit subject
              </Button>
              <Button variant="danger" size="compact" onClick={() => setDeleteSubjectTarget(detailSubject)}>
                Delete
              </Button>
            </div>
          )}
        </div>

        <HeroCard
          eyebrow={`${detailSubject.code} · ${detailSubject.subject_type === 'lab' ? 'Lab' : 'Theory'} · ${detailSubject.credits} credits`}
          headline={detailSubject.name}
          supporting={detailSubject.instructor ? `Faculty: ${detailSubject.instructor}` : 'No faculty assigned'}
        >
          {subjAtt && subjAtt.percentage !== null ? (
            <div className="max-w-md space-y-2">
              <div className="flex items-baseline gap-3">
                <span className="font-display text-[36px] font-bold tabular-nums text-[var(--ink)]">
                  {subjAtt.percentage}%
                </span>
                <span className="text-[14px] text-[var(--ink-2)]">
                  Attended {subjAtt.attended} of {subjAtt.total_eligible} classes
                </span>
              </div>
              <MeterBar
                value={subjAtt.percentage}
                target={targetPct}
                status={subjAtt.is_warning ? 'risk' : 'good'}
                caption={
                  subjAtt.is_warning
                    ? `Attend the next ${subjAtt.classes_needed_to_recover ?? 1} classes to reach ${targetPct}%.`
                    : `You can miss ${subjAtt.safe_to_miss ?? 0} more classes and stay above ${targetPct}%.`
                }
              />
            </div>
          ) : (
            <p className="text-[14px] text-[var(--ink-2)]">
              No attendance marked for this subject yet.
            </p>
          )}
        </HeroCard>

        <SegmentedTabs
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'attendance', label: 'Attendance' },
            { id: 'marks', label: 'Marks' },
            { id: 'assignments', label: 'Assignments' },
            { id: 'notes', label: 'Notes' },
          ]}
          activeId={detailTab}
          onChange={setDetailTab}
          ariaLabel="Subject detail sections"
        />

        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Card title="Class schedule">
              {subjSessions.length === 0 ? (
                <EmptyNotice message="No class slots scheduled for this subject." />
              ) : (
                <div className="space-y-2">
                  {subjSessions.map((s) => (
                    <ListRow
                      key={s.id}
                      title={`${WEEKDAYS[s.day_of_week] || 'Day'} · ${s.start_time} – ${s.end_time}`}
                      rightText={s.room ? `Room ${s.room}` : s.session_type}
                      onClick={!isReadOnly ? () => openEditSlot(s) : undefined}
                    />
                  ))}
                </div>
              )}
            </Card>
            <Card title="Internal marks summary">
              {subjMarks && subjMarks.calculated_internal_percentage !== null ? (
                <div className="space-y-2">
                  <div className="font-display text-[36px] font-bold tabular-nums text-[var(--ink)]">
                    {subjMarks.calculated_internal_percentage}%
                  </div>
                  <p className="text-[14px] text-[var(--ink-2)]">
                    {subjMarks.graded_count} graded assessments recorded.
                  </p>
                </div>
              ) : (
                <EmptyNotice message="No internal assessments graded yet." />
              )}
            </Card>
          </div>
        )}

        {detailTab === 'attendance' && (
          <Card title="Attendance log">
            {subjAttRecords.length === 0 ? (
              <EmptyNotice message="No attendance records yet." />
            ) : (
              <div className="space-y-2">
                {subjAttRecords.slice(0, 20).map((r) => (
                  <ListRow
                    key={r.id}
                    title={`${r.date} · ${r.session_name}`}
                    rightText={r.status}
                    rightVariant={
                      r.status === 'present' ? 'good' : r.status === 'absent' ? 'risk' : 'neutral'
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        )}

        {detailTab === 'marks' && (
          <Card title="Internal assessments">
            {subjMarks && (subjMarks.graded_count > 0 || subjMarks.official_internal_obtained !== null) ? (
              <div className="space-y-3">
                {subjMarks.raw_max_sum !== null && subjMarks.raw_max_sum !== undefined && subjMarks.raw_max_sum > 0 && (
                  <ListRow
                    title="Total scored"
                    subjectLabel={`${subjMarks.graded_count} of ${subjMarks.applicable_assessments} graded`}
                    rightText={`${subjMarks.raw_obtained_sum ?? 0} / ${subjMarks.raw_max_sum}`}
                    rightVariant="primary"
                  />
                )}
                {subjMarks.calculated_internal_percentage !== null && subjMarks.calculated_internal_percentage !== undefined && (
                  <ListRow
                    title="Calculated internal percentage"
                    rightText={`${subjMarks.calculated_internal_percentage}%`}
                    rightVariant="good"
                  />
                )}
                {subjMarks.official_internal_obtained !== null && subjMarks.official_internal_obtained !== undefined && (
                  <ListRow
                    title="Official internal score"
                    rightText={`${subjMarks.official_internal_obtained} / ${subjMarks.official_internal_max ?? 100}`}
                    rightVariant="neutral"
                  />
                )}
              </div>
            ) : (
              <EmptyNotice message="No internal assessments recorded." />
            )}
          </Card>
        )}

        {detailTab === 'assignments' && (
          <Card title="Subject assignments">
            {subjAssignments.length === 0 ? (
              <EmptyNotice message="No assignments for this subject." />
            ) : (
              <div className="space-y-2">
                {subjAssignments.map((a) => (
                  <ListRow
                    key={a.id}
                    checked={a.status === 'completed'}
                    title={a.title}
                    rightText={a.due_date.slice(0, 10)}
                    rightVariant={a.is_overdue ? 'risk' : 'neutral'}
                  />
                ))}
              </div>
            )}
          </Card>
        )}

        {detailTab === 'notes' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {subjNotes.length === 0 ? (
              <Card className="md:col-span-3">
                <EmptyNotice message="No notes linked to this subject yet." />
              </Card>
            ) : (
              subjNotes.map((n) => (
                <NoticeCard
                  key={n.id}
                  title={n.title}
                  body={n.content}
                  source={detailSubject.code}
                  color={n.color || 'blue'}
                  pinned={n.is_pinned}
                />
              ))
            )}
          </div>
        )}

        {subjectDrawer}
        <ConfirmModal
          isOpen={deleteSubjectTarget !== null}
          title="Delete Subject"
          message={`Delete ${deleteSubjectTarget?.name} (${deleteSubjectTarget?.code})? All timetable slots, assignments, exams, attendance records, and marks for this subject will be permanently removed.`}
          confirmText="Delete Subject"
          isDanger
          onCancel={() => setDeleteSubjectTarget(null)}
          onConfirm={async () => {
            if (!deleteSubjectTarget) return;
            await onDeleteSubject(deleteSubjectTarget.id);
            setDeleteSubjectTarget(null);
            onSelectSubject?.(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          tabs={[
            { id: 'timetable', label: 'Timetable' },
            { id: 'subjects', label: 'Subjects' },
            { id: 'attendance', label: 'Attendance Register' },
            { id: 'semesters', label: 'Semesters' },
          ]}
          activeId={activeTab === 'calendar' ? 'timetable' : activeTab}
          onChange={onChangeTab}
          ariaLabel="Classes tabs"
        />

        {activeTab === 'timetable' && !isReadOnly && (
          <Button variant="secondary" size="compact" onClick={() => setTimingsDrawerOpen(true)}>
            <Clock className="w-4 h-4" />
            <span>Period timings</span>
          </Button>
        )}
        {activeTab === 'subjects' && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="subject-sort" className="text-[13px] text-[var(--ink-2)]">Sort by</label>
            <select id="subject-sort" value={subjectSort}
              onChange={(e) => setSubjectSort(e.target.value as SubjectSort)}
              className="app-input px-3 text-[13px]">
              {SUBJECT_SORT_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            {!isReadOnly && (
              <Button variant="primary" size="compact" onClick={openCreateSubject}>
                <Plus className="w-4 h-4" />
                <span>Add subject</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: TIMETABLE */}
      {activeTab === 'timetable' && (
        <div className="space-y-5">
          {/* Desktop Weekly Grid */}
          {(() => {
            const hasCustomDays = visibleDays.some(
              (d) =>
                Boolean(effectiveSchedule.day_overrides[d]) ||
                effectiveSchedule.non_teaching_days.includes(d)
            );
            if (hasCustomDays) {
              return (
                <Card className="hidden min-[900px]:block overflow-x-auto">
                  <div
                    className="grid gap-3 min-w-[760px]"
                    style={{ gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))` }}
                  >
                    {visibleDays.map((day) => {
                      const isToday = day === todayDow;
                      const isOff = effectiveSchedule.non_teaching_days.includes(day);
                      const isOv = Boolean(effectiveSchedule.day_overrides[day]);
                      const dayPeriods = effectiveSchedule.effective_by_day[day] || effectiveSchedule.default_timings;
                      return (
                        <div key={day} className="space-y-2">
                          <div
                            className={`px-2.5 py-2 rounded-[12px] text-center text-[12px] font-semibold uppercase tracking-[0.06em] flex items-center justify-center gap-1.5 ${
                              isToday
                                ? 'bg-[var(--primary-tint)] text-[var(--primary)]'
                                : 'bg-[var(--surface-soft)] text-[var(--ink-2)]'
                            }`}
                          >
                            <span>{WEEKDAYS[day]}</span>
                            {isOff && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--surface)] text-[var(--muted)]">
                                Off
                              </span>
                            )}
                            {!isOff && isOv && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[var(--saffron)]"
                                title="Custom day schedule"
                              />
                            )}
                          </div>

                          {isOff ? (
                            <div className="p-4 rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-soft)]/60 text-center text-[12px] text-[var(--muted)]">
                              Non-teaching day
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {dayPeriods.map((period, pIdx) => {
                                if (period.kind === 'break') {
                                  return (
                                    <div
                                      key={`d${day}-brk-${pIdx}`}
                                      className="px-2.5 py-1.5 rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-soft)] text-[11px] text-[var(--muted)] flex items-center justify-between gap-1"
                                    >
                                      <span className="font-medium truncate">{period.label}</span>
                                      <span className="tabular-nums shrink-0">{period.start_time}</span>
                                    </div>
                                  );
                                }
                                const pStart = toMinutes(period.start_time);
                                const pEnd = toMinutes(period.end_time);
                                const match = sessions.find(
                                  (s) =>
                                    s.day_of_week === day &&
                                    toMinutes(s.start_time) < pEnd &&
                                    toMinutes(s.end_time) > pStart
                                );
                                const isNow =
                                  day === todayDow && nowMinutes >= pStart && nowMinutes < pEnd;

                                if (!match) {
                                  return (
                                    <button
                                      key={`d${day}-p-${pIdx}`}
                                      type="button"
                                      disabled={isReadOnly}
                                      onClick={() => openCreateSlot(day, period.start_time, period.end_time)}
                                      aria-label={`Add class on ${WEEKDAYS[day]} at ${period.start_time}`}
                                      className="w-full min-h-[62px] rounded-[14px] border border-dashed border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-soft)] transition-colors px-2.5 py-2 flex flex-col justify-between text-left disabled:pointer-events-none"
                                    >
                                      <span className="text-[11px] font-medium text-[var(--muted)] tabular-nums">
                                        {period.label} · {period.start_time}
                                      </span>
                                      <span className="text-[11px] text-[var(--muted)] inline-flex items-center gap-1">
                                        <Plus className="w-3 h-3" /> Free
                                      </span>
                                    </button>
                                  );
                                }

                                const subj = subjects.find((x) => x.id === match.subject_id);
                                const displayCode = subj?.short_name || match.subject_code || match.subject_name;
                                return (
                                  <button
                                    key={`d${day}-p-${pIdx}`}
                                    type="button"
                                    onClick={() => openEditSlot(match)}
                                    style={
                                      !isNow && match.subject_color
                                        ? {
                                            backgroundColor: `${match.subject_color}1A`,
                                            borderColor: `${match.subject_color}45`,
                                          }
                                        : undefined
                                    }
                                    className={`w-full min-h-[62px] rounded-[14px] p-2.5 text-left border transition-colors flex flex-col justify-between ${
                                      isNow
                                        ? 'bg-[var(--primary)] text-[var(--primary-ink)] border-[var(--primary)]'
                                        : 'text-[var(--ink)] hover:opacity-90'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[13px] font-semibold truncate">{displayCode}</span>
                                      <span className={`text-[11px] tabular-nums ${isNow ? 'text-[var(--primary-ink)]/80' : 'text-[var(--muted)]'}`}>
                                        {period.start_time}
                                      </span>
                                    </div>
                                    <span className={`text-[11px] truncate ${isNow ? 'text-[var(--primary-ink)]/80' : 'text-[var(--ink-2)]'}`}>
                                      {match.room ? `Room ${match.room}` : match.session_type}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            }

            return (
              <Card className="hidden min-[900px]:block overflow-x-auto">
                <div className="min-w-[760px]">
                  <div
                    className="grid gap-2 pb-3 border-b border-[var(--border)]"
                    style={{ gridTemplateColumns: `110px repeat(${visibleDays.length}, minmax(0, 1fr))` }}
                  >
                    <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)] px-2 py-2">
                      Period
                    </div>
                    {visibleDays.map((d) => {
                      const isToday = d === todayDow;
                      return (
                        <div
                          key={d}
                          className={`text-center text-[13px] font-semibold rounded-[12px] py-2 ${
                            isToday
                              ? 'bg-[var(--primary-tint)] text-[var(--primary)]'
                              : 'text-[var(--ink-2)]'
                          }`}
                        >
                          {WEEKDAYS[d]}
                        </div>
                      );
                    })}
                  </div>

                  <div className="divide-y divide-[var(--border)]">
                    {(effectiveSchedule.default_timings || periodTimings).map((period, pIdx) => {
                      if (period.kind === 'break') {
                        return (
                          <div
                            key={`brk-${pIdx}`}
                            className="py-2 flex items-center justify-between px-3 my-1 rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-soft)] text-[13px] text-[var(--muted)]"
                          >
                            <span className="font-medium">{period.label}</span>
                            <span className="tabular-nums">
                              {period.start_time} – {period.end_time}
                            </span>
                          </div>
                        );
                      }

                      const pStart = toMinutes(period.start_time);
                      const pEnd = toMinutes(period.end_time);

                      return (
                        <div
                          key={`p-${pIdx}`}
                          className="grid gap-2 py-2 items-stretch"
                          style={{
                            gridTemplateColumns: `110px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                          }}
                        >
                          <div className="px-2 flex flex-col justify-center">
                            <span className="text-[13px] font-semibold text-[var(--ink)]">
                              {period.label}
                            </span>
                            <span className="text-[12px] text-[var(--muted)] tabular-nums">
                              {period.start_time}–{period.end_time}
                            </span>
                          </div>

                          {visibleDays.map((day) => {
                            const match = sessions.find(
                              (s) =>
                                s.day_of_week === day &&
                                toMinutes(s.start_time) < pEnd &&
                                toMinutes(s.end_time) > pStart
                            );
                            const isNow =
                              day === todayDow && nowMinutes >= pStart && nowMinutes < pEnd;

                            if (!match) {
                              return (
                                <button
                                  key={`${pIdx}-${day}`}
                                  type="button"
                                  disabled={isReadOnly}
                                  onClick={() => openCreateSlot(day, period.start_time, period.end_time)}
                                  aria-label={`Add class on ${WEEKDAYS[day]} at ${period.start_time}`}
                                  className="min-h-[68px] rounded-[14px] border border-transparent hover:border-[var(--border-strong)] hover:bg-[var(--surface-soft)] transition-colors flex items-center justify-center text-[var(--muted)] opacity-0 hover:opacity-100 disabled:pointer-events-none"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              );
                            }

                            const subj = subjects.find((x) => x.id === match.subject_id);
                            const displayCode = subj?.short_name || match.subject_code || match.subject_name;
                            const initials = getInitials(match.instructor || subj?.instructor);

                            return (
                              <button
                                key={`${pIdx}-${day}`}
                                type="button"
                                onClick={() => openEditSlot(match)}
                                style={
                                  !isNow && match.subject_color
                                    ? {
                                        backgroundColor: `${match.subject_color}1A`,
                                        borderColor: `${match.subject_color}45`,
                                      }
                                    : undefined
                                }
                                className={`min-h-[68px] rounded-[14px] p-2.5 text-left border transition-colors flex flex-col justify-between ${
                                  isNow
                                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] border-[var(--primary)]'
                                    : 'text-[var(--ink)] hover:opacity-90'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[13px] font-semibold truncate">
                                    {displayCode}
                                  </span>
                                  {initials && (
                                    <span
                                      className={`text-[12px] ${
                                        isNow ? 'text-[var(--primary-ink)]/80' : 'text-[var(--muted)]'
                                      }`}
                                    >
                                      {initials}
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`text-[12px] truncate ${
                                    isNow ? 'text-[var(--primary-ink)]/80' : 'text-[var(--ink-2)]'
                                  }`}
                                >
                                  {match.room ? `Room ${match.room}` : match.session_type}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>
            );
          })()}

          {/* Mobile Timetable (<900px) */}
          <Card className="min-[900px]:hidden space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {WEEKDAYS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setMobileDay(idx)}
                  className={`min-h-[38px] px-3.5 rounded-full text-[13px] font-semibold transition-colors ${
                    mobileDay === idx
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'bg-[var(--surface-soft)] text-[var(--ink-2)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sessions.filter((s) => s.day_of_week === mobileDay).length === 0 ? (
              <EmptyNotice
                message={`No classes on ${WEEKDAYS[mobileDay]}.`}
                actionLabel={!isReadOnly ? 'Add class slot' : undefined}
                onAction={() => openCreateSlot(mobileDay, '09:00', '09:50')}
              />
            ) : (
              <div className="space-y-2.5">
                {sessions
                  .filter((s) => s.day_of_week === mobileDay)
                  .sort((a, b) => a.start_time.localeCompare(b.start_time))
                  .map((s) => (
                    <PeriodSlot
                      key={s.id}
                      variant={
                        mobileDay === todayDow &&
                        nowMinutes >= toMinutes(s.start_time) &&
                        nowMinutes < toMinutes(s.end_time)
                          ? 'now'
                          : 'upcoming'
                      }
                      timeLabel={`${s.start_time} – ${s.end_time}`}
                      title={s.subject_name || s.subject_code || 'Class'}
                      subtitle={s.room ? `Room ${s.room}` : s.session_type}
                      onClick={() => openEditSlot(s)}
                    />
                  ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: CALENDAR (legacy direct tab fallback) */}
      {activeTab === 'calendar' && (
        <div className="campus-tab-enter">
          <CalendarSection
            viewedSemester={viewedSemester}
            isReadOnly={isReadOnly}
            onRefreshData={onRefreshData}
            onOpenSourceRecord={onOpenSourceRecord}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB: ATTENDANCE REGISTER */}
      {activeTab === 'attendance' && (
        <div className="space-y-5 campus-tab-enter">
          <Card
            title="Attendance Register"
            headerRight={
              <div className="flex items-center gap-2">
                {onOpenAttendanceAnalytics && (
                  <Button variant="secondary" size="compact" onClick={onOpenAttendanceAnalytics}>
                    Analytics &amp; What-if
                  </Button>
                )}
              </div>
            }
          >
            {subjects.length === 0 ? (
              <EmptyNotice message="Add subjects first to record attendance." />
            ) : (
              <div className="space-y-4">
                {!isReadOnly && onCreateAttendance && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const data = new FormData(form);
                      const subId = Number(data.get('subject_id'));
                      const dateVal = String(data.get('date') || todayIso);
                      const statusVal = String(data.get('status') || 'present') as AttendanceStatus;
                      const sessionName = String(data.get('session_name') || 'Regular Class').trim();
                      if (!subId) return;
                      await onCreateAttendance({
                        subject_id: subId,
                        date: dateVal,
                        status: statusVal,
                        session_name: sessionName || 'Regular Class',
                      });
                    }}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)]"
                  >
                    <select
                      name="subject_id"
                      aria-label="Subject"
                      defaultValue={subjects[0]?.id}
                      className="px-3 text-[13px] app-input"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      name="date"
                      aria-label="Attendance date"
                      defaultValue={todayIso}
                      className="px-3 text-[13px] app-input"
                    />
                    <select
                      name="status"
                      aria-label="Attendance status"
                      defaultValue="present"
                      className="px-3 text-[13px] app-input"
                    >
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="excused">Excused</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <Button type="submit" size="compact">
                      <Plus className="w-4 h-4" />
                      <span>Log Session</span>
                    </Button>
                  </form>
                )}

                {attendanceRecords.length === 0 ? (
                  <EmptyNotice message="No attendance sessions recorded for this semester yet." />
                ) : (
                  <div className="space-y-2">
                    {attendanceRecords.slice(0, 40).map((rec) => {
                      const sub = subjects.find((s) => s.id === rec.subject_id);
                      const variant =
                        rec.status === 'present'
                          ? 'good'
                          : rec.status === 'absent'
                          ? 'risk'
                          : rec.status === 'excused'
                          ? 'warn'
                          : 'neutral';
                      return (
                        <div
                          key={rec.id}
                          className="flex items-center justify-between gap-3 px-4 py-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)]"
                        >
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-[var(--ink)] truncate">
                              {sub ? `${sub.code} — ${sub.name}` : rec.subject_name || 'Subject'}
                            </div>
                            <div className="text-[12px] text-[var(--muted)] tabular-nums">
                              {rec.date} · {rec.session_name}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Chip variant={variant}>{rec.status}</Chip>
                            {!isReadOnly && onUpdateAttendance && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateAttendance(rec.id, {
                                    status: rec.status === 'present' ? 'absent' : 'present',
                                  })
                                }
                                className="px-2.5 py-1 rounded-full text-[12px] font-medium bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[var(--ink-2)]"
                              >
                                Toggle
                              </button>
                            )}
                            {!isReadOnly && onDeleteAttendance && (
                              <button
                                type="button"
                                aria-label={`Delete attendance record ${rec.date}`}
                                onClick={() => onDeleteAttendance(rec.id)}
                                className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--risk)] hover:bg-[var(--risk-bg)] transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB: SEMESTERS */}
      {activeTab === 'semesters' && (
        <div className="campus-tab-enter">{semestersContent}</div>
      )}

      {/* TAB 3: SUBJECTS */}
      {activeTab === 'subjects' && (
        <>
          {subjects.length === 0 ? (
            <Card>
              <EmptyNotice
                message="No subjects added for this semester yet."
                actionLabel={!isReadOnly ? 'Add subject' : undefined}
                onAction={openCreateSubject}
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {sortedSubjects.map((subj) => {
                const att = attendanceSummary?.subjects.find((a) => a.subject_id === subj.id);
                const marks = internalBreakdowns.find((b) => b.subject_id === subj.id);

                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => onSelectSubject?.(subj.id)}
                    className="text-left bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[22px] p-6 transition-colors flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <Chip variant="neutral" dotColor={subj.color}>
                          {subj.code} · {subj.subject_type === 'lab' ? 'Lab' : 'Theory'}
                        </Chip>
                        <Chip variant="neutral">{subj.credits} cr</Chip>
                      </div>
                      <h3 className="font-display text-[18px] font-bold text-[var(--ink)] line-clamp-2 leading-snug">
                        {subj.name}
                      </h3>
                      <p className="text-[13px] text-[var(--muted)] mt-1 truncate">
                        {subj.instructor || 'Faculty not set'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-3 text-[13px]">
                      <div>
                        <span className="text-[var(--muted)] block text-[12px]">Attendance</span>
                        <span
                          className={`font-semibold tabular-nums ${
                            att?.is_warning
                              ? 'text-[var(--risk)]'
                              : att?.percentage !== null && att?.percentage !== undefined
                              ? 'text-[var(--good)]'
                              : 'text-[var(--ink-2)]'
                          }`}
                        >
                          {att?.percentage !== null && att?.percentage !== undefined
                            ? `${att.percentage}%`
                            : 'Not marked'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--muted)] block text-[12px]">Internal marks</span>
                        <span className="font-semibold tabular-nums text-[var(--ink)]">
                          {marks && marks.graded_count > 0 && (marks.raw_max_sum ?? 0) > 0
                            ? `${marks.raw_obtained_sum ?? 0}/${marks.raw_max_sum}`
                            : 'None yet'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Class Slot Drawer */}
      <Drawer
        isOpen={slotDrawerOpen}
        onClose={() => setSlotDrawerOpen(false)}
        title={editingSlot ? 'Edit class slot' : 'Add class slot'}
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            {editingSlot ? (
              <Button
                variant="danger"
                size="compact"
                onClick={async () => {
                  await onDeleteSession(editingSlot.id);
                  setSlotDrawerOpen(false);
                }}
              >
                <Trash2 className="w-4 h-4" />
                <span>Remove</span>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="compact" onClick={() => setSlotDrawerOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="slot-form" size="compact" disabled={savingSlot}>
                {savingSlot ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </div>
        }
      >
        <form id="slot-form" onSubmit={handleSaveSlot} className="space-y-4">
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject
            </label>
            <select
              required
              value={slotForm.subject_id}
              onChange={(e) => setSlotForm({ ...slotForm, subject_id: Number(e.target.value) })}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Weekday
            </label>
            <select
              value={slotForm.day_of_week}
              onChange={(e) => setSlotForm({ ...slotForm, day_of_week: Number(e.target.value) })}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {WEEKDAYS.map((w, idx) => (
                <option key={w} value={idx}>
                  {w}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start time
              </label>
              <TimePicker
                value={slotForm.start_time}
                onChange={(hhmm) => setSlotForm({ ...slotForm, start_time: hhmm })}
                ariaLabel="Class start time"
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End time
              </label>
              <TimePicker
                value={slotForm.end_time}
                onChange={(hhmm) => setSlotForm({ ...slotForm, end_time: hhmm })}
                ariaLabel="Class end time"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Room
              </label>
              <input
                type="text"
                value={slotForm.room}
                onChange={(e) => setSlotForm({ ...slotForm, room: e.target.value })}
                placeholder="e.g. LH-204"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Type
              </label>
              <select
                value={slotForm.session_type}
                onChange={(e) => setSlotForm({ ...slotForm, session_type: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="Lecture">Theory</option>
                <option value="Lab">Lab</option>
              </select>
            </div>
          </div>
        </form>
      </Drawer>

      {/* Period Schedule Drawer */}
      <Drawer
        isOpen={timingsDrawerOpen}
        onClose={() => setTimingsDrawerOpen(false)}
        size="wide"
        title="Period schedule"
        subtitle="Customise daily periods, breaks, and day-specific overrides"
      >
        <PeriodScheduleEditor
          schedule={effectiveSchedule}
          semesters={semesters}
          viewedSemester={viewedSemester}
          isReadOnly={isReadOnly}
          onSaveSchedule={
            onSaveSchedule ??
            (async (payload) => {
              if (payload.timings) {
                await onSaveTimings(payload.timings);
              }
              return {
                ...effectiveSchedule,
                default_timings: payload.timings ?? effectiveSchedule.default_timings,
              };
            })
          }
          onCopySemesterSchedule={
            onCopySemesterSchedule ?? (async () => effectiveSchedule)
          }
          onNotify={(type, title, msg) => onNotify(type === 'info' ? 'success' : type, title, msg)}
          onClose={() => setTimingsDrawerOpen(false)}
        />
      </Drawer>

      {subjectDrawer}

      {/* Custom CampusOS Calendar Event Context Menu */}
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
          className="fixed z-50 w-52 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] p-1.5 animate-fadeIn"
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
                  if (target.source === 'timetable' && target.source_id) {
                    const slot = sessions.find((s) => s.id === target.source_id);
                    if (slot) openEditSlot(slot);
                  } else {
                    onOpenSourceRecord?.(target);
                  }
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] flex items-center gap-2.5"
              >
                <Pencil className="w-4 h-4 text-[var(--muted)]" />
                <span>Edit original {contextMenu.item.source.replace(/_/g, ' ')}</span>
              </button>
            )}
        </div>
      )}

      {/* Calendar Event Details Drawer */}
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
                  <span>Edit</span>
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
                      if (target.source === 'timetable' && target.source_id) {
                        const slot = sessions.find((s) => s.id === target.source_id);
                        if (slot) openEditSlot(slot);
                      } else {
                        onOpenSourceRecord?.(target);
                      }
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
          <div className="space-y-4 text-[14px]">
            <div className="p-4 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center gap-2 text-[var(--ink)] font-medium">
                <Clock className="w-4 h-4 text-[var(--muted)] shrink-0" />
                <span>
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
                <div className="flex items-center gap-2 text-[var(--ink-2)]">
                  <MapPin className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  <span>{detailEventItem.location}</span>
                </div>
              )}
              {detailEventItem.description && (
                <p className="text-[13px] text-[var(--ink-2)] pt-1 leading-relaxed">
                  {detailEventItem.description}
                </p>
              )}
            </div>

            {!detailEventItem.is_editable && (
              <div className="p-3.5 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] text-[13px] text-[var(--muted)]">
                This entry is generated automatically from your{' '}
                <strong className="text-[var(--ink)]">
                  {detailEventItem.source.replace(/_/g, ' ')}
                </strong>{' '}
                records. Edit or remove it in its source section so academic records stay intact.
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Calendar Event Create / Edit Drawer */}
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
                placeholder="e.g. Auditorium"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Description (optional)
            </label>
            <textarea
              rows={2}
              value={eventForm.description}
              onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              placeholder="Notes or agenda..."
              className="w-full p-3 text-[14px] app-input resize-none"
            />
          </div>

          <div>
            <span className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">Color</span>
            <div className="flex items-center gap-2">
              {SUBJECT_COLORS.map((clr) => (
                <button
                  key={clr}
                  type="button"
                  aria-label={`Select color ${clr}`}
                  onClick={() => setEventForm({ ...eventForm, color: clr })}
                  style={{ backgroundColor: clr }}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    eventForm.color === clr ? 'ring-2 ring-offset-2 ring-[var(--primary)] scale-110' : ''
                  }`}
                />
              ))}
            </div>
          </div>
        </form>
      </Drawer>

      <ConfirmModal
        isOpen={deleteEventTarget !== null}
        title="Delete Calendar Event"
        message={`Delete "${deleteEventTarget?.title}"? Linked assignments, exams, and timetable sessions are not affected.`}
        confirmText="Delete Event"
        isDanger
        onCancel={() => setDeleteEventTarget(null)}
        onConfirm={handleDeleteEventConfirm}
      />
    </div>
  );
};
