import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Plus,
  Bell,
  CheckSquare,
  Clock,
  UserCheck,
  FileText,
  Calendar,
  ChevronDown,
  Lock,
  Check,
} from 'lucide-react';
import { Assignment, Exam, Semester, SubjectAttendanceStats } from '../types';

export type QuickAddKind = 'assignment' | 'attendance' | 'note' | 'exam' | 'session' | 'subject';

interface HeaderProps {
  eyebrow: string;
  pageTitle: string;
  onOpenCommandPalette: () => void;
  onQuickAction: (actionType: QuickAddKind) => void;
  overdueAssignments?: Assignment[];
  upcomingExams?: Exam[];
  attendanceWarnings?: SubjectAttendanceStats[];
  semesters?: Semester[];
  viewedSemester?: Semester | null;
  onSelectSemester?: (semesterId: number) => void;
  onManageSemesters?: () => void;
  isReadOnly?: boolean;
  onNavigateTab?: (section: 'work' | 'progress', tab: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  eyebrow,
  pageTitle,
  onOpenCommandPalette,
  onQuickAction,
  overdueAssignments = [],
  upcomingExams = [],
  attendanceWarnings = [],
  semesters = [],
  viewedSemester = null,
  onSelectSemester,
  onManageSemesters,
  isReadOnly = false,
  onNavigateTab,
}) => {
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isSemesterOpen, setIsSemesterOpen] = useState(false);

  const quickRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const semRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) {
        setIsQuickOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
      if (semRef.current && !semRef.current.contains(e.target as Node)) {
        setIsSemesterOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsQuickOpen(false);
        setIsNotifOpen(false);
        setIsSemesterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const totalNotifications =
    overdueAssignments.length +
    upcomingExams.filter((e) => e.is_imminent).length +
    attendanceWarnings.length;

  const quickActions: Array<{
    id: QuickAddKind;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: 'assignment', label: 'Assignment', icon: CheckSquare },
    { id: 'attendance', label: 'Attendance', icon: UserCheck },
    { id: 'note', label: 'Note', icon: FileText },
    { id: 'exam', label: 'Exam', icon: Clock },
    { id: 'session', label: 'Class slot', icon: Calendar },
  ];

  return (
    <header className="pt-6 sm:pt-9 px-5 sm:px-10 max-w-[1208px] w-full flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      {/* Left: Date/Breadcrumb + h1 + Semester Chip */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
          <span className="text-[13px] font-medium text-[var(--muted)]">{eyebrow}</span>
          {viewedSemester && (
            <div className="relative" ref={semRef}>
              <button
                type="button"
                onClick={() => setIsSemesterOpen((v) => !v)}
                aria-expanded={isSemesterOpen}
                aria-label="Switch semester"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${
                    viewedSemester.status === 'archived'
                      ? 'bg-[var(--muted)]'
                      : viewedSemester.is_current
                      ? 'bg-[var(--good)]'
                      : 'bg-[var(--primary)]'
                  }`}
                />
                <span>{viewedSemester.name}</span>
                {viewedSemester.status === 'archived' && <Lock className="w-3 h-3 text-[var(--muted)]" />}
                <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)]" />
              </button>

              {isSemesterOpen && (
                <div
                  role="menu"
                  aria-label="Semester switcher"
                  style={{ boxShadow: 'var(--shadow-pop)' }}
                  className="absolute left-0 mt-2 w-64 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-2 z-50 animate-fadeIn"
                >
                  <div className="px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    Semesters
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {semesters.map((sem) => {
                      const selected = sem.id === viewedSemester.id;
                      return (
                        <button
                          key={sem.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsSemesterOpen(false);
                            onSelectSemester?.(sem.id);
                          }}
                          className={`w-full min-h-[40px] px-3 py-1.5 rounded-[12px] text-left text-[13px] flex items-center justify-between gap-2 transition-colors ${
                            selected
                              ? 'bg-[var(--primary-bg)] text-[var(--primary)] font-semibold'
                              : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
                          }`}
                        >
                          <span className="truncate">{sem.name}</span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {sem.is_current && (
                              <span className="text-[12px] text-[var(--good)] font-medium">Active</span>
                            )}
                            {sem.status === 'archived' && (
                              <span className="text-[12px] text-[var(--muted)]">Archived</span>
                            )}
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {onManageSemesters && (
                    <div className="mt-1.5 pt-1.5 border-t border-[var(--border)]">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSemesterOpen(false);
                          onManageSemesters();
                        }}
                        className="w-full min-h-[38px] px-3 rounded-[12px] text-left text-[13px] font-semibold text-[var(--primary)] hover:bg-[var(--surface-hover)] transition-colors"
                      >
                        Manage semesters
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <h1 className="font-display text-[32px] sm:text-[40px] font-bold leading-[1.1] tracking-tight text-[var(--ink)]">
          {pageTitle}
        </h1>
      </div>

      {/* Right: Search, Bell, + Add */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Search CampusOS (Ctrl+K)"
          className="min-h-[44px] px-4 rounded-full bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[14px] text-[var(--ink-2)] inline-flex items-center gap-2 transition-colors"
        >
          <Search className="w-4 h-4 text-[var(--muted)]" strokeWidth={1.8} />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden md:inline text-[12px] font-mono text-[var(--muted)] bg-[var(--surface-soft)] px-2 py-0.5 rounded-full">
            Ctrl+K
          </kbd>
        </button>

        {/* Notifications Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setIsNotifOpen((v) => !v)}
            aria-label="Notifications"
            aria-expanded={isNotifOpen}
            className="relative w-11 h-11 rounded-full bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--ink-2)] transition-colors"
          >
            <Bell className="w-5 h-5" strokeWidth={1.8} />
            {totalNotifications > 0 && (
              <span
                aria-label={`${totalNotifications} unread alerts`}
                className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[var(--saffron)]"
              />
            )}
          </button>

          {isNotifOpen && (
            <div
              role="dialog"
              aria-label="Notifications"
              style={{ boxShadow: 'var(--shadow-pop)' }}
              className="absolute right-0 mt-2 w-80 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-4 z-50 animate-fadeIn space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                  Alerts
                </span>
                <span className="text-[12px] text-[var(--muted)] tabular-nums">
                  {totalNotifications} active
                </span>
              </div>

              {totalNotifications === 0 ? (
                <p className="text-[14px] text-[var(--ink-2)] py-2">All clear right now.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {overdueAssignments.slice(0, 3).map((a) => (
                    <button
                      key={`a-${a.id}`}
                      type="button"
                      onClick={() => {
                        setIsNotifOpen(false);
                        onNavigateTab?.('work', 'assignments');
                      }}
                      className="w-full text-left p-2.5 rounded-[12px] bg-[var(--risk-bg)] text-[var(--risk)] text-[13px] font-medium hover:opacity-90"
                    >
                      Overdue: {a.title}
                    </button>
                  ))}
                  {upcomingExams
                    .filter((e) => e.is_imminent)
                    .slice(0, 3)
                    .map((e) => (
                      <button
                        key={`e-${e.id}`}
                        type="button"
                        onClick={() => {
                          setIsNotifOpen(false);
                          onNavigateTab?.('work', 'exams');
                        }}
                        className="w-full text-left p-2.5 rounded-[12px] bg-[var(--saffron-bg)] text-[var(--saffron-ink)] text-[13px] font-medium hover:opacity-90"
                      >
                        Exam soon: {e.title} ({e.days_remaining === 0 ? 'Today' : `${e.days_remaining}d`})
                      </button>
                    ))}
                  {attendanceWarnings.slice(0, 3).map((w) => (
                    <button
                      key={`w-${w.subject_id}`}
                      type="button"
                      onClick={() => {
                        setIsNotifOpen(false);
                        onNavigateTab?.('progress', 'attendance');
                      }}
                      className="w-full text-left p-2.5 rounded-[12px] bg-[var(--warn-bg)] text-[var(--warn)] text-[13px] font-medium hover:opacity-90"
                    >
                      Attendance below target in {w.subject_code || w.subject_name} ({w.percentage}%)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quick Add (+ Add) */}
        <div className="relative" ref={quickRef}>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => setIsQuickOpen((v) => !v)}
            aria-expanded={isQuickOpen}
            title={isReadOnly ? 'Archived semester is read-only' : 'Quick Add (N)'}
            className="min-h-[44px] px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--primary-ink)] text-[14px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" strokeWidth={2.2} />
            <span>Add</span>
          </button>

          {isQuickOpen && (
            <div
              role="menu"
              aria-label="Quick add"
              style={{ boxShadow: 'var(--shadow-pop)' }}
              className="absolute right-0 mt-2 w-52 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-1.5 z-50 animate-fadeIn"
            >
              {quickActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsQuickOpen(false);
                      onQuickAction(act.id);
                    }}
                    className="w-full min-h-[42px] px-3 rounded-[12px] flex items-center gap-2.5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors"
                  >
                    <Icon className="w-4 h-4 text-[var(--ink-2)]" strokeWidth={1.8} />
                    <span>{act.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
