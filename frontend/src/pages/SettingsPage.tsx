import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Upload,
  Database,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  HardDrive,
  History,
  Lock,
  Layers,
  AlertTriangle,
  X,
  User,
  Palette,
  Sliders,
  Info,
} from 'lucide-react';
import {
  BackupConfig,
  BackupHistoryEntry,
  Semester,
  SemesterImportPreview,
  SettingsMap,
  StudentProfile,
} from '../types';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import { ConfirmModal } from '../components/ConfirmModal';
import { CampusOSLogo } from '../components/CampusOSLogo';
import { SettingsSection } from '../components/Sidebar';

interface SettingsPageProps {
  settings: SettingsMap;
  currentTheme: 'dark' | 'light';
  semesters?: Semester[];
  viewedSemesterId?: number | null;
  activeSection?: SettingsSection | null;
  playfulMessagesEnabled?: boolean;
  previousPageLabel?: string;
  onSelectSection?: (section: SettingsSection) => void;
  onBack?: () => void;
  onToggleTheme: (theme: 'dark' | 'light') => void;
  onTogglePlayfulMessages?: (enabled: boolean) => void;
  onUpdateSettings: (newSettings: Partial<SettingsMap>) => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onLaunchOnboarding?: () => void;
  onDataMutated?: () => Promise<void>;
}

const SETTINGS_NAV: Array<{
  id: SettingsSection;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
    { id: 'profile', label: 'Profile', description: 'Identity & institution', icon: User },
    { id: 'appearance', label: 'Appearance', description: 'Theme & visual surface', icon: Palette },
    { id: 'preferences', label: 'Preferences', description: 'Attendance, week & messages', icon: Sliders },
    { id: 'backup', label: 'Backup & Recovery', description: 'Snapshots, import & reset', icon: HardDrive },
    { id: 'about', label: 'About CampusOS', description: 'Version & offline privacy', icon: Info },
  ];

interface ThemePreviewProps {
  mode: 'dark' | 'light';
  selected: boolean;
  onSelect: () => void;
}

