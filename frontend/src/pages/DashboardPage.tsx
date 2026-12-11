import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import {
  AcademicRiskOverview,
  Assignment,
  AttendanceRecord,
  ClassSession,
  DashboardOverview,
  Note,
  PeriodTiming,
  SemesterMilestone,
  SemesterSchedule,
} from '../types';
import {
  Button,
  Card,
  Chip,
  DatePicker,
  EmptyNotice,
  HeroCard,
  ListRow,
  MeterBar,
  MilestoneItem,
  MilestoneList,
  NoticeCard,
  PeriodSlot,
  SkeletonBlock,
  SlotVariant,
} from '../components/ui';
import { getLocalIsoDate } from '../utils/date';

interface DashboardPageProps {
  data: DashboardOverview | null;
  riskOverview?: AcademicRiskOverview | null;
  loading: boolean;
  isReadOnly?: boolean;
  sessions?: ClassSession[];
  periodTimings?: PeriodTiming[];
  semesterSchedule?: SemesterSchedule;
  attendanceRecords?: AttendanceRecord[];
  milestones?: SemesterMilestone[];
  notes?: Note[];
  onNavigateTab: (section: 'today' | 'classes' | 'work' | 'progress' | 'setup', tab?: string) => void;
  onQuickAction: (actionType: 'assignment' | 'note' | 'attendance' | 'subject' | 'session' | 'exam') => void;
  onToggleAssignmentComplete: (assignment: Assignment) => void;
  onMarkSessionAttendance?: (subjectId: number, status: 'present' | 'absent', sessionName: string) => Promise<void>;
  onToggleMilestone?: (milestone: SemesterMilestone) => Promise<void>;
  onAddMilestone?: (title: string, targetDate?: string) => Promise<void>;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  data,
  riskOverview = null,
  loading,
  isReadOnly = false,
  sessions = [],
  periodTimings = [],
  semesterSchedule,
  attendanceRecords = [],
  milestones = [],
  notes = [],
  onNavigateTab,
  onQuickAction,
  onToggleAssignmentComplete,
  onMarkSessionAttendance,
  onToggleMilestone,
  onAddMilestone,
}) => {
  const [addingMilestone, setAddingMilestone] = useState(false);
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDate, setMilestoneDate] = useState('');
  const [savingMilestone, setSavingMilestone] = useState(false);

  const todayIso = getLocalIsoDate();
  const now = new Date();
  const todayDow = (now.getDay() + 6) % 7;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // Risk banner: ONLY render when an enabled/configured rule is actually breached
  const breachedAlert = useMemo(() => {
    if (!riskOverview || riskOverview.alerts.length === 0) return null;
    return (
      riskOverview.alerts.find((a) => a.severity === 'high') ||
      riskOverview.alerts.find((a) => a.severity === 'medium') ||
      null
    );
  }, [riskOverview]);

  // Derive today's sessions from the client's local weekday when full sessions are loaded
  // so timezone differences between browser and backend never show the wrong day's timetable.
  const todaySessions = useMemo(() => {
    const source =
      sessions.length > 0
        ? sessions.filter((s) => s.day_of_week === todayDow)
        : data?.today_sessions || [];
    return [...source].sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [sessions, todayDow, data?.today_sessions]);

  // Build Day Strip slots combining today's classes + configured breaks
  const dayStripSlots = useMemo(() => {
    const todayClasses = todaySessions;
    if (todayClasses.length === 0) return [];

    const firstStart = toMinutes(todayClasses[0].start_time);
    const lastEnd = toMinutes(todayClasses[todayClasses.length - 1].end_time);

    const todayPeriods = semesterSchedule?.effective_by_day?.[todayDow] ?? periodTimings;
    const breaks = todayPeriods
      .filter((t) => t.kind === 'break')
      .filter((b) => {
        const bs = toMinutes(b.start_time);
        return bs > firstStart && bs < lastEnd;
      });

    type StripEntry = {
      key: string;
      kind: 'class' | 'break';
      start: string;
      end: string;
      title: string;
      subtitle?: string;
      subjectId?: number;
      sessionName?: string;
    };

    const entries: StripEntry[] = [
      ...todayClasses.map((c) => ({
        key: `c-${c.id}`,
        kind: 'class' as const,
        start: c.start_time,
        end: c.end_time,
        title: c.subject_code || c.subject_name || 'Class',
        subtitle: c.room ? `Room ${c.room}` : c.session_type,
        subjectId: c.subject_id,
        sessionName: `${c.session_type} ${c.start_time}`,
      })),
      ...breaks.map((b, idx) => ({
        key: `b-${b.id ?? idx}`,
        kind: 'break' as const,
        start: b.start_time,
        end: b.end_time,
        title: b.label,
      })),
    ].sort((a, b) => a.start.localeCompare(b.start));

    const subjectSessionCounts = new Map<number, number>();
    for (const cls of todayClasses) {
      subjectSessionCounts.set(cls.subject_id, (subjectSessionCounts.get(cls.subject_id) ?? 0) + 1);
    }

    let foundNext = false;
    return entries.map((entry) => {
      if (entry.kind === 'break') {
        return { ...entry, variant: 'break' as SlotVariant, unmarked: false };
      }
      const sMin = toMinutes(entry.start);
      const eMin = toMinutes(entry.end);

      let variant: SlotVariant = 'upcoming';
      if (nowMinutes >= sMin && nowMinutes < eMin) {
        variant = 'now';
      } else if (nowMinutes >= eMin) {
        variant = 'done';
      } else if (!foundNext) {
        variant = 'next';
        foundNext = true;
      }

      const targetSessionName = (entry.sessionName || '').trim().toLowerCase();
      const singleSessionForSubject = (subjectSessionCounts.get(entry.subjectId ?? -1) ?? 0) === 1;
      const markedToday = attendanceRecords.some((r) => {
        if (r.subject_id !== entry.subjectId || r.date !== todayIso) return false;
        const recSessionName = (r.session_name || '').trim().toLowerCase();
        if (recSessionName === targetSessionName) return true;
        // Pre-fix legacy compatibility: a generic "Regular Class" (or blank) entry
        // only marks the slot when the subject has a single scheduled class today.
        return singleSessionForSubject && (recSessionName === '' || recSessionName === 'regular class');
      });

      return {
        ...entry,
        variant,
        unmarked: variant === 'done' && !markedToday,
      };
    });
  }, [todaySessions, periodTimings, semesterSchedule, todayDow, nowMinutes, attendanceRecords, todayIso]);

  // Next class day preview when today has no classes
  const nextClassDayPreview = useMemo(() => {
    if (todaySessions.length > 0 || sessions.length === 0) return null;
    const todayDow = (now.getDay() + 6) % 7;
    for (let offset = 1; offset <= 7; offset += 1) {
      const targetDow = (todayDow + offset) % 7;
      const daySessions = sessions
        .filter((s) => s.day_of_week === targetDow)
        .sort((a, b) => a.start_time.localeCompare(b.start_time));
      if (daySessions.length > 0) {
        return {
          dayName: offset === 1 ? 'Tomorrow' : WEEKDAY_NAMES[targetDow],
          sessions: daySessions,
        };
      }
    }
    return null;
  }, [todaySessions, sessions, now]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <SkeletonBlock className="h-44" />
          <SkeletonBlock className="h-44" />
          <SkeletonBlock className="h-44" />
        </div>
      </div>
    );
  }

  // Hero headline
  const todayClasses = todaySessions;
  const remainingToday = todayClasses.filter((c) => toMinutes(c.end_time) > nowMinutes);
  const currentOrNextToday = remainingToday[0] || null;

  let heroHeadline = 'No classes today';
  let heroSupporting = 'No classes today. Good day to catch up.';
  let heroRight = '';

  if (currentOrNextToday) {
    const isNow =
      nowMinutes >= toMinutes(currentOrNextToday.start_time) &&
      nowMinutes < toMinutes(currentOrNextToday.end_time);
    heroHeadline = `${isNow ? 'Now' : 'Next up'}: ${currentOrNextToday.subject_name}${
      currentOrNextToday.room ? `, ${currentOrNextToday.room}` : ''
    }`;
    heroSupporting = `${currentOrNextToday.subject_code || ''} · ${currentOrNextToday.session_type}`;
    heroRight = `${isNow ? 'Until' : 'Starts'} ${
      isNow ? currentOrNextToday.end_time : currentOrNextToday.start_time
    } - ${remainingToday.length} ${remainingToday.length === 1 ? 'class' : 'classes'} left today`;
  } else if (todayClasses.length > 0) {
    heroHeadline = 'All classes done for today';
    heroSupporting = `${todayClasses.length} ${todayClasses.length === 1 ? 'session' : 'sessions'} completed.`;
  } else if (data?.next_class) {
    heroHeadline = `Next up: ${data.next_class.subject_name}${
      data.next_class.room ? `, ${data.next_class.room}` : ''
    }`;
    heroSupporting = 'No classes today. Good day to catch up.';
    heroRight = `Starts ${data.next_class.start_time}`;
  }

  // Attendance buffer computation
  const targetPct = data?.warning_threshold ?? 75;
  const attPct = data?.overall_attendance_percentage;
  const totalPresent = (data?.subject_attendance || []).reduce((acc, s) => acc + s.attended, 0);
  const totalEligible = (data?.subject_attendance || []).reduce((acc, s) => acc + s.total_eligible, 0);
  const targetFrac = targetPct / 100;
  let bufferSentence = "No classes marked yet. Mark today's first class to start your buffer.";
  let meterStatus: 'good' | 'warn' | 'risk' = 'good';

  if (attPct !== null && attPct !== undefined && totalEligible > 0) {
    if (attPct < targetPct) {
      meterStatus = 'risk';
      const needed = Math.max(
        1,
        Math.ceil((targetFrac * totalEligible - totalPresent) / Math.max(0.01, 1 - targetFrac))
      );
      bufferSentence = `Attend the next ${needed} ${needed === 1 ? 'class' : 'classes'} to get back above ${targetPct}%.`;
    } else {
      const skippable = Math.max(0, Math.floor(totalPresent / targetFrac - totalEligible));
      meterStatus = skippable === 0 ? 'warn' : 'good';
      bufferSentence =
        skippable === 0
          ? `Right on ${targetPct}%. Attend the next class to build a buffer.`
          : `You can miss ${skippable} more ${skippable === 1 ? 'class' : 'classes'} and stay above ${targetPct}%.`;
    }
  }

  // Milestones
  const milestoneItems: MilestoneItem[] = milestones.map((m, idx) => {
    const firstIncomplete = milestones.findIndex((x) => !x.is_completed);
    const status: MilestoneItem['status'] = m.is_completed
      ? 'done'
      : idx === firstIncomplete
      ? 'current'
      : 'upcoming';
    return {
      id: m.id,
      title: m.title,
      dateLabel: m.target_date,
      status,
      onToggle: !isReadOnly && onToggleMilestone ? () => onToggleMilestone(m) : undefined,
    };
  });

  // Notice board (up to 3 pinned/recent notes)
  const topNotes = [...notes]
    .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
    .slice(0, 3);

  const handleCreateMilestoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!milestoneTitle.trim() || !onAddMilestone) return;
    setSavingMilestone(true);
    try {
      await onAddMilestone(milestoneTitle.trim(), milestoneDate || undefined);
      setMilestoneTitle('');
      setMilestoneDate('');
      setAddingMilestone(false);
    } finally {
      setSavingMilestone(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Conditional Academic Risk Banner — ONLY when a configured rule is breached */}
      {breachedAlert && (
        <div
          role="status"
          className={`rounded-[18px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
            breachedAlert.severity === 'high'
              ? 'bg-[var(--risk-bg)] text-[var(--risk)]'
              : 'bg-[var(--warn-bg)] text-[var(--warn)]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={2} />
            <p className="text-[14px] font-medium">
              {breachedAlert.title}. {breachedAlert.reason}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('progress', 'attendance')}
            className="text-[13px] font-semibold underline shrink-0 hover:opacity-80"
          >
            See details
          </button>
        </div>
      )}

      {/* Tier 1: Hero Card (Next class + Day strip) */}
      <HeroCard
        headline={heroHeadline}
        supporting={heroSupporting}
        rightContent={
          heroRight ? (
            <span className="text-[14px] font-medium text-[var(--ink-2)] tabular-nums">
              {heroRight}
            </span>
          ) : (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => onNavigateTab('classes', 'timetable')}
            >
              Open timetable
            </Button>
          )
        }
      >
        {dayStripSlots.length > 0 ? (
          <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
            {dayStripSlots.map((slot) => (
              <PeriodSlot
                key={slot.key}
                variant={slot.variant}
                timeLabel={`${slot.start} – ${slot.end}`}
                title={slot.title}
                subtitle={slot.subtitle}
                unmarked={slot.unmarked}
                onMarkPresent={
                  !isReadOnly && slot.subjectId && onMarkSessionAttendance
                    ? () => onMarkSessionAttendance(slot.subjectId!, 'present', slot.sessionName || 'Regular Class')
                    : undefined
                }
                onMarkAbsent={
                  !isReadOnly && slot.subjectId && onMarkSessionAttendance
                    ? () => onMarkSessionAttendance(slot.subjectId!, 'absent', slot.sessionName || 'Regular Class')
                    : undefined
                }
                onClick={
                  slot.kind === 'class'
                    ? () => onNavigateTab('classes', 'timetable')
                    : undefined
                }
              />
            ))}
          </div>
        ) : nextClassDayPreview ? (
          <div className="rounded-[14px] bg-[var(--surface-soft)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[14px] text-[var(--ink-2)]">
              <span className="font-semibold text-[var(--ink)]">{nextClassDayPreview.dayName}:</span>{' '}
              {nextClassDayPreview.sessions
                .slice(0, 3)
                .map((s) => `${s.subject_code || s.subject_name} (${s.start_time})`)
                .join(' · ')}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('classes', 'timetable')}
              className="text-[13px] font-semibold text-[var(--primary)] hover:underline"
            >
              View week
            </button>
          </div>
        ) : (
          <EmptyNotice
            message="No timetable slots yet."
            actionLabel={!isReadOnly ? 'Add class slot' : undefined}
            onAction={() => onQuickAction('session')}
          />
        )}
      </HeroCard>

      {/* Tier 2: 3 Equal Cards (Attendance Buffer | Due Soon | Semester Journey) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Attendance Buffer */}
        <Card
          title="Attendance buffer"
          headerRight={
            <button
              type="button"
              onClick={() => onNavigateTab('progress', 'attendance')}
              className="text-[13px] font-semibold text-[var(--primary)] hover:underline"
            >
              Register
            </button>
          }
        >
          {attPct !== null && attPct !== undefined && totalEligible > 0 ? (
            <div className="space-y-4">
              <div className="font-display text-[44px] font-bold leading-none tabular-nums text-[var(--ink)]">
                {attPct}%
              </div>
              <MeterBar
                value={attPct}
                target={targetPct}
                status={meterStatus}
                caption={bufferSentence}
              />
            </div>
          ) : (
            <EmptyNotice
              message={bufferSentence}
              actionLabel={!isReadOnly ? 'Mark attendance' : undefined}
              onAction={() => onQuickAction('attendance')}
            />
          )}
        </Card>

        {/* Card 2: Due Soon */}
        <Card
          title="Due soon"
          headerRight={
            <button
              type="button"
              onClick={() => onNavigateTab('work', 'assignments')}
              className="text-[13px] font-semibold text-[var(--primary)] hover:underline"
            >
              View all
            </button>
          }
          footer={
            (data?.pending_assignments_count || 0) > 3
              ? `${data?.pending_assignments_count} open assignments in total.`
              : undefined
          }
        >
          {!data?.upcoming_deadlines || data.upcoming_deadlines.length === 0 ? (
            <EmptyNotice
              message="Nothing due. Enjoy the quiet."
              actionLabel={!isReadOnly ? 'Add assignment' : undefined}
              onAction={() => onQuickAction('assignment')}
            />
          ) : (
            <div className="space-y-2">
              {data.upcoming_deadlines.slice(0, 3).map((item) => (
                <ListRow
                  key={item.id}
                  checked={item.status === 'completed'}
                  onToggle={!isReadOnly ? () => onToggleAssignmentComplete(item) : undefined}
                  title={item.title}
                  subjectLabel={item.subject_code}
                  subjectColor={item.subject_color}
                  rightText={item.is_overdue ? 'Overdue' : item.due_date.slice(5, 10)}
                  rightVariant={
                    item.is_overdue ? 'risk' : item.priority === 'urgent' || item.priority === 'high' ? 'saffron' : 'neutral'
                  }
                  onClick={() => onNavigateTab('work', 'assignments')}
                />
              ))}
            </div>
          )}
        </Card>

        {/* Card 3: Semester Journey */}
        <Card
          title="Semester journey"
          headerRight={
            !isReadOnly && onAddMilestone ? (
              <button
                type="button"
                onClick={() => setAddingMilestone((v) => !v)}
                className="text-[13px] font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            ) : null
          }
        >
          {addingMilestone && (
            <form onSubmit={handleCreateMilestoneSubmit} className="mb-3 space-y-2">
              <input
                type="text"
                required
                placeholder="Milestone (e.g. Internal 1)"
                value={milestoneTitle}
                onChange={(e) => setMilestoneTitle(e.target.value)}
                className="w-full px-3 py-2 text-[13px] app-input"
              />
              <div className="flex items-center gap-2">
                <DatePicker
                  value={milestoneDate}
                  onChange={setMilestoneDate}
                  ariaLabel="Milestone date"
                  className="flex-1"
                />
                <Button type="submit" size="compact" disabled={savingMilestone}>
                  Save
                </Button>
              </div>
            </form>
          )}

          {milestoneItems.length === 0 ? (
            <EmptyNotice
              message="Track key dates like Internal 1, Model exam, or End semester."
              actionLabel={!isReadOnly && onAddMilestone ? 'Add milestone' : undefined}
              onAction={() => setAddingMilestone(true)}
            />
          ) : (
            <MilestoneList items={milestoneItems} />
          )}
        </Card>
      </div>

      {/* Tier 3: Notice Board */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            Notice board
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('work', 'notes')}
            className="text-[13px] font-semibold text-[var(--primary)] hover:underline"
          >
            All notes
          </button>
        </div>

        {topNotes.length === 0 ? (
          <Card>
            <EmptyNotice
              message="Pin your first note."
              actionLabel={!isReadOnly ? 'Add note' : undefined}
              onAction={() => onQuickAction('note')}
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {topNotes.map((n, idx) => (
              <NoticeCard
                key={n.id}
                title={n.title}
                body={n.content.replace(/[#*_`>-]/g, '').trim()}
                source={n.subject_code || 'General'}
                color={n.color || (idx === 0 ? 'yellow' : idx === 1 ? 'blue' : 'green')}
                pinned={n.is_pinned}
                onClick={() => onNavigateTab('work', 'notes')}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
