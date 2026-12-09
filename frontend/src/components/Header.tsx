import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  CheckSquare,
  Clock,
  UserCheck,
  FileText,
  Calendar,
  BookOpen,
  ChevronDown,
  Lock,
  Layers,
  Check,
  LayoutDashboard,
  CalendarDays,
  Scale,
  Award,
  ClipboardList,
  TrendingUp,
  Settings,
} from 'lucide-react';
import { Assignment, Exam, Semester, SubjectAttendanceStats } from '../types';

const PAGE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  calendar: CalendarDays,
  subjects: BookOpen,
  timetable: Calendar,
  assignments: CheckSquare,
  exams: Clock,
  'internal-marks': ClipboardList,
  performance: Award,
  analytics: TrendingUp,
  attendance: UserCheck,
  notes: FileText,
  semesters: Layers,
  regulations: Scale,
  settings: Settings,
};

interface HeaderProps {
  pageTitle: string;
  currentTheme: 'dark' | 'light';
  onToggleTheme: (theme: 'dark' | 'light') => void;
  onOpenCommandPalette: () => void;
  onOpenMobileMenu: () => void;
  onQuickAction: (actionType: 'assignment' | 'note' | 'attendance' | 'subject' | 'session' | 'exam') => void;
  overdueAssignments?: Assignment[];
  upcomingExams?: Exam[];
  attendanceWarnings?: SubjectAttendanceStats[];
  semesters?: Semester[];
  viewedSemester?: Semester | null;
  onSelectSemester?: (semesterId: number) => void;
  onManageSemesters?: () => void;
  isReadOnly?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  pageTitle,
  currentTheme,
  onToggleTheme,
  onOpenCommandPalette,
  onOpenMobileMenu,
  onQuickAction,
  overdueAssignments = [],
  upcomingExams = [],
  attendanceWarnings = [],
  semesters = [],
  viewedSemester = null,
  onSelectSemester,
  onManageSemesters,
  isReadOnly = false,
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
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const totalNotifications =
    overdueAssignments.length +
    upcomingExams.filter((e) => e.is_imminent).length +
    attendanceWarnings.length;