const ThemeMiniPreview: React.FC<ThemePreviewProps> = ({ mode, selected, onSelect }) => {
  const isDark = mode === 'dark';
  const bgApp = isDark ? 'bg-[#14151C]' : 'bg-[#F6F1E7]';
  const bgSidebar = isDark ? 'bg-[#1D1F2A] border-[#2B2E3D]' : 'bg-[#FFFFFF] border-[#E8E0CF]';
  const bgCard = isDark ? 'bg-[#1D1F2A] border-[#2B2E3D]' : 'bg-[#FFFFFF] border-[#E8E0CF]';
  const bgElev = isDark ? 'bg-[#262938]' : 'bg-[#F1EBDD]';
  const textPri = isDark ? 'bg-[#F2EFE8]' : 'bg-[#1C1B22]';
  const textSec = isDark ? 'bg-[#A5A4AE]' : 'bg-[#5B5A63]';
  const accentBg = isDark ? 'bg-[#8E9BFF]' : 'bg-[#2F3A8F]';
  const accentTint = isDark ? 'bg-[#8E9BFF]/18 border-[#8E9BFF]/35' : 'bg-[#2F3A8F]/10 border-[#2F3A8F]/30';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group rounded-xl p-3 text-left border transition-all focus:outline-none ${selected
        ? 'border-accent bg-accent-subtle/40 ring-1 ring-accent/30'
        : 'border-border-subtle bg-surface hover:border-border-default hover:bg-surface-elevated/40'
        }`}
    >
      {/* Miniature CampusOS Interface Frame */}
      <div
        className={`w-full h-32 rounded-lg border overflow-hidden flex ${bgApp} ${isDark ? 'border-white/15' : 'border-slate-300/80'
          }`}
        aria-hidden="true"
      >
        {/* Mini Sidebar */}
        <div className={`w-14 border-r p-2 flex flex-col justify-between shrink-0 ${bgSidebar}`}>
          <div className="space-y-1.5">
            <div className="flex items-center space-x-1 pb-1">
              <div className={`w-2.5 h-2.5 rounded-sm ${accentBg}`} />
              <div className={`h-1.5 w-6 rounded-full ${textPri} opacity-80`} />
            </div>
            <div className={`h-3 rounded px-1 flex items-center border ${accentTint}`}>
              <div className={`w-1.5 h-1.5 rounded-full ${accentBg} mr-1`} />
              <div className={`h-1 w-6 rounded-full ${textPri} opacity-90`} />
            </div>
            <div className="h-2.5 px-1 flex items-center">
              <div className={`w-1.5 h-1.5 rounded-full ${textSec} opacity-70 mr-1`} />
              <div className={`h-1 w-5 rounded-full ${textSec} opacity-60`} />
            </div>
            <div className="h-2.5 px-1 flex items-center">
              <div className={`w-1.5 h-1.5 rounded-full ${textSec} opacity-70 mr-1`} />
              <div className={`h-1 w-6 rounded-full ${textSec} opacity-60`} />
            </div>
          </div>
          <div className="flex items-center space-x-1 pt-1">
            <div className={`w-2.5 h-2.5 rounded-full ${accentTint}`} />
            <div className={`h-1 w-5 rounded-full ${textSec} opacity-70`} />
          </div>
        </div>

        {/* Mini Main Workspace */}
        <div className="flex-1 p-2.5 flex flex-col justify-between">
          <div className={`rounded-md border p-2 ${bgCard}`}>
            <div className={`h-1.5 w-16 rounded-full ${textPri} opacity-90`} />
            <div className={`h-1 w-24 rounded-full ${textSec} opacity-60 mt-1.5`} />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div className={`rounded-md border p-1.5 space-y-1.5 ${bgCard}`}>
              <div className={`h-1 w-8 rounded-full ${textSec} opacity-70`} />
              <div className={`h-1.5 w-full rounded-full ${bgElev} overflow-hidden`}>
                <div className={`h-full w-3/4 rounded-full ${accentBg}`} />
              </div>
            </div>
            <div className={`rounded-md border p-1.5 space-y-1 ${bgCard}`}>
              <div className={`h-1 w-10 rounded-full ${textSec} opacity-70`} />
              <div className={`h-1.5 w-6 rounded-full ${textPri} opacity-80`} />
            </div>
          </div>
        </div>
      </div>

      {/* Label & Active Badge */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-txt-primary">
            {isDark ? 'Dark Theme' : 'Light Theme'}
          </p>
          <p className="text-[11px] text-txt-secondary">
            {isDark ? 'Graphite surfaces for low-light focus' : 'Crisp daylight surfaces'}
          </p>
        </div>
        {selected ? (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-accent text-white shrink-0">
            <Check className="w-2.5 h-2.5" />
            <span>Active</span>
          </span>
        ) : (
          <span className="text-[11px] text-txt-muted group-hover:text-txt-primary transition-colors">
            Select
          </span>
        )}
      </div>
    </button>
  );
};

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  currentTheme,
  semesters = [],
  viewedSemesterId = null,
  activeSection = null,
  playfulMessagesEnabled = true,
  previousPageLabel = 'Workspace',
  onSelectSection,
  onBack,
  onToggleTheme,
  onTogglePlayfulMessages,
  onUpdateSettings,
  onResetDemoData,
  onLaunchOnboarding,
  onDataMutated,
}) => {
  const { success, error } = useToast();
  const [localSection, setLocalSection] = useState<SettingsSection>(activeSection || 'profile');

  useEffect(() => {
    if (activeSection) {
      setLocalSection(activeSection);
    }
  }, [activeSection]);

  const currentSection = localSection;

  // Full Student Profile State
  const initialProfile = useMemo<StudentProfile>(
    () => ({
      full_name: settings.student_name || '',
      preferred_name: '',
      roll_number: settings.student_id || '',
      register_number: '',
      email: '',
      institution: '',
      degree: settings.major || '',
      department: '',
      admission_year: '',
      academic_year: '',
      semester: '',
      university: '',
      attendance_target: parseFloat(settings.attendance_threshold) || 75.0,
      onboarding_completed: false,
    }),
    [settings]
  );

  const [profile, setProfile] = useState<StudentProfile>(initialProfile);
  const [savedProfileJson, setSavedProfileJson] = useState<string>(() => JSON.stringify(initialProfile));

  const [saving, setSaving] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [importing, setImporting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showSeedModal, setShowSeedModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);

  // Backup History, Auto-Backup Policy & Semester Export/Import
  const [backupConfig, setBackupConfig] = useState<BackupConfig | null>(null);
  const [savedBackupConfigJson, setSavedBackupConfigJson] = useState<string>('');
  const [backupHistory, setBackupHistory] = useState<BackupHistoryEntry[]>([]);
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const [savingBackupCfg, setSavingBackupCfg] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupHistoryEntry | null>(null);
  const [exportSemId, setExportSemId] = useState<string>(
    viewedSemesterId ? String(viewedSemesterId) : semesters[0]?.id ? String(semesters[0].id) : ''
  );
  const [semImportRaw, setSemImportRaw] = useState('');
  const [semImportPreview, setSemImportPreview] = useState<SemesterImportPreview | null>(null);
  const [semCustomName, setSemCustomName] = useState('');
  const [semImporting, setSemImporting] = useState(false);

  // Unsaved-change guard
  const [pendingTransition, setPendingTransition] = useState<(() => void) | null>(null);

  const isProfileDirty = JSON.stringify(profile) !== savedProfileJson;
  const isBackupConfigDirty =
    backupConfig !== null &&
    savedBackupConfigJson !== '' &&
    JSON.stringify(backupConfig) !== savedBackupConfigJson;

  const isSectionDirty =
    (currentSection === 'profile' && isProfileDirty) ||
    (currentSection === 'backup' && isBackupConfigDirty);

  const switchSectionDirect = (next: SettingsSection) => {
    setLocalSection(next);
    if (onSelectSection) {
      onSelectSection(next);
    }
  };

  const requestSectionChange = (next: SettingsSection) => {
    if (next === currentSection) return;
    if (isSectionDirty) {
      setPendingTransition(() => () => {
        if (currentSection === 'profile') {
          setProfile(JSON.parse(savedProfileJson));
        } else if (currentSection === 'backup' && savedBackupConfigJson) {
          setBackupConfig(JSON.parse(savedBackupConfigJson));
        }
        switchSectionDirect(next);
      });
      return;
    }
    switchSectionDirect(next);
  };

  const requestBack = () => {
    if (!onBack) return;
    if (isSectionDirty) {
      setPendingTransition(() => () => {
        onBack();
      });
      return;
    }
    onBack();
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = SETTINGS_NAV[(idx + 1) % SETTINGS_NAV.length].id;
      requestSectionChange(next);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = SETTINGS_NAV[(idx - 1 + SETTINGS_NAV.length) % SETTINGS_NAV.length].id;
      requestSectionChange(prev);
    }
  };

  const loadBackupState = async () => {
    try {
      const [cfg, hist] = await Promise.all([api.backup.config(), api.backup.history()]);
      setBackupConfig(cfg);
      setSavedBackupConfigJson(JSON.stringify(cfg));
      setBackupHistory(hist);
    } catch {
      // Optional in unit-test environments without backup routes mocked
    }
  };

  useEffect(() => {
    loadBackupState();
  }, []);

  useEffect(() => {
    api.profile
      .get()
      .then((p) => {
        if (p) {
          const loaded: StudentProfile = {
            ...p,
            full_name: p.full_name || settings.student_name || '',
            roll_number: p.roll_number || settings.student_id || '',
            degree: p.degree || settings.major || '',
            attendance_target: p.attendance_target || parseFloat(settings.attendance_threshold) || 75.0,
          };
          setProfile(loaded);
          setSavedProfileJson(JSON.stringify(loaded));
        }
      })
      .catch((err) => {
        console.warn('Could not load detailed profile:', err);
      });
  }, [settings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (!profile.full_name.trim()) {
        throw new Error('Full name cannot be empty');
      }
      await api.profile.update(profile);
      setSavedProfileJson(JSON.stringify(profile));
      await onUpdateSettings({
        student_name: profile.preferred_name?.trim() || profile.full_name.trim(),
        student_id: profile.roll_number || profile.register_number || '',
        major: profile.department || profile.degree || '',
        attendance_threshold: String(profile.attendance_target),
      });
      success('Profile updated', 'Your student credentials and academic profile have been saved.');
    } catch (err: any) {
      error('Failed to update profile', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferences = async () => {
    setSavingPrefs(true);
    try {
      await api.profile.update(profile);
      setSavedProfileJson(JSON.stringify(profile));
      await onUpdateSettings({
        attendance_threshold: String(profile.attendance_target),
      });
      success('Preferences updated', 'Your workspace preferences have been saved.');
    } catch (err: any) {
      error('Failed to update preferences', err.message);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleExportData = async () => {
    try {
      const data = await api.backup.export();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `campusos_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      success('Backup exported', 'Full campus database safely saved to local JSON archive.');
    } catch (err: any) {
      error('Export failed', err.message);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed.subjects && !parsed.settings) {
        throw new Error('Invalid backup file. Missing required CampusOS data structure.');
      }
      const res = await api.backup.import(parsed);
      success('Data restored', `${res.message}`);
      window.location.reload();
    } catch (err: any) {
      error('Import rejected', err.message || 'Invalid JSON format or corrupted archive');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleConfirmResetDemo = async () => {
    setShowSeedModal(false);
    setSeeding(true);
    try {
      await onResetDemoData();
      success('Demo data restored', 'Realistic coursework and demo dataset loaded.');
    } catch (err: any) {
      error('Seeding failed', err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleConfirmResetAllData = async () => {
    setShowResetModal(false);
    setResetting(true);
    try {
      await api.profile.resetData(true);
      success('All Data Reset', 'Local database has been wiped clean.');
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch (err: any) {
      error('Reset failed', err.message);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle">
        <div className="flex items-center space-x-3">
          {onBack && (
            <button
              type="button"
              onClick={requestBack}
              className="h-8 px-2.5 rounded-lg border border-border-subtle bg-surface hover:bg-surface-elevated text-xs font-medium text-txt-primary inline-flex items-center space-x-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-txt-secondary" />
              <span>Back to {previousPageLabel}</span>
            </button>
          )}
          <div>
            <h2 className="text-lg font-semibold text-txt-primary tracking-tight leading-tight">
              Settings
            </h2>
            <p className="text-xs text-txt-secondary">
              Local workspace configuration
            </p>
          </div>
        </div>

        {onLaunchOnboarding && (
          <button
            type="button"
            onClick={onLaunchOnboarding}
            className="h-8 px-3 rounded-lg border border-border-subtle bg-surface hover:bg-surface-elevated text-txt-primary text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent-text" />
            <span>Revisit Setup Wizard</span>
          </button>
        )}
      </div>

      {/* Native Desktop Two-Pane Layout */}
      <div className="flex flex-col md:flex-row gap-5 items-start">
        {/* Secondary Settings Navigation */}
        <nav
          role="tablist"
          aria-label="Settings sections"
          aria-orientation="vertical"
          className="w-full md:w-52 shrink-0 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible pb-1 md:pb-0"
        >
          {SETTINGS_NAV.map((item, idx) => {
            const Icon = item.icon;
            const selected = currentSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`settings-tab-${item.id}`}
                aria-selected={selected}
                aria-controls={`settings-panel-${item.id}`}
                onClick={() => requestSectionChange(item.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative flex items-center space-x-2.5 px-3 py-2 rounded-lg text-left transition-colors shrink-0 md:w-full border ${selected
                  ? 'bg-accent-subtle text-txt-primary border-accent/25 font-medium'
                  : 'text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated/70 border-transparent'
                  }`}
              >
                {selected && (
                  <span
                    aria-hidden="true"
                    className="hidden md:block absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-accent"
                  />
                )}
                <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-accent-text' : 'text-txt-secondary'}`} />
                <div className="min-w-0">
                  <div className="text-xs leading-tight">{item.label}</div>
                  <div className="hidden md:block text-[10.5px] text-txt-muted truncate mt-0.5">
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Active Section Content Panel */}
        <div
          role="tabpanel"
          id={`settings-panel-${currentSection}`}
          aria-labelledby={`settings-tab-${currentSection}`}
          className="flex-1 w-full min-w-0"
        >
          {/* SECTION 1: PROFILE */}
          {currentSection === 'profile' && (
            <div className="app-panel rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                <div>
                  <h3 className="text-sm font-medium text-txt-primary">Student Profile</h3>
                  <p className="text-xs text-txt-secondary mt-0.5">
                    Personal identity and institutional details used across your workspace
                  </p>
                </div>
                {isProfileDirty && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-semantic-warning-subtle text-semantic-warning">
                    Unsaved changes
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Full Name <span className="text-semantic-danger">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={profile.full_name}
                      onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Preferred Name (Used in Greetings)
                    </label>
                    <input
                      type="text"
                      value={profile.preferred_name || ''}
                      onChange={(e) => setProfile({ ...profile, preferred_name: e.target.value })}
                      placeholder="Nickname or preferred name"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Student Email
                    </label>
                    <input
                      type="email"
                      value={profile.email || ''}
                      onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                      placeholder="student@institution.edu"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Roll Number
                    </label>
                    <input
                      type="text"
                      value={profile.roll_number || ''}
                      onChange={(e) => setProfile({ ...profile, roll_number: e.target.value })}
                      placeholder="e.g. 21CS042"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Register Number
                    </label>
                    <input
                      type="text"
                      value={profile.register_number || ''}
                      onChange={(e) => setProfile({ ...profile, register_number: e.target.value })}
                      placeholder="e.g. 910021104042"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      College / Institution Name
                    </label>
                    <input
                      type="text"
                      value={profile.institution || ''}
                      onChange={(e) => setProfile({ ...profile, institution: e.target.value })}
                      placeholder="e.g. College of Engineering"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-border-subtle">
                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Degree / Programme
                    </label>
                    <input
                      type="text"
                      value={profile.degree || ''}
                      onChange={(e) => setProfile({ ...profile, degree: e.target.value })}
                      placeholder="e.g. B.Tech / B.E."
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Department / Branch
                    </label>
                    <input
                      type="text"
                      value={profile.department || ''}
                      onChange={(e) => setProfile({ ...profile, department: e.target.value })}
                      placeholder="e.g. Computer Science"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Current Semester
                    </label>
                    <input
                      type="text"
                      value={profile.semester || ''}
                      onChange={(e) => setProfile({ ...profile, semester: e.target.value })}
                      placeholder="e.g. Semester 5"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Admission Year
                    </label>
                    <input
                      type="text"
                      value={profile.admission_year || ''}
                      onChange={(e) => setProfile({ ...profile, admission_year: e.target.value })}
                      placeholder="e.g. 2022"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      Academic Year
                    </label>
                    <input
                      type="text"
                      value={profile.academic_year || ''}
                      onChange={(e) => setProfile({ ...profile, academic_year: e.target.value })}
                      placeholder="e.g. 2024–2025"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-txt-secondary mb-1">
                      University / Affiliation
                    </label>
                    <input
                      type="text"
                      value={profile.university || ''}
                      onChange={(e) => setProfile({ ...profile, university: e.target.value })}
                      placeholder="e.g. State Technical University"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-border-subtle">
                  <span className="text-[11px] text-txt-muted">
                    Stored locally on your device only.
                  </span>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Profile Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SECTION 2: APPEARANCE */}
          {currentSection === 'appearance' && (
            <div className="app-panel rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-border-subtle">
                <h3 className="text-sm font-medium text-txt-primary">Appearance</h3>
                <p className="text-xs text-txt-secondary mt-0.5">
                  Choose your preferred CampusOS surface theme. Changes apply immediately and persist across restarts.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ThemeMiniPreview
                  mode="dark"
                  selected={currentTheme === 'dark'}
                  onSelect={() => onToggleTheme('dark')}
                />
                <ThemeMiniPreview
                  mode="light"
                  selected={currentTheme === 'light'}
                  onSelect={() => onToggleTheme('light')}
                />
              </div>
            </div>
          )}

          {/* SECTION 3: PREFERENCES */}
          {currentSection === 'preferences' && (
            <div className="app-panel rounded-xl p-5 space-y-5">
              <div className="pb-3 border-b border-border-subtle">
                <h3 className="text-sm font-medium text-txt-primary">Preferences</h3>
                <p className="text-xs text-txt-secondary mt-0.5">
                  Configure attendance targets, calendar week layout, and dashboard behaviour
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-lg bg-surface-elevated/50 border border-border-subtle space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="pref-attendance-threshold"
                        className="text-xs font-medium text-txt-primary"
                      >
                        Default Attendance Threshold
                      </label>
                      <span className="text-xs font-mono tabular-nums font-semibold text-accent-text">
                        {profile.attendance_target}%
                      </span>
                    </div>
                    <input
                      id="pref-attendance-threshold"
                      type="range"
                      min="50"
                      max="95"
                      step="1"
                      value={profile.attendance_target}
                      onChange={(e) =>
                        setProfile({ ...profile, attendance_target: parseFloat(e.target.value) })
                      }
                      className="w-full accent-accent"
                    />
                    <p className="text-[11px] text-txt-secondary">
                      Subjects below this threshold show attendance alerts unless overridden per course.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-surface-elevated/50 border border-border-subtle space-y-2">
                    <label
                      htmlFor="pref-week-start"
                      className="block text-xs font-medium text-txt-primary"
                    >
                      Week Starts On
                    </label>
                    <select
                      id="pref-week-start"
                      value={settings.week_start || 'monday'}
                      onChange={(e) => onUpdateSettings({ week_start: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    >
                      <option value="monday">Monday (ISO Standard)</option>
                      <option value="sunday">Sunday</option>
                    </select>
                    <p className="text-[11px] text-txt-secondary">
                      Used by the Calendar and Weekly Timetable views.
                    </p>
                  </div>
                </div>

                {/* Playful Dashboard Messages Toggle */}
                <div className="p-3.5 rounded-lg bg-surface-elevated/50 border border-border-subtle flex items-center justify-between gap-4">
                  <div>
                    <label
                      htmlFor="pref-playful-messages"
                      className="text-xs font-medium text-txt-primary block"
                    >
                      Playful Messages
                    </label>
                    <p className="text-[11px] text-txt-secondary mt-0.5">
                      Show witty, context-aware supporting lines beneath your Dashboard greeting.
                    </p>
                  </div>
                  <button
                    id="pref-playful-messages"
                    type="button"
                    role="switch"
                    aria-checked={playfulMessagesEnabled}
                    onClick={() => onTogglePlayfulMessages?.(!playfulMessagesEnabled)}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${playfulMessagesEnabled ? 'bg-accent' : 'bg-border-default'
                      }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${playfulMessagesEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                    />
                  </button>
                </div>

                <div className="flex justify-end pt-2 border-t border-border-subtle">
                  <button
                    type="button"
                    disabled={savingPrefs}
                    onClick={handleSavePreferences}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-50"
                  >
                    {savingPrefs ? 'Saving...' : 'Save Preferences'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: BACKUP & RECOVERY */}
          {currentSection === 'backup' && (
            <div className="space-y-4">
              <div className="app-panel rounded-xl p-5 space-y-4">
                <div className="flex items-center space-x-2.5 pb-3 border-b border-border-subtle">
                  <Database className="w-4 h-4 text-accent-text" />
                  <div>
                    <h3 className="text-sm font-medium text-txt-primary">Data Management &amp; Persistence</h3>
                    <p className="text-xs text-txt-secondary">
                      Export portable JSON backups, restore archives, or reset your local database
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-lg border border-border-subtle bg-surface flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center space-x-1.5 text-xs font-medium text-txt-primary">
                        <Download className="w-4 h-4 text-txt-secondary" />
                        <span>Export Backup</span>
                      </div>
                      <p className="text-xs text-txt-secondary mt-1 leading-relaxed">
                        Download a JSON archive of all semesters, courses, timetable, and notes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportData}
                      className="w-full py-1.5 text-xs font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors"
                    >
                      Export JSON
                    </button>
                  </div>

                  <div className="p-3.5 rounded-lg border border-border-subtle bg-surface flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center space-x-1.5 text-xs font-medium text-txt-primary">
                        <Upload className="w-4 h-4 text-txt-secondary" />
                        <span>Restore Backup</span>
                      </div>
                      <p className="text-xs text-txt-secondary mt-1 leading-relaxed">
                        Upload a verified CampusOS backup JSON file to restore your coursework.
                      </p>
                    </div>
                    <label className="w-full py-1.5 text-xs font-medium text-center text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors cursor-pointer">
                      <span>{importing ? 'Restoring...' : 'Upload File'}</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportFile}
                        disabled={importing}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="p-3.5 rounded-lg border border-border-subtle bg-surface flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center space-x-1.5 text-xs font-medium text-txt-primary">
                        <RotateCcw className="w-4 h-4 text-txt-secondary" />
                        <span>Demo Dataset</span>
                      </div>
                      <p className="text-xs text-txt-secondary mt-1 leading-relaxed">
                        Populate sample courses, timetable slots, assignments, and exams.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSeedModal(true)}
                      disabled={seeding}
                      className="w-full py-1.5 text-xs font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors"
                    >
                      {seeding ? 'Seeding...' : 'Load Demo Data'}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-lg border border-semantic-danger/25 bg-semantic-danger-subtle flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center space-x-1.5 text-xs font-medium text-semantic-danger">
                        <Trash2 className="w-4 h-4" />
                        <span>Reset All Data</span>
                      </div>
                      <p className="text-xs text-txt-secondary mt-1 leading-relaxed">
                        Permanently wipes all local academic records and resets onboarding.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowResetModal(true)}
                      disabled={resetting}
                      className="w-full py-1.5 text-xs font-medium text-semantic-danger bg-semantic-danger/10 hover:bg-semantic-danger/20 border border-semantic-danger/30 rounded-lg transition-colors"
                    >
                      {resetting ? 'Resetting...' : 'Reset Local Data'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="app-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
                  <div className="flex items-center space-x-2.5">
                    <HardDrive className="w-4 h-4 text-accent-text" />
                    <div>
                      <h3 className="text-sm font-medium text-txt-primary">
                        Local Snapshot History &amp; Retention
                      </h3>
                      <p className="text-xs text-txt-secondary">
                        Verified SQLite/JSON snapshots, scheduled auto-backups, and single-semester portability
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={creatingSnapshot}
                      onClick={async () => {
                        setCreatingSnapshot(true);
                        try {
                          await api.backup.createSnapshot({ format_type: 'sqlite', notes: 'Manual SQLite snapshot' });
                          await loadBackupState();
                          success('Snapshot Verified', 'Manual SQLite backup created and verified.');
                        } catch (err: any) {
                          error('Backup Failed', err?.message || 'Unable to create verified backup');
                        } finally {
                          setCreatingSnapshot(false);
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-accent hover:bg-accent-hover text-white disabled:opacity-50"
                    >
                      {creatingSnapshot ? 'Verifying...' : 'Create SQLite Snapshot'}
                    </button>
                    <button
                      type="button"
                      disabled={creatingSnapshot}
                      onClick={async () => {
                        setCreatingSnapshot(true);
                        try {
                          await api.backup.createSnapshot({ format_type: 'json', notes: 'Manual JSON snapshot' });
                          await loadBackupState();
                          success('JSON Snapshot Saved', 'Portable JSON snapshot written and verified.');
                        } catch (err: any) {
                          error('Backup Failed', err?.message || 'Unable to create JSON snapshot');
                        } finally {
                          setCreatingSnapshot(false);
                        }
                      }}
                      className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary disabled:opacity-50"
                    >
                      Create JSON Snapshot
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle flex items-start space-x-2 text-xs text-txt-secondary">
                  <AlertTriangle className="w-4 h-4 text-semantic-warning shrink-0 mt-0.5" />
                  <span>
                    {backupConfig?.local_drive_notice ||
                      'Local backups are stored on this device and do not protect against physical drive failure.'}{' '}
                    {backupConfig?.effective_backup_dir && (
                      <span className="font-mono text-[11px] text-txt-muted block mt-0.5">
                        Active folder: {backupConfig.effective_backup_dir}
                      </span>
                    )}
                  </span>
                </div>

                {backupConfig && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end p-3.5 rounded-lg bg-surface border border-border-subtle">
                    <label className="flex items-center space-x-2 text-xs text-txt-primary cursor-pointer pb-1.5">
                      <input
                        type="checkbox"
                        checked={backupConfig.auto_backup_enabled}
                        onChange={(e) =>
                          setBackupConfig({ ...backupConfig, auto_backup_enabled: e.target.checked })
                        }
                      />
                      <span>Enable Auto-Backup</span>
                    </label>

                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">Interval (Hours)</label>
                      <input
                        type="number"
                        min="1"
                        max="720"
                        value={backupConfig.auto_backup_interval_hours}
                        onChange={(e) =>
                          setBackupConfig({
                            ...backupConfig,
                            auto_backup_interval_hours: Math.max(1, parseInt(e.target.value || '24', 10)),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">Auto Retention Count</label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={backupConfig.backup_retention_count}
                        onChange={(e) =>
                          setBackupConfig({
                            ...backupConfig,
                            backup_retention_count: Math.max(1, parseInt(e.target.value || '10', 10)),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                      />
                    </div>

                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="block text-[11px] text-txt-secondary mb-1">Custom Folder (Optional)</label>
                        <input
                          type="text"
                          value={backupConfig.custom_backup_dir}
                          onChange={(e) =>
                            setBackupConfig({ ...backupConfig, custom_backup_dir: e.target.value })
                          }
                          placeholder="Default AppData"
                          className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingBackupCfg}
                        onClick={async () => {
                          setSavingBackupCfg(true);
                          try {
                            const updated = await api.backup.updateConfig({
                              auto_backup_enabled: backupConfig.auto_backup_enabled,
                              auto_backup_interval_hours: backupConfig.auto_backup_interval_hours,
                              backup_retention_count: backupConfig.backup_retention_count,
                              custom_backup_dir: backupConfig.custom_backup_dir,
                            });
                            setBackupConfig(updated);
                            setSavedBackupConfigJson(JSON.stringify(updated));
                            await loadBackupState();
                            success('Backup Policy Saved', 'Retention and auto-backup settings updated.');
                          } catch (err: any) {
                            error('Invalid Backup Policy', err?.message || 'Unable to update backup policy');
                          } finally {
                            setSavingBackupCfg(false);
                          }
                        }}
                        className="self-end px-3 py-1.5 text-xs font-medium rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
                      >
                        {savingBackupCfg ? '...' : 'Save'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center space-x-2 text-xs font-medium text-txt-secondary">
                    <History className="w-3.5 h-3.5" />
                    <span>Verified Backup History ({backupHistory.length})</span>
                  </div>
                  {backupHistory.length === 0 ? (
                    <p className="text-xs text-txt-secondary py-2">
                      No local snapshots recorded yet. Manual snapshots are marked protected and never auto-pruned.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-border-subtle rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[11px] text-txt-secondary bg-surface-elevated border-b border-border-subtle">
                          <tr>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3">Format</th>
                            <th className="py-2 px-3">Size</th>
                            <th className="py-2 px-3">SHA-256</th>
                            <th className="py-2 px-3">Created</th>
                            <th className="py-2 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                          {backupHistory.slice(0, 10).map((b) => (
                            <tr key={b.id} className="hover:bg-surface-elevated/40">
                              <td className="py-2 px-3 capitalize">
                                <span className="font-medium text-txt-primary">{b.backup_type.replace('_', ' ')}</span>
                                {b.is_protected && (
                                  <span
                                    className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-surface-elevated border border-border-subtle text-txt-secondary"
                                    title="Protected from automatic retention pruning"
                                  >
                                    <Lock className="w-2.5 h-2.5 mr-0.5" /> Protected
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono uppercase">{b.format_type}</td>
                              <td className="py-2 px-3 font-mono tabular-nums">{(b.file_size_bytes / 1024).toFixed(1)} KB</td>
                              <td className="py-2 px-3 font-mono text-txt-muted">{b.checksum.slice(0, 12)}…</td>
                              <td className="py-2 px-3 text-txt-secondary font-mono">
                                {new Date(b.created_at).toLocaleString()}
                              </td>
                              <td className="py-2 px-3 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => setRestoreTarget(b)}
                                  className="text-accent-text hover:underline font-medium"
                                >
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.backup.deleteHistory(b.id);
                                    await loadBackupState();
                                  }}
                                  className="text-semantic-danger hover:underline"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {semesters.length > 0 && (
                  <div className="pt-4 border-t border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                      <Layers className="w-4 h-4 text-txt-secondary shrink-0" />
                      <div className="text-xs">
                        <p className="font-medium text-txt-primary">Semester-Scoped Export &amp; Import</p>
                        <p className="text-txt-secondary">
                          Export one semester with all coursework (distinct from regulation-only profile sharing).
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Select semester to export"
                        value={exportSemId || String(viewedSemesterId || semesters[0].id)}
                        onChange={(e) => setExportSemId(e.target.value)}
                        className="px-2.5 py-1.5 text-xs app-input rounded-lg"
                      >
                        {semesters.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          const sid = parseInt(exportSemId || String(viewedSemesterId || semesters[0].id), 10);
                          try {
                            const pkg = await api.backup.exportSemester(sid);
                            const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `campusos_semester_${sid}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                            success('Semester Exported', `Semester package downloaded.`);
                          } catch (err: any) {
                            error('Export Failed', err?.message || 'Unable to export semester');
                          }
                        }}
                        className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
                      >
                        Export Semester JSON
                      </button>
                      <label className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary cursor-pointer">
                        <span>Import Semester JSON</span>
                        <input
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const txt = await f.text();
                            e.target.value = '';
                            setSemImportRaw(txt);
                            try {
                              const prev = await api.backup.previewSemesterImport(txt);
                              setSemImportPreview(prev);
                              setSemCustomName(prev.semester_name || '');
                            } catch (err: any) {
                              error('Preview Failed', err?.message || 'Invalid semester export file');
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 5: ABOUT CAMPUSOS */}
          {currentSection === 'about' && (
            <div className="space-y-4">
              <div className="app-panel rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                  <div className="flex items-center space-x-3">
                    <CampusOSLogo className="w-10 h-10 rounded-lg" size={40} />
                    <div>
                      <h3 className="text-sm font-semibold text-txt-primary">About CampusOS</h3>
                      <p className="text-xs text-txt-secondary">
                        Your entire academic life. On your device. Under your control.
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-accent-subtle text-accent-text border border-accent/20">
                    v1.2.0
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-txt-secondary block">Release</span>
                    <span className="text-txt-primary font-medium mt-0.5 block">Design &amp; Experience Update</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-txt-secondary block">Storage Engine</span>
                    <span className="text-txt-primary font-medium mt-0.5 block">Local SQLite (Schema v6)</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-txt-secondary block">Privacy &amp; Network</span>
                    <span className="text-txt-primary font-medium mt-0.5 block">100% Offline · Zero Telemetry</span>
                  </div>
                </div>
              </div>

              <div className="app-panel rounded-xl p-5 border-l-4 border-semantic-success space-y-2">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-semantic-success shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-txt-primary">
                      Offline-First &amp; Local Data Privacy
                    </h4>
                    <p className="text-xs text-txt-secondary leading-relaxed">
                      CampusOS runs entirely on your computer. All personal profile information, enrolled subjects, timetable slots, assignments, attendance logs, grades, and notes are saved directly inside your operating system&apos;s per-user data directory in a local SQLite database.
                    </p>
                    <p className="text-[11px] text-txt-muted font-mono">
                      Database location: %APPDATA%\CampusOS\campusos.db (Zero cloud telemetry, zero external servers).
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Semester Import Preview Modal */}
      {semImportPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-lg w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">Semester Import Preview</h3>
              <button
                type="button"
                onClick={() => setSemImportPreview(null)}
                className="text-txt-muted hover:text-txt-primary p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!semImportPreview.valid ? (
              <div className="p-3 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger space-y-1">
                {semImportPreview.errors.map((er, i) => (
                  <p key={i}>{er}</p>
                ))}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-txt-secondary mb-1">Target Semester Name</label>
                  <input
                    type="text"
                    value={semCustomName}
                    onChange={(e) => setSemCustomName(e.target.value)}
                    className="w-full px-3 py-1.5 app-input rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-surface-elevated border border-border-subtle font-mono text-[11px]">
                  {Object.entries(semImportPreview.counts).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-txt-muted">{k}:</span>
                      <span className="text-txt-primary">{v}</span>
                    </div>
                  ))}
                </div>

                {semImportPreview.warnings.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 space-y-1">
                    {semImportPreview.warnings.map((w, i) => (
                      <p key={i}>• {w}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSemImportPreview(null)}
                className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated text-txt-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!semImportPreview.valid || semImporting}
                onClick={async () => {
                  setSemImporting(true);
                  try {
                    const res = await api.backup.commitSemesterImport({
                      payload: semImportRaw,
                      confirm: true,
                      custom_semester_name: semCustomName.trim() || null,
                    });
                    setSemImportPreview(null);
                    success('Semester Imported', `"${res.semester_name}" imported (${res.subjects_count} courses).`);
                    if (onDataMutated) await onDataMutated();
                  } catch (err: any) {
                    error('Semester Import Failed', err?.message || 'Unable to import semester');
                  } finally {
                    setSemImporting(false);
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-accent text-white disabled:opacity-50"
              >
                {semImporting ? 'Importing...' : 'Confirm Semester Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Confirmation Modal */}
      <ConfirmModal
        isOpen={pendingTransition !== null}
        title="Unsaved Changes"
        message="You have unsaved edits in this settings section. Discard your changes and continue?"
        confirmText="Discard Changes"
        isDanger
        onCancel={() => setPendingTransition(null)}
        onConfirm={() => {
          const fn = pendingTransition;
          setPendingTransition(null);
          fn?.();
        }}
      />

      {/* Confirmation Modal for Snapshot Restore */}
      <ConfirmModal
        isOpen={restoreTarget !== null}
        title="Restore Verified Snapshot"
        message={`Restore your database from backup #${restoreTarget?.id} (${restoreTarget?.backup_type})? A pre-restore snapshot will be created automatically before restoring.`}
        confirmText="Restore Snapshot"
        isDanger
        onCancel={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!restoreTarget) return;
          try {
            await api.backup.restoreSnapshot(restoreTarget.id);
            setRestoreTarget(null);
            success('Snapshot Restored', 'Verified backup snapshot restored safely.');
            window.location.reload();
          } catch (err: any) {
            setRestoreTarget(null);
            error('Restore Failed', err?.message || 'Unable to restore snapshot');
          }
        }}
      />

      {/* Confirmation Modal for Reset Demo */}
      <ConfirmModal
        isOpen={showSeedModal}
        title="Load Demo Dataset"
        message="This will populate your local database with sample engineering courses, timetable, exams, and attendance logs. Existing data will be overwritten."
        confirmText="Load Demo Data"
        isDanger={false}
        onConfirm={handleConfirmResetDemo}
        onCancel={() => setShowSeedModal(false)}
      />

      {/* Confirmation Modal for Reset All Data */}
      <ConfirmModal
        isOpen={showResetModal}
        title="Reset All Local Data"
        message="Are you sure you want to permanently erase all local subjects, timetable schedules, assignments, exams, attendance logs, and student profiles? This action cannot be undone."
        confirmText="Yes, Wipe All Data"
        isDanger={true}
        onConfirm={handleConfirmResetAllData}
        onCancel={() => setShowResetModal(false)}
      />
    </div>
  );
};
