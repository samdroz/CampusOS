import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sun,
  CalendarDays,
  Briefcase,
  BarChart2,
  Sliders,
  User,
  Palette,
  HardDrive,
  Info,
  Camera,
  ChevronUp,
  Plus,
  CheckSquare,
  Clock,
  FileText,
  Calendar,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Menu,
  X,
} from 'lucide-react';
import { CampusOSLogo } from './CampusOSLogo';
import { ProfileAvatar } from './ProfileAvatar';
import { AttendanceBadgeInfo, UpNextState, formatBadgeCount } from '../utils/sidebarMetrics';

export type PrimarySection = 'today' | 'classes' | 'work' | 'progress';
export type SettingsSection = 'profile' | 'appearance' | 'rules' | 'preferences' | 'backup' | 'about';
export type SidebarQuickAddKind = 'assignment' | 'exam' | 'note' | 'event';

interface SidebarProps {
  currentSection: PrimarySection | null;
  onSelectSection: (section: PrimarySection) => void;
  onOpenSettingsSection?: (section: SettingsSection) => void;
  onOpenAvatarPicker?: () => void;
  onQuickAdd?: (kind: SidebarQuickAddKind) => void;
  onOpenUpNext?: (upNext: UpNextState) => void;
  isInSettings?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  studentName?: string;
  studentId?: string;
  avatarMode?: 'initials' | 'builtin' | 'upload';
  avatarId?: string | null;
  avatarInitialsColor?: string | null;
  avatarImageData?: string | null;
  todayRemainingCount?: number;
  workDueCount?: number;
  attendanceBadge?: AttendanceBadgeInfo | null;
  upNext?: UpNextState;
}

const NAV_ITEMS: Array<{
  id: PrimarySection;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: 'today', label: 'Today', sublabel: 'Your day at a glance', icon: Sun },
  { id: 'classes', label: 'Classes', sublabel: 'Timetable and subjects', icon: CalendarDays },
  { id: 'work', label: 'Work', sublabel: 'Tasks, exams and notes', icon: Briefcase },
  { id: 'progress', label: 'Progress', sublabel: 'Marks and attendance', icon: BarChart2 },
];

const QUICK_ADD_ITEMS: Array<{
  id: SidebarQuickAddKind;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: 'assignment', label: 'Task', icon: CheckSquare },
  { id: 'exam', label: 'Exam', icon: Clock },
  { id: 'note', label: 'Note', icon: FileText },
  { id: 'event', label: 'Event', icon: Calendar },
];

interface CollapsedTooltipProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  extra?: string;
}

