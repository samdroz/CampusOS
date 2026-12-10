import React, { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import {
  AcademicRegulationProfile,
  Semester,
  SemesterCreatePayload,
  SemesterUpdatePayload,
  SettingsMap,
} from '../types';
import {
  Button,
  Card,
  Chip,
  Drawer,
  EmptyNotice,
  HeroCard,
  SegmentedTabs,
} from '../components/ui';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicRulesPage } from './AcademicRulesPage';

export type SetupTab = 'semesters' | 'rules' | 'appearance';
export type ThemeChoice = 'light' | 'dark' | 'system';

interface SetupPageProps {
  activeTab: SetupTab;
  onChangeTab: (tab: SetupTab) => void;
  semesters: Semester[];
  viewedSemester: Semester | null;
  regulationProfiles: AcademicRegulationProfile[];
  themeChoice: ThemeChoice;
  settings: SettingsMap;
  onSelectTheme: (theme: ThemeChoice) => void;
  onUpdateSettings: (updates: Partial<SettingsMap>) => Promise<void>;
  onSelectSemester: (semesterId: number) => void;
  onCreateSemester: (payload: SemesterCreatePayload) => Promise<void>;
  onUpdateSemester: (id: number, payload: SemesterUpdatePayload) => Promise<void>;
  onActivateSemester: (id: number) => Promise<void>;
  onArchiveSemester: (id: number) => Promise<void>;
  onReopenSemester: (id: number) => Promise<void>;
  onDeleteSemester: (id: number) => Promise<void>;
  onRefreshRegulations: () => Promise<void>;
  onNotify: (kind: 'success' | 'error' | 'info', title: string, msg?: string) => void;
}

