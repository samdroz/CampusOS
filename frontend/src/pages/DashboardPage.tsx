import React, { useEffect, useState } from 'react';
import {
  Clock,
  CheckSquare,
  UserCheck,
  BookOpen,
  ChevronRight,
  Circle,
  Plus,
  CalendarCheck,
  CheckCircle2,
  Calendar,
  FileText,
  MapPin,
  User,
  ShieldAlert,
} from 'lucide-react';
import { DashboardOverview, Assignment, AcademicRiskOverview } from '../types';
import { AcademicLoader } from '../components/AcademicLoader';
import { formatGreeting } from '../utils/greeting';
import { selectPlayfulMessage } from '../utils/playfulMessages';

interface DashboardPageProps {
  data: DashboardOverview | null;
  riskOverview?: AcademicRiskOverview | null;
  loading: boolean;
  studentName?: string;
  isReadOnly?: boolean;
  playfulMessagesEnabled?: boolean;
  onNavigate: (page: string) => void;
  onQuickAction: (actionType: 'assignment' | 'note' | 'attendance' | 'subject') => void;
  onToggleAssignmentComplete: (assignment: Assignment) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  data,
  riskOverview = null,
  loading,
  studentName,
  isReadOnly = false,
  playfulMessagesEnabled = true,
  onNavigate,
  onQuickAction,
  onToggleAssignmentComplete,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const currentDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  if (loading && !data) {
    return (
      <div className="p-4 sm:p-8 max-w-7xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="dashboard" size="lg" message="Organizing workspace..." />
      </div>
    );
  }

  const attendancePct = data?.overall_attendance_percentage;
  const isAttendanceWarning = data?.attendance_is_warning;

  const rawName = (studentName || data?.student_name || '').trim();
  const greetingHeading = formatGreeting(rawName, now);
  const playfulMessage = playfulMessagesEnabled
    ? selectPlayfulMessage(
        {
          overallAttendancePct: attendancePct,
          attendanceIsWarning: isAttendanceWarning,
          upcomingExamsCount: data?.upcoming_exams_count ?? 0,
          pendingAssignmentsCount: data?.pending_assignments_count ?? 0,
          overdueAssignmentsCount: data?.overdue_assignments_count ?? 0,
          totalSubjectsCount: data?.total_subjects_count ?? 0,
          isArchivedSemester: isReadOnly,
        },
        now
      )
    : null;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4">
      {/* Primary Academic Context & Personalized Greeting Header */}
      <div className="app-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[28px] font-semibold text-txt-primary tracking-tight font-sans leading-tight">
            {greetingHeading}
          </h1>
          <p className="text-xs sm:text-[13px] text-txt-secondary mt-1 font-normal">
            {playfulMessage ? playfulMessage.text : 'Your local academic workspace'}
          </p>
          <p className="text-xs text-txt-muted mt-2 flex items-center flex-wrap gap-x-2 gap-y-1">
            <span>{currentDate}</span>
            <span className="text-txt-muted/60">·</span>
            <span className="inline-flex items-center space-x-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              <span className="text-txt-primary font-medium tabular-nums">{data?.pending_assignments_count || 0}</span>
              <span>pending {data?.pending_assignments_count === 1 ? 'task' : 'tasks'}</span>
            </span>
            <span className="text-txt-muted">·</span>
            <span>
              <span className="text-txt-primary font-medium tabular-nums">{data?.upcoming_exams_count || 0}</span>{' '}
              {data?.upcoming_exams_count === 1 ? 'exam' : 'exams'} scheduled
            </span>
            <span className="text-txt-muted">·</span>
            <span>
              <span className="text-txt-primary font-medium tabular-nums">{data?.total_subjects_count || 0}</span>{' '}
              enrolled {data?.total_subjects_count === 1 ? 'course' : 'courses'}
            </span>
          </p>
        </div>

