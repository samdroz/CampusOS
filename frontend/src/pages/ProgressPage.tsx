import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  AssessmentComponentItem,
  AssessmentScheme,
  AssessmentSchemeBundle,
  AssessmentStatus,
  AttendanceRecord,
  AttendanceStatus,
  HistoricalAnalyticsOverview,
  InternalAssessment,
  OverallAttendanceSummary,
  Semester,
  SemesterAcademicRecord,
  SemesterPerformanceSummary,
  Subject,
  SubjectInternalBreakdown,
  SubjectResult,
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
  MeterBar,
  SegmentedTabs,
  Stat,
} from '../components/ui';
import { AssessmentConfigEditor } from '../components/AssessmentConfigEditor';
import { ConfirmModal } from '../components/ConfirmModal';
import { getLocalIsoDate } from '../utils/date';
import { PerformancePage } from './PerformancePage';

const REGISTER_PAGE_SIZE = 25;

export type ProgressTab = 'attendance' | 'marks' | 'grades' | 'trends';

interface ProgressPageProps {
  activeTab: ProgressTab;
  onChangeTab: (tab: ProgressTab) => void;
  viewedSemester: Semester | null;
  semesters: Semester[];
  subjects: Subject[];
  attendanceRecords: AttendanceRecord[];
  attendanceSummary: OverallAttendanceSummary | null;
  internalBreakdowns: SubjectInternalBreakdown[];
  internalAssessments: InternalAssessment[];
  assessmentBundle?: AssessmentSchemeBundle;
  performanceSummary: SemesterPerformanceSummary | null;
  academicRecord: SemesterAcademicRecord | null;
  subjectResults: SubjectResult[];
  gradesStatus: 'loading' | 'ready' | 'error';
  isReadOnly?: boolean;
  onNavigateToday: () => void;
  onCreateAttendance: (data: {
    subject_id: number;
    date: string;
    status: AttendanceStatus;
    session_name?: string;
  }) => Promise<void>;
  onUpdateAttendance: (id: number, data: { status: AttendanceStatus }) => Promise<void>;
  onDeleteAttendance?: (id: number) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onNotify: (kind: 'success' | 'error' | 'info', title: string, msg?: string) => void;
}

