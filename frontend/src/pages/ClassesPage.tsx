import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Clock, Plus, Trash2 } from 'lucide-react';
import {
  Assignment,
  AttendanceRecord,
  ClassSession,
  Exam,
  Note,
  OverallAttendanceSummary,
  PeriodTiming,
  Semester,
  Subject,
  SubjectInternalBreakdown,
  UnifiedCalendarFeed,
} from '../types';
import { api } from '../api/client';
import {
  Button,
  Card,
  Chip,
  Drawer,
  EmptyNotice,
  HeroCard,
  ListRow,
  MeterBar,
  NoticeCard,
  PeriodSlot,
  SegmentedTabs,
} from '../components/ui';
import { ConfirmModal } from '../components/ConfirmModal';

export type ClassesTab = 'timetable' | 'calendar' | 'subjects';

interface ClassesPageProps {
  activeTab: ClassesTab;
  onChangeTab: (tab: ClassesTab) => void;
  viewedSemester: Semester | null;
  subjects: Subject[];
  sessions: ClassSession[];
  periodTimings: PeriodTiming[];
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
  onCreateSubject: (data: any) => Promise<void>;
  onUpdateSubject: (id: number, data: any) => Promise<void>;
  onDeleteSubject: (id: number) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', title: string, msg?: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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
  subjects,
  sessions,
  periodTimings,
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
  onCreateSubject,
  onUpdateSubject,
  onDeleteSubject,
  onRefreshData,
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

  // Period Timings Drawer
  const [timingsDrawerOpen, setTimingsDrawerOpen] = useState(false);
  const [timingsDraft, setTimingsDraft] = useState<PeriodTiming[]>(periodTimings);
  const [savingTimings, setSavingTimings] = useState(false);

  useEffect(() => {
    setTimingsDraft(periodTimings);
  }, [periodTimings]);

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
  const [eventForm, setEventForm] = useState({
    title: '',
    event_date: todayIso,
    event_type: 'personal' as 'personal' | 'holiday' | 'milestone',
    start_time: '',
    location: '',
  });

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

