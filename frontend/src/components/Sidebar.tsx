import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Calendar,
  CheckSquare,
  Clock,
  UserCheck,
  FileText,
  ChevronLeft,
  ChevronRight,
  Layers,
  Scale,
  Award,
  ClipboardList,
  CalendarDays,
  TrendingUp,
  User,
  Palette,
  Sliders,
  HardDrive,
  Info,
  ChevronUp,
} from 'lucide-react';

import { CampusOSLogo } from './CampusOSLogo';

export type SettingsSection = 'profile' | 'appearance' | 'preferences' | 'backup' | 'about';

interface SidebarProps {
  currentPage: string;
  onNavigate: (page: string) => void;
  onOpenSettingsSection?: (section: SettingsSection) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  pendingAssignmentsCount?: number;
  attendanceIsWarning?: boolean;
  semestersCount?: number;
  studentName?: string;
  studentId?: string;
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | null;
  badgeWarning?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPage,
  onNavigate,
  onOpenSettingsSection,
  isCollapsed,
  onToggleCollapse,
  pendingAssignmentsCount = 0,
  attendanceIsWarning = false,
  semestersCount = 0,
  studentName = '',
  studentId = '',
  isMobileOpen = false,
  onMobileClose,
}) => {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const navGroups: NavGroup[] = [
    {
      title: 'Workspace',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'calendar', label: 'Calendar', icon: CalendarDays },
        { id: 'subjects', label: 'Subjects', icon: BookOpen },
        { id: 'timetable', label: 'Timetable', icon: Calendar },
        {
          id: 'assignments',
          label: 'Assignments',
          icon: CheckSquare,
          badge: pendingAssignmentsCount > 0 ? `${pendingAssignmentsCount}` : null,
        },
        { id: 'exams', label: 'Examinations', icon: Clock },
        { id: 'notes', label: 'Notes', icon: FileText },
      ],
    },
    {
      title: 'Academics',
      items: [
        { id: 'internal-marks', label: 'Internal Marks', icon: ClipboardList },
        { id: 'performance', label: 'Performance', icon: Award },
        { id: 'analytics', label: 'Analytics', icon: TrendingUp },
        {
          id: 'attendance',
          label: 'Attendance',
          icon: UserCheck,
          badge: attendanceIsWarning ? 'Alert' : null,
          badgeWarning: true,
        },
      ],
    },
    {
      title: 'Management',
      items: [
        {
          id: 'semesters',
          label: 'Semesters',
          icon: Layers,
          badge: semestersCount > 0 ? `${semestersCount}` : null,
        },
        { id: 'regulations', label: 'Academic Rules', icon: Scale },
      ],
    },
  ];

  const handleNavClick = (pageId: string) => {
    setProfileMenuOpen(false);
    onNavigate(pageId);
    if (onMobileClose) {
      onMobileClose();
    }
  };

  const handleOpenSettings = (section: SettingsSection) => {
    setProfileMenuOpen(false);
    if (onOpenSettingsSection) {
      onOpenSettingsSection(section);
    } else {
      onNavigate('settings');
    }
    if (onMobileClose) {
      onMobileClose();
    }
  };

  const profileMenuItems: Array<{
    id: SettingsSection;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'profile', label: 'Profile', desc: 'Student & institution details', icon: User },
    { id: 'appearance', label: 'Appearance', desc: 'Light & dark theme', icon: Palette },
    { id: 'preferences', label: 'Preferences', desc: 'Attendance & week policies', icon: Sliders },
    { id: 'backup', label: 'Backup & Recovery', desc: 'Snapshots, history & export', icon: HardDrive },
    { id: 'about', label: 'About CampusOS', desc: 'Version 1.1.0 · Offline-first', icon: Info },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-surface border-r border-border-subtle select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-3 h-14 border-b border-border-subtle shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center space-x-2.5 cursor-pointer group min-w-0 text-left focus:outline-none"
          title="CampusOS Dashboard"
        >
          <CampusOSLogo className="w-7 h-7 rounded-md transition-transform group-hover:scale-[1.03]" size={28} />
          {!isCollapsed && (
            <span className="font-semibold text-sm tracking-tight text-txt-primary leading-none">
              CampusOS
            </span>
          )}
        </button>

        {/* Desktop Collapse Button */}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden md:flex items-center justify-center w-7 h-7 rounded-md text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated transition-colors"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Grouped Navigation Links */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2 py-2.5">
        {navGroups.map((group, groupIdx) => (
          <div
            key={group.title}
            className={`space-y-0.5 ${
              groupIdx > 0 ? 'mt-2.5 pt-2.5 border-t border-border-subtle' : ''
            }`}
          >
            {!isCollapsed && (
              <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-txt-muted select-none">
                {group.title}
              </div>
            )}

            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentPage === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  title={isCollapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative w-full flex items-center h-8 rounded-lg text-xs transition-colors ${
                    isCollapsed ? 'justify-center px-0' : 'px-2.5'
                  } ${
                    isActive
                      ? 'bg-accent-subtle text-txt-primary font-medium border border-accent/25'
                      : 'text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated/70 font-normal border border-transparent'
                  }`}
                >
                  {isActive && !isCollapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-accent"
                    />
                  )}
                  <div className="relative shrink-0 flex items-center justify-center w-4 h-4">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-accent-text' : 'text-txt-secondary'}`} />
                    {isActive && isCollapsed && (
                      <span className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-accent" />
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="flex items-center justify-between w-full ml-2.5 min-w-0">
                      <span className="truncate">{item.label}</span>
                      <div className="flex items-center space-x-1.5 shrink-0 ml-1">
                        {item.badge && (
                          <span
                            className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded leading-none ${
                              item.badgeWarning
                                ? 'text-semantic-danger font-medium bg-semantic-danger-subtle'
                                : 'text-txt-muted bg-surface-elevated border border-border-subtle'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom-Left Student Profile Control + Settings Popover */}
      <div className="relative p-2 border-t border-border-subtle shrink-0" ref={profileRef}>
        {profileMenuOpen && (
          <div
            role="menu"
            aria-label="Profile and settings menu"
            className={`absolute bottom-full mb-2 z-50 rounded-xl bg-surface border border-border-default shadow-lg p-1.5 animate-fadeIn ${
              isCollapsed ? 'left-2 w-56' : 'left-2 right-2'
            }`}
          >
            <div className="px-2.5 py-1.5 border-b border-border-subtle mb-1">
              <p className="text-xs font-medium text-txt-primary truncate">
                {studentName?.trim() || 'Student'}
              </p>
              <p className="text-[10px] text-txt-muted truncate">
                {studentId?.trim() || 'Local Workspace'}
              </p>
            </div>
            {profileMenuItems.map((entry) => {
              const EntryIcon = entry.icon;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleOpenSettings(entry.id)}
                  className="w-full flex items-center space-x-2.5 px-2.5 py-1.5 rounded-lg text-left hover:bg-surface-elevated transition-colors"
                >
                  <EntryIcon className="w-3.5 h-3.5 text-txt-muted shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-txt-primary leading-tight">
                      {entry.label}
                    </div>
                    <div className="text-[10px] text-txt-muted truncate">
                      {entry.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setProfileMenuOpen((v) => !v)}
          aria-expanded={profileMenuOpen}
          aria-haspopup="menu"
          title="Open settings"
          className={`w-full flex items-center rounded-lg p-1.5 cursor-pointer transition-colors ${
            currentPage === 'settings' || profileMenuOpen
              ? 'bg-surface-elevated border border-border-subtle'
              : 'hover:bg-surface-elevated border border-transparent'
          } ${isCollapsed ? 'justify-center' : 'justify-between'}`}
        >
          <div className={`flex items-center min-w-0 ${isCollapsed ? '' : 'space-x-2.5'}`}>
            <div className="w-7 h-7 rounded-full bg-accent-subtle border border-accent/20 flex items-center justify-center font-semibold text-xs text-accent-text shrink-0">
              {(studentName?.trim() || 'Student').charAt(0).toUpperCase()}
            </div>
            {!isCollapsed && (
              <div className="flex flex-col min-w-0 text-left">
                <span className="text-xs font-medium text-txt-primary truncate">
                  {studentName?.trim() || 'Student'}
                </span>
                <span className="text-[10px] text-txt-muted truncate">
                  {studentId?.trim() || 'Preferences & Backups'}
                </span>
              </div>
            )}
          </div>
          {!isCollapsed && (
            <ChevronUp
              className={`w-3.5 h-3.5 text-txt-muted shrink-0 transition-transform ${
                profileMenuOpen ? 'rotate-180' : ''
              }`}
            />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-150 ease-out ${
          isCollapsed ? 'w-16' : 'w-56'
        }`}
      >
        <div
          className={`fixed top-0 bottom-0 left-0 z-30 transition-[width] duration-150 ease-out ${
            isCollapsed ? 'w-16' : 'w-56'
          }`}
        >
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {isMobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/60 animate-fadeIn"
          onClick={onMobileClose}
        >
          <div
            className="w-64 max-w-[80vw] h-full animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