export const ProgressPage: React.FC<ProgressPageProps> = ({
  activeTab,
  onChangeTab,
  viewedSemester,
  semesters,
  subjects,
  attendanceRecords,
  attendanceSummary,
  internalBreakdowns,
  internalAssessments,
  assessmentBundle,
  performanceSummary,
  academicRecord,
  subjectResults,
  gradesStatus,
  isReadOnly = false,
  onNavigateToday,
  onCreateAttendance,
  onUpdateAttendance,
  onDeleteAttendance,
  onRefreshData,
  onNotify,
}) => {
  // Attendance What-if & Drawer
  const [whatIfSubjId, setWhatIfSubjId] = useState<number>(subjects[0]?.id || 0);
  const [whatIfMissCount, setWhatIfMissCount] = useState<number>(2);
  const [attDrawerOpen, setAttDrawerOpen] = useState(false);
  const [attForm, setAttForm] = useState({
    subject_id: subjects[0]?.id || 0,
    date: getLocalIsoDate(),
    status: 'present' as AttendanceStatus,
    session_name: 'Regular Class',
  });
  const [savingAtt, setSavingAtt] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);
  const [visibleRegisterCount, setVisibleRegisterCount] = useState(REGISTER_PAGE_SIZE);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [deletingAttendance, setDeletingAttendance] = useState(false);

  useEffect(() => {
    setVisibleRegisterCount(REGISTER_PAGE_SIZE);
  }, [viewedSemester?.id]);

  // Inline Mark Editor state
  const [configDrawerOpen, setConfigDrawerOpen] = useState(false);
  const [editingCell, setEditingCell] = useState<{
    subjectId: number;
    category: string;
    label: string;
    componentId?: number | null;
    defaultMax: number;
    isManualFinal?: boolean;
    existing?: InternalAssessment;
  } | null>(null);
  const [cellObtained, setCellObtained] = useState('');
  const [cellMax, setCellMax] = useState('50');
  const [cellStatus, setCellStatus] = useState<AssessmentStatus>('graded');
  const [savingCell, setSavingCell] = useState(false);

  // Analytics overview for Trends
  const [analytics, setAnalytics] = useState<HistoricalAnalyticsOverview | null>(null);
  const loadAnalytics = useCallback(async () => {
    if (activeTab !== 'trends') return;
    try {
      const data = await api.analytics.overview();
      setAnalytics(data);
    } catch {
      setAnalytics(null);
    }
  }, [activeTab]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.id === whatIfSubjId)) {
      setWhatIfSubjId(subjects[0].id);
    }
  }, [subjects, whatIfSubjId]);

  const targetPct = attendanceSummary?.warning_threshold ?? 75;
  const overallPct = attendanceSummary?.overall_percentage ?? null;

  // Detect pre-fix legacy "Regular Class" (or blank) entries sharing a (subject, date)
  // with specific scheduled session records so they never silently inflate totals.
  const overlappingLegacyRecords = useMemo(() => {
    const specificKeys = new Set<string>();
    for (const r of attendanceRecords) {
      const name = (r.session_name || '').trim().toLowerCase();
      if (name && name !== 'regular class') {
        specificKeys.add(`${r.subject_id}::${r.date}`);
      }
    }
    return attendanceRecords.filter((r) => {
      const name = (r.session_name || '').trim().toLowerCase();
      return (name === '' || name === 'regular class') && specificKeys.has(`${r.subject_id}::${r.date}`);
    });
  }, [attendanceRecords]);
  const overlappingLegacyIds = useMemo(
    () => new Set(overlappingLegacyRecords.map((r) => r.id)),
    [overlappingLegacyRecords]
  );

  // What-if projection
  const whatIfSubject = attendanceSummary?.subjects.find((s) => s.subject_id === whatIfSubjId);
  const whatIfResult = useMemo(() => {
    if (!whatIfSubject || whatIfSubject.total_eligible === 0) return null;
    const newTotal = whatIfSubject.total_eligible + Math.max(0, whatIfMissCount);
    const pct = Math.round((whatIfSubject.attended / newTotal) * 1000) / 10;
    return {
      pct,
      isBelow: pct < (whatIfSubject.target_threshold ?? targetPct),
    };
  }, [whatIfSubject, whatIfMissCount, targetPct]);

  // Marks summary totals
  const marksTotalObtained = internalBreakdowns.reduce((a, b) => a + (b.raw_obtained_sum ?? 0), 0);
  const marksTotalMax = internalBreakdowns.reduce((a, b) => a + (b.raw_max_sum ?? 0), 0);

  // Deterministic plain-language insights for Trends
  const trendInsights = useMemo(() => {
    const list: Array<{ text: string; actionLabel?: string; tab?: ProgressTab }> = [];
    if (attendanceSummary?.subjects.length) {
      const sorted = [...attendanceSummary.subjects]
        .filter((s) => s.percentage !== null)
        .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0));
      if (sorted.length > 0) {
        const best = sorted[0];
        list.push({
          text: `${best.subject_name} has your highest attendance at ${best.percentage}%.`,
          actionLabel: 'Attendance',
          tab: 'attendance',
        });
      }
      const atRisk = sorted.filter((s) => s.is_warning);
      if (atRisk.length > 0) {
        list.push({
          text: `${atRisk[0].subject_name} is at ${atRisk[0].percentage}% and needs ${
            atRisk[0].classes_needed_to_recover ?? 1
          } consecutive classes.`,
          actionLabel: 'See buffer',
          tab: 'attendance',
        });
      }
    }
    const gradedSubs = internalBreakdowns.filter((b) => b.calculated_internal_percentage !== null);
    if (gradedSubs.length > 0) {
      const topMark = [...gradedSubs].sort(
        (a, b) => (b.calculated_internal_percentage ?? 0) - (a.calculated_internal_percentage ?? 0)
      )[0];
      list.push({
        text: `${topMark.subject_name} leads your internal marks at ${topMark.calculated_internal_percentage}%.`,
        actionLabel: 'Marks',
        tab: 'marks',
      });
    }
    if (analytics?.degree_summary.latest_cgpa !== null && analytics?.degree_summary.latest_cgpa !== undefined) {
      list.push({
        text: `Cumulative CGPA stands at ${analytics.degree_summary.latest_cgpa} across ${analytics.degree_summary.total_earned_credits} earned credits.`,
      });
    }
    return list.slice(0, 4);
  }, [attendanceSummary, internalBreakdowns, analytics]);

  const openInlineMark = (
    subjectId: number,
    category: string,
    label: string,
    defaultMax: number,
    componentId?: number | null,
    existing?: InternalAssessment,
    isManualFinal: boolean = false
  ) => {
    if (isReadOnly) return;
    setEditingCell({ subjectId, category, label, componentId, defaultMax, isManualFinal, existing });
    if (isManualFinal) {
      const res = subjectResults.find((r) => r.subject_id === subjectId);
      setCellObtained(res?.internal_marks_obtained != null ? String(res.internal_marks_obtained) : '');
      setCellMax(res?.internal_marks_max != null ? String(res.internal_marks_max) : String(defaultMax));
      setCellStatus('graded');
      return;
    }
    setCellObtained(
      existing?.obtained_marks !== null && existing?.obtained_marks !== undefined
        ? String(existing.obtained_marks)
        : ''
    );
    setCellMax(existing ? String(existing.max_marks) : String(defaultMax));
    setCellStatus(existing?.status || 'graded');
  };

  const handleSaveInlineMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    setSavingCell(true);
    try {
      const obtained = cellObtained.trim() === '' ? null : parseFloat(cellObtained);
      const maxM = parseFloat(cellMax) || editingCell.defaultMax || 50;
      if (editingCell.isManualFinal) {
        if (!viewedSemester) return;
        const existingRes = subjectResults.find((r) => r.subject_id === editingCell.subjectId);
        if (existingRes) {
          await api.performance.updateResult(existingRes.id, {
            internal_marks_obtained: obtained,
            internal_marks_max: maxM,
            is_official: true,
          });
        } else {
          await api.performance.createResult({
            semester_id: viewedSemester.id,
            subject_id: editingCell.subjectId,
            internal_marks_obtained: obtained,
            internal_marks_max: maxM,
            is_official: true,
          });
        }
      } else {
        const effStatus: AssessmentStatus =
          cellStatus === 'graded' && obtained === null ? 'awaiting_results' : cellStatus;
        if (editingCell.existing) {
          await api.performance.updateAssessment(editingCell.existing.id, {
            component_id: editingCell.componentId ?? editingCell.existing.component_id ?? undefined,
            obtained_marks:
              effStatus === 'graded' ? obtained : null,
            max_marks: maxM,
            status: effStatus,
          });
        } else {
          await api.performance.createAssessment({
            subject_id: editingCell.subjectId,
            component_id: editingCell.componentId ?? undefined,
            title: editingCell.label,
            category: editingCell.category,
            max_marks: maxM,
            obtained_marks: effStatus === 'graded' ? obtained : null,
            status: effStatus,
          });
        }
      }
      setEditingCell(null);
      await onRefreshData();
      onNotify('success', 'Marks saved', `${editingCell.label} updated.`);
    } catch (err: any) {
      onNotify('error', 'Failed to save marks', err?.message);
    } finally {
      setSavingCell(false);
    }
  };

  // Group subjects by their resolved assessment scheme so unrelated structures aren't forced into shared columns
  const subjectGroups = useMemo(() => {
    const defaultFallback: AssessmentScheme = {
      id: null,
      calculation_method: 'sum_applicable',
      final_max_marks: 100,
      rounding_mode: 'half_up',
      manual_final_only: false,
      components: [
        { name: 'Internal 1', component_type: 'exam', max_marks: 50, weight: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 0 },
        { name: 'Internal 2', component_type: 'exam', max_marks: 50, weight: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 1 },
      ],
    };

    const groups = new Map<
      string,
      {
        key: string;
        label: string;
        scheme: AssessmentScheme;
        activeComponents: AssessmentComponentItem[];
        subjects: Subject[];
      }
    >();

    for (const subj of subjects) {
      const resolved = assessmentBundle?.resolved_by_subject?.[subj.id];
      const scheme = resolved?.scheme ?? defaultFallback;
      const activeComponents = (scheme.components || []).filter((c) => c.is_enabled && !c.is_archived);
      const sig = scheme.manual_final_only
        ? `manual:${scheme.final_max_marks}`
        : `${scheme.id ?? 'def'}:${scheme.calculation_method}:${activeComponents
            .map((c) => `${c.id ?? c.name}:${c.max_marks}`)
            .join('|')}`;

      if (!groups.has(sig)) {
        const srcLabel =
          resolved?.source === 'subject'
            ? `${subj.code} custom`
            : resolved?.source === 'category'
            ? `${subj.category || 'Category'} template`
            : scheme.manual_final_only
            ? 'Manual final marks'
            : 'Semester default';
        groups.set(sig, {
          key: sig,
          label: srcLabel,
          scheme,
          activeComponents,
          subjects: [],
        });
      }
      groups.get(sig)!.subjects.push(subj);
    }
    return Array.from(groups.values());
  }, [subjects, assessmentBundle]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          tabs={[
            { id: 'attendance', label: 'Attendance' },
            { id: 'marks', label: 'Marks' },
            { id: 'grades', label: 'Grades' },
            { id: 'trends', label: 'Trends' },
          ]}
          activeId={activeTab}
          onChange={onChangeTab}
          ariaLabel="Progress tabs"
        />

        {activeTab === 'attendance' && !isReadOnly && (
          <Button
            variant="primary"
            size="compact"
            onClick={() => {
              setAttForm({
                subject_id: subjects[0]?.id || 0,
                date: getLocalIsoDate(),
                status: 'present',
                session_name: 'Regular Class',
              });
              setAttError(null);
              setAttDrawerOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Record attendance</span>
          </Button>
        )}

        {activeTab === 'marks' && (
          <Button
            variant="secondary"
            size="compact"
            onClick={() => setConfigDrawerOpen(true)}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Configure assessments</span>
          </Button>
        )}
      </div>

      {/* TAB 1: ATTENDANCE */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          <HeroCard
            eyebrow={`Target ${targetPct}%`}
            headline={
              overallPct !== null
                ? `${overallPct}% overall attendance`
                : 'No classes marked yet'
            }
            supporting={
              overallPct !== null
                ? attendanceSummary?.is_warning
                  ? `Attend the next ${
                      attendanceSummary.classes_needed_to_recover ?? 1
                    } classes to get back above ${targetPct}%.`
                  : `You can miss ${
                      attendanceSummary?.safe_to_miss ?? 0
                    } more classes and stay above ${targetPct}%.`
                : "Mark today's first class on Today to start your buffer."
            }
            rightContent={
              overallPct === null ? (
                <Button variant="secondary" size="compact" onClick={onNavigateToday}>
                  Go to Today
                </Button>
              ) : (
                <Stat
                  value={`${attendanceSummary?.total_attended ?? 0}/${
                    attendanceSummary?.total_eligible ?? 0
                  }`}
                  label="Classes attended"
                />
              )
            }
          >
            {overallPct !== null && (
              <MeterBar
                value={overallPct}
                target={targetPct}
                status={attendanceSummary?.is_warning ? 'risk' : 'good'}
              />
            )}
          </HeroCard>

          {/* Subject Cards + What-if */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {(attendanceSummary?.subjects || []).map((s) => {
              const effTarget = s.target_threshold ?? targetPct;
              const chipVariant =
                s.percentage === null
                  ? 'neutral'
                  : s.is_warning
                  ? 'risk'
                  : (s.safe_to_miss ?? 0) <= 1
                  ? 'warn'
                  : 'good';
              const chipText =
                s.percentage === null
                  ? 'No data'
                  : s.is_warning
                  ? 'At risk'
                  : (s.safe_to_miss ?? 0) <= 1
                  ? 'Close'
                  : 'Safe';

              return (
                <Card
                  key={s.subject_id}
                  title={s.subject_code || s.subject_name}
                  headerRight={<Chip variant={chipVariant}>{chipText}</Chip>}
                >
                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-[32px] font-bold tabular-nums text-[var(--ink)]">
                        {s.percentage !== null ? `${s.percentage}%` : '—'}
                      </span>
                      <span className="text-[13px] text-[var(--muted)] tabular-nums">
                        Attended {s.attended} of {s.total_eligible}
                      </span>
                    </div>
                    <MeterBar
                      value={s.percentage ?? 0}
                      target={effTarget}
                      status={s.is_warning ? 'risk' : (s.safe_to_miss ?? 0) <= 1 ? 'warn' : 'good'}
                      caption={
                        s.percentage === null
                          ? 'No sessions marked yet.'
                          : s.is_warning
                          ? `Attend ${s.classes_needed_to_recover ?? 1} in a row to reach ${effTarget}%.`
                          : `You can miss ${s.safe_to_miss ?? 0} more classes.`
                      }
                    />
                  </div>
                </Card>
              );
            })}
          </div>

          {/* What-if Helper & Register View */}
          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
            <Card title="What-if predictor">
              <div className="space-y-3">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1">
                    Subject
                  </label>
                  <select
                    value={whatIfSubjId}
                    onChange={(e) => setWhatIfSubjId(Number(e.target.value))}
                    className="w-full px-3.5 text-[14px] app-input"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1">
                    If I miss N classes
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={whatIfMissCount}
                    onChange={(e) => setWhatIfMissCount(Math.max(0, parseInt(e.target.value || '0', 10)))}
                    className="w-full px-3.5 text-[14px] app-input"
                  />
                </div>
                {whatIfResult ? (
                  <div
                    className={`p-3.5 rounded-[14px] ${
                      whatIfResult.isBelow
                        ? 'bg-[var(--risk-bg)] text-[var(--risk)]'
                        : 'bg-[var(--good-bg)] text-[var(--good)]'
                    }`}
                  >
                    <div className="font-display text-[24px] font-bold tabular-nums">
                      {whatIfResult.pct}%
                    </div>
                    <p className="text-[13px] mt-0.5">
                      {whatIfResult.isBelow
                        ? `Drops below your ${targetPct}% target.`
                        : `Stays above your ${targetPct}% target.`}
                    </p>
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--ink-2)]">
                    Mark at least one class for this subject to simulate absences.
                  </p>
                )}
              </div>
            </Card>

            <Card title={`Attendance register (${attendanceRecords.length})`}>
              {overlappingLegacyRecords.length > 0 && (
                <div
                  role="alert"
                  className="mb-3 rounded-[14px] px-3.5 py-3 bg-[var(--warn-bg)] text-[var(--warn)] text-[13px] space-y-2"
                >
                  <p className="font-medium">
                    {overlappingLegacyRecords.length === 1
                      ? "1 legacy 'Regular Class' entry shares a date with specific session records and is counted separately in your totals."
                      : `${overlappingLegacyRecords.length} legacy 'Regular Class' entries share a date with specific session records and are counted separately in your totals.`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {overlappingLegacyRecords.map((legacy) => (
                      <button
                        key={legacy.id}
                        type="button"
                        disabled={isReadOnly || !onDeleteAttendance}
                        onClick={() => setDeleteTarget(legacy)}
                        className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--surface)] text-[var(--ink)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Review &amp; delete {legacy.subject_code || legacy.subject_name} ({legacy.date})
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {attendanceRecords.length === 0 ? (
                <EmptyNotice
                  message="No classes marked yet. Mark today's first class to start your buffer."
                  actionLabel="Go to Today"
                  onAction={onNavigateToday}
                />
              ) : (
                <div className="space-y-3">
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {attendanceRecords.slice(0, visibleRegisterCount).map((r) => (
                      <div
                        key={r.id}
                        data-testid={`attendance-row-${r.id}`}
                        className="min-h-[44px] rounded-[14px] px-3.5 py-2 bg-[var(--surface-soft)] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-[13px] font-semibold text-[var(--ink)] tabular-nums">
                            {r.date}
                          </span>
                          <span className="text-[14px] font-medium text-[var(--ink-2)]">
                            {r.subject_code || r.subject_name}
                          </span>
                          {r.session_name && (
                            <span className="text-[12px] text-[var(--muted)] truncate max-w-[200px]">
                              {r.session_name}
                            </span>
                          )}
                          {overlappingLegacyIds.has(r.id) && (
                            <Chip variant="warn">Legacy · review</Chip>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(['present', 'absent', 'cancelled'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => onUpdateAttendance(r.id, { status: st })}
                              className={`px-2.5 py-1 rounded-full text-[12px] font-semibold capitalize transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                r.status === st
                                  ? st === 'present'
                                    ? 'bg-[var(--good)] text-white'
                                    : st === 'absent'
                                    ? 'bg-[var(--risk)] text-white'
                                    : 'bg-[var(--ink-2)] text-[var(--surface)]'
                                  : 'bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                          {onDeleteAttendance && (
                            <button
                              type="button"
                              disabled={isReadOnly || deletingAttendance}
                              onClick={() => setDeleteTarget(r)}
                              aria-label={`Delete attendance for ${r.subject_code || r.subject_name} on ${r.date}${r.session_name ? ` (${r.session_name})` : ''}`}
                              title={isReadOnly ? 'Archived semester is read-only' : 'Delete entry'}
                              className="ml-0.5 w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--risk)] hover:bg-[var(--risk-bg)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  {attendanceRecords.length > visibleRegisterCount && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[12px] text-[var(--muted)] tabular-nums">
                        Showing {visibleRegisterCount} of {attendanceRecords.length}
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="compact"
                        onClick={() =>
                          setVisibleRegisterCount((c) => c + REGISTER_PAGE_SIZE)
                        }
                      >
                        Show more ({attendanceRecords.length - visibleRegisterCount} remaining)
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: MARKS */}
      {activeTab === 'marks' && (
        <div className="space-y-6">
          <HeroCard
            eyebrow={viewedSemester?.name || 'Semester'}
            headline={
              marksTotalMax > 0
                ? `${marksTotalObtained} / ${marksTotalMax} internal marks`
                : 'No internal marks recorded yet'
            }
            supporting="Click any cell below to add or edit marks directly."
          >
            {internalBreakdowns.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {internalBreakdowns.map((b) => (
                  <div
                    key={b.subject_id}
                    className="p-3.5 rounded-[14px] bg-[var(--surface-soft)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-semibold text-[var(--ink)]">{b.subject_code}</span>
                      <span className="tabular-nums text-[var(--ink-2)]">
                        {b.calculated_internal_percentage !== null
                          ? `${b.calculated_internal_percentage}%`
                          : 'No marks'}
                      </span>
                    </div>
                    <MeterBar
                      value={b.calculated_internal_percentage ?? 0}
                      target={50}
                      status={
                        b.calculated_internal_percentage !== null &&
                        b.calculated_internal_percentage !== undefined &&
                        b.calculated_internal_percentage < 50
                          ? 'warn'
                          : 'good'
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </HeroCard>

          {subjects.length === 0 ? (
            <Card title="Internal marks table">
              <EmptyNotice message="Add subjects first to record internal marks." />
            </Card>
          ) : (
            <div className="space-y-5">
              {subjectGroups.map((group) => (
                <Card
                  key={group.key}
                  title={
                    subjectGroups.length > 1
                      ? `Internal marks · ${group.label}`
                      : 'Internal marks table'
                  }
                  headerRight={
                    <Chip variant="neutral">
                      {group.scheme.manual_final_only
                        ? `Manual · Max ${group.scheme.final_max_marks}`
                        : `${group.scheme.calculation_method.replace(/_/g, ' ')} · Max ${group.scheme.final_max_marks}`}
                    </Chip>
                  }
                  className="overflow-x-auto"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[14px] min-w-[640px]">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                          <th className="py-2.5 px-3">Subject</th>
                          {group.scheme.manual_final_only ? (
                            <th className="py-2.5 px-3">
                              Final Internal (Max {group.scheme.final_max_marks})
                            </th>
                          ) : (
                            group.activeComponents.map((comp) => (
                              <th key={comp.id ?? comp.name} className="py-2.5 px-3 whitespace-nowrap">
                                <span>{comp.name}</span>
                                <span className="ml-1 text-[11px] font-normal normal-case text-[var(--muted)]">
                                  ({comp.max_marks})
                                </span>
                                {!comp.is_included && (
                                  <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--surface-soft)] text-[var(--muted)]">
                                    Excl
                                  </span>
                                )}
                              </th>
                            ))
                          )}
                          <th className="py-2.5 px-3">Total</th>
                          <th className="py-2.5 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {group.subjects.map((subj) => {
                          const bd = internalBreakdowns.find((x) => x.subject_id === subj.id);
                          const subAssessments = internalAssessments.filter((a) => a.subject_id === subj.id);

                          const findAssessment = (comp: AssessmentComponentItem) =>
                            subAssessments.find((a) => comp.id != null && a.component_id === comp.id) ||
                            subAssessments.find((a) => a.title.toLowerCase() === comp.name.toLowerCase()) ||
                            subAssessments.find((a) => {
                              const n = comp.name.toLowerCase();
                              if (n === 'internal 1') return ['internal_exam', 'model_exam'].includes(a.category);
                              if (n === 'internal 2') return ['continuous_assessment', 'quiz'].includes(a.category);
                              if (n === 'assignment') return a.category === 'assignment';
                              if (n === 'lab') return ['lab', 'practical'].includes(a.category);
                              return false;
                            });

                          return (
                            <tr key={subj.id} className="hover:bg-[var(--surface-soft)]/50">
                              <td className="py-3 px-3 font-semibold text-[var(--ink)] whitespace-nowrap">
                                {subj.code} · {subj.short_name || subj.name}
                              </td>

                              {group.scheme.manual_final_only ? (
                                <td className="py-2 px-3">
                                  <button
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() =>
                                      openInlineMark(
                                        subj.id,
                                        'manual',
                                        'Final Internal Marks',
                                        group.scheme.final_max_marks,
                                        null,
                                        undefined,
                                        true
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-[10px] text-[13px] tabular-nums bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--ink)] transition-colors disabled:opacity-60"
                                  >
                                    {bd?.official_internal_obtained != null
                                      ? `${bd.official_internal_obtained}/${bd.official_internal_max ?? group.scheme.final_max_marks}`
                                      : 'Enter final'}
                                  </button>
                                </td>
                              ) : (
                                group.activeComponents.map((comp) => {
                                  const item = findAssessment(comp);
                                  let cellLabel = 'Add';
                                  if (item) {
                                    if (item.status === 'absent') cellLabel = 'Absent';
                                    else if (
                                      item.status === 'exempted' ||
                                      item.status === 'excused' ||
                                      item.status === 'not_applicable'
                                    ) {
                                      cellLabel = item.status === 'not_applicable' ? 'N/A' : 'Exempted';
                                    } else if (item.obtained_marks !== null && item.obtained_marks !== undefined) {
                                      cellLabel = `${item.obtained_marks}/${item.max_marks}`;
                                    }
                                  }
                                  return (
                                    <td key={comp.id ?? comp.name} className="py-2 px-3">
                                      <button
                                        type="button"
                                        disabled={isReadOnly}
                                        onClick={() =>
                                          openInlineMark(
                                            subj.id,
                                            comp.component_type || 'exam',
                                            comp.name,
                                            comp.max_marks,
                                            comp.id ?? null,
                                            item
                                          )
                                        }
                                        className="px-3 py-1.5 rounded-[10px] text-[13px] tabular-nums bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--ink)] transition-colors disabled:opacity-60"
                                      >
                                        {cellLabel}
                                      </button>
                                    </td>
                                  );
                                })
                              )}

                              <td className="py-3 px-3 font-semibold tabular-nums text-[var(--ink)] whitespace-nowrap">
                                {bd?.calculated_internal_score != null
                                  ? `${bd.calculated_internal_score}/${bd.final_max_marks ?? group.scheme.final_max_marks}`
                                  : bd && (bd.raw_max_sum ?? 0) > 0
                                  ? `${bd.raw_obtained_sum ?? 0}/${bd.raw_max_sum}`
                                  : '—'}
                              </td>
                              <td className="py-3 px-3">
                                {bd && bd.status_label !== 'empty' ? (
                                  <Chip
                                    variant={
                                      bd.status_label === 'complete'
                                        ? 'good'
                                        : bd.status_label === 'blocked'
                                        ? 'risk'
                                        : 'neutral'
                                    }
                                  >
                                    {bd.is_manual_final
                                      ? 'Manual'
                                      : bd.status_label === 'complete'
                                      ? 'Complete'
                                      : bd.status_label === 'partial'
                                      ? 'Provisional'
                                      : 'Blocked'}
                                  </Chip>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'grades' && (
        !viewedSemester ? (
          <EmptyNotice message="Select a semester to view grades." />
        ) : gradesStatus === 'loading' ? (
          <p role="status" className="text-sm text-txt-secondary">Loading grades…</p>
        ) : gradesStatus === 'error' ? (
          <EmptyNotice
            message="Could not load grades for this semester."
            actionLabel="Retry"
            onAction={onRefreshData}
          />
        ) : (
          <PerformancePage
            key={viewedSemester.id}
            semester={viewedSemester}
            subjects={subjects}
            summary={performanceSummary}
            record={academicRecord}
            results={subjectResults}
            loading={false}
            isReadOnly={isReadOnly}
            onRefresh={onRefreshData}
            onNotify={onNotify}
          />
        )
      )}

      {/* Trends */}
      {activeTab === 'trends' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5 items-start">
            <Card title="Cumulative CGPA">
              <Stat
                value={
                  analytics?.degree_summary.latest_cgpa !== null &&
                  analytics?.degree_summary.latest_cgpa !== undefined
                    ? analytics.degree_summary.latest_cgpa
                    : performanceSummary?.calculated_cgpa ?? performanceSummary?.official_cgpa ?? '—'
                }
                label={
                  analytics?.degree_summary.total_earned_credits
                    ? `${analytics.degree_summary.total_earned_credits} earned credits across ${semesters.length} semesters.`
                    : 'Record semester grades to compute CGPA.'
                }
              />
            </Card>

            <Card title="Semester GPA trend">
              {analytics && analytics.semester_trends.some((p) => p.display_gpa !== null && p.display_gpa !== undefined) ? (
                <div className="space-y-3">
                  <p className="text-[14px] text-[var(--ink-2)]">
                    {analytics.semester_trends
                      .filter((p) => p.display_gpa !== null && p.display_gpa !== undefined)
                      .map((p) => `${p.semester_name}: ${p.display_gpa}`)
                      .join(' · ')}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {analytics.semester_trends
                      .filter((p) => p.display_gpa !== null && p.display_gpa !== undefined)
                      .map((p) => (
                        <div
                          key={p.semester_id}
                          className="p-3.5 rounded-[14px] bg-[var(--surface-soft)]"
                        >
                          <div className="text-[12px] text-[var(--muted)]">{p.semester_name}</div>
                          <div className="font-display text-[24px] font-bold tabular-nums text-[var(--ink)] mt-1">
                            {p.display_gpa}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <EmptyNotice message="Add marks or semester grades to see trends." />
              )}
            </Card>
          </div>

          {/* Insights (old Analytics) */}
          <section className="space-y-3">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
              Insights
            </h3>
            {trendInsights.length === 0 ? (
              <Card>
                <EmptyNotice message="Add marks or attendance to see trends." />
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {trendInsights.map((ins, i) => (
                  <Card
                    key={i}
                    footer={
                      ins.actionLabel && ins.tab ? (
                        <button
                          type="button"
                          onClick={() => onChangeTab(ins.tab!)}
                          className="font-semibold text-[var(--primary)] hover:underline"
                        >
                          Open {ins.actionLabel}
                        </button>
                      ) : undefined
                    }
                  >
                    <p className="text-[15px] font-medium text-[var(--ink)]">{ins.text}</p>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {subjectResults.length > 0 && (
            <Card title={`Recorded subject results (${subjectResults.length})`}>
              <div className="space-y-2">
                {subjectResults.map((r) => (
                  <div
                    key={r.id}
                    className="min-h-[44px] rounded-[14px] px-3.5 py-2 bg-[var(--surface-soft)] flex items-center justify-between gap-3"
                  >
                    <span className="text-[14px] font-medium text-[var(--ink)]">
                      {r.subject_code} · {r.subject_name}
                    </span>
                    <Chip variant={r.result_status === 'failed' ? 'risk' : 'good'}>
                      {r.grade_letter || r.result_status}
                    </Chip>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Record Attendance Drawer */}
      <Drawer
        isOpen={attDrawerOpen}
        onClose={() => {
          if (!savingAtt) {
            setAttError(null);
            setAttDrawerOpen(false);
          }
        }}
        title="Record attendance"
        footer={
          <>
            <Button
              variant="secondary"
              size="compact"
              disabled={savingAtt}
              onClick={() => {
                setAttError(null);
                setAttDrawerOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="att-form" size="compact" disabled={savingAtt}>
              {savingAtt ? 'Saving...' : 'Save'}
            </Button>
          </>
        }
      >
        <form
          id="att-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (savingAtt) return;
            setSavingAtt(true);
            setAttError(null);
            try {
              await onCreateAttendance({
                ...attForm,
                session_name: attForm.session_name.trim() || 'Regular Class',
              });
              setAttDrawerOpen(false);
            } catch (err: any) {
              setAttError(err?.message || 'Unable to save attendance entry. Please try again.');
            } finally {
              setSavingAtt(false);
            }
          }}
          className="space-y-4"
        >
          {attError && (
            <div
              role="alert"
              className="rounded-[12px] px-3.5 py-2.5 text-[13px] font-medium bg-[var(--risk-bg)] text-[var(--risk)] border border-[var(--risk)]/25"
            >
              {attError}
            </div>
          )}
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject
            </label>
            <select
              required
              value={attForm.subject_id}
              onChange={(e) => {
                setAttError(null);
                setAttForm({ ...attForm, subject_id: Number(e.target.value) });
              }}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Date
              </label>
              <DatePicker
                value={attForm.date}
                onChange={(iso) => {
                  setAttError(null);
                  setAttForm({ ...attForm, date: iso });
                }}
                ariaLabel="Attendance date"
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Status
              </label>
              <select
                value={attForm.status}
                onChange={(e) => {
                  setAttError(null);
                  setAttForm({ ...attForm, status: e.target.value as AttendanceStatus });
                }}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div>
            <label
              htmlFor="att-session-name"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Session name
            </label>
            <input
              id="att-session-name"
              type="text"
              maxLength={100}
              value={attForm.session_name}
              onChange={(e) => {
                setAttError(null);
                setAttForm({ ...attForm, session_name: e.target.value });
              }}
              placeholder="e.g. Morning Lecture, Lab 2"
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
        </form>
      </Drawer>

      {/* Inline Marks Drawer */}
      <Drawer
        isOpen={editingCell !== null}
        onClose={() => setEditingCell(null)}
        title={editingCell ? `Edit ${editingCell.label}` : 'Edit marks'}
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            {editingCell?.existing && !editingCell.isManualFinal ? (
              <Button
                type="button"
                variant="danger"
                size="compact"
                onClick={async () => {
                  if (!editingCell.existing) return;
                  await api.performance.deleteAssessment(editingCell.existing.id);
                  setEditingCell(null);
                  await onRefreshData();
                  onNotify('success', 'Mark removed', `${editingCell.label} cleared.`);
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="compact" onClick={() => setEditingCell(null)}>
                Cancel
              </Button>
              <Button type="submit" form="cell-mark-form" size="compact" disabled={savingCell}>
                {savingCell ? 'Saving...' : 'Save marks'}
              </Button>
            </div>
          </div>
        }
      >
        <form id="cell-mark-form" onSubmit={handleSaveInlineMark} className="space-y-4">
          {!editingCell?.isManualFinal && (
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Status
              </label>
              <select
                value={cellStatus}
                onChange={(e) => setCellStatus(e.target.value as AssessmentStatus)}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="graded">Graded (scored)</option>
                <option value="awaiting_results">Not yet entered / Pending</option>
                <option value="absent">Absent</option>
                <option value="exempted">Exempted</option>
                <option value="not_applicable">Not applicable</option>
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Obtained marks
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={!editingCell?.isManualFinal && cellStatus !== 'graded'}
                value={cellObtained}
                onChange={(e) => setCellObtained(e.target.value)}
                placeholder="Leave blank if pending"
                className="w-full px-3.5 text-[14px] app-input disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Maximum marks
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                required
                value={cellMax}
                onChange={(e) => setCellMax(e.target.value)}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Assessment Configuration Drawer */}
      <Drawer
        isOpen={configDrawerOpen}
        onClose={() => setConfigDrawerOpen(false)}
        size="wide"
        title="Assessment configuration"
        subtitle="Customise internal assessment components, weights, templates, and calculation rules"
      >
        <AssessmentConfigEditor
          bundle={
            assessmentBundle ?? {
              semester_id: viewedSemester?.id ?? null,
              schemes: [],
              templates: [],
              resolved_by_subject: {},
            }
          }
          semesters={semesters}
          viewedSemester={viewedSemester}
          subjects={subjects}
          isReadOnly={isReadOnly}
          onRefresh={onRefreshData}
          onNotify={(type, title, msg) => onNotify(type === 'info' ? 'success' : type, title, msg)}
          onClose={() => setConfigDrawerOpen(false)}
        />
      </Drawer>
      {/* Delete Attendance Confirmation */}
      <ConfirmModal
        isOpen={deleteTarget !== null}
        title="Delete attendance entry?"
        message={
          deleteTarget
            ? `Remove the ${deleteTarget.status} entry for ${deleteTarget.subject_code || deleteTarget.subject_name}${deleteTarget.session_name ? ` (${deleteTarget.session_name})` : ''} on ${deleteTarget.date}? This returns the session to unmarked and updates your attendance totals.`
            : ''
        }
        confirmText={deletingAttendance ? 'Deleting...' : 'Delete'}
        cancelText="Cancel"
        isDanger
        onCancel={() => {
          if (!deletingAttendance) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget || !onDeleteAttendance || deletingAttendance) return;
          setDeletingAttendance(true);
          try {
            await onDeleteAttendance(deleteTarget.id);
            setDeleteTarget(null);
          } catch (err: any) {
            onNotify('error', 'Failed to delete entry', err?.message);
          } finally {
            setDeletingAttendance(false);
          }
        }}
      />
    </div>
  );
};
