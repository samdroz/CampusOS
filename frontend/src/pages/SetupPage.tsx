import React, { useMemo, useState, useEffect } from 'react';
import { Check, Plus, Trash2, Clock, Flag } from 'lucide-react';
import {
  AcademicRegulationProfile,
  PeriodTiming,
  Semester,
  SemesterCreatePayload,
  SemesterMilestone,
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

export type SetupTab = 'semesters' | 'rules' | 'schedule';

interface SetupPageProps {
  activeTab: SetupTab;
  onChangeTab: (tab: SetupTab) => void;
  semesters: Semester[];
  viewedSemester: Semester | null;
  regulationProfiles: AcademicRegulationProfile[];
  settings: SettingsMap;
  periodTimings?: PeriodTiming[];
  milestones?: SemesterMilestone[];
  onSaveTimings?: (timings: PeriodTiming[]) => Promise<void>;
  onAddMilestone?: (title: string, targetDate?: string) => Promise<void>;
  onToggleMilestone?: (milestone: SemesterMilestone) => Promise<void>;
  onDeleteMilestone?: (id: number) => Promise<void>;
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

export const SetupPage: React.FC<SetupPageProps> = ({
  activeTab,
  onChangeTab,
  semesters,
  viewedSemester,
  regulationProfiles,
  settings,
  periodTimings = [],
  milestones = [],
  onSaveTimings,
  onAddMilestone,
  onToggleMilestone,
  onDeleteMilestone,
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
  const [timingsDraft, setTimingsDraft] = useState<PeriodTiming[]>(periodTimings);
  const [savingTimings, setSavingTimings] = useState(false);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDate, setNewMilestoneDate] = useState('');
  const [savingMilestone, setSavingMilestone] = useState(false);

  useEffect(() => {
    setTimingsDraft(periodTimings);
  }, [periodTimings]);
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
            { id: 'schedule', label: 'Timings & Milestones' },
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

      {/* TAB 3: TIMINGS & MILESTONES */}
      {activeTab === 'schedule' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          <Card
            title="Period timings"
            headerRight={
              onSaveTimings ? (
                <Button
                  size="compact"
                  disabled={savingTimings}
                  onClick={async () => {
                    setSavingTimings(true);
                    try {
                      await onSaveTimings(timingsDraft);
                      onNotify('success', 'Timings saved', 'Daily period slots updated.');
                    } finally {
                      setSavingTimings(false);
                    }
                  }}
                >
                  {savingTimings ? 'Saving...' : 'Save timings'}
                </Button>
              ) : undefined
            }
          >
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--muted)]">
                Configure your daily class periods and breaks used across Today and Classes.
              </p>
              {timingsDraft.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-[1fr_92px_92px_96px_36px] gap-2 items-center"
                >
                  <input
                    type="text"
                    value={row.label}
                    aria-label="Period label"
                    onChange={(e) =>
                      setTimingsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                      )
                    }
                    className="px-3 text-[13px] app-input"
                  />
                  <input
                    type="time"
                    value={row.start_time}
                    aria-label="Start time"
                    onChange={(e) =>
                      setTimingsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, start_time: e.target.value } : x))
                      )
                    }
                    className="px-2 text-[13px] app-input"
                  />
                  <input
                    type="time"
                    value={row.end_time}
                    aria-label="End time"
                    onChange={(e) =>
                      setTimingsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, end_time: e.target.value } : x))
                      )
                    }
                    className="px-2 text-[13px] app-input"
                  />
                  <select
                    value={row.kind}
                    aria-label="Slot kind"
                    onChange={(e) =>
                      setTimingsDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, kind: e.target.value as 'class' | 'break' }
                            : x
                        )
                      )
                    }
                    className="px-2 text-[13px] app-input"
                  >
                    <option value="class">Class</option>
                    <option value="break">Break</option>
                  </select>
                  <button
                    type="button"
                    aria-label="Remove slot"
                    onClick={() =>
                      setTimingsDraft((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="w-9 h-9 rounded-[12px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--risk)] hover:bg-[var(--risk-bg)] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <Button
                variant="secondary"
                size="compact"
                onClick={() =>
                  setTimingsDraft((prev) => [
                    ...prev,
                    {
                      label: `P${prev.length + 1}`,
                      start_time: '09:00',
                      end_time: '09:50',
                      kind: 'class',
                      sort_order: prev.length,
                    },
                  ])
                }
              >
                <Clock className="w-4 h-4" />
                <span>Add period slot</span>
              </Button>
            </div>
          </Card>

          <Card title="Semester milestones">
            <div className="space-y-4">
              <p className="text-[13px] text-[var(--muted)]">
                Track key academic dates for {viewedSemester?.name || 'the current semester'}.
              </p>

              {onAddMilestone && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newMilestoneTitle.trim()) return;
                    setSavingMilestone(true);
                    try {
                      await onAddMilestone(
                        newMilestoneTitle.trim(),
                        newMilestoneDate || undefined
                      );
                      setNewMilestoneTitle('');
                      setNewMilestoneDate('');
                    } finally {
                      setSavingMilestone(false);
                    }
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    required
                    value={newMilestoneTitle}
                    onChange={(e) => setNewMilestoneTitle(e.target.value)}
                    placeholder="e.g. Internal 1, Model Exam"
                    className="flex-1 min-w-[160px] px-3.5 text-[13px] app-input"
                  />
                  <input
                    type="date"
                    value={newMilestoneDate}
                    onChange={(e) => setNewMilestoneDate(e.target.value)}
                    className="px-3 text-[13px] app-input"
                  />
                  <Button type="submit" size="compact" disabled={savingMilestone}>
                    <Flag className="w-3.5 h-3.5" />
                    <span>{savingMilestone ? 'Adding...' : 'Add'}</span>
                  </Button>
                </form>
              )}

              {milestones.length === 0 ? (
                <EmptyNotice message="No milestones added for this semester yet." />
              ) : (
                <div className="space-y-2">
                  {milestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)]"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleMilestone?.(m)}
                        className="flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            m.is_completed
                              ? 'bg-[var(--good)] border-[var(--good)] text-white'
                              : 'border-[var(--border-strong)] bg-[var(--surface)]'
                          }`}
                        >
                          {m.is_completed && <Check className="w-3 h-3" strokeWidth={2.5} />}
                        </span>
                        <span
                          className={`text-[14px] font-medium truncate ${
                            m.is_completed
                              ? 'line-through text-[var(--muted)]'
                              : 'text-[var(--ink)]'
                          }`}
                        >
                          {m.title}
                        </span>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        {m.target_date && (
                          <span className="text-[12px] text-[var(--muted)] tabular-nums">
                            {m.target_date}
                          </span>
                        )}
                        {onDeleteMilestone && (
                          <button
                            type="button"
                            aria-label={`Delete ${m.title}`}
                            onClick={() => onDeleteMilestone(m.id)}
                            className="p-1.5 rounded-[10px] text-[var(--muted)] hover:text-[var(--risk)] hover:bg-[var(--risk-bg)] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