const ThemePreviewCard: React.FC<{
  mode: ThemeChoice;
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
      {/* Mini Interface Frame */}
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
          <div
            className={`h-2.5 rounded-full ${isDark ? 'bg-[#8E9BFF]' : 'bg-[#2F3A8F]'}`}
          />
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

export const SetupPage: React.FC<SetupPageProps> = ({
  activeTab,
  onChangeTab,
  semesters,
  viewedSemester,
  regulationProfiles,
  themeChoice,
  settings,
  onSelectTheme,
  onUpdateSettings,
  onSelectSemester,
  onCreateSemester,
  onUpdateSemester,
  onActivateSemester,
  onArchiveSemester,
  onReopenSemester,
  onDeleteSemester,
  onRefreshRegulations,
  onNotify,
}) => {
  const activeSem = semesters.find((s) => s.is_current) || viewedSemester || semesters[0] || null;
  const otherSems = semesters.filter((s) => !activeSem || s.id !== activeSem.id);

  // Semester Drawer
  const [semDrawerOpen, setSemDrawerOpen] = useState(false);
  const [editingSem, setEditingSem] = useState<Semester | null>(null);
  const [semForm, setSemForm] = useState({
    name: '',
    semester_number: '',
    start_date: '',
    end_date: '',
  });
  const [savingSem, setSavingSem] = useState(false);
  const [deleteSemTarget, setDeleteSemTarget] = useState<Semester | null>(null);

  // Quick Rules state (Basic / Advanced)
  const [rulesMode, setRulesMode] = useState<'basic' | 'advanced'>('basic');
  const initialRules = useMemo(
    () => ({
      attendance_threshold: settings.attendance_threshold || '75',
      risk_alerts_attendance: settings.risk_alerts_attendance !== 'false',
      risk_alerts_marks: settings.risk_alerts_marks !== 'false',
      risk_alerts_deadlines: settings.risk_alerts_deadlines !== 'false',
    }),
    [settings]
  );
  const [rulesDraft, setRulesDraft] = useState(initialRules);
  const [savingRules, setSavingRules] = useState(false);
  const rulesDirty = JSON.stringify(rulesDraft) !== JSON.stringify(initialRules);

  const openCreateSem = () => {
    setEditingSem(null);
    setSemForm({
      name: `Semester ${semesters.length + 1}`,
      semester_number: String(semesters.length + 1),
      start_date: '',
      end_date: '',
    });
    setSemDrawerOpen(true);
  };

  const openEditSem = (s: Semester) => {
    setEditingSem(s);
    setSemForm({
      name: s.name,
      semester_number: s.semester_number ? String(s.semester_number) : '',
      start_date: s.start_date || '',
      end_date: s.end_date || '',
    });
    setSemDrawerOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          tabs={[
            { id: 'semesters', label: 'Semesters' },
            { id: 'rules', label: 'Rules' },
            { id: 'appearance', label: 'Appearance' },
          ]}
          activeId={activeTab}
          onChange={onChangeTab}
          ariaLabel="Setup tabs"
        />

        {activeTab === 'semesters' && (
          <Button variant="primary" size="compact" onClick={openCreateSem}>
            <Plus className="w-4 h-4" />
            <span>Add semester</span>
          </Button>
        )}
      </div>

      {/* TAB 1: SEMESTERS */}
      {activeTab === 'semesters' && (
        <div className="space-y-6">
          {activeSem ? (
            <HeroCard
              eyebrow={
                activeSem.start_date && activeSem.end_date
                  ? `${activeSem.start_date} to ${activeSem.end_date}`
                  : 'Dates not configured'
              }
              headline={activeSem.name}
              supporting={`${activeSem.subjects_count} subjects · ${activeSem.assignments_count} assignments · ${activeSem.exams_count} exams`}
              rightContent={<Chip variant="good">Active</Chip>}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="compact" onClick={() => openEditSem(activeSem)}>
                  Edit dates
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => onArchiveSemester(activeSem.id)}
                >
                  Archive
                </Button>
              </div>
            </HeroCard>
          ) : (
            <Card>
              <EmptyNotice
                message="No semesters configured yet."
                actionLabel="Add semester"
                onAction={openCreateSem}
              />
            </Card>
          )}

          <Card title={`All other semesters (${otherSems.length})`}>
            {otherSems.length === 0 ? (
              <EmptyNotice message="No archived or planned semesters yet." />
            ) : (
              <div className="space-y-2.5">
                {otherSems.map((s) => (
                  <div
                    key={s.id}
                    className="min-h-[52px] rounded-[14px] px-4 py-2.5 bg-[var(--surface-soft)] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-semibold text-[var(--ink)]">{s.name}</span>
                        <Chip variant={s.status === 'archived' ? 'neutral' : 'primary'}>
                          {s.status === 'archived' ? 'Archived' : 'Planned'}
                        </Chip>
                      </div>
                      <p className="text-[12px] text-[var(--muted)] mt-0.5">
                        {s.subjects_count} subjects
                        {s.official_gpa ? ` · Official GPA ${s.official_gpa}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="compact"
                        onClick={() => onSelectSemester(s.id)}
                      >
                        View
                      </Button>
                      {s.status !== 'archived' ? (
                        <Button
                          variant="secondary"
                          size="compact"
                          onClick={() => onActivateSemester(s.id)}
                        >
                          Make active
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="compact"
                          onClick={() => onReopenSemester(s.id)}
                        >
                          Reopen
                        </Button>
                      )}
                      <Button variant="ghost" size="compact" onClick={() => openEditSem(s)}>
                        Edit
                      </Button>
                      {!s.is_current && (
                        <Button
                          variant="danger"
                          size="compact"
                          onClick={() => setDeleteSemTarget(s)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: RULES */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs
              tabs={[
                { id: 'basic', label: 'Basic' },
                { id: 'advanced', label: 'Advanced' },
              ]}
              activeId={rulesMode}
              onChange={setRulesMode}
              ariaLabel="Academic rules mode"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Card title="Attendance threshold">
              <div className="space-y-3">
                <p className="text-[14px] text-[var(--ink-2)]">
                  Minimum percentage required before a subject shows a risk warning.
                </p>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min="50"
                    max="95"
                    step="0.5"
                    value={rulesDraft.attendance_threshold}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, attendance_threshold: e.target.value })
                    }
                    className="w-28 px-3.5 text-[14px] app-input"
                  />
                  <span className="text-[14px] font-semibold text-[var(--ink)]">%</span>
                </div>
              </div>
            </Card>

            <Card title="Risk alerts">
              <div className="space-y-2.5">
                <p className="text-[14px] text-[var(--ink-2)]">
                  Choose which alerts appear in the Today risk banner.
                </p>
                <label className="flex items-center gap-2.5 text-[14px] text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.risk_alerts_attendance}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, risk_alerts_attendance: e.target.checked })
                    }
                  />
                  <span>Attendance below threshold</span>
                </label>
                <label className="flex items-center gap-2.5 text-[14px] text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.risk_alerts_marks}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, risk_alerts_marks: e.target.checked })
                    }
                  />
                  <span>Internal marks below passing target</span>
                </label>
                <label className="flex items-center gap-2.5 text-[14px] text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.risk_alerts_deadlines}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, risk_alerts_deadlines: e.target.checked })
                    }
                  />
                  <span>Overdue assignments</span>
                </label>
              </div>
            </Card>
          </div>

          {rulesMode === 'advanced' && (
            <AcademicRulesPage
              profiles={regulationProfiles}
              loading={false}
              onRefresh={onRefreshRegulations}
              onNotify={onNotify}
            />
          )}

          {rulesDirty && (
            <div
              style={{ boxShadow: 'var(--shadow-pop)' }}
              className="sticky bottom-4 z-20 rounded-[18px] bg-[var(--surface)] border border-[var(--border-strong)] px-5 py-3 flex items-center justify-between gap-4"
            >
              <span className="text-[14px] font-medium text-[var(--ink)]">
                Unsaved rule changes
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setRulesDraft(initialRules)}
                >
                  Discard
                </Button>
                <Button
                  size="compact"
                  disabled={savingRules}
                  onClick={async () => {
                    setSavingRules(true);
                    try {
                      await onUpdateSettings({
                        attendance_threshold: rulesDraft.attendance_threshold,
                        risk_alerts_attendance: String(rulesDraft.risk_alerts_attendance),
                        risk_alerts_marks: String(rulesDraft.risk_alerts_marks),
                        risk_alerts_deadlines: String(rulesDraft.risk_alerts_deadlines),
                      });
                      onNotify('success', 'Rules saved', 'Academic rules updated.');
                    } finally {
                      setSavingRules(false);
                    }
                  }}
                >
                  {savingRules ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPEARANCE */}
      {activeTab === 'appearance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <ThemePreviewCard
              mode="light"
              label="Light"
              desc="Warm paper default for daytime study"
              selected={themeChoice === 'light'}
              onSelect={() => onSelectTheme('light')}
            />
            <ThemePreviewCard
              mode="dark"
              label="Dark"
              desc="Deep slate surfaces for night focus"
              selected={themeChoice === 'dark'}
              onSelect={() => onSelectTheme('dark')}
            />
            <ThemePreviewCard
              mode="system"
              label="System"
              desc="Matches your Windows appearance"
              selected={themeChoice === 'system'}
              onSelect={() => onSelectTheme('system')}
            />
          </div>

          <Card title="Workspace preferences">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                  Week starts on
                </label>
                <select
                  value={settings.week_start || 'monday'}
                  onChange={(e) => onUpdateSettings({ week_start: e.target.value })}
                  className="w-full px-3.5 text-[14px] app-input"
                >
                  <option value="monday">Monday</option>
                  <option value="sunday">Sunday</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                  Playful dashboard messages
                </label>
                <select
                  value={settings.playful_messages || 'true'}
                  onChange={(e) => onUpdateSettings({ playful_messages: e.target.value })}
                  className="w-full px-3.5 text-[14px] app-input"
                >
                  <option value="true">Enabled</option>
                  <option value="false">Off</option>
                </select>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Add / Edit Semester Drawer */}
      <Drawer
        isOpen={semDrawerOpen}
        onClose={() => setSemDrawerOpen(false)}
        title={editingSem ? 'Edit semester' : 'Add semester'}
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setSemDrawerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sem-form" size="compact" disabled={savingSem}>
              {savingSem ? 'Saving...' : 'Save'}
            </Button>
          </>
        }
      >
        <form
          id="sem-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingSem(true);
            try {
              const payload = {
                name: semForm.name.trim(),
                semester_number: semForm.semester_number
                  ? parseInt(semForm.semester_number, 10)
                  : null,
                start_date: semForm.start_date || null,
                end_date: semForm.end_date || null,
              };
              if (editingSem) {
                await onUpdateSemester(editingSem.id, payload);
              } else {
                await onCreateSemester(payload);
              }
              setSemDrawerOpen(false);
            } finally {
              setSavingSem(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Semester name
            </label>
            <input
              type="text"
              required
              value={semForm.name}
              onChange={(e) => setSemForm({ ...semForm, name: e.target.value })}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Semester number
            </label>
            <input
              type="number"
              min="1"
              max="16"
              value={semForm.semester_number}
              onChange={(e) => setSemForm({ ...semForm, semester_number: e.target.value })}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start date
              </label>
              <input
                type="date"
                value={semForm.start_date}
                onChange={(e) => setSemForm({ ...semForm, start_date: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End date
              </label>
              <input
                type="date"
                value={semForm.end_date}
                onChange={(e) => setSemForm({ ...semForm, end_date: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </div>
        </form>
      </Drawer>

      <ConfirmModal
        isOpen={deleteSemTarget !== null}
        title="Delete Semester"
        message={`Delete "${deleteSemTarget?.name}" and all ${deleteSemTarget?.subjects_count ?? 0} subjects, assignments, exams, attendance logs, and notes inside it? A backup will be created automatically before deletion.`}
        confirmText="Delete Semester"
        isDanger
        onCancel={() => setDeleteSemTarget(null)}
        onConfirm={async () => {
          if (!deleteSemTarget) return;
          await onDeleteSemester(deleteSemTarget.id);
          setDeleteSemTarget(null);
        }}
      />
    </div>
  );
};