        {/* Minimal Quick Actions */}
        <div className="flex items-center space-x-2 shrink-0 self-start sm:self-center">
          <button
            onClick={() => onQuickAction('assignment')}
            disabled={isReadOnly}
            title={isReadOnly ? 'Archived semester is read-only' : undefined}
            className="h-8 px-3 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors flex items-center space-x-1.5 shadow-none disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Assignment</span>
          </button>
          <button
            onClick={() => onQuickAction('attendance')}
            disabled={isReadOnly}
            title={isReadOnly ? 'Archived semester is read-only' : undefined}
            className="h-8 px-3 text-xs font-normal text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors flex items-center space-x-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Attendance</span>
          </button>
          <button
            onClick={() => onQuickAction('note')}
            disabled={isReadOnly}
            title={isReadOnly ? 'Archived semester is read-only' : undefined}
            className="h-8 px-3 text-xs font-normal text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors flex items-center space-x-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Note</span>
          </button>
        </div>
      </div>

      {/* Asymmetric Overview: Priority Risks + Next Class (Left) | Semester Progress & Metrics (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-4">
          {/* Next Class Hero Card or Compact Clear Schedule */}
          {data?.next_class ? (
            <div
              className="app-panel rounded-xl p-4 sm:p-5 border-l-4 transition-colors"
              style={{ borderLeftColor: data.next_class.subject_color || 'var(--accent-primary)' }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                    <span className="inline-flex items-center space-x-1.5 text-xs font-medium text-accent">
                      <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                      <span>{data.next_class.is_today ? "Today's Next Class" : 'Upcoming Class'}</span>
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-elevated text-txt-secondary border border-border-subtle">
                      {data.next_class.session_type}
                    </span>
                    <span className="font-mono text-[10px] text-txt-muted">
                      {data.next_class.subject_code}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-medium text-txt-primary">
                    {data.next_class.subject_name}
                  </h3>

                  <div className="text-xs text-txt-secondary flex items-center flex-wrap gap-x-3 gap-y-1">
                    <span className="font-mono tabular-nums font-medium text-txt-primary flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-txt-muted inline-block" />
                      <span>
                        {data.next_class.start_time} – {data.next_class.end_time}
                      </span>
                    </span>
                    {data.next_class.room && (
                      <span className="flex items-center space-x-1">
                        <MapPin className="w-3.5 h-3.5 text-txt-muted inline-block" />
                        <span>Room {data.next_class.room}</span>
                      </span>
                    )}
                    {data.next_class.instructor && (
                      <span className="flex items-center space-x-1">
                        <User className="w-3.5 h-3.5 text-txt-muted inline-block" />
                        <span>{data.next_class.instructor}</span>
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => onNavigate('timetable')}
                  className="h-8 px-3 text-xs font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors self-start sm:self-auto shrink-0 flex items-center space-x-1.5"
                >
                  <span>View Timetable</span>
                  <ChevronRight className="w-3.5 h-3.5 text-txt-muted" />
                </button>
              </div>
            </div>
          ) : (
            <div className="app-panel rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-muted shrink-0">
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-txt-primary">Schedule is clear today</p>
                  <p className="text-[11px] text-txt-muted">
                    All academic sessions for today are completed, or no classes are timetabled.
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('timetable')}
                className="h-8 px-3 text-xs font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors shrink-0 self-start sm:self-auto flex items-center space-x-1.5"
              >
                <span>Timetable</span>
                <ChevronRight className="w-3.5 h-3.5 text-txt-muted" />
              </button>
            </div>
          )}

          {/* Deterministic Academic Health & Risk Overview */}
          <div className="app-panel rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-subtle">
              <div className="flex items-center space-x-2">
                <ShieldAlert
                  className={`w-4 h-4 ${
                    riskOverview?.overall_health === 'at_risk'
                      ? 'text-semantic-danger'
                      : riskOverview?.overall_health === 'attention_needed'
                      ? 'text-semantic-warning'
                      : riskOverview?.overall_health === 'healthy'
                      ? 'text-semantic-success'
                      : 'text-txt-muted'
                  }`}
                />
                <h3 className="text-sm font-medium text-txt-primary">Academic Health &amp; Risk Alerts</h3>
              </div>
              <div className="flex items-center space-x-2">
                <span
                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                    riskOverview?.overall_health === 'at_risk'
                      ? 'bg-semantic-danger-subtle text-semantic-danger border-semantic-danger/30'
                      : riskOverview?.overall_health === 'attention_needed'
                      ? 'bg-semantic-warning-subtle text-semantic-warning border-semantic-warning/30'
                      : 'bg-surface-elevated text-txt-secondary border-border-subtle'
                  }`}
                >
                  {(riskOverview?.overall_health || 'insufficient_data').replace('_', ' ')}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-xs text-accent-text hover:underline font-medium"
                >
                  Analytics →
                </button>
              </div>
            </div>

            {!riskOverview || riskOverview.alerts.length === 0 ? (
              <div className="text-xs text-txt-secondary py-1">
                {!riskOverview || riskOverview.overall_health === 'insufficient_data'
                  ? 'Add courses, attendance, or assessment records to monitor academic health.'
                  : 'No academic risks detected under your currently configured thresholds.'}
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {riskOverview.alerts.slice(0, 4).map((alert) => {
                  const badgeCls =
                    alert.severity === 'high'
                      ? 'bg-semantic-danger-subtle text-semantic-danger border-semantic-danger/30'
                      : alert.severity === 'medium'
                      ? 'bg-semantic-warning-subtle text-semantic-warning border-semantic-warning/30'
                      : 'bg-surface-elevated text-txt-secondary border-border-subtle';
                  return (
                    <div
                      key={alert.uid}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${badgeCls}`}>
                            {alert.severity}
                          </span>
                          <span className="text-xs font-medium text-txt-primary truncate">{alert.title}</span>
                          {alert.supporting_metric && (
                            <span className="text-[11px] font-mono tabular-nums text-txt-secondary">
                              {alert.supporting_metric}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-txt-secondary leading-relaxed">{alert.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(alert.deep_link_tab)}
                        className="text-xs text-accent-text hover:underline shrink-0 font-medium pt-0.5"
                      >
                        Review →
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {riskOverview && riskOverview.insufficient_data_notes.length > 0 && (
              <div className="pt-1 text-[11px] text-txt-muted space-y-0.5 border-t border-border-subtle">
                {riskOverview.insufficient_data_notes.slice(0, 2).map((note, idx) => (
                  <p key={idx}>• {note}</p>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (5 cols): Semester Progress & Compliance Visualisation */}
        <div className="lg:col-span-5 app-panel rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <h3 className="text-sm font-medium text-txt-primary">Semester Progress</h3>
            <button
              type="button"
              onClick={() => onNavigate('performance')}
              className="text-xs text-accent-text hover:underline font-medium"
            >
              Performance →
            </button>
          </div>

          {/* Attendance Visualisation */}
          <div
            onClick={() => onNavigate('attendance')}
            className="p-3.5 rounded-lg bg-surface-elevated/60 border border-border-subtle cursor-pointer hover:border-border-default transition-colors space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-txt-secondary flex items-center space-x-1.5">
                <UserCheck className="w-3.5 h-3.5 text-txt-muted" />
                <span>Attendance Compliance</span>
              </span>
              <span className="text-lg font-semibold font-mono tabular-nums text-txt-primary">
                {attendancePct !== null && attendancePct !== undefined ? `${attendancePct}%` : 'N/A'}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-surface border border-border-subtle overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isAttendanceWarning ? 'bg-semantic-danger' : 'bg-accent'
                }`}
                style={{ width: `${Math.min(100, attendancePct ?? 0)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-txt-muted">
              <span>Target: {data?.warning_threshold ?? 75}%</span>
              <span className={isAttendanceWarning ? 'text-semantic-danger font-medium' : 'text-txt-secondary'}>
                {attendancePct === null || attendancePct === undefined
                  ? 'No classes recorded yet'
                  : isAttendanceWarning
                  ? 'Below target threshold'
                  : 'Meeting target'}
              </span>
            </div>
          </div>

          {/* Compact Actionable Counters (Varied Hierarchy) */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="p-3 rounded-lg bg-surface border border-border-subtle hover:border-border-default text-left transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] text-txt-muted">
                <span>Tasks</span>
                <CheckSquare className="w-3.5 h-3.5" />
              </div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-txt-primary">
                {data?.pending_assignments_count || 0}
              </div>
              <div className="text-[10px] text-txt-muted truncate mt-0.5">
                {(data?.overdue_assignments_count || 0) > 0 ? (
                  <span className="text-semantic-danger font-medium">{data?.overdue_assignments_count} overdue</span>
                ) : (
                  `${data?.completed_assignments_count || 0} done`
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="p-3 rounded-lg bg-surface border border-border-subtle hover:border-border-default text-left transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] text-txt-muted">
                <span>Exams</span>
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-txt-primary">
                {data?.upcoming_exams_count || 0}
              </div>
              <div className="text-[10px] text-txt-muted truncate mt-0.5">
                {data?.upcoming_exams && data.upcoming_exams.length > 0
                  ? `Next in ${data.upcoming_exams[0].days_remaining}d`
                  : 'None scheduled'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="p-3 rounded-lg bg-surface border border-border-subtle hover:border-border-default text-left transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] text-txt-muted">
                <span>Courses</span>
                <BookOpen className="w-3.5 h-3.5" />
              </div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-txt-primary">
                {data?.total_subjects_count || 0}
              </div>
              <div className="text-[10px] text-txt-muted truncate mt-0.5">Enrolled</div>
            </button>
          </div>
        </div>
      </div>

      {/* Balanced 3-Column Grid: Deadlines, Exam Countdown & Today's Sessions */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
        {/* Column 1: Upcoming Deadlines */}
        <div className="app-panel rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <h3 className="text-sm font-medium text-txt-primary">Upcoming Deadlines</h3>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-xs text-accent-text hover:underline font-medium flex items-center space-x-1"
            >
              <span>View all ({data?.pending_assignments_count || 0})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.upcoming_deadlines || data.upcoming_deadlines.length === 0 ? (
            <div className="py-4 px-3 flex flex-col items-center justify-center text-center">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-secondary mb-2">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-txt-primary">No pending assignments</p>
              <p className="text-[11px] text-txt-secondary mt-0.5">
                Coursework deliverables are up to date.
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => onQuickAction('assignment')}
                  className="mt-2.5 h-7 px-2.5 text-[11px] font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-md transition-colors inline-flex items-center space-x-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Assignment</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {data.upcoming_deadlines.map((item) => {
                let priorityClass = 'text-txt-muted';
                if (item.priority === 'urgent') priorityClass = 'text-semantic-danger font-medium';
                else if (item.priority === 'high') priorityClass = 'text-semantic-warning font-medium';

                return (
                  <div
                    key={item.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between hover:bg-surface-elevated/40 px-2 rounded-lg transition-colors group"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => !isReadOnly && onToggleAssignmentComplete(item)}
                        disabled={isReadOnly}
                        className="text-txt-muted hover:text-accent transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isReadOnly ? 'Archived semester is read-only' : 'Mark completed'}
                      >
                        <Circle className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-xs font-normal text-txt-primary truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-txt-secondary flex items-center space-x-1.5 mt-0.5">
                          <span className="font-mono text-[10px] text-txt-primary">
                            {item.subject_code}
                          </span>
                          <span>·</span>
                          <span className={item.is_overdue ? 'text-semantic-danger font-medium' : ''}>
                            Due {item.due_date.slice(0, 10)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0 ml-3">
                      {item.is_overdue && (
                        <span className="text-[10px] font-medium text-semantic-danger px-1.5 py-0.5 rounded bg-semantic-danger-subtle">
                          Overdue
                        </span>
                      )}
                      <span className={`text-[10px] font-mono capitalize ${priorityClass}`}>
                        {item.priority}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Column 2: Exam Countdown */}
        <div className="app-panel rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <h3 className="text-sm font-medium text-txt-primary">Exam Countdown</h3>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-xs text-accent-text hover:underline font-medium flex items-center space-x-1"
            >
              <span>All Exams</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.upcoming_exams || data.upcoming_exams.length === 0 ? (
            <div className="py-4 px-3 flex flex-col items-center justify-center text-center">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-secondary mb-2">
                <Clock className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-txt-primary">No upcoming examinations</p>
              <p className="text-[11px] text-txt-secondary mt-0.5">
                Scheduled dates will appear here once added.
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="mt-2.5 h-7 px-2.5 text-[11px] font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-md transition-colors inline-flex items-center space-x-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Schedule Exam</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {data.upcoming_exams.map((e) => (
                <div
                  key={e.id}
                  className="p-2.5 rounded-lg border border-border-subtle bg-surface text-xs space-y-1 hover:border-border-default transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-txt-primary truncate">{e.title}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] font-medium shrink-0 ${
                        e.days_remaining <= 1
                          ? 'text-semantic-danger'
                          : e.is_imminent
                          ? 'text-semantic-warning'
                          : 'text-accent-text'
                      }`}
                    >
                      {e.days_remaining === 0
                        ? 'Today'
                        : e.days_remaining === 1
                        ? 'Tomorrow'
                        : `${e.days_remaining}d`}
                    </span>
                  </div>
                  <p className="text-txt-secondary text-[11px]">
                    {e.subject_code} · {e.exam_date} at {e.start_time}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 3: Today's Sessions */}
        <div className="app-panel rounded-xl p-4 sm:p-5 space-y-3 md:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <h3 className="text-sm font-medium text-txt-primary">Today&apos;s Sessions</h3>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs text-accent-text hover:underline font-medium flex items-center space-x-1"
            >
              <span>Timetable</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.today_sessions || data.today_sessions.length === 0 ? (
            <div className="py-4 px-3 flex flex-col items-center justify-center text-center">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-secondary mb-2">
                <Calendar className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-txt-primary">No sessions today</p>
              <p className="text-[11px] text-txt-secondary mt-0.5">
                No classes are scheduled on your timetable today.
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => onNavigate('timetable')}
                  className="mt-2.5 h-7 px-2.5 text-[11px] font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-md transition-colors inline-flex items-center space-x-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Open Timetable</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {data.today_sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-2.5 rounded-lg border border-border-subtle bg-surface text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-txt-primary truncate">{s.subject_name}</span>
                    <span className="font-mono tabular-nums text-[11px] text-txt-secondary shrink-0">
                      {s.start_time} – {s.end_time}
                    </span>
                  </div>
                  <p className="text-txt-secondary text-[11px]">
                    {s.subject_code} {s.room ? `· Room ${s.room}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Secondary Overview: Attendance by Course & Recent Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Course Attendance Overview */}
        <div className="app-panel rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <h3 className="text-sm font-medium text-txt-primary">Attendance by Course</h3>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs text-accent-text hover:underline font-medium flex items-center space-x-1"
            >
              <span>Details</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.subject_attendance || data.subject_attendance.length === 0 ? (
            <div className="py-4 px-3 flex flex-col items-center justify-center text-center">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-secondary mb-2">
                <UserCheck className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-txt-primary">No attendance logged</p>
              <p className="text-[11px] text-txt-secondary mt-0.5">
                Course attendance rates appear after logging sessions.
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => onQuickAction('attendance')}
                  className="mt-2.5 h-7 px-2.5 text-[11px] font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-md transition-colors inline-flex items-center space-x-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Log Attendance</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.subject_attendance.map((s) => (
                <div key={s.subject_id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-txt-secondary truncate">
                      {s.subject_name} ({s.subject_code})
                    </span>
                    <span
                      className={`font-mono tabular-nums font-medium shrink-0 ${
                        s.is_warning ? 'text-semantic-danger' : 'text-txt-primary'
                      }`}
                    >
                      {s.percentage !== null ? `${s.percentage}%` : 'N/A'}
                    </span>
                  </div>
                  <div className="w-full bg-surface-elevated rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${s.is_warning ? 'bg-semantic-danger' : 'bg-accent'}`}
                      style={{ width: `${s.percentage || 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Notes */}
        <div className="app-panel rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <h3 className="text-sm font-medium text-txt-primary">Recent Notes</h3>
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="text-xs text-accent-text hover:underline font-medium flex items-center space-x-1"
            >
              <span>All Notes</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data?.recent_notes || data.recent_notes.length === 0 ? (
            <div className="py-4 px-3 flex flex-col items-center justify-center text-center">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-secondary mb-2">
                <FileText className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-txt-primary">No notes written yet</p>
              <p className="text-[11px] text-txt-secondary mt-0.5">
                Capture lecture summaries and study references in Notes.
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => onQuickAction('note')}
                  className="mt-2.5 h-7 px-2.5 text-[11px] font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-md transition-colors inline-flex items-center space-x-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Create Note</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {data.recent_notes.map((n) => (
                <div
                  key={n.id}
                  onClick={() => onNavigate('notes')}
                  className="p-2.5 rounded-lg border border-border-subtle bg-surface text-xs hover:border-border-default cursor-pointer transition-colors"
                >
                  <p className="font-medium text-txt-primary truncate">{n.title}</p>
                  <p className="text-[11px] text-txt-secondary mt-0.5">
                    {n.subject_code || 'General'} {n.tags ? `· ${n.tags}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
