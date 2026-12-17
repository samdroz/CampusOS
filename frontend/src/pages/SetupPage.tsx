import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus, Trash2, Flag, SlidersHorizontal } from 'lucide-react';
import {
  AcademicRegulationProfile,
  AssessmentSchemeBundle,
  PeriodTiming,
  ScheduleSessionReassignment,
  Semester,
  SemesterCreatePayload,
  SemesterMilestone,
  SemesterRolloverPreview,
  SemesterSchedule,
  SemesterUpdatePayload,
  SettingsMap,
  Subject,
} from '../types';
import { api } from '../api/client';
import {
  Button,
  Card,
  Chip,
  DatePicker,
  Drawer,
  EmptyNotice,
  HeroCard,
  SegmentedTabs,
} from '../components/ui';
import { ConfirmModal } from '../components/ConfirmModal';
import { PeriodScheduleEditor } from '../components/PeriodScheduleEditor';
import { AssessmentConfigEditor } from '../components/AssessmentConfigEditor';
import { AcademicRulesPage } from './AcademicRulesPage';

export type SetupTab = 'semesters' | 'rules' | 'schedule';

interface SetupPageProps {
  activeTab: SetupTab;
  onChangeTab: (tab: SetupTab) => void;
  hideTopTabs?: boolean;
  semesters: Semester[];
  viewedSemester: Semester | null;
  subjects?: Subject[];
  assessmentBundle?: AssessmentSchemeBundle;
  onRefreshAssessments?: () => Promise<void>;
  regulationProfiles: AcademicRegulationProfile[];
  settings: SettingsMap;
  periodTimings?: PeriodTiming[];
  semesterSchedule?: SemesterSchedule;
  milestones?: SemesterMilestone[];
  onSaveTimings?: (timings: PeriodTiming[]) => Promise<void>;
  onSaveSchedule?: (payload: {
    semester_id?: number | null;
    day_of_week?: number | null;
    timings?: PeriodTiming[];
    clear_override?: boolean;
    is_non_teaching?: boolean;
    reassignments?: ScheduleSessionReassignment[];
  }) => Promise<SemesterSchedule>;
  onCopySemesterSchedule?: (sourceSemesterId: number, targetSemesterId: number) => Promise<SemesterSchedule>;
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
  hideTopTabs = false,
  semesters,
  viewedSemester,
  subjects = [],
  assessmentBundle,
  onRefreshAssessments,
  regulationProfiles,
  settings,
  periodTimings = [],
  semesterSchedule,
  milestones = [],
  onSaveTimings,
  onSaveSchedule,
  onCopySemesterSchedule,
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
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDate, setNewMilestoneDate] = useState('');
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [assessDrawerOpen, setAssessDrawerOpen] = useState(false);

  const effectiveSchedule: SemesterSchedule = useMemo(
    () =>
      semesterSchedule ?? {
        semester_id: viewedSemester?.id ?? null,
        default_timings: periodTimings,
        day_overrides: {},
        non_teaching_days: [],
        effective_by_day: {},
      },
    [semesterSchedule, viewedSemester?.id, periodTimings]
  );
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

  // Semester Rollover Drawer
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [rolloverSourceId, setRolloverSourceId] = useState<number>(0);
  const [rolloverName, setRolloverName] = useState('');
  const [rolloverStart, setRolloverStart] = useState('');
  const [rolloverEnd, setRolloverEnd] = useState('');
  const [rolloverCopySubjects, setRolloverCopySubjects] = useState(true);
  const [rolloverCopyTimetable, setRolloverCopyTimetable] = useState(true);
  const [rolloverActivate, setRolloverActivate] = useState(false);
  const [rolloverPreview, setRolloverPreview] = useState<SemesterRolloverPreview | null>(null);
  const [rolloverLoadingPreview, setRolloverLoadingPreview] = useState(false);
  const [rolloverError, setRolloverError] = useState<string | null>(null);
  const [savingRollover, setSavingRollover] = useState(false);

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

  const loadRolloverPreview = async (sourceId: number) => {
    if (!sourceId) {
      setRolloverPreview(null);
      return;
    }
    setRolloverLoadingPreview(true);
    setRolloverError(null);
    try {
      const preview = await api.semesters.rolloverPreview(sourceId);
      setRolloverPreview(preview);
    } catch (err: any) {
      setRolloverPreview(null);
      setRolloverError(err?.message || 'Unable to load rollover preview.');
    } finally {
      setRolloverLoadingPreview(false);
    }
  };

  const openRolloverDrawer = () => {
    const defaultSrc = activeSem?.id ?? semesters[0]?.id ?? 0;
    setRolloverSourceId(defaultSrc);
    setRolloverName(`Semester ${semesters.length + 1}`);
    setRolloverStart('');
    setRolloverEnd('');
    setRolloverCopySubjects(true);
    setRolloverCopyTimetable(true);
    setRolloverActivate(false);
    setRolloverError(null);
    setRolloverOpen(true);
    if (defaultSrc) {
      void loadRolloverPreview(defaultSrc);
    }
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
      <div className={`flex flex-wrap items-center gap-3 ${hideTopTabs ? 'justify-end' : 'justify-between'}`}>
        {!hideTopTabs && (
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
        )}

        {activeTab === 'semesters' && (
          <div className="flex flex-wrap items-center gap-2">
            {semesters.length > 0 && (
              <Button variant="secondary" size="compact" onClick={openRolloverDrawer}>
                <Copy className="w-4 h-4" />
                <span>Create from existing semester</span>
              </Button>
            )}
            <Button variant="primary" size="compact" onClick={openCreateSem}>
              <Plus className="w-4 h-4" />
              <span>Add semester</span>
            </Button>
          </div>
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
            {/* Semester Rollover Drawer */}
      <Drawer
        isOpen={rolloverOpen}
        onClose={() => setRolloverOpen(false)}
        title="Create from existing semester"
        subtitle="Roll over academic rules, assessment setup, and optional subjects/timetable"
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setRolloverOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="rollover-form"
              size="compact"
              disabled={savingRollover || !rolloverSourceId || !rolloverName.trim()}
            >
              {savingRollover ? 'Creating...' : 'Create semester'}
            </Button>
          </>
        }
      >
        <form
          id="rollover-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!rolloverSourceId || !rolloverName.trim()) return;
            setSavingRollover(true);
            setRolloverError(null);
            try {
              await onCreateSemester({
                name: rolloverName.trim(),
                start_date: rolloverStart || null,
                end_date: rolloverEnd || null,
                status: rolloverActivate ? 'active' : 'planned',
                set_as_current: rolloverActivate,
                copy_from_semester_id: rolloverSourceId,
                copy_subject_ids: rolloverCopySubjects ? null : [],
                copy_timetable: rolloverCopySubjects && rolloverCopyTimetable,
                copy_assessments: true,
              });
              setRolloverOpen(false);
            } catch (err: any) {
              setRolloverError(err?.message || 'Failed to roll over semester.');
            } finally {
              setSavingRollover(false);
            }
          }}
          className="space-y-4"
        >
          {rolloverError && (
            <div
              role="alert"
              className="p-3 rounded-[14px] bg-[var(--risk-bg)] text-[var(--risk)] text-[13px] font-medium"
            >
              {rolloverError}
            </div>
          )}

          <div>
            <label
              htmlFor="rollover-source-select"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Source semester
            </label>
            <select
              id="rollover-source-select"
              value={rolloverSourceId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setRolloverSourceId(nextId);
                void loadRolloverPreview(nextId);
              }}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_current ? ' (Current)' : s.status === 'archived' ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rollover-name-input"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              New semester name
            </label>
            <input
              id="rollover-name-input"
              type="text"
              required
              value={rolloverName}
              onChange={(e) => setRolloverName(e.target.value)}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start date
              </label>
              <DatePicker
                value={rolloverStart}
                onChange={setRolloverStart}
                ariaLabel="Rollover start date"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End date
              </label>
              <DatePicker
                value={rolloverEnd}
                onChange={setRolloverEnd}
                ariaLabel="Rollover end date"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-3 p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] cursor-pointer">
              <input
                type="checkbox"
                checked={rolloverCopySubjects}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRolloverCopySubjects(checked);
                  if (!checked) setRolloverCopyTimetable(false);
                }}
                className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
              />
              <div>
                <div className="text-[13px] font-semibold text-[var(--ink)]">Copy subjects</div>
                <div className="text-[12px] text-[var(--muted)]">
                  Clones course definitions and remaps subject-specific assessment settings.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] ${
                rolloverCopySubjects ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={rolloverCopySubjects && rolloverCopyTimetable}
                disabled={!rolloverCopySubjects}
                onChange={(e) => setRolloverCopyTimetable(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
              />
              <div>
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  Copy timetable &amp; period schedule
                </div>
                <div className="text-[12px] text-[var(--muted)]">
                  {rolloverCopySubjects
                    ? 'Remaps weekly class slots and period timings to the new semester.'
                    : 'Timetable entries require copied subjects. Enable "Copy subjects" first.'}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] cursor-pointer">
              <input
                type="checkbox"
                checked={rolloverActivate}
                onChange={(e) => setRolloverActivate(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
              />
              <div>
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  Set as current active semester
                </div>
                <div className="text-[12px] text-[var(--muted)]">
                  Leave unchecked to keep your current semester active.
                </div>
              </div>
            </label>
          </div>

          <div
            aria-label="Rollover preview"
            className="p-3.5 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-1.5 text-[12px]"
          >
            <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
              Rollover Preview
            </div>
            {rolloverLoadingPreview ? (
              <p className="text-[var(--muted)]">Loading preview...</p>
            ) : rolloverPreview ? (
              <>
                <p className="text-[var(--ink)]">
                  <strong>Academic rules:</strong>{' '}
                  {rolloverPreview.regulation_profile_name
                    ? `${rolloverPreview.regulation_profile_name}${
                        rolloverPreview.regulation_version_label
                          ? ` (${rolloverPreview.regulation_version_label})`
                          : ''
                      }`
                    : 'Basic Mode'}
                </p>
                <p className="text-[var(--ink)]">
                  <strong>Assessment setup:</strong> {rolloverPreview.assessment_schemes_count} scheme(s)
                  {rolloverCopySubjects && rolloverPreview.subject_specific_schemes_count > 0
                    ? ` (including ${rolloverPreview.subject_specific_schemes_count} subject override(s) remapped)`
                    : ''}
                </p>
                <p className="text-[var(--ink)]">
                  <strong>Subjects:</strong>{' '}
                  {rolloverCopySubjects ? `${rolloverPreview.subjects_count} will be copied` : '0 (skipped)'}
                </p>
                <p className="text-[var(--ink)]">
                  <strong>Timetable:</strong>{' '}
                  {rolloverCopySubjects && rolloverCopyTimetable
                    ? `${rolloverPreview.timetable_sessions_count} class slot(s), ${rolloverPreview.period_timings_count} period timing(s)`
                    : '0 (skipped)'}
                </p>
                <p className="text-[var(--muted)] pt-1 border-t border-[var(--border)]">
                  Excludes attendance, marks, grade attempts, official GPA/CGPA, and completed work.
                </p>
              </>
            ) : (
              <p className="text-[var(--muted)]">Select a source semester to preview.</p>
            )}
          </div>
        </form>
      </Drawer>

      {assessmentBundle && onRefreshAssessments && (
              <Button
                variant="secondary"
                size="compact"
                onClick={() => setAssessDrawerOpen(true)}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Configure assessments</span>
              </Button>
            )}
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
        <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-6 items-start">
          <Card title="Period schedule">
            <PeriodScheduleEditor
              schedule={effectiveSchedule}
              semesters={semesters}
              viewedSemester={viewedSemester}
              isReadOnly={viewedSemester?.status === 'archived'}
              onSaveSchedule={
                onSaveSchedule ??
                (async (payload) => {
                  if (onSaveTimings && payload.timings) {
                    await onSaveTimings(payload.timings);
                  }
                  return {
                    ...effectiveSchedule,
                    default_timings: payload.timings ?? effectiveSchedule.default_timings,
                  };
                })
              }
              onCopySemesterSchedule={
                onCopySemesterSchedule ??
                (async () => effectiveSchedule)
              }
              onNotify={onNotify}
            />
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
                  <DatePicker
                    value={newMilestoneDate}
                    onChange={setNewMilestoneDate}
                    ariaLabel="Milestone target date"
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
              <DatePicker
                value={semForm.start_date}
                onChange={(iso) => setSemForm({ ...semForm, start_date: iso })}
                ariaLabel="Semester start date"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End date
              </label>
              <DatePicker
                value={semForm.end_date}
                onChange={(iso) => setSemForm({ ...semForm, end_date: iso })}
                ariaLabel="Semester end date"
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Semester Rollover Drawer */}
      <Drawer
        isOpen={rolloverOpen}
        onClose={() => setRolloverOpen(false)}
        title="Create from existing semester"
        subtitle="Roll over academic rules, assessment setup, and optional subjects/timetable"
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setRolloverOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="rollover-form"
              size="compact"
              disabled={savingRollover || !rolloverSourceId || !rolloverName.trim()}
            >
              {savingRollover ? 'Creating...' : 'Create semester'}
            </Button>
          </>
        }
      >
        <form
          id="rollover-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!rolloverSourceId || !rolloverName.trim()) return;
            setSavingRollover(true);
            setRolloverError(null);
            try {
              await onCreateSemester({
                name: rolloverName.trim(),
                start_date: rolloverStart || null,
                end_date: rolloverEnd || null,
                status: rolloverActivate ? 'active' : 'planned',
                set_as_current: rolloverActivate,
                copy_from_semester_id: rolloverSourceId,
                copy_subject_ids: rolloverCopySubjects ? null : [],
                copy_timetable: rolloverCopySubjects && rolloverCopyTimetable,
                copy_assessments: true,
              });
              setRolloverOpen(false);
            } catch (err: any) {
              setRolloverError(err?.message || 'Failed to roll over semester.');
            } finally {
              setSavingRollover(false);
            }
          }}
          className="space-y-4"
        >
          {rolloverError && (
            <div
              role="alert"
              className="p-3 rounded-[14px] bg-[var(--risk-bg)] text-[var(--risk)] text-[13px] font-medium"
            >
              {rolloverError}
            </div>
          )}

          <div>
            <label
              htmlFor="rollover-source-select"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Source semester
            </label>
            <select
              id="rollover-source-select"
              value={rolloverSourceId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setRolloverSourceId(nextId);
                void loadRolloverPreview(nextId);
              }}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_current ? ' (Current)' : s.status === 'archived' ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rollover-name-input"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              New semester name
            </label>
            <input
              id="rollover-name-input"
              type="text"
              required
              value={rolloverName}
              onChange={(e) => setRolloverName(e.target.value)}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start date
              </label>
              <DatePicker
                value={rolloverStart}
                onChange={setRolloverStart}
                ariaLabel="Rollover start date"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End date
              </label>
              <DatePicker
                value={rolloverEnd}
                onChange={setRolloverEnd}
                ariaLabel="Rollover end date"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-3 p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] cursor-pointer">
              <input
                type="checkbox"
                checked={rolloverCopySubjects}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRolloverCopySubjects(checked);
                  if (!checked) setRolloverCopyTimetable(false);
                }}
                className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
              />
              <div>
                <div className="text-[13px] font-semibold text-[var(--ink)]">Copy subjects</div>
                <div className="text-[12px] text-[var(--muted)]">
                  Clones course definitions and remaps subject-specific assessment settings.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] ${
                rolloverCopySubjects ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={rolloverCopySubjects && rolloverCopyTimetable}
                disabled={!rolloverCopySubjects}
                onChange={(e) => setRolloverCopyTimetable(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
              />
              <div>
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  Copy timetable &amp; period schedule
                </div>
                <div className="text-[12px] text-[var(--muted)]">
                  {rolloverCopySubjects
                    ? 'Remaps weekly class slots and period timings to the new semester.'
                    : 'Timetable entries require copied subjects. Enable "Copy subjects" first.'}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] cursor-pointer">
              <input
                type="checkbox"
                checked={rolloverActivate}
                onChange={(e) => setRolloverActivate(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
              />
              <div>
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  Set as current active semester
                </div>
                <div className="text-[12px] text-[var(--muted)]">
                  Leave unchecked to keep your current semester active.
                </div>
              </div>
            </label>
          </div>

          <div
            aria-label="Rollover preview"
            className="p-3.5 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-1.5 text-[12px]"
          >
            <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
              Rollover Preview
            </div>
            {rolloverLoadingPreview ? (
              <p className="text-[var(--muted)]">Loading preview...</p>
            ) : rolloverPreview ? (
              <>
                <p className="text-[var(--ink)]">
                  <strong>Academic rules:</strong>{' '}
                  {rolloverPreview.regulation_profile_name
                    ? `${rolloverPreview.regulation_profile_name}${
                        rolloverPreview.regulation_version_label
                          ? ` (${rolloverPreview.regulation_version_label})`
                          : ''
                      }`
                    : 'Basic Mode'}
                </p>
                <p className="text-[var(--ink)]">
                  <strong>Assessment setup:</strong> {rolloverPreview.assessment_schemes_count} scheme(s)
                  {rolloverCopySubjects && rolloverPreview.subject_specific_schemes_count > 0
                    ? ` (including ${rolloverPreview.subject_specific_schemes_count} subject override(s) remapped)`
                    : ''}
                </p>
                <p className="text-[var(--ink)]">
                  <strong>Subjects:</strong>{' '}
                  {rolloverCopySubjects ? `${rolloverPreview.subjects_count} will be copied` : '0 (skipped)'}
                </p>
                <p className="text-[var(--ink)]">
                  <strong>Timetable:</strong>{' '}
                  {rolloverCopySubjects && rolloverCopyTimetable
                    ? `${rolloverPreview.timetable_sessions_count} class slot(s), ${rolloverPreview.period_timings_count} period timing(s)`
                    : '0 (skipped)'}
                </p>
                <p className="text-[var(--muted)] pt-1 border-t border-[var(--border)]">
                  Excludes attendance, marks, grade attempts, official GPA/CGPA, and completed work.
                </p>
              </>
            ) : (
              <p className="text-[var(--muted)]">Select a source semester to preview.</p>
            )}
          </div>
        </form>
      </Drawer>

      {assessmentBundle && onRefreshAssessments && (
        <Drawer
          isOpen={assessDrawerOpen}
          onClose={() => setAssessDrawerOpen(false)}
          size="wide"
          title="Assessment configuration"
          subtitle="Customise internal assessment components, weights, templates, and calculation rules"
        >
          <AssessmentConfigEditor
            bundle={assessmentBundle}
            semesters={semesters}
            viewedSemester={viewedSemester}
            subjects={subjects}
            isReadOnly={viewedSemester?.status === 'archived'}
            onRefresh={onRefreshAssessments}
            onNotify={onNotify}
            onClose={() => setAssessDrawerOpen(false)}
          />
        </Drawer>
      )}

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
