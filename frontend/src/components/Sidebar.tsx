import React, { useState, useRef, useEffect } from 'react';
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
} from 'lucide-react';
import { CampusOSLogo } from './CampusOSLogo';
import { ProfileAvatar } from './ProfileAvatar';

export type PrimarySection = 'today' | 'classes' | 'work' | 'progress' | 'setup';
export type SettingsSection = 'profile' | 'appearance' | 'preferences' | 'backup' | 'about';

interface SidebarProps {
  currentSection: PrimarySection | null;
  onSelectSection: (section: PrimarySection) => void;
  onOpenSettingsSection?: (section: SettingsSection) => void;
  onOpenAvatarPicker?: () => void;
  isInSettings?: boolean;
  studentName?: string;
  studentId?: string;
  avatarMode?: 'initials' | 'builtin' | 'upload';
  avatarId?: string | null;
  avatarInitialsColor?: string | null;
  avatarImageData?: string | null;
  pendingAssignmentsCount?: number;
  attendanceIsWarning?: boolean;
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
  { id: 'setup', label: 'Setup', sublabel: 'Academic configuration', icon: Sliders },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  onOpenSettingsSection,
  onOpenAvatarPicker,
  isInSettings = false,
  studentName = '',
  studentId = '',
  avatarMode = 'initials',
  avatarId = null,
  avatarInitialsColor = '#2F3A8F',
  avatarImageData = null,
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

  const profileMenuItems: Array<{
    id: SettingsSection;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: 'profile', label: 'Profile', desc: 'Name & institution details', icon: User },
    { id: 'appearance', label: 'Appearance', desc: 'Light, dark & system theme', icon: Palette },
    { id: 'preferences', label: 'Preferences', desc: 'Week start & dashboard messages', icon: Sliders },
    { id: 'backup', label: 'Backup & Recovery', desc: 'Snapshots, history & export', icon: HardDrive },
    { id: 'about', label: 'About CampusOS', desc: 'Version 1.2.0 · Offline-first', icon: Info },
  ];

  const displayName = studentName?.trim() || 'Student';
  const displayId = studentId?.trim() || 'Local Workspace';

  return (
    <>
      {/* Desktop & Tablet Sidebar: 232px on >=1200px, 72px icon rail on 900-1199px */}
      <aside
        aria-label="Primary navigation"
        className="hidden min-[900px]:flex flex-col shrink-0 w-[72px] xl:w-[232px] bg-[var(--surface)] border-r border-[var(--border)] select-none"
      >
        <div className="fixed top-0 bottom-0 left-0 z-30 flex flex-col w-[72px] xl:w-[232px] bg-[var(--surface)] border-r border-[var(--border)]">
          {/* Brand */}
          <div className="px-3 xl:px-5 pt-6 pb-5 flex items-center justify-center xl:justify-start">
            <button
              type="button"
              onClick={() => onSelectSection('today')}
              className="flex items-center gap-3 min-h-[44px] text-left rounded-[14px] focus:outline-none"
              title="CampusOS"
            >
              <CampusOSLogo className="w-8 h-8 rounded-[10px]" size={32} />
              <span className="hidden xl:inline font-display font-bold text-[19px] tracking-tight text-[var(--ink)]">
                CampusOS
              </span>
            </button>
          </div>

          {/* 5 Primary Nav Items */}
          <nav className="flex-1 px-2.5 xl:px-3 space-y-1.5 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = currentSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onSelectSection(item.id);
                  }}
                  title={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] rounded-[14px] px-2 xl:px-3.5 py-2.5 flex items-center justify-center xl:justify-start gap-3 transition-colors duration-150 ${
                    isActive
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 shrink-0 ${
                      isActive ? 'text-[var(--primary-ink)]' : 'text-[var(--ink-2)]'
                    }`}
                    strokeWidth={1.8}
                  />
                  <div className="hidden xl:block min-w-0 text-left">
                    <div className="text-[14px] font-semibold leading-tight">{item.label}</div>
                    <div
                      className={`text-[12px] leading-tight mt-0.5 ${
                        isActive ? 'text-[var(--primary-ink)]/85' : 'text-[var(--muted)]'
                      }`}
                    >
                      {item.sublabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Bottom User Profile Chip */}
          <div className="relative p-2.5 xl:p-3 border-t border-[var(--border)]" ref={profileRef}>
            {profileMenuOpen && (
              <div
                role="menu"
                aria-label="Profile and settings menu"
                style={{ boxShadow: 'var(--shadow-pop)' }}
                className="absolute bottom-full mb-2 left-2.5 w-60 z-50 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-2 animate-fadeIn"
              >
                <div className="px-3 py-2 border-b border-[var(--border)] mb-1 flex items-center gap-2.5">
                  <ProfileAvatar
                    name={displayName}
                    avatarMode={avatarMode}
                    avatarId={avatarId}
                    avatarInitialsColor={avatarInitialsColor}
                    avatarImageData={avatarImageData}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--ink)] truncate">{displayName}</p>
                    <p className="text-[12px] text-[var(--muted)] truncate">{displayId}</p>
                  </div>
                </div>
                {onOpenAvatarPicker && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenAvatarPicker();
                    }}
                    className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-[12px] text-left hover:bg-[var(--surface-hover)] transition-colors mb-1 border-b border-[var(--border)] pb-2.5"
                  >
                    <Camera className="w-4 h-4 text-[var(--primary)] shrink-0" strokeWidth={1.8} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--ink)] leading-tight">
                        Change Profile Picture
                      </div>
                      <div className="text-[12px] text-[var(--muted)] truncate">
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
                        onOpenSettingsSection?.(entry.id);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-[12px] text-left hover:bg-[var(--surface-hover)] transition-colors"
                    >
                      <EntryIcon className="w-4 h-4 text-[var(--ink-2)] shrink-0" strokeWidth={1.8} />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--ink)] leading-tight">
                          {entry.label}
                        </div>
                        <div className="text-[12px] text-[var(--muted)] truncate">{entry.desc}</div>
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
              title="Open profile & settings"
              className={`w-full min-h-[44px] rounded-[14px] px-2 xl:px-3 py-2 flex items-center justify-center xl:justify-between gap-2.5 transition-colors ${
                isInSettings
                  ? 'bg-[var(--primary-bg)] ring-1 ring-[var(--primary)]/35'
                  : 'hover:bg-[var(--surface-hover)]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ProfileAvatar
                  name={displayName}
                  avatarMode={avatarMode}
                  avatarId={avatarId}
                  avatarInitialsColor={avatarInitialsColor}
                  avatarImageData={avatarImageData}
                  size="sm"
                />
                <div className="hidden xl:block min-w-0 text-left">
                  <div className="text-[13px] font-semibold text-[var(--ink)] truncate">
                    {displayName}
                  </div>
                  <div className="text-[12px] text-[var(--muted)] truncate">{displayId}</div>
                </div>
              </div>
              <ChevronUp
                className={`hidden xl:block w-4 h-4 text-[var(--muted)] shrink-0 transition-transform ${
                  profileMenuOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={1.8}
              />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar (< 900px) */}
      <nav
        aria-label="Mobile navigation"
        className="min-[900px]:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--surface)] border-t border-[var(--border)] px-2 py-1.5 flex items-center justify-around"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = currentSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] px-3 py-1 rounded-[14px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive ? 'text-[var(--primary)] font-semibold' : 'text-[var(--muted)]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={1.8} />
              <span className="text-[12px] leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