  return (
    <header className="sticky top-0 z-20 h-14 bg-surface border-b border-border-subtle px-4 sm:px-6 flex items-center justify-between gap-2">
      {/* Left: Mobile Menu Toggle, Title & Global Semester Selector */}
      <div className="flex items-center space-x-2.5 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated transition-colors shrink-0"
          aria-label="Open mobile menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div
          className="w-7 h-7 rounded-lg bg-accent-subtle border border-accent/20 flex items-center justify-center shrink-0 text-accent"
          title={`CampusOS ${pageTitle}`}
          aria-hidden="true"
        >
          {(() => {
            const Icon = PAGE_ICONS[pageTitle.toLowerCase()] || LayoutDashboard;
            return <Icon className="w-3.5 h-3.5" />;
          })()}
        </div>

        <h1 className="text-sm font-medium tracking-tight text-txt-primary capitalize truncate">
          {pageTitle}
        </h1>

        {/* Global Semester Selector */}
        {(semesters.length > 0 || onManageSemesters) && (
          <div className="relative ml-2" ref={semRef}>
            <button
              type="button"
              onClick={() => setIsSemesterOpen((v) => !v)}
              aria-label="Select semester"
              aria-expanded={isSemesterOpen}
              className="h-8 px-2.5 inline-flex items-center space-x-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary transition-colors max-w-[200px]"
            >
              {viewedSemester?.status === 'archived' ? (
                <Lock className="w-3 h-3 text-txt-muted shrink-0" />
              ) : (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    viewedSemester?.is_current ? 'bg-semantic-success' : 'bg-accent'
                  }`}
                />
              )}
              <span className="truncate font-medium">
                {viewedSemester ? viewedSemester.name : 'No Semester'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-txt-muted shrink-0" />
            </button>

            {isSemesterOpen && (
              <div
                role="menu"
                aria-label="Semesters menu"
                className="absolute left-0 mt-1.5 w-64 rounded-xl bg-surface border border-border-default shadow-lg p-1.5 animate-fadeIn z-50"
              >
                <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-txt-muted">
                  Browsing Semester
                </div>
                <div className="max-h-60 overflow-y-auto space-y-0.5">
                  {semesters.length === 0 ? (
                    <div className="px-2.5 py-3 text-xs text-txt-muted text-center">
                      No semesters created yet.
                    </div>
                  ) : (
                    semesters.map((sem) => {
                      const isSelected = viewedSemester?.id === sem.id;
                      return (
                        <button
                          key={sem.id}
                          type="button"
                          onClick={() => {
                            setIsSemesterOpen(false);
                            onSelectSemester?.(sem.id);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                            isSelected
                              ? 'bg-surface-elevated text-txt-primary font-medium'
                              : 'text-txt-secondary hover:bg-surface-elevated/60 hover:text-txt-primary'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center space-x-1.5">
                              {sem.status === 'archived' && (
                                <Lock className="w-3 h-3 text-txt-muted shrink-0" />
                              )}
                              <span className="truncate">{sem.name}</span>
                            </div>
                            <span className="text-[10px] text-txt-muted block truncate">
                              {sem.academic_year || (sem.semester_number ? `Term ${sem.semester_number}` : 'Academic Term')}
                            </span>
                          </div>
                          <div className="flex items-center space-x-1.5 shrink-0">
                            {sem.is_current && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-semantic-success-subtle text-semantic-success font-medium">
                                Active
                              </span>
                            )}
                            {sem.status === 'archived' && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                                Archived
                              </span>
                            )}
                            {sem.status === 'planned' && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-subtle text-accent-text">
                                Planned
                              </span>
                            )}
                            {isSelected && <Check className="w-3.5 h-3.5 text-accent" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {onManageSemesters && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsSemesterOpen(false);
                      onManageSemesters();
                    }}
                    className="w-full flex items-center space-x-2 px-2.5 py-1.5 mt-1 pt-1.5 border-t border-border-subtle text-xs text-accent-text hover:bg-surface-elevated rounded-lg transition-colors text-left"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Manage Semesters</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Center: Command Palette Trigger */}
      <div className="hidden md:flex flex-1 max-w-xs mx-2">
        <button
          onClick={onOpenCommandPalette}
          className="w-full h-8 flex items-center justify-between px-2.5 text-xs text-txt-muted bg-surface-elevated hover:text-txt-secondary hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors group"
        >
          <div className="flex items-center space-x-2">
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </div>
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-txt-muted bg-surface border border-border-subtle rounded leading-none">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right Controls */}
      <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
        {/* Mobile Search Icon Button */}
        <button
          onClick={onOpenCommandPalette}
          className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated transition-colors"
          title="Search"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Theme Quick Toggle */}
        <button
          onClick={() => onToggleTheme(currentTheme === 'dark' ? 'light' : 'dark')}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-txt-muted hover:text-txt-primary hover:bg-surface-elevated border border-transparent hover:border-border-subtle transition-colors"
          title={`Switch to ${currentTheme === 'dark' ? 'light' : 'dark'} mode`}
          aria-label="Toggle theme"
        >
          {currentTheme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>

        {/* Notifications Popover */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setIsNotifOpen((v) => !v)}
            className="relative w-8 h-8 flex items-center justify-center rounded-lg text-txt-muted hover:text-txt-primary hover:bg-surface-elevated border border-transparent hover:border-border-subtle transition-colors"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {totalNotifications > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-semantic-danger" />
            )}
          </button>

          {isNotifOpen && (
            <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-xl bg-surface border border-border-default shadow-lg p-3 animate-fadeIn z-50">
              <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                <span className="text-xs font-medium text-txt-primary">Notifications</span>
                <span className="text-[11px] text-txt-muted font-mono">
                  {totalNotifications} active alert{totalNotifications === 1 ? '' : 's'}
                </span>
              </div>

              <div className="max-h-60 overflow-y-auto mt-2 space-y-1.5">
                {totalNotifications === 0 ? (
                  <div className="py-6 px-3 flex flex-col items-center justify-center text-center">
                    <div className="w-7 h-7 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center text-txt-muted mb-1.5">
                      <Bell className="w-3.5 h-3.5" />
                    </div>
                    <p className="text-xs font-normal text-txt-primary">All caught up</p>
                    <p className="text-[11px] text-txt-muted mt-0.5">
                      No active academic alerts or pending actions.
                    </p>
                  </div>
                ) : (
                  <>
                    {overdueAssignments.map((a) => (
                      <div
                        key={`notif-a-${a.id}`}
                        className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-xs"
                      >
                        <p className="font-medium text-semantic-danger">Overdue: {a.title}</p>
                        <p className="text-[11px] text-txt-muted mt-0.5">
                          Due date was {a.due_date.slice(0, 10)}
                        </p>
                      </div>
                    ))}

                    {upcomingExams
                      .filter((e) => e.is_imminent)
                      .map((e) => (
                        <div
                          key={`notif-e-${e.id}`}
                          className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-xs"
                        >
                          <p className="font-medium text-txt-primary">Exam: {e.title}</p>
                          <p className="text-[11px] text-txt-muted mt-0.5">
                            {e.days_remaining === 0
                              ? 'Today'
                              : e.days_remaining === 1
                              ? 'Tomorrow'
                              : `In ${e.days_remaining} days`}
                          </p>
                        </div>
                      ))}

                    {attendanceWarnings.map((att) => (
                      <div
                        key={`notif-att-${att.subject_id}`}
                        className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-xs"
                      >
                        <p className="font-medium text-semantic-warning">
                          Low Attendance: {att.subject_code} ({att.percentage}%)
                        </p>
                        <p className="text-[11px] text-txt-muted mt-0.5">
                          Below required academic threshold
                        </p>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Primary "+ New" Action Dropdown */}
        <div className="relative" ref={quickRef}>
          <button
            onClick={() => !isReadOnly && setIsQuickOpen((v) => !v)}
            disabled={isReadOnly}
            title={isReadOnly ? 'Archived semester is read-only' : 'Create new academic item'}
            className="h-8 px-2.5 inline-flex items-center space-x-1.5 text-xs font-medium rounded-lg transition-colors bg-accent hover:bg-accent-hover text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>

          {isQuickOpen && !isReadOnly && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-surface border border-border-default shadow-lg p-1 animate-fadeIn z-50">
              <button
                onClick={() => {
                  setIsQuickOpen(false);
                  onQuickAction('assignment');
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-1.5 text-xs font-normal text-txt-primary hover:bg-surface-elevated rounded-lg transition-colors text-left"
              >
                <CheckSquare className="w-3.5 h-3.5 text-txt-muted" />
                <span>Assignment</span>
              </button>
              <button
                onClick={() => {
                  setIsQuickOpen(false);
                  onQuickAction('note');
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-1.5 text-xs font-normal text-txt-primary hover:bg-surface-elevated rounded-lg transition-colors text-left"
              >
                <FileText className="w-3.5 h-3.5 text-txt-muted" />
                <span>Note</span>
              </button>
              <button
                onClick={() => {
                  setIsQuickOpen(false);
                  onQuickAction('session');
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-1.5 text-xs font-normal text-txt-primary hover:bg-surface-elevated rounded-lg transition-colors text-left"
              >
                <Calendar className="w-3.5 h-3.5 text-txt-muted" />
                <span>Timetable Session</span>
              </button>
              <button
                onClick={() => {
                  setIsQuickOpen(false);
                  onQuickAction('exam');
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-1.5 text-xs font-normal text-txt-primary hover:bg-surface-elevated rounded-lg transition-colors text-left"
              >
                <Clock className="w-3.5 h-3.5 text-txt-muted" />
                <span>Examination</span>
              </button>
              <button
                onClick={() => {
                  setIsQuickOpen(false);
                  onQuickAction('attendance');
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-1.5 text-xs font-normal text-txt-primary hover:bg-surface-elevated rounded-lg transition-colors text-left"
              >
                <UserCheck className="w-3.5 h-3.5 text-txt-muted" />
                <span>Mark Attendance</span>
              </button>
              <button
                onClick={() => {
                  setIsQuickOpen(false);
                  onQuickAction('subject');
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-1.5 text-xs font-normal text-txt-primary hover:bg-surface-elevated rounded-lg transition-colors text-left border-t border-border-subtle mt-1 pt-1"
              >
                <BookOpen className="w-3.5 h-3.5 text-txt-muted" />
                <span>Add Course</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
