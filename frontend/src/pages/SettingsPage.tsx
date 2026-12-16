import React, { useState, useEffect, useMemo } from 'react';
import {
  Camera,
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
} from 'lucide-react';
import {
  AcademicRegulationProfile,
  BackupConfig,
  BackupHistoryEntry,
  MotionPreference,
  Semester,
  SemesterImportPreview,
  SettingsMap,
  StudentProfile,
} from '../types';
import { AcademicRulesPage } from './AcademicRulesPage';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import { ConfirmModal } from '../components/ConfirmModal';
import { CampusOSLogo } from '../components/CampusOSLogo';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { Button, Card, SegmentedTabs } from '../components/ui';
import { SettingsSection } from '../components/Sidebar';

export type ThemeMode = 'light' | 'dark' | 'system';

interface SettingsPageProps {
  settings: SettingsMap;
  currentTheme: ThemeMode;
  profileData?: StudentProfile | null;
  semesters?: Semester[];
  viewedSemesterId?: number | null;
  activeSection?: SettingsSection | null;
  playfulMessagesEnabled?: boolean;
  previousPageLabel?: string;
  onSelectSection?: (section: SettingsSection) => void;
  onBack?: () => void;
  onToggleTheme: (theme: ThemeMode) => void;
  motionPreference?: MotionPreference;
  onChangeMotion?: (pref: MotionPreference) => void;
  onTogglePlayfulMessages?: (enabled: boolean) => void;
  onOpenAvatarPicker?: () => void;
  onUpdateSettings: (newSettings: Partial<SettingsMap>) => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onLaunchOnboarding?: () => void;
  onDataMutated?: () => Promise<void>;
  regulationProfiles?: AcademicRegulationProfile[];
  onRefreshRegulations?: () => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const ThemePreviewCard: React.FC<{
  mode: ThemeMode;
  label: string;
  desc: string;
  selected: boolean;
  onSelect: () => void;
}> = ({ mode, label, desc, selected, onSelect }) => {
  const isDark = mode === 'dark';
  const isSystem = mode === 'system';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`text-left rounded-[22px] p-5 border transition-colors flex flex-col justify-between gap-4 ${
        selected
          ? 'border-[var(--primary)] bg-[var(--primary-bg)]/45 ring-2 ring-[var(--primary-tint)]'
          : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
      }`}
    >
      <div
        aria-hidden="true"
        className={`w-full h-28 rounded-[14px] border overflow-hidden flex ${
          isDark
            ? 'bg-[#14151C] border-[#2B2E3D]'
            : isSystem
            ? 'bg-gradient-to-r from-[#F6F1E7] via-[#F6F1E7] to-[#14151C] border-[var(--border-strong)]'
            : 'bg-[#F6F1E7] border-[#E8E0CF]'
        }`}
      >
        <div
          className={`w-12 border-r p-2 flex flex-col gap-1.5 ${
            isDark ? 'bg-[#1D1F2A] border-[#2B2E3D]' : 'bg-[#FFFFFF] border-[#E8E0CF]'
          }`}
        >
          <div className="w-4 h-4 rounded-[6px] bg-[#E8A33D]" />
          <div className={`h-2.5 rounded-full ${isDark ? 'bg-[#8E9BFF]' : 'bg-[#2F3A8F]'}`} />
          <div className={`h-2 rounded-full opacity-40 ${isDark ? 'bg-[#A5A4AE]' : 'bg-[#5B5A63]'}`} />
          <div className={`h-2 rounded-full opacity-40 ${isDark ? 'bg-[#A5A4AE]' : 'bg-[#5B5A63]'}`} />
        </div>
        <div className="flex-1 p-2.5 flex flex-col justify-between">
          <div
            className={`rounded-[10px] border p-2 ${
              isDark ? 'bg-[#1D1F2A] border-[#2B2E3D]' : 'bg-[#FFFFFF] border-[#E8E0CF]'
            }`}
          >
            <div className={`h-2 w-16 rounded-full ${isDark ? 'bg-[#F2EFE8]' : 'bg-[#1C1B22]'}`} />
            <div
              className={`h-1.5 w-24 rounded-full mt-1.5 opacity-60 ${
                isDark ? 'bg-[#A5A4AE]' : 'bg-[#5B5A63]'
              }`}
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div
              className={`h-7 rounded-[10px] border ${
                isDark ? 'bg-[#1D1F2A] border-[#2B2E3D]' : 'bg-[#FFFFFF] border-[#E8E0CF]'
              }`}
            />
            <div
              className={`h-7 rounded-[10px] border ${
                isDark ? 'bg-[#1D1F2A] border-[#2B2E3D]' : 'bg-[#FFFFFF] border-[#E8E0CF]'
              }`}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[15px] font-semibold text-[var(--ink)]">{label}</div>
          <div className="text-[13px] text-[var(--muted)]">{desc}</div>
        </div>
        {selected && (
          <span className="w-6 h-6 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
          </span>
        )}
      </div>
    </button>
  );
};

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  currentTheme,
  profileData = null,
  semesters = [],
  viewedSemesterId = null,
  activeSection = null,
  playfulMessagesEnabled = true,
  onSelectSection,
  onToggleTheme,
  motionPreference = 'system',
  onChangeMotion,
  onTogglePlayfulMessages,
  onOpenAvatarPicker,
  onUpdateSettings,
  onResetDemoData,
  onLaunchOnboarding,
  onDataMutated,
  regulationProfiles = [],
  onRefreshRegulations,
  onNotify,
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
      await onUpdateSettings({
        week_start: settings.week_start || 'monday',
        playful_messages: String(playfulMessagesEnabled),
      });
      success('Preferences updated', 'Your personal workspace preferences have been saved.');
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          activeId={currentSection}
          onChange={requestSectionChange}
          ariaLabel="Settings sections"
          tabs={[
            { id: 'profile', label: 'Profile' },
            { id: 'appearance', label: 'Appearance' },
            { id: 'rules', label: 'Academic Rules' },
            { id: 'preferences', label: 'Preferences' },
            { id: 'backup', label: 'Backup & Recovery' },
            { id: 'about', label: 'About CampusOS' },
          ]}
        />

        {onLaunchOnboarding && (
          <Button variant="secondary" size="compact" onClick={onLaunchOnboarding}>
            <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>Revisit Setup Wizard</span>
          </Button>
        )}
      </div>

      {/* Active Section Content Panel */}
      <div
        role="tabpanel"
        id={`settings-panel-${currentSection}`}
        aria-labelledby={`settings-tab-${currentSection}`}
        className="w-full min-w-0"
      >
          {/* SECTION 1: PROFILE */}
          {currentSection === 'profile' && (
            <Card
              title="Student profile"
              headerRight={
                isProfileDirty ? (
                  <span className="text-[12px] font-semibold px-2.5 py-1 rounded-full bg-[var(--warn-bg)] text-[var(--warn)]">
                    Unsaved changes
                  </span>
                ) : undefined
              }
            >
              <div className="flex flex-wrap items-center gap-4 pb-5 mb-5 border-b border-[var(--border)]">
                <div className="relative">
                  <ProfileAvatar
                    name={profile.preferred_name?.trim() || profile.full_name || 'Student'}
                    avatarMode={profileData?.avatar_mode ?? profile.avatar_mode ?? 'initials'}
                    avatarId={profileData?.avatar_id ?? profile.avatar_id}
                    avatarInitialsColor={
                      profileData?.avatar_initials_color ?? profile.avatar_initials_color ?? '#2F3A8F'
                    }
                    avatarImageData={profileData?.avatar_image_data ?? profile.avatar_image_data}
                    size="xl"
                  />
                  {onOpenAvatarPicker && (
                    <button
                      type="button"
                      onClick={onOpenAvatarPicker}
                      aria-label="Change profile picture"
                      title="Change profile picture"
                      className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] border-2 border-[var(--surface)] flex items-center justify-center hover:opacity-90 transition-opacity shadow-sm"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-[16px] font-semibold text-[var(--ink)] truncate">
                    {profile.preferred_name?.trim() || profile.full_name || 'Student'}
                  </h4>
                  <p className="text-[13px] text-[var(--muted)] mt-0.5">
                    Personal identity and institutional details used across your workspace.
                  </p>
                </div>
                {onOpenAvatarPicker && (
                  <Button variant="secondary" size="compact" onClick={onOpenAvatarPicker}>
                    <Camera className="w-3.5 h-3.5" />
                    <span>Change photo</span>
                  </Button>
                )}
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                      Full Name <span className="text-[var(--risk)]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={profile.full_name}
                      onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                      className="w-full px-3.5 text-[14px] app-input"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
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

                <div className="flex items-center justify-between pt-4 border-t border-[var(--border)]">
                  <span className="text-[12px] text-[var(--muted)]">
                    Stored locally on your device only.
                  </span>
                  <Button type="submit" size="compact" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Profile Changes'}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* SECTION 2: APPEARANCE */}
          {currentSection === 'appearance' && (
            <Card title="Appearance">
              <p className="text-[14px] text-[var(--ink-2)] mb-5">
                Choose your preferred CampusOS surface theme. Changes apply immediately and persist across restarts.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <ThemePreviewCard
                  mode="light"
                  label="Light"
                  desc="Warm paper default for daytime study"
                  selected={currentTheme === 'light'}
                  onSelect={() => onToggleTheme('light')}
                />
                <ThemePreviewCard
                  mode="dark"
                  label="Dark"
                  desc="Deep slate surfaces for night focus"
                  selected={currentTheme === 'dark'}
                  onSelect={() => onToggleTheme('dark')}
                />
                <ThemePreviewCard
                  mode="system"
                  label="System"
                  desc="Matches your Windows appearance"
                  selected={currentTheme === 'system'}
                  onSelect={() => onToggleTheme('system')}
                />
              </div>

              <div className="mt-6 pt-6 border-t border-[var(--border)]">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h3 className="text-[14px] font-semibold text-[var(--ink)]">Motion &amp; transitions</h3>
                    <p className="text-[13px] text-[var(--muted)] mt-0.5">
                      Control interface transitions and micro-interactions. Applies immediately without restarting.
                    </p>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Motion preference"
                    className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] shrink-0"
                  >
                    {(
                      [
                        { id: 'system', label: 'System default' },
                        { id: 'full', label: 'Full motion' },
                        { id: 'reduced', label: 'Reduced motion' },
                      ] as const
                    ).map((opt) => {
                      const active = motionPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onChangeMotion?.(opt.id)}
                          className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium transition-colors ${
                            active
                              ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                              : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* SECTION 3: PREFERENCES */}
          {currentSection === 'preferences' && (
            <Card title="Workspace preferences">
              <p className="text-[14px] text-[var(--ink-2)] mb-5">
                Personalise your calendar week layout and dashboard messages. Academic thresholds and grading rules live under Setup &gt; Rules.
              </p>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-2">
                    <label
                      htmlFor="pref-week-start"
                      className="block text-[13px] font-semibold text-[var(--ink)]"
                    >
                      Week Starts On
                    </label>
                    <select
                      id="pref-week-start"
                      value={settings.week_start || 'monday'}
                      onChange={(e) => onUpdateSettings({ week_start: e.target.value })}
                      className="w-full px-3.5 text-[14px] app-input"
                    >
                      <option value="monday">Monday (ISO Standard)</option>
                      <option value="sunday">Sunday</option>
                    </select>
                    <p className="text-[12px] text-[var(--muted)]">
                      Used by the Calendar and Weekly Timetable views.
                    </p>
                  </div>

                  <div className="p-4 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)] flex items-center justify-between gap-4">
                    <div>
                      <label
                        htmlFor="pref-playful-messages"
                        className="text-[13px] font-semibold text-[var(--ink)] block"
                      >
                        Playful Messages
                      </label>
                      <p className="text-[12px] text-[var(--muted)] mt-1">
                        Show witty, context-aware supporting lines beneath your Today greeting.
                      </p>
                    </div>
                    <button
                      id="pref-playful-messages"
                      type="button"
                      role="switch"
                      aria-checked={playfulMessagesEnabled}
                      onClick={() => onTogglePlayfulMessages?.(!playfulMessagesEnabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                        playfulMessagesEnabled ? 'bg-[var(--primary)]' : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          playfulMessagesEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-3 border-t border-[var(--border)]">
                  <Button
                    type="button"
                    size="compact"
                    disabled={savingPrefs}
                    onClick={handleSavePreferences}
                  >
                    {savingPrefs ? 'Saving...' : 'Save Preferences'}
                  </Button>
                </div>
              </div>
            </Card>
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

          {/* SECTION: ACADEMIC RULES */}
          {currentSection === 'rules' && (
            <div className="campus-tab-enter">
              <AcademicRulesPage
                profiles={regulationProfiles}
                loading={false}
                onRefresh={onRefreshRegulations || (async () => {})}
                onNotify={
                  onNotify ||
                  ((kind, title, msg) => {
                    if (kind === 'success') success(title, msg);
                    else if (kind === 'error') error(title, msg);
                    else success(title, msg);
                  })
                }
              />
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
                    v1.2.2
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-txt-secondary block">Release</span>
                    <span className="text-txt-primary font-medium mt-0.5 block">Design &amp; Experience Update</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle">
                    <span className="text-txt-secondary block">Storage Engine</span>
                    <span className="text-txt-primary font-medium mt-0.5 block">Local SQLite (Schema v7)</span>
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
