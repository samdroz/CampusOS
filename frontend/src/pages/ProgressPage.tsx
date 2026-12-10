import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { Plus } from 'lucide-react';
import {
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
  Drawer,
  EmptyNotice,
  HeroCard,
  MeterBar,
  SegmentedTabs,
  Stat,
} from '../components/ui';

export type ProgressTab = 'attendance' | 'marks' | 'trends';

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
  performanceSummary: SemesterPerformanceSummary | null;
  academicRecord: SemesterAcademicRecord | null;
  subjectResults: SubjectResult[];
  isReadOnly?: boolean;
  onNavigateToday: () => void;
  onCreateAttendance: (data: {
    subject_id: number;
    date: string;
    status: AttendanceStatus;
    session_name?: string;
  }) => Promise<void>;
  onUpdateAttendance: (id: number, data: { status: AttendanceStatus }) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', title: string, msg?: string) => void;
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
  performanceSummary,
  subjectResults,
  isReadOnly = false,
  onNavigateToday,
  onCreateAttendance,
  onUpdateAttendance,
  onRefreshData,
  onNotify,
}) => {
  // Attendance What-if & Drawer
  const [whatIfSubjId, setWhatIfSubjId] = useState<number>(subjects[0]?.id || 0);
  const [whatIfMissCount, setWhatIfMissCount] = useState<number>(2);
  const [attDrawerOpen, setAttDrawerOpen] = useState(false);
  const [attForm, setAttForm] = useState({
    subject_id: subjects[0]?.id || 0,
    date: new Date().toISOString().slice(0, 10),
    status: 'present' as AttendanceStatus,
    session_name: 'Regular Class',
  });

  // Inline Mark Editor state
  const [editingCell, setEditingCell] = useState<{
    subjectId: number;
    category: string;
    label: string;
    existing?: InternalAssessment;
  } | null>(null);
  const [cellObtained, setCellObtained] = useState('');
  const [cellMax, setCellMax] = useState('50');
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
    existing?: InternalAssessment
  ) => {
    if (isReadOnly) return;
    setEditingCell({ subjectId, category, label, existing });
    setCellObtained(
      existing?.obtained_marks !== null && existing?.obtained_marks !== undefined
        ? String(existing.obtained_marks)
        : ''
    );
    setCellMax(existing ? String(existing.max_marks) : '50');
  };

  const handleSaveInlineMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    setSavingCell(true);
    try {
      const obtained = cellObtained.trim() === '' ? null : parseFloat(cellObtained);
      const maxM = parseFloat(cellMax) || 50;
      if (editingCell.existing) {
        await api.performance.updateAssessment(editingCell.existing.id, {
          obtained_marks: obtained,
          max_marks: maxM,
          status: obtained !== null ? 'graded' : 'awaiting_results',
        });
      } else {
        await api.performance.createAssessment({
          subject_id: editingCell.subjectId,
          title: editingCell.label,
          category: editingCell.category,
          max_marks: maxM,
          obtained_marks: obtained,
          status: obtained !== null ? 'graded' : 'awaiting_results',
        });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          tabs={[
            { id: 'attendance', label: 'Attendance' },
            { id: 'marks', label: 'Marks' },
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
                date: new Date().toISOString().slice(0, 10),
                status: 'present',
                session_name: 'Regular Class',
              });
              setAttDrawerOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Record attendance</span>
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
              {attendanceRecords.length === 0 ? (
                <EmptyNotice
                  message="No classes marked yet. Mark today's first class to start your buffer."
                  actionLabel="Go to Today"
                  onAction={onNavigateToday}
                />
              ) : (
                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {attendanceRecords.slice(0, 25).map((r) => (
                    <div
                      key={r.id}
                      className="min-h-[44px] rounded-[14px] px-3.5 py-2 bg-[var(--surface-soft)] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[13px] font-semibold text-[var(--ink)] tabular-nums mr-2">
                          {r.date}
                        </span>
                        <span className="text-[14px] text-[var(--ink-2)]">
                          {r.subject_code || r.subject_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(['present', 'absent', 'cancelled'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => onUpdateAttendance(r.id, { status: st })}
                            className={`px-2.5 py-1 rounded-full text-[12px] font-semibold capitalize transition-colors ${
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
                      </div>
                    </div>
                  ))}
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

          <Card title="Internal marks table" className="overflow-x-auto">
            {subjects.length === 0 ? (
              <EmptyNotice message="Add subjects first to record internal marks." />
            ) : (
              <table className="w-full text-left text-[14px] min-w-[680px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    <th className="py-2.5 px-3">Subject</th>
                    <th className="py-2.5 px-3">Internal 1</th>
                    <th className="py-2.5 px-3">Internal 2</th>
                    <th className="py-2.5 px-3">Assignment</th>
                    <th className="py-2.5 px-3">Lab</th>
                    <th className="py-2.5 px-3">Total</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {subjects.map((subj) => {
                    const bd = internalBreakdowns.find((x) => x.subject_id === subj.id);
                    const subAssessments = internalAssessments.filter((a) => a.subject_id === subj.id);
                    const findSlot = (cats: string[]) =>
                      subAssessments.find((a) => cats.includes(a.category));

                    const cols = [
                      { key: 'internal_exam', label: 'Internal 1', item: findSlot(['internal_exam', 'model_exam']) },
                      { key: 'continuous_assessment', label: 'Internal 2', item: findSlot(['continuous_assessment', 'quiz']) },
                      { key: 'assignment', label: 'Assignment', item: findSlot(['assignment']) },
                      { key: 'lab', label: 'Lab', item: findSlot(['lab', 'practical']) },
                    ];

                    return (
                      <tr key={subj.id} className="hover:bg-[var(--surface-soft)]/50">
                        <td className="py-3 px-3 font-semibold text-[var(--ink)]">
                          {subj.code} · {subj.short_name || subj.name}
                        </td>
                        {cols.map((col) => (
                          <td key={col.key} className="py-2 px-3">
                            <button
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => openInlineMark(subj.id, col.key, col.label, col.item)}
                              className="px-3 py-1.5 rounded-[10px] text-[13px] tabular-nums bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--ink)] transition-colors disabled:opacity-60"
                            >
                              {col.item && col.item.obtained_marks !== null && col.item.obtained_marks !== undefined
                                ? `${col.item.obtained_marks}/${col.item.max_marks}`
                                : 'Add'}
                            </button>
                          </td>
                        ))}
                        <td className="py-3 px-3 font-semibold tabular-nums text-[var(--ink)]">
                          {bd && (bd.raw_max_sum ?? 0) > 0
                            ? `${bd.raw_obtained_sum ?? 0}/${bd.raw_max_sum}`
                            : '—'}
                        </td>
                        <td className="py-3 px-3">
                          {bd && bd.status_label !== 'empty' ? (
                            <Chip variant={bd.status_label === 'complete' ? 'good' : bd.status_label === 'blocked' ? 'risk' : 'neutral'}>
                              {bd.status_label === 'complete'
                                ? 'Complete'
                                : bd.status_label === 'partial'
                                ? 'Partial'
                                : 'Blocked'}
                            </Chip>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: TRENDS (Performance + Insights) */}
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
        onClose={() => setAttDrawerOpen(false)}
        title="Record attendance"
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setAttDrawerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="att-form" size="compact">
              Save
            </Button>
          </>
        }
      >
        <form
          id="att-form"
          onSubmit={async (e) => {
            e.preventDefault();
            await onCreateAttendance(attForm);
            setAttDrawerOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject
            </label>
            <select
              required
              value={attForm.subject_id}
              onChange={(e) => setAttForm({ ...attForm, subject_id: Number(e.target.value) })}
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
              <input
                type="date"
                required
                value={attForm.date}
                onChange={(e) => setAttForm({ ...attForm, date: e.target.value })}
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Status
              </label>
              <select
                value={attForm.status}
                onChange={(e) => setAttForm({ ...attForm, status: e.target.value as AttendanceStatus })}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
        </form>
      </Drawer>

      {/* Inline Marks Drawer */}
      <Drawer
        isOpen={editingCell !== null}
        onClose={() => setEditingCell(null)}
        title={editingCell ? `Edit ${editingCell.label}` : 'Edit marks'}
        footer={
          <>
            <Button variant="secondary" size="compact" onClick={() => setEditingCell(null)}>
              Cancel
            </Button>
            <Button type="submit" form="cell-mark-form" size="compact" disabled={savingCell}>
              {savingCell ? 'Saving...' : 'Save marks'}
            </Button>
          </>
        }
      >
        <form id="cell-mark-form" onSubmit={handleSaveInlineMark} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Obtained marks
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={cellObtained}
                onChange={(e) => setCellObtained(e.target.value)}
                placeholder="Leave blank if pending"
                className="w-full px-3.5 text-[14px] app-input"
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
    </div>
  );
};