  const hasSaturday = sessions.some((s) => s.day_of_week === 5);
  const visibleDays = hasSaturday ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];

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
        credits: parseFloat(subjectForm.credits) || 3,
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
          eyebrow={`${detailSubject.code} · ${detailSubject.credits} credits`}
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
            { id: 'calendar', label: 'Calendar' },
            { id: 'subjects', label: 'Subjects' },
          ]}
          activeId={activeTab}
          onChange={onChangeTab}
          ariaLabel="Classes tabs"
        />

        {activeTab === 'timetable' && !isReadOnly && (
          <Button variant="secondary" size="compact" onClick={() => setTimingsDrawerOpen(true)}>
            <Clock className="w-4 h-4" />
            <span>Period timings</span>
          </Button>
        )}
        {activeTab === 'subjects' && !isReadOnly && (
          <Button variant="primary" size="compact" onClick={openCreateSubject}>
            <Plus className="w-4 h-4" />
            <span>Add subject</span>
          </Button>
        )}
      </div>

      {/* TAB 1: TIMETABLE */}
      {activeTab === 'timetable' && (
        <div className="space-y-5">
          {/* Desktop Weekly Grid */}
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
                {periodTimings.map((period, pIdx) => {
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

      {/* TAB 2: CALENDAR */}
      {activeTab === 'calendar' && (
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

          {/* Selected Day Agenda */}
          <Card
            title={selectedDayIso === todayIso ? "Today's agenda" : `Agenda · ${selectedDayIso}`}
            headerRight={
              !isReadOnly ? (
                <button
                  type="button"
                  onClick={() => {
                    setEventForm({
                      title: '',
                      event_date: selectedDayIso,
                      event_type: 'personal',
                      start_time: '',
                      location: '',
                    });
                    setEventDrawerOpen(true);
                  }}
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
                  <ListRow
                    key={ev.uid}
                    title={ev.title}
                    rightText={ev.start_time || ev.category}
                    rightVariant={
                      ev.category === 'exam'
                        ? 'risk'
                        : ev.category === 'assignment'
                        ? 'saffron'
                        : 'primary'
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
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
              {subjects.map((subj) => {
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
                          {subj.code}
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
              <input
                type="time"
                required
                value={slotForm.start_time}
                onChange={(e) => setSlotForm({ ...slotForm, start_time: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End time
              </label>
              <input
                type="time"
                required
                value={slotForm.end_time}
                onChange={(e) => setSlotForm({ ...slotForm, end_time: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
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

      {/* Period Timings Drawer */}
      <Drawer
        isOpen={timingsDrawerOpen}
        onClose={() => setTimingsDrawerOpen(false)}
        title="Period timings"
        subtitle="Bell schedule used across Timetable and Today"
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setTimingsDrawerOpen(false)}>
              Cancel
            </Button>
            <Button
              size="compact"
              disabled={savingTimings}
              onClick={async () => {
                setSavingTimings(true);
                try {
                  await onSaveTimings(timingsDraft);
                  setTimingsDrawerOpen(false);
                } catch (err: any) {
                  onNotify('error', 'Invalid period timings', err?.message);
                } finally {
                  setSavingTimings(false);
                }
              }}
            >
              {savingTimings ? 'Saving...' : 'Save schedule'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {timingsDraft.map((item, idx) => (
            <div
              key={idx}
              className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-2"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => {
                    const next = [...timingsDraft];
                    next[idx] = { ...item, label: e.target.value };
                    setTimingsDraft(next);
                  }}
                  className="flex-1 px-3 py-1.5 text-[13px] app-input"
                />
                <select
                  value={item.kind}
                  onChange={(e) => {
                    const next = [...timingsDraft];
                    next[idx] = { ...item, kind: e.target.value as 'class' | 'break' };
                    setTimingsDraft(next);
                  }}
                  className="px-2.5 py-1.5 text-[13px] app-input"
                >
                  <option value="class">Class</option>
                  <option value="break">Break</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="time"
                  value={item.start_time}
                  onChange={(e) => {
                    const next = [...timingsDraft];
                    next[idx] = { ...item, start_time: e.target.value };
                    setTimingsDraft(next);
                  }}
                  className="px-3 py-1.5 text-[13px] app-input"
                />
                <input
                  type="time"
                  value={item.end_time}
                  onChange={(e) => {
                    const next = [...timingsDraft];
                    next[idx] = { ...item, end_time: e.target.value };
                    setTimingsDraft(next);
                  }}
                  className="px-3 py-1.5 text-[13px] app-input"
                />
              </div>
            </div>
          ))}
        </div>
      </Drawer>

      {/* Subject Drawer */}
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
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject name
            </label>
            <input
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
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Course code
              </label>
              <input
                type="text"
                required
                value={subjectForm.code}
                onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
                placeholder="e.g. CS501"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Short name
              </label>
              <input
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
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Credits
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="20"
                value={subjectForm.credits}
                onChange={(e) => setSubjectForm({ ...subjectForm, credits: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Type
              </label>
              <select
                value={subjectForm.subject_type}
                onChange={(e) => setSubjectForm({ ...subjectForm, subject_type: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="theory">Theory</option>
                <option value="lab">Lab</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Faculty
            </label>
            <input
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

      {/* Calendar Event Drawer */}
      <Drawer
        isOpen={eventDrawerOpen}
        onClose={() => setEventDrawerOpen(false)}
        title="Add calendar event"
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setEventDrawerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="cal-event-form" size="compact">
              Save event
            </Button>
          </>
        }
      >
        <form
          id="cal-event-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!viewedSemester?.id || !eventForm.title.trim()) return;
            try {
              await api.calendar.createEvent({
                semester_id: viewedSemester.id,
                title: eventForm.title.trim(),
                event_type: eventForm.event_type,
                event_date: eventForm.event_date,
                start_time: eventForm.start_time || null,
                is_all_day: !eventForm.start_time,
                location: eventForm.location || null,
              });
              setEventDrawerOpen(false);
              await loadCalendar();
              await onRefreshData();
            } catch (err: any) {
              onNotify('error', 'Failed to create event', err?.message);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Title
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
                Date
              </label>
              <input
                type="date"
                required
                value={eventForm.event_date}
                onChange={(e) => setEventForm({ ...eventForm, event_date: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Category
              </label>
              <select
                value={eventForm.event_type}
                onChange={(e) =>
                  setEventForm({
                    ...eventForm,
                    event_type: e.target.value as 'personal' | 'holiday' | 'milestone',
                  })
                }
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="personal">Personal</option>
                <option value="holiday">Holiday</option>
                <option value="milestone">Milestone</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start time (optional)
              </label>
              <input
                type="time"
                value={eventForm.start_time}
                onChange={(e) => setEventForm({ ...eventForm, start_time: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Location
              </label>
              <input
                type="text"
                value={eventForm.location}
                onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
};
