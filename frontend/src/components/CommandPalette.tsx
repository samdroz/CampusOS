import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  BookOpen,
  CheckSquare,
  GraduationCap,
  FileText,
  Calendar,
  Settings,
  ArrowRight,
  X,
  Clock,
  UserCheck,
  Layers,
  Globe,
  Plus,
  Scale,
  Award,
  ClipboardList,
  CalendarDays,
  Download,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { SearchItem, Semester } from '../types';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (page: string) => void;
  viewedSemesterId?: number | null;
  onSelectSemester?: (semesterId: number) => void;
  semesters?: Semester[];
  isReadOnly?: boolean;
  onExportBackup?: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  viewedSemesterId = null,
  onSelectSemester,
  semesters = [],
  isReadOnly = false,
  onExportBackup,
}) => {
  const [query, setQuery] = useState('');
  const [allSemesters, setAllSemesters] = useState(false);
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const staticNavigation: Array<{
    id: string;
    title: string;
    subtitle?: string;
    page: string;
    icon: any;
    requiresWrite?: boolean;
    onTrigger?: () => void;
  }> = [
    { id: 'nav-dashboard', title: 'Today', subtitle: 'Your day at a glance', page: 'today', icon: GraduationCap },
    { id: 'nav-timetable', title: 'Classes · Timetable', subtitle: 'Weekly class schedule & period timings', page: 'timetable', icon: Calendar },
    { id: 'nav-subjects', title: 'Classes · Subjects', subtitle: 'Course list, credits & syllabus', page: 'subjects', icon: BookOpen },
    { id: 'nav-classes-attendance', title: 'Classes · Attendance Register', subtitle: 'Log & manage class attendance', page: 'classes-attendance', icon: UserCheck },
    { id: 'nav-semesters', title: 'Classes · Semesters', subtitle: 'Manage semesters, terms & archive', page: 'semesters', icon: Layers },
    { id: 'act-new-sem', title: 'Create New Semester', subtitle: 'Start or plan another term', page: 'semesters', icon: Plus },
    { id: 'nav-assignments', title: 'Work · Assignments', subtitle: 'Overdue, this week & completed', page: 'assignments', icon: CheckSquare },
    { id: 'nav-exams', title: 'Work · Exams', subtitle: 'Countdown & topic checklist', page: 'exams', icon: Clock },
    { id: 'nav-notes', title: 'Work · Notes', subtitle: 'Pinned & semester notes', page: 'notes', icon: FileText },
    { id: 'nav-calendar', title: 'Work · Calendar', subtitle: 'Month & day academic calendar', page: 'calendar', icon: CalendarDays },
    { id: 'nav-attendance', title: 'Progress · Attendance Analytics', subtitle: 'Safe-to-miss buffer & what-if', page: 'attendance', icon: UserCheck },
    { id: 'nav-internal-marks', title: 'Progress · Marks', subtitle: 'Internal marks table & breakdown', page: 'internal-marks', icon: ClipboardList },
    { id: 'nav-performance', title: 'Progress · Grades', subtitle: 'Official subject results, GPA & CGPA', page: 'performance', icon: Award },
    { id: 'nav-analytics', title: 'Progress · Trends', subtitle: 'Semester comparison & degree progress', page: 'analytics', icon: TrendingUp },
    { id: 'nav-settings-profile', title: 'Settings · Profile', subtitle: 'Student identity & profile picture', page: 'profile', icon: Settings },
    { id: 'nav-settings-appearance', title: 'Settings · Appearance', subtitle: 'Light, Dark & System themes', page: 'appearance', icon: Settings },
    { id: 'nav-regulations', title: 'Settings · Academic Rules', subtitle: 'Basic or Advanced grading rules', page: 'rules', icon: Scale },
    { id: 'nav-settings-prefs', title: 'Settings · Preferences', subtitle: 'Week start & motion preferences', page: 'preferences', icon: Settings },
    { id: 'nav-settings-backup', title: 'Settings · Backup & Recovery', subtitle: 'Snapshots, history & export', page: 'backup', icon: Settings },
    ...(onExportBackup
      ? [
          {
            id: 'act-export-backup',
            title: 'Export Full Offline Backup (JSON)',
            subtitle: 'Download complete multi-semester backup',
            page: 'settings',
            icon: Download,
            onTrigger: onExportBackup,
          },
        ]
      : []),
    ...semesters
      .filter((s) => s.id !== viewedSemesterId)
      .slice(0, 4)
      .map((s) => ({
        id: `switch-sem-${s.id}`,
        title: `Switch Semester: ${s.name}`,
        subtitle: s.status === 'archived' ? 'Archived (read-only)' : s.is_current ? 'Current active term' : s.status,
        page: 'dashboard',
        icon: s.status === 'archived' ? Lock : Layers,
        onTrigger: () => {
          if (onSelectSemester) onSelectSemester(s.id);
        },
      })),
  ];

  const matchingCommands = query.trim()
    ? staticNavigation.filter((item) => {
        const q = query.trim().toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          (item.subtitle && item.subtitle.toLowerCase().includes(q))
        );
      })
    : staticNavigation;

  // Global shortcut Ctrl+K / Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        }
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleOpenRef = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !handleOpenRef.current) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
    handleOpenRef.current = isOpen;
  }, [isOpen]);

  // Debounced search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !isOpen) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.search(trimmed, {
          semester_id: viewedSemesterId,
          all_semesters: allSemesters,
        });
        if (!cancelled) {
          setResults(res.results);
          setSelectedIndex(0);
        }
      } catch (err) {
        console.error('Search failed:', err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, allSemesters, viewedSemesterId, isOpen]);

  const handleSelectResult = (item: SearchItem) => {
    if (item.semester_id && onSelectSemester && item.semester_id !== viewedSemesterId) {
      onSelectSemester(item.semester_id);
    }
    onNavigate(item.url.replace('/', ''));
    setQuery('');
    setResults([]);
    onClose();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    const visibleItemsCount = query.trim()
      ? matchingCommands.length + results.length
      : matchingCommands.length;
    if (visibleItemsCount === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % visibleItemsCount);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + visibleItemsCount) % visibleItemsCount);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (query.trim()) {
        if (selectedIndex < results.length && results[selectedIndex]) {
          handleSelectResult(results[selectedIndex]);
        } else {
          const cmd = matchingCommands[selectedIndex - results.length];
          if (cmd) {
            if (cmd.onTrigger) cmd.onTrigger();
            else onNavigate(cmd.page);
            onClose();
          }
        }
      } else if (matchingCommands[selectedIndex]) {
        const cmd = matchingCommands[selectedIndex];
        if (cmd.onTrigger) cmd.onTrigger();
        else onNavigate(cmd.page);
        onClose();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/60 animate-fadeIn">
      <div className="bg-surface border border-border-default rounded-xl max-w-xl w-full shadow-xl overflow-hidden animate-fadeIn">
        {/* Search Bar */}
        <div className="flex items-center px-4 py-3 border-b border-border-subtle bg-surface gap-2">
          <Search className="w-4 h-4 text-txt-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              const v = e.target.value;
              setQuery(v);
              if (!v.trim()) {
                setResults([]);
                setLoading(false);
              }
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search courses, assignments, exams, notes..."
            className="w-full bg-transparent text-sm text-txt-primary placeholder-txt-muted focus:outline-none"
          />

          <button
            type="button"
            onClick={() => setAllSemesters((v) => !v)}
            title="Toggle searching across all semesters"
            className={`inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[10px] font-medium border transition-colors shrink-0 ${allSemesters
              ? 'bg-accent-subtle text-accent-text border-accent/30'
              : 'bg-surface-elevated text-txt-muted border-border-subtle hover:text-txt-primary'
              }`}
          >
            <Globe className="w-3 h-3" />
            <span>{allSemesters ? 'All Semesters' : 'This Semester'}</span>
          </button>

          {query ? (
            <button
              onClick={() => {
                setQuery('');
                setResults([]);
              }}
              className="text-txt-muted hover:text-txt-primary p-1 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-txt-muted bg-surface-elevated border border-border-subtle rounded leading-none">
              ESC
            </kbd>
          )}
        </div>

        {/* Results Container */}
        <div className="max-h-80 overflow-y-auto p-1.5">
          {loading && (
            <div className="py-6 text-center text-xs text-txt-muted">
              Searching records...
            </div>
          )}

          {!loading && query.trim() && results.length === 0 && matchingCommands.length === 0 && (
            <div className="py-6 text-center text-xs text-txt-muted">
              No results found for "{query}"
            </div>
          )}

          {!loading && query.trim() && results.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 text-[11px] font-medium text-txt-muted">
                Search Results ({results.length})
              </div>
              {results.map((item, idx) => {
                let Icon = BookOpen;
                if (item.entity_type === 'assignment') Icon = CheckSquare;
                if (item.entity_type === 'exam') Icon = Clock;
                if (item.entity_type === 'note') Icon = FileText;
                if (item.entity_type === 'semester') Icon = Layers;
                if (item.entity_type === 'calendar_event') Icon = CalendarDays;

                const isSelected = selectedIndex === idx;

                return (
                  <button
                    key={`${item.entity_type}-${item.id}`}
                    onClick={() => handleSelectResult(item)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors ${isSelected
                      ? 'bg-surface-elevated text-txt-primary'
                      : 'text-txt-secondary hover:bg-surface-elevated/60 hover:text-txt-primary'
                      }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-txt-muted shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-normal text-txt-primary truncate">{item.title}</p>
                        {item.subtitle && <p className="text-[11px] text-txt-muted truncate">{item.subtitle}</p>}
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5 ml-2 shrink-0">
                      {item.semester_name && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-border-subtle text-txt-secondary max-w-[110px] truncate">
                          {item.semester_name}
                        </span>
                      )}
                      <span className="text-[10px] font-mono uppercase text-txt-muted px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle">
                        {item.badge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {matchingCommands.length > 0 && (!query.trim() || !loading) && (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 text-[11px] font-medium text-txt-muted flex items-center justify-between">
                <span>{query.trim() ? 'Matching Commands' : 'Navigation & Quick Actions'}</span>
                {isReadOnly && (
                  <span className="text-[10px] text-amber-500 font-normal">Archived view (read-only)</span>
                )}
              </div>
              {matchingCommands.map((item, idx) => {
                const Icon = item.icon;
                const flatIdx = query.trim() ? results.length + idx : idx;
                const isSelected = selectedIndex === flatIdx;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.onTrigger) item.onTrigger();
                      else onNavigate(item.page);
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(flatIdx)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors ${isSelected
                      ? 'bg-surface-elevated text-txt-primary'
                      : 'text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated/60'
                      }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-txt-muted shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs font-normal block truncate">{item.title}</span>
                        {item.subtitle && (
                          <span className="text-[10px] text-txt-muted block truncate">{item.subtitle}</span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-txt-muted shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-2 bg-surface-elevated border-t border-border-subtle flex items-center justify-between text-[11px] text-txt-muted">
          <div className="flex items-center space-x-2">
            <span>
              <kbd className="px-1 py-0.5 rounded bg-surface border border-border-subtle font-mono text-[10px] leading-none">↑</kbd>{' '}
              <kbd className="px-1 py-0.5 rounded bg-surface border border-border-subtle font-mono text-[10px] leading-none">↓</kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded bg-surface border border-border-subtle font-mono text-[10px] leading-none">↵</kbd>{' '}
              Select
            </span>
          </div>
          <span>CampusOS Search</span>
        </div>
      </div>
    </div>
  );
};