const CollapsedTooltip: React.FC<CollapsedTooltipProps> = ({ visible, title, subtitle, extra }) => {
  if (!visible) return null;
  return (
    <div
      role="tooltip"
      style={{ boxShadow: 'var(--shadow-pop)' }}
      className="pointer-events-none fixed sm:absolute left-full ml-3 top-1/2 -translate-y-1/2 z-[70] w-max max-w-[240px] rounded-[12px] px-3 py-2 bg-[var(--sidebar-surface)] text-[var(--sidebar-text)] border border-[var(--sidebar-surface-border)] campus-dropdown-enter"
    >
      <div className="text-[13px] font-semibold leading-tight">{title}</div>
      {subtitle && (
        <div className="text-[11px] text-[var(--sidebar-text-muted)] mt-0.5 leading-snug">{subtitle}</div>
      )}
      {extra && (
        <div className="text-[11px] text-[var(--sidebar-accent)] mt-1 pt-1 border-t border-[var(--sidebar-divider)] leading-snug">
          {extra}
        </div>
      )}
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  onOpenSettingsSection,
  onOpenAvatarPicker,
  onQuickAdd,
  onOpenUpNext,
  isInSettings = false,
  collapsed = false,
  onToggleCollapse,
  studentName = '',
  studentId = '',
  avatarMode = 'initials',
  avatarId = null,
  avatarInitialsColor = '#2F3A8F',
  avatarImageData = null,
  todayRemainingCount = 0,
  workDueCount = 0,
  attendanceBadge = null,
  upNext = { state: 'hidden' },
}) => {
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const quickRef = useRef<HTMLDivElement>(null);
  const quickButtonRef = useRef<HTMLButtonElement>(null);
  const quickItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) {
        setQuickMenuOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quickMenuOpen) {
          setQuickMenuOpen(false);
          quickButtonRef.current?.focus();
        }
        if (profileMenuOpen) {
          setProfileMenuOpen(false);
          profileButtonRef.current?.focus();
        }
        if (mobileOpen) {
          setMobileOpen(false);
          mobileTriggerRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [quickMenuOpen, profileMenuOpen, mobileOpen]);

  // Mobile drawer focus trap
  useEffect(() => {
    if (!mobileOpen || !mobileDrawerRef.current) return;
    const container = mobileDrawerRef.current;
    const focusables = container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    focusables[0]?.focus();

    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    container.addEventListener('keydown', trap);
    return () => container.removeEventListener('keydown', trap);
  }, [mobileOpen]);

  const handleQuickButtonKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !quickMenuOpen)) {
      e.preventDefault();
      setQuickMenuOpen(true);
      window.setTimeout(() => quickItemRefs.current[0]?.focus(), 10);
    }
  };

  const handleQuickMenuKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      quickItemRefs.current[(idx + 1) % QUICK_ADD_ITEMS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      quickItemRefs.current[(idx - 1 + QUICK_ADD_ITEMS.length) % QUICK_ADD_ITEMS.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      quickItemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      quickItemRefs.current[QUICK_ADD_ITEMS.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setQuickMenuOpen(false);
      quickButtonRef.current?.focus();
    }
  };

  const profileMenuItems: Array<{
    id: SettingsSection;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: 'profile', label: 'Profile', desc: 'Name & institution details', icon: User },
    { id: 'appearance', label: 'Appearance', desc: 'Light, dark & system theme', icon: Palette },
    { id: 'rules', label: 'Academic Rules', desc: 'Grading, GPA & pass rules', icon: Scale },
    { id: 'preferences', label: 'Preferences', desc: 'Week start & motion', icon: Sliders },
    { id: 'backup', label: 'Backup & Recovery', desc: 'Snapshots, history & export', icon: HardDrive },
    { id: 'about', label: 'About CampusOS', desc: 'Version 1.2.4 · Offline-first', icon: Info },
  ];

  const displayName = studentName?.trim() || 'Student';
  const displayId = studentId?.trim() || 'Local Workspace';

  const todayBadgeText = formatBadgeCount(todayRemainingCount);
  const workBadgeText = formatBadgeCount(workDueCount);

  const upNextTooltipExtra = (() => {
    if (upNext.state === 'upcoming') {
      return `Up next: ${upNext.subjectName} · ${upNext.startTimeLabel} · in ${upNext.minsUntil} min`;
    }
    if (upNext.state === 'ongoing') {
      return `Now: ${upNext.subjectName} · ends ${upNext.endTimeLabel}`;
    }
    if (upNext.state === 'holiday') {
      return `Today: No classes · ${upNext.holidayName}`;
    }
    if (upNext.state === 'cancelled') {
      return upNext.nextSubjectName
        ? `Cancelled: ${upNext.cancelledSubjectName} · Next: ${upNext.nextSubjectName}`
        : `Cancelled: ${upNext.cancelledSubjectName}`;
    }
    return undefined;
  })();

  const getBadgeForItem = useCallback(
    (id: PrimarySection) => {
      if (id === 'today' && todayBadgeText) {
        const label = `${todayRemainingCount} ${todayRemainingCount === 1 ? 'class' : 'classes'}`;
        return {
          pill: todayRemainingCount > 99 ? '99+' : label,
          compact: todayBadgeText,
          isDot: todayRemainingCount > 99,
          bg: 'var(--badge-today-bg)',
          color: 'var(--badge-today-text)',
          ariaLabel: `${todayRemainingCount} ${todayRemainingCount === 1 ? 'class' : 'classes'} remaining today`,
        };
      }
      if (id === 'work' && workBadgeText) {
        const label = `${workBadgeText} due`;
        return {
          pill: label,
          compact: workBadgeText,
          isDot: workDueCount > 99,
          bg: 'var(--badge-work-bg)',
          color: 'var(--badge-work-text)',
          ariaLabel: `${workDueCount} ${workDueCount === 1 ? 'item' : 'items'} due`,
        };
      }
      if (id === 'progress' && attendanceBadge) {
        const tierKey = attendanceBadge.tier === 'good' ? 'good' : attendanceBadge.tier === 'warning' ? 'warn' : 'low';
        return {
          pill: attendanceBadge.label,
          compact: `${attendanceBadge.rounded}%`,
          isDot: true,
          bg: `var(--badge-att-${tierKey}-bg)`,
          color: `var(--badge-att-${tierKey}-text)`,
          ariaLabel: attendanceBadge.ariaLabel,
        };
      }
      return null;
    },
    [todayBadgeText, todayRemainingCount, workBadgeText, workDueCount, attendanceBadge]
  );

  const renderUpNextCard = () => {
    if (upNext.state === 'hidden') return null;

    return (
      <button
        type="button"
        onClick={() => {
          setMobileOpen(false);
          onOpenUpNext?.(upNext);
        }}
        aria-label={upNext.ariaLabel}
        style={{
          backgroundColor: 'var(--sidebar-surface)',
          borderColor: 'var(--sidebar-surface-border)',
        }}
        className="w-full text-left rounded-[14px] px-[16px] py-[14px] border flex flex-col gap-[6px] transition-colors duration-150 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2 max-[700px]:hidden [@media(max-height:700px)]:hidden"
      >
        {upNext.state === 'holiday' && (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--sidebar-text-muted)] leading-none">
              TODAY
            </span>
            <span className="text-[15px] font-semibold text-[var(--sidebar-text)] truncate">
              No classes · {upNext.holidayName}
            </span>
          </>
        )}

        {upNext.state === 'cancelled' && (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--sidebar-text-muted)] leading-none">
              CANCELLED
            </span>
            <span className="text-[15px] font-semibold text-[var(--sidebar-text-muted)] line-through truncate">
              {upNext.cancelledSubjectName}
            </span>
            {upNext.nextSubjectName && (
              <span className="text-[12px] text-[var(--sidebar-text-soft)] truncate">
                UP NEXT · {upNext.nextSubjectName} ({upNext.nextStartTimeLabel})
              </span>
            )}
          </>
        )}

        {upNext.state === 'upcoming' && (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--sidebar-text-muted)] leading-none">
              UP NEXT
            </span>
            <span className="text-[15px] font-semibold text-[var(--sidebar-text)] truncate">
              {upNext.subjectName}
            </span>
            <span className="text-[13px] text-[var(--sidebar-text-soft)] tabular-nums truncate">
              {upNext.startTimeLabel} · in {upNext.minsUntil} min
            </span>
            {upNext.venue && (
              <span className="text-[13px] text-[var(--sidebar-text-muted)] truncate">
                {upNext.venue}
              </span>
            )}
            <div
              aria-hidden="true"
              className="w-full h-[4px] rounded-[2px] mt-[6px] overflow-hidden bg-[var(--sidebar-track)]"
            >
              <div
                className="h-full rounded-[2px] bg-[var(--sidebar-accent)] transition-[width] duration-300 ease-out"
                style={{ width: `${Math.round(upNext.progress * 100)}%` }}
              />
            </div>
          </>
        )}

        {upNext.state === 'ongoing' && (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--sidebar-accent)] leading-none">
              NOW
            </span>
            <span className="text-[15px] font-semibold text-[var(--sidebar-text)] truncate">
              {upNext.subjectName}
            </span>
            <span className="text-[13px] text-[var(--sidebar-text-soft)] tabular-nums truncate">
              Ends {upNext.endTimeLabel} · {upNext.minsLeft} min left
            </span>
            {upNext.venue && (
              <span className="text-[13px] text-[var(--sidebar-text-muted)] truncate">
                {upNext.venue}
              </span>
            )}
            <div
              aria-hidden="true"
              className="w-full h-[4px] rounded-[2px] mt-[6px] overflow-hidden bg-[var(--sidebar-track)]"
            >
              <div
                className="h-full rounded-[2px] bg-[var(--sidebar-accent)] transition-[width] duration-300 ease-out"
                style={{ width: `${Math.round(upNext.progress * 100)}%` }}
              />
            </div>
          </>
        )}
      </button>
    );
  };

  const renderSidebarContent = (isCollapsed: boolean, isMobileDrawer: boolean) => (
    <div
      className="flex flex-col h-full w-full pt-[20px] px-[14px] pb-[14px] select-none"
      style={{ backgroundColor: 'var(--sidebar-bg)', color: 'var(--sidebar-text)' }}
    >
      {/* 1. Brand header */}
      <div
        className={`flex items-center shrink-0 ${
          isCollapsed ? 'flex-col gap-2' : 'justify-between px-[8px] min-h-[40px]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onSelectSection('today');
          }}
          aria-label="CampusOS Home"
          className="flex items-center gap-[12px] min-h-[40px] rounded-[10px] text-left focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2"
        >
          <div
            className="w-[36px] h-[36px] rounded-[10px] flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--sidebar-logo-bg)' }}
          >
            <CampusOSLogo className="w-[22px] h-[22px] rounded-[6px]" size={22} />
          </div>
          {!isCollapsed && (
            <span className="font-display text-[18px] font-semibold tracking-tight text-[var(--sidebar-text)]">
              CampusOS
            </span>
          )}
        </button>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              mobileTriggerRef.current?.focus();
            }}
            aria-label="Close navigation menu"
            className="min-w-[44px] min-h-[44px] rounded-[10px] flex items-center justify-center text-[var(--sidebar-text-soft)] hover:bg-[var(--sidebar-hover)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2"
          >
            <X className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
            className="min-w-[44px] min-h-[44px] rounded-[10px] flex items-center justify-center text-[var(--sidebar-text-soft)] hover:bg-[var(--sidebar-hover)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-[18px] h-[18px]" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-[18px] h-[18px]" strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* 2. Quick add */}
      <div className="relative mt-[20px] shrink-0" ref={quickRef}>
        <button
          ref={quickButtonRef}
          type="button"
          onClick={() => setQuickMenuOpen((v) => !v)}
          onKeyDown={handleQuickButtonKeyDown}
          onMouseEnter={() => isCollapsed && setHoveredKey('quick-add')}
          onMouseLeave={() => setHoveredKey(null)}
          onFocus={() => isCollapsed && setHoveredKey('quick-add')}
          onBlur={() => setHoveredKey(null)}
          aria-haspopup="menu"
          aria-expanded={quickMenuOpen}
          aria-label="Quick add"
          style={{ borderColor: 'var(--sidebar-dashed-border)' }}
          className={`relative flex items-center border border-dashed rounded-[12px] h-[44px] text-[var(--sidebar-text-soft)] hover:bg-[var(--sidebar-hover)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2 ${
            isCollapsed ? 'w-[44px] mx-auto justify-center px-0' : 'w-full px-[14px] gap-[10px]'
          }`}
        >
          <Plus className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          {!isCollapsed && <span className="text-[14px] font-medium truncate">Quick add</span>}
          <CollapsedTooltip
            visible={isCollapsed && hoveredKey === 'quick-add' && !quickMenuOpen}
            title="Quick add"
            subtitle="Task, Exam, Note or Event"
          />
        </button>

        {quickMenuOpen && (
          <div
            role="menu"
            aria-label="Quick add menu"
            style={{
              boxShadow: 'var(--shadow-pop)',
              backgroundColor: 'var(--sidebar-surface)',
              borderColor: 'var(--sidebar-surface-border)',
            }}
            className={`absolute z-[80] rounded-[14px] border p-1.5 campus-dropdown-enter ${
              isCollapsed ? 'left-full top-0 ml-2 w-[210px]' : 'left-0 right-0 top-full mt-1.5'
            }`}
          >
            {QUICK_ADD_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    quickItemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onKeyDown={(e) => handleQuickMenuKeyDown(e, idx)}
                  onClick={() => {
                    setQuickMenuOpen(false);
                    setMobileOpen(false);
                    onQuickAdd?.(item.id);
                  }}
                  className="w-full h-[44px] px-3 rounded-[10px] flex items-center gap-3 text-left text-[14px] font-medium text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-1"
                >
                  <Icon className="w-[18px] h-[18px] text-[var(--sidebar-text-soft)] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Main nav (4 items) */}
      <nav
        aria-label="Primary navigation"
        className="mt-[16px] flex flex-col gap-[4px] overflow-y-auto overflow-x-visible min-h-0"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = currentSection === item.id;
          const badge = getBadgeForItem(item.id);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                setQuickMenuOpen(false);
                setMobileOpen(false);
                onSelectSection(item.id);
              }}
              onMouseEnter={() => isCollapsed && setHoveredKey(item.id)}
              onMouseLeave={() => setHoveredKey(null)}
              onFocus={() => isCollapsed && setHoveredKey(item.id)}
              onBlur={() => setHoveredKey(null)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={
                isCollapsed
                  ? `${item.label}${badge ? `, ${badge.ariaLabel}` : ''}`
                  : undefined
              }
              style={
                isActive
                  ? { backgroundColor: 'var(--sidebar-accent)', color: 'var(--sidebar-on-accent)' }
                  : undefined
              }
              className={`relative flex items-center rounded-[14px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2 ${
                isCollapsed
                  ? 'w-[48px] h-[48px] mx-auto justify-center px-0'
                  : 'w-full min-h-[56px] px-[14px] gap-[14px]'
              } ${
                isActive
                  ? ''
                  : 'text-[var(--sidebar-text)] hover:bg-[var(--sidebar-hover)]'
              }`}
            >
              <div className="relative shrink-0 flex items-center justify-center">
                <Icon
                  className="w-[20px] h-[20px]"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                {isCollapsed && badge && (
                  badge.isDot ? (
                    <span
                      aria-label={badge.ariaLabel}
                      className="absolute -top-1 -right-1 w-[8px] h-[8px] rounded-full ring-2 ring-[var(--sidebar-bg)]"
                      style={{ backgroundColor: badge.bg }}
                    />
                  ) : (
                    <span
                      aria-label={badge.ariaLabel}
                      style={{ backgroundColor: badge.bg, color: badge.color }}
                      className="absolute -top-2 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold flex items-center justify-center leading-none ring-2 ring-[var(--sidebar-bg)]"
                    >
                      {badge.compact}
                    </span>
                  )
                )}
              </div>

              {!isCollapsed && (
                <>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-[15px] font-semibold leading-tight truncate">
                      {item.label}
                    </div>
                    <div
                      className="text-[12px] leading-tight mt-0.5 truncate [@media(max-height:620px)]:hidden"
                      style={{
                        color: isActive
                          ? 'var(--sidebar-on-accent-muted)'
                          : 'var(--sidebar-text-muted)',
                      }}
                    >
                      {item.sublabel}
                    </div>
                  </div>

                  {badge && (
                    <span
                      aria-label={badge.ariaLabel}
                      style={{ backgroundColor: badge.bg, color: badge.color }}
                      className="shrink-0 text-[12px] font-semibold rounded-full px-[9px] py-[3px] leading-tight tabular-nums"
                    >
                      {badge.pill}
                    </span>
                  )}
                </>
              )}

              <CollapsedTooltip
                visible={isCollapsed && hoveredKey === item.id}
                title={item.label}
                subtitle={badge ? `${item.sublabel} · ${badge.pill}` : item.sublabel}
                extra={item.id === 'today' ? upNextTooltipExtra : undefined}
              />
            </button>
          );
        })}
      </nav>

      {/* 4. Flexible spacer */}
      <div className="flex-1 min-h-[12px]" aria-hidden="true" />

      {/* 5. Up next card */}
      {!isCollapsed && renderUpNextCard()}

      {/* 6. Divider */}
      <div
        className="h-px mx-[8px] mt-[14px] mb-[8px] shrink-0"
        style={{ backgroundColor: 'var(--sidebar-divider)' }}
        aria-hidden="true"
      />

      {/* 7. Settings link */}
      <button
        type="button"
        onClick={() => {
          setProfileMenuOpen(false);
          setQuickMenuOpen(false);
          setMobileOpen(false);
          onOpenSettingsSection?.('profile');
        }}
        onMouseEnter={() => isCollapsed && setHoveredKey('settings')}
        onMouseLeave={() => setHoveredKey(null)}
        onFocus={() => isCollapsed && setHoveredKey('settings')}
        onBlur={() => setHoveredKey(null)}
        aria-current={isInSettings ? 'page' : undefined}
        aria-label={isCollapsed ? 'Settings' : undefined}
        style={
          isInSettings
            ? { backgroundColor: 'var(--sidebar-accent)', color: 'var(--sidebar-on-accent)' }
            : { color: 'var(--sidebar-text-soft)' }
        }
        className={`relative flex items-center shrink-0 rounded-[12px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2 ${
          isCollapsed
            ? 'w-[48px] h-[48px] mx-auto justify-center px-0'
            : 'w-full min-h-[48px] px-[14px] gap-[14px]'
        } ${
          isInSettings ? '' : 'hover:bg-[var(--sidebar-hover)]'
        }`}
      >
        <Sliders className="w-[20px] h-[20px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
        {!isCollapsed && <span className="text-[14px] font-medium truncate">Settings</span>}
        <CollapsedTooltip
          visible={isCollapsed && hoveredKey === 'settings'}
          title="Settings"
          subtitle="Appearance, rules & backup"
        />
      </button>

      {/* 8. Profile row */}
      <div className="relative mt-1 shrink-0" ref={profileRef}>
        {profileMenuOpen && (
          <div
            role="menu"
            aria-label="Profile and settings menu"
            style={{
              boxShadow: 'var(--shadow-pop)',
              backgroundColor: 'var(--sidebar-surface)',
              borderColor: 'var(--sidebar-surface-border)',
            }}
            className={`absolute bottom-full mb-2 z-[80] w-[252px] rounded-[16px] border p-2 campus-dropdown-enter ${
              isCollapsed ? 'left-full ml-2 bottom-0 mb-0' : 'left-0'
            }`}
          >
            <div
              className="px-3 py-2 border-b mb-1 flex items-center gap-2.5"
              style={{ borderColor: 'var(--sidebar-divider)' }}
            >
              <ProfileAvatar
                name={displayName}
                avatarMode={avatarMode}
                avatarId={avatarId}
                avatarInitialsColor={avatarInitialsColor}
                avatarImageData={avatarImageData}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[var(--sidebar-text)] truncate">{displayName}</p>
                <p className="text-[12px] text-[var(--sidebar-text-muted)] truncate">{displayId}</p>
              </div>
            </div>

            {onOpenAvatarPicker && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setMobileOpen(false);
                  onOpenAvatarPicker();
                }}
                style={{ borderColor: 'var(--sidebar-divider)' }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-[12px] text-left hover:bg-[var(--sidebar-hover)] transition-colors duration-150 mb-1 border-b pb-2.5 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)]"
              >
                <Camera className="w-4 h-4 text-[var(--sidebar-accent)] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--sidebar-text)] leading-tight">
                    Change Profile Picture
                  </div>
                  <div className="text-[12px] text-[var(--sidebar-text-muted)] truncate">
                    Avatars, photo upload or initials
                  </div>
                </div>
              </button>
            )}

            {profileMenuItems.map((entry) => {
              const EntryIcon = entry.icon;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setMobileOpen(false);
                    onOpenSettingsSection?.(entry.id);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-[12px] text-left hover:bg-[var(--sidebar-hover)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)]"
                >
                  <EntryIcon className="w-4 h-4 text-[var(--sidebar-text-soft)] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--sidebar-text)] leading-tight">
                      {entry.label}
                    </div>
                    <div className="text-[12px] text-[var(--sidebar-text-muted)] truncate">{entry.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button
          ref={profileButtonRef}
          type="button"
          onClick={() => setProfileMenuOpen((v) => !v)}
          onMouseEnter={() => isCollapsed && setHoveredKey('profile')}
          onMouseLeave={() => setHoveredKey(null)}
          onFocus={() => isCollapsed && setHoveredKey('profile')}
          onBlur={() => setHoveredKey(null)}
          aria-expanded={profileMenuOpen}
          aria-haspopup="menu"
          aria-label={`Profile menu for ${displayName}`}
          title={displayName}
          className={`relative flex items-center rounded-[12px] transition-colors duration-150 hover:bg-[var(--sidebar-hover)] focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)] focus-visible:outline-offset-2 ${
            isCollapsed
              ? 'w-[48px] h-[56px] mx-auto justify-center px-0'
              : 'w-full min-h-[56px] px-[10px] justify-between gap-[12px]'
          }`}
        >
          <div className="flex items-center gap-[12px] min-w-0">
            <div className="rounded-full ring-2 ring-[var(--sidebar-accent)] shrink-0">
              <ProfileAvatar
                name={displayName}
                avatarMode={avatarMode}
                avatarId={avatarId}
                avatarInitialsColor={avatarInitialsColor}
                avatarImageData={avatarImageData}
                size="sm"
              />
            </div>
            {!isCollapsed && (
              <div className="min-w-0 text-left">
                <div className="text-[14px] font-semibold text-[var(--sidebar-text)] truncate">
                  {displayName}
                </div>
                <div className="text-[12px] text-[var(--sidebar-text-muted)] truncate">
                  {displayId}
                </div>
              </div>
            )}
          </div>
          {!isCollapsed && (
            <ChevronUp
              className={`w-[18px] h-[18px] text-[var(--sidebar-text-muted)] shrink-0 transition-transform duration-150 ${
                profileMenuOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
          <CollapsedTooltip
            visible={isCollapsed && hoveredKey === 'profile' && !profileMenuOpen}
            title={displayName}
            subtitle={displayId}
          />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet Sidebar (>= 640px) */}
      <aside
        aria-label="Sidebar"
        style={{ width: collapsed ? 72 : 280, borderColor: 'var(--sidebar-divider)' }}
        className="hidden sm:block shrink-0 h-screen border-r transition-[width] duration-200 ease-out relative z-30 overflow-visible"
      >
        {renderSidebarContent(collapsed, false)}
      </aside>

      {/* Narrow Mobile Menu Button (< 640px) */}
      <div className="sm:hidden fixed top-3 left-3 z-40">
        <button
          ref={mobileTriggerRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          style={{
            backgroundColor: 'var(--sidebar-bg)',
            color: 'var(--sidebar-text)',
            borderColor: 'var(--sidebar-divider)',
            boxShadow: 'var(--shadow-pop)',
          }}
          className="min-w-[44px] min-h-[44px] rounded-[12px] border flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[var(--sidebar-focus-ring)]"
        >
          <Menu className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      {/* Narrow Mobile Drawer (< 640px) */}
      {mobileOpen && (
        <div
          className="sm:hidden fixed inset-0 z-50 flex bg-black/45 animate-backdrop-in"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onClick={() => {
            setMobileOpen(false);
            mobileTriggerRef.current?.focus();
          }}
        >
          <div
            ref={mobileDrawerRef}
            onClick={(e) => e.stopPropagation()}
            style={{ width: 280, boxShadow: 'var(--shadow-pop)', backgroundColor: 'var(--sidebar-bg)' }}
            className="h-full max-w-[85vw]"
          >
            {renderSidebarContent(false, true)}
          </div>
        </div>
      )}
    </>
  );
};
