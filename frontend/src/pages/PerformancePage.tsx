import React, { useState } from 'react';
import {
  Award,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Calculator,
  ChevronDown,
  ChevronRight,
  Lock,
  History,
  X,
} from 'lucide-react';
import {
  AttemptType,
  GpaTargetSimulatorResult,
  ResultStatus,
  Semester,
  SemesterAcademicRecord,
  SemesterPerformanceSummary,
  Subject,
  SubjectResult,
} from '../types';
import { api } from '../api/client';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicLoader } from '../components/AcademicLoader';

interface PerformancePageProps {
  semester: Semester | null;
  subjects: Subject[];
  summary: SemesterPerformanceSummary | null;
  record: SemesterAcademicRecord | null;
  results: SubjectResult[];
  loading: boolean;
  isReadOnly?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const ATTEMPT_LABELS: Record<AttemptType, string> = {
  regular: 'Regular',
  supplementary: 'Supplementary',
  arrear: 'Arrear',
  repeat: 'Repeat Course',
  improvement: 'Improvement',
};

const SOURCE_BADGES: Record<string, string> = {
  official_confirmed: 'Official Confirmed',
  exact_calculated: 'Calculated (Exact)',
  approximate_historical: 'Approximate (Historical GPAs)',
  mixed_incompatible: 'Mixed Scales Incompatible',
  insufficient_data: 'Insufficient Data',
};

export const PerformancePage: React.FC<PerformancePageProps> = ({
  semester,
  subjects,
  summary,
  record,
  results,
  loading,
  isReadOnly = false,
  onRefresh,
  onNotify,
}) => {
  // Official record modal
  const [isOfficialModalOpen, setIsOfficialModalOpen] = useState(false);
  const [offGpa, setOffGpa] = useState('');
  const [offCgpa, setOffCgpa] = useState('');
  const [offEarned, setOffEarned] = useState('');
  const [offAttempted, setOffAttempted] = useState('');
  const [offNote, setOffNote] = useState('');
  const [offConfirmed, setOffConfirmed] = useState(true);
  const [savingOfficial, setSavingOfficial] = useState(false);

  // Subject result modal
  const [isResultModalOpen, setIsResultModalOpen] = useState(false);
  const [editingResult, setEditingResult] = useState<SubjectResult | null>(null);
  const [resSubjectId, setResSubjectId] = useState<number>(subjects[0]?.id || 0);
  const [resAttemptType, setResAttemptType] = useState<AttemptType>('regular');
  const [resLinkedPrevId, setResLinkedPrevId] = useState<string>('');
  const [resCanonicalKey, setResCanonicalKey] = useState('');
  const [resCredits, setResCredits] = useState('3');
  const [resExamDate, setResExamDate] = useState('');
  const [resIntObt, setResIntObt] = useState('');
  const [resIntMax, setResIntMax] = useState('');
  const [resExtObt, setResExtObt] = useState('');
  const [resExtMax, setResExtMax] = useState('');
  const [resTotalPct, setResTotalPct] = useState('');
  const [resGradeLetter, setResGradeLetter] = useState('');
  const [resGradePoint, setResGradePoint] = useState('');
  const [resStatus, setResStatus] = useState<ResultStatus>('passed');
  const [resIsPassed, setResIsPassed] = useState<string>('true');
  const [resIsAbsent, setResIsAbsent] = useState(false);
  const [resIsOfficial, setResIsOfficial] = useState(false);
  const [resNotes, setResNotes] = useState('');
  const [resError, setResError] = useState('');
  const [savingResult, setSavingResult] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<SubjectResult | null>(null);

  // Target GPA/CGPA Simulator (Progressive disclosure)
  const [simOpen, setSimOpen] = useState(false);
  const [simCourses, setSimCourses] = useState<
    Array<{ code: string; name: string; credits: string; grade_letter: string; grade_point: string }>
  >([{ code: 'SIM101', name: 'Projected Course', credits: '3', grade_letter: '', grade_point: '9.0' }]);
  const [simTargetCgpa, setSimTargetCgpa] = useState('');
  const [simFutureCredits, setSimFutureCredits] = useState('');
  const [simResult, setSimResult] = useState<GpaTargetSimulatorResult | null>(null);
  const [simRunning, setSimRunning] = useState(false);

  const openOfficialModal = () => {
    setOffGpa(record?.official_gpa !== null && record?.official_gpa !== undefined ? String(record.official_gpa) : '');
    setOffCgpa(record?.official_cgpa !== null && record?.official_cgpa !== undefined ? String(record.official_cgpa) : '');
    setOffEarned(
      record?.official_earned_credits !== null && record?.official_earned_credits !== undefined
        ? String(record.official_earned_credits)
        : ''
    );
    setOffAttempted(
      record?.official_attempted_credits !== null && record?.official_attempted_credits !== undefined
        ? String(record.official_attempted_credits)
        : ''
    );
    setOffNote(record?.official_internal_marks_note || '');
    setOffConfirmed(record?.is_official_confirmed ?? true);
    setIsOfficialModalOpen(true);
  };

  const handleSaveOfficialRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semester) return;
    setSavingOfficial(true);
    try {
      await api.performance.upsertAcademicRecord(semester.id, {
        official_gpa: offGpa.trim() ? parseFloat(offGpa) : null,
        official_cgpa: offCgpa.trim() ? parseFloat(offCgpa) : null,
        official_earned_credits: offEarned.trim() ? parseFloat(offEarned) : null,
        official_attempted_credits: offAttempted.trim() ? parseFloat(offAttempted) : null,
        official_internal_marks_note: offNote.trim() || null,
        is_official_confirmed: offConfirmed,
        is_historical_rounded: Boolean(offGpa.trim()),
      });
      setIsOfficialModalOpen(false);
      await onRefresh();
      onNotify('success', 'Official Record Saved', 'Official semester GPA and credits updated.');
    } catch (err: any) {
      onNotify('error', 'Failed to Save Record', err.message);
    } finally {
      setSavingOfficial(false);
    }
  };

  const openCreateResultModal = () => {
    const firstSubj = subjects[0];
    setEditingResult(null);
    setResSubjectId(firstSubj?.id || 0);
    setResAttemptType('regular');
    setResLinkedPrevId('');
    setResCanonicalKey('');
    setResCredits(firstSubj ? String(firstSubj.credits) : '3');
    setResExamDate('');
    setResIntObt('');
    setResIntMax('');
    setResExtObt('');
    setResExtMax('');
    setResTotalPct('');
    setResGradeLetter('');
    setResGradePoint('');
    setResStatus('passed');
    setResIsPassed('true');
    setResIsAbsent(false);
    setResIsOfficial(false);
    setResNotes('');
    setResError('');
    setIsResultModalOpen(true);
  };

  const openEditResultModal = (res: SubjectResult) => {
    setEditingResult(res);
    setResSubjectId(res.subject_id);
    setResAttemptType(res.attempt_type);
    setResLinkedPrevId(res.linked_previous_result_id ? String(res.linked_previous_result_id) : '');
    setResCanonicalKey(res.canonical_course_key || '');
    setResCredits(String(res.credits));
    setResExamDate(res.exam_date || '');
    setResIntObt(res.internal_marks_obtained !== null && res.internal_marks_obtained !== undefined ? String(res.internal_marks_obtained) : '');
    setResIntMax(res.internal_marks_max !== null && res.internal_marks_max !== undefined ? String(res.internal_marks_max) : '');
    setResExtObt(res.external_marks_obtained !== null && res.external_marks_obtained !== undefined ? String(res.external_marks_obtained) : '');
    setResExtMax(res.external_marks_max !== null && res.external_marks_max !== undefined ? String(res.external_marks_max) : '');
    setResTotalPct(res.total_percentage !== null && res.total_percentage !== undefined ? String(res.total_percentage) : '');
    setResGradeLetter(res.grade_letter || '');
    setResGradePoint(res.grade_point !== null && res.grade_point !== undefined ? String(res.grade_point) : '');
    setResStatus(res.result_status);
    setResIsPassed(res.is_passed === true ? 'true' : res.is_passed === false ? 'false' : 'pending');
    setResIsAbsent(res.is_absent);
    setResIsOfficial(res.is_official);
    setResNotes(res.notes || '');
    setResError('');
    setIsResultModalOpen(true);
  };

  const handleSaveResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semester || !resSubjectId) {
      setResError('Please select a subject.');
      return;
    }
    setSavingResult(true);
    setResError('');
    try {
      const payload: Partial<SubjectResult> = {
        semester_id: semester.id,
        subject_id: resSubjectId,
        attempt_type: resAttemptType,
        linked_previous_result_id: resLinkedPrevId ? parseInt(resLinkedPrevId, 10) : null,
        canonical_course_key: resCanonicalKey.trim() || null,
        credits: resCredits.trim() ? parseFloat(resCredits) : 0,
        exam_date: resExamDate || null,
        internal_marks_obtained: resIntObt.trim() ? parseFloat(resIntObt) : null,
        internal_marks_max: resIntMax.trim() ? parseFloat(resIntMax) : null,
        external_marks_obtained: resExtObt.trim() ? parseFloat(resExtObt) : null,
        external_marks_max: resExtMax.trim() ? parseFloat(resExtMax) : null,
        total_percentage: resTotalPct.trim() ? parseFloat(resTotalPct) : null,
        grade_letter: resGradeLetter.trim() || null,
        grade_point: resGradePoint.trim() ? parseFloat(resGradePoint) : null,
        result_status: resStatus,
        is_passed: resIsPassed === 'true' ? true : resIsPassed === 'false' ? false : null,
        is_absent: resIsAbsent,
        is_official: resIsOfficial,
        notes: resNotes.trim() || null,
      };
      if (editingResult) {
        await api.performance.updateResult(editingResult.id, payload);
      } else {
        await api.performance.createResult(payload);
      }
      setIsResultModalOpen(false);
      await onRefresh();
      onNotify('success', editingResult ? 'Result Updated' : 'Result Recorded', 'Academic performance recalculated.');
    } catch (err: any) {
      setResError(err.message || 'Failed to save subject result.');
    } finally {
      setSavingResult(false);
    }
  };

  const handleRunSimulator = async () => {
    if (!semester) return;
    setSimRunning(true);
    try {
      const res = await api.performance.simulateGpaTarget({
        semester_id: semester.id,
        hypothetical_courses: simCourses.map((c) => ({
          code: c.code.trim().toUpperCase() || 'COURSE',
          name: c.name.trim() || 'Projected Course',
          credits: parseFloat(c.credits) || 0,
          grade_letter: c.grade_letter.trim() || null,
          grade_point: c.grade_point.trim() ? parseFloat(c.grade_point) : null,
          is_passed: true,
        })),
        target_cgpa: simTargetCgpa.trim() ? parseFloat(simTargetCgpa) : null,
        future_credits: simFutureCredits.trim() ? parseFloat(simFutureCredits) : null,
      });
      setSimResult(res);
    } catch (err: any) {
      onNotify('error', 'Simulation Error', err.message);
    } finally {
      setSimRunning(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="p-4 sm:p-8 max-w-6xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="performance" size="lg" message="Loading academic performance..." />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
              Academic Performance
            </h2>
            {summary && (
              <span className="text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary">
                {summary.mode === 'advanced'
                  ? `Advanced · ${summary.regulation_profile_name || 'Custom'}`
                  : 'Basic Mode'}
              </span>
            )}
            {isReadOnly && (
              <span className="inline-flex items-center space-x-1 text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                <Lock className="w-2.5 h-2.5" />
                <span>Archived Read-only</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Official semester GPA & CGPA records, calculated credit-weighted performance, and exam attempt history.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={isReadOnly || !semester}
            onClick={openOfficialModal}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors disabled:opacity-40"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Record Official GPA</span>
          </button>
          <button
            type="button"
            disabled={isReadOnly || !semester || subjects.length === 0}
            onClick={openCreateResultModal}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Subject Result</span>
          </button>
        </div>
      </div>

      {/* Summary Strip: Official vs Calculated vs Approximate vs Target */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="app-card rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-txt-secondary">Official GPA / CGPA</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                Official
              </span>
            </div>
            <p className="text-xl font-mono font-medium text-txt-primary">
              {summary.official_gpa !== null && summary.official_gpa !== undefined
                ? summary.official_gpa
                : '—'}
              {summary.official_cgpa !== null && summary.official_cgpa !== undefined && (
                <span className="text-xs text-txt-muted ml-2">CGPA {summary.official_cgpa}</span>
              )}
            </p>
            <p className="text-[11px] text-txt-muted">
              {summary.official_earned_credits !== null && summary.official_earned_credits !== undefined
                ? `${summary.official_earned_credits} official credits`
                : 'Not recorded'}
            </p>
          </div>

          <div className="app-card rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-txt-secondary">Calculated Term GPA</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-subtle text-accent-text">
                {summary.blocked_incomplete ? 'Incomplete' : 'Calculated'}
              </span>
            </div>
            <p className="text-xl font-mono font-medium text-txt-primary">
              {summary.calculated_gpa !== null && summary.calculated_gpa !== undefined
                ? summary.calculated_gpa
                : '—'}
            </p>
            <p className="text-[11px] text-txt-muted font-mono">
              {summary.earned_credits} earned / {summary.attempted_credits} attempted cr
            </p>
          </div>

          <div className="app-card rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-txt-secondary">Cumulative CGPA</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary">
                {SOURCE_BADGES[summary.cumulative_source_label] || summary.cumulative_source_label}
              </span>
            </div>
            <p className="text-xl font-mono font-medium text-txt-primary">
              {summary.calculated_cgpa !== null && summary.calculated_cgpa !== undefined
                ? summary.calculated_cgpa
                : '—'}
            </p>
            <p className="text-[11px] text-txt-muted font-mono">
              {summary.cumulative_earned_credits} cum. earned credits
            </p>
          </div>

          <div className="app-card rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-txt-secondary">Degree Credits</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                Target
              </span>
            </div>
            <p className="text-xl font-mono font-medium text-txt-primary">
              {summary.degree_completion_percentage !== null && summary.degree_completion_percentage !== undefined
                ? `${summary.degree_completion_percentage}%`
                : '—'}
            </p>
            <p className="text-[11px] text-txt-muted">
              {summary.graduation_credits_required
                ? `${summary.cumulative_earned_credits} / ${summary.graduation_credits_required} required`
                : 'Graduation credit target unconfigured'}
            </p>
          </div>
        </div>
      )}

      {/* Warnings / Blocked banners */}
      {summary?.cumulative_blocked_reason && (
        <div className="p-3.5 rounded-xl bg-semantic-danger-subtle border border-semantic-danger/20 flex items-center space-x-2.5 text-xs text-semantic-danger">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{summary.cumulative_blocked_reason}</span>
        </div>
      )}

      {summary?.blocked_reason && (
        <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-subtle flex items-center space-x-2.5 text-xs text-txt-secondary">
          <AlertCircle className="w-4 h-4 shrink-0 text-semantic-warning" />
          <span>{summary.blocked_reason}</span>
        </div>
      )}

      {/* Subject Results & Attempt History */}
      <div className="app-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-subtle flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <History className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-medium text-txt-primary">
              Subject Results & Attempt History ({results.length})
            </h3>
          </div>
        </div>

        {results.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Award}
              title="No subject results recorded for this semester"
              description={
                subjects.length === 0
                  ? 'Add courses first on the Subjects page, or record official semester GPA directly.'
                  : 'Record regular, arrear, supplementary, or repeat examination results without losing prior attempts.'
              }
              actionText={subjects.length > 0 && !isReadOnly ? 'Record Subject Result' : undefined}
              onAction={subjects.length > 0 && !isReadOnly ? openCreateResultModal : undefined}
            />
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {results.map((r) => (
              <div
                key={r.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-surface-elevated/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="font-mono font-medium text-txt-primary">{r.subject_code}</span>
                    <span className="text-txt-primary truncate">{r.subject_name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary font-mono">
                      Attempt #{r.attempt_number} · {ATTEMPT_LABELS[r.attempt_type] || r.attempt_type}
                    </span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        r.is_official
                          ? 'bg-accent-subtle text-accent-text'
                          : 'bg-surface-elevated border border-border-subtle text-txt-muted'
                      }`}
                    >
                      {r.is_official ? 'Official' : 'Self-recorded'}
                    </span>
                    {r.is_passed === false && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-semantic-danger-subtle text-semantic-danger">
                        Failed / Arrear
                      </span>
                    )}
                    {r.is_absent && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated text-txt-muted">
                        Absent
                      </span>
                    )}
                  </div>
                  <div className="flex items-center flex-wrap gap-3 text-[11px] text-txt-muted font-mono">
                    <span>{r.credits} cr</span>
                    {r.internal_marks_obtained !== null && r.internal_marks_obtained !== undefined && (
                      <span>
                        Int: {r.internal_marks_obtained}
                        {r.internal_marks_max ? `/${r.internal_marks_max}` : ''}
                      </span>
                    )}
                    {r.external_marks_obtained !== null && r.external_marks_obtained !== undefined && (
                      <span>
                        Ext: {r.external_marks_obtained}
                        {r.external_marks_max ? `/${r.external_marks_max}` : ''}
                      </span>
                    )}
                    {r.total_percentage !== null && r.total_percentage !== undefined && (
                      <span>Total: {r.total_percentage}%</span>
                    )}
                    {r.linked_previous_result_id && <span>Linked prev #{r.linked_previous_result_id}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right font-mono">
                    <p className="text-sm font-medium text-txt-primary">
                      {r.grade_letter || '—'}
                      {r.grade_point !== null && r.grade_point !== undefined ? ` (${r.grade_point})` : ''}
                    </p>
                    <p className="text-[10px] text-txt-muted capitalize">{r.result_status}</p>
                  </div>
                  {!isReadOnly && (
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => openEditResultModal(r)}
                        className="p-1.5 rounded-lg text-txt-muted hover:text-txt-primary hover:bg-surface-elevated"
                        title="Edit result"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="p-1.5 rounded-lg text-txt-muted hover:text-semantic-danger hover:bg-surface-elevated"
                        title="Delete result"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* GPA & CGPA Target Simulator (Progressive Disclosure) */}
      <div className="app-card rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setSimOpen((v) => !v)}
          className="w-full px-5 py-3.5 bg-surface-elevated flex items-center justify-between text-xs font-medium text-txt-primary"
        >
          <span className="inline-flex items-center space-x-2">
            <Calculator className="w-4 h-4 text-accent" />
            <span>GPA & CGPA Target Simulator (Temporary What-If)</span>
          </span>
          {simOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        {simOpen && (
          <div className="p-5 space-y-4 text-xs border-t border-border-subtle">
            <p className="text-txt-secondary">
              Simulates this semester using the hypothetical courses entered below (replacing current semester&apos;s recorded courses in the simulation) combined with prior semesters&apos; cumulative credits and grade points. Saved records are never altered.
            </p>
            <div className="space-y-2">
              <div className="hidden sm:grid sm:grid-cols-5 gap-2 text-[11px] font-medium text-txt-secondary px-0.5">
                <span>Course Code</span>
                <span>Course Title</span>
                <span>Credits</span>
                <span>Grade Letter (Opt.)</span>
                <span>Grade Point</span>
              </div>
              {simCourses.map((c, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={c.code}
                    onChange={(e) => {
                      const next = [...simCourses];
                      next[idx].code = e.target.value;
                      setSimCourses(next);
                    }}
                    placeholder="Course code"
                    className="px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                  <input
                    type="text"
                    value={c.name}
                    onChange={(e) => {
                      const next = [...simCourses];
                      next[idx].name = e.target.value;
                      setSimCourses(next);
                    }}
                    placeholder="Course title"
                    className="px-2.5 py-1.5 app-input rounded-lg"
                  />
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="30"
                    value={c.credits}
                    onChange={(e) => {
                      const next = [...simCourses];
                      next[idx].credits = e.target.value;
                      setSimCourses(next);
                    }}
                    placeholder="Credits"
                    className="px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                  <input
                    type="text"
                    value={c.grade_letter}
                    onChange={(e) => {
                      const next = [...simCourses];
                      next[idx].grade_letter = e.target.value;
                      setSimCourses(next);
                    }}
                    placeholder="Grade letter (opt)"
                    className="px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={c.grade_point}
                    onChange={(e) => {
                      const next = [...simCourses];
                      next[idx].grade_point = e.target.value;
                      setSimCourses(next);
                    }}
                    placeholder="Grade point"
                    className="px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setSimCourses([
                    ...simCourses,
                    { code: `SIM${simCourses.length + 1}`, name: 'Hypothetical Course', credits: '3', grade_letter: '', grade_point: '9.0' },
                  ])
                }
                className="text-accent-text hover:underline"
              >
                + Add Hypothetical Course
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] text-txt-secondary mb-1">Target CGPA (Optional)</label>
                <input
                  type="number"
                  step="0.01"
                  value={simTargetCgpa}
                  onChange={(e) => setSimTargetCgpa(e.target.value)}
                  placeholder="e.g. 9.0"
                  className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-txt-secondary mb-1">Remaining Future Credits (Explicit)</label>
                <input
                  type="number"
                  step="0.001"
                  value={simFutureCredits}
                  onChange={(e) => setSimFutureCredits(e.target.value)}
                  placeholder="e.g. 24"
                  className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                />
              </div>
              <button
                type="button"
                disabled={simRunning || !semester}
                onClick={handleRunSimulator}
                className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium hover:bg-accent-hover disabled:opacity-50"
              >
                {simRunning ? 'Simulating...' : 'Run Simulation'}
              </button>
            </div>

            {simResult && (
              <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-subtle space-y-2">
                <div className="flex items-center flex-wrap gap-4 font-mono">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-accent-subtle text-accent-text font-sans">
                    Simulation Only
                  </span>
                  <span>Term GPA: <strong>{simResult.hypothetical_semester_gpa ?? '—'}</strong></span>
                  <span>Cumulative CGPA: <strong>{simResult.hypothetical_cumulative_cgpa ?? '—'}</strong></span>
                  {simResult.required_future_gpa !== null && simResult.required_future_gpa !== undefined && (
                    <span>Required Future GPA: <strong>{simResult.required_future_gpa}</strong></span>
                  )}
                </div>
                <p className={simResult.feasibility_status === 'mathematically_impossible' ? 'text-semantic-danger' : 'text-txt-secondary'}>
                  {simResult.explanation}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Record Official GPA Modal */}
      {isOfficialModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">Official Semester Record</h3>
              <button onClick={() => setIsOfficialModalOpen(false)} className="text-txt-muted hover:text-txt-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOfficialRecord} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-txt-secondary mb-1">Official GPA</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={offGpa}
                    onChange={(e) => setOffGpa(e.target.value)}
                    placeholder="e.g. 8.85"
                    className="w-full px-3 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Official CGPA</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={offCgpa}
                    onChange={(e) => setOffCgpa(e.target.value)}
                    placeholder="e.g. 8.72"
                    className="w-full px-3 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Official Earned Credits</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={offEarned}
                    onChange={(e) => setOffEarned(e.target.value)}
                    placeholder="e.g. 22.5"
                    className="w-full px-3 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Official Attempted Credits</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={offAttempted}
                    onChange={(e) => setOffAttempted(e.target.value)}
                    placeholder="e.g. 24"
                    className="w-full px-3 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-txt-secondary mb-1">Official Notes (Optional)</label>
                <input
                  type="text"
                  value={offNote}
                  onChange={(e) => setOffNote(e.target.value)}
                  placeholder="Transcript reference or remark"
                  className="w-full px-3 py-1.5 app-input rounded-lg"
                />
              </div>
              <label className="inline-flex items-center space-x-2 text-txt-primary">
                <input
                  type="checkbox"
                  checked={offConfirmed}
                  onChange={(e) => setOffConfirmed(e.target.checked)}
                />
                <span>Confirmed from official transcript</span>
              </label>
              <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
                <button type="button" onClick={() => setIsOfficialModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-surface-elevated">
                  Cancel
                </button>
                <button type="submit" disabled={savingOfficial} className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium disabled:opacity-50">
                  {savingOfficial ? 'Saving...' : 'Save Official Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Subject Result Modal */}
      {isResultModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-lg w-full p-5 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">
                {editingResult ? 'Edit Subject Result' : 'Record Subject Result / Attempt'}
              </h3>
              <button onClick={() => setIsResultModalOpen(false)} className="text-txt-muted hover:text-txt-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            {resError && (
              <div className="p-2.5 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger">{resError}</div>
            )}
            <form onSubmit={handleSaveResult} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-txt-secondary mb-1">Subject *</label>
                  <select
                    disabled={!!editingResult}
                    value={resSubjectId}
                    onChange={(e) => {
                      const sid = parseInt(e.target.value, 10);
                      setResSubjectId(sid);
                      const s = subjects.find((x) => x.id === sid);
                      if (s) setResCredits(String(s.credits));
                    }}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Attempt Type</label>
                  <select
                    value={resAttemptType}
                    onChange={(e) => setResAttemptType(e.target.value as AttemptType)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    <option value="regular">Regular</option>
                    <option value="arrear">Arrear</option>
                    <option value="supplementary">Supplementary</option>
                    <option value="repeat">Repeat Course</option>
                    <option value="improvement">Improvement</option>
                  </select>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Credits</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="30"
                    value={resCredits}
                    onChange={(e) => setResCredits(e.target.value)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Status</label>
                  <select
                    value={resStatus}
                    onChange={(e) => setResStatus(e.target.value as ResultStatus)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    <option value="passed">Passed</option>
                    <option value="failed">Failed</option>
                    <option value="graded">Graded</option>
                    <option value="pending">Pending</option>
                    <option value="absent">Absent</option>
                    <option value="incomplete">Incomplete</option>
                    <option value="withheld">Withheld</option>
                    <option value="exempt">Exempt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Grade Letter (Optional)</label>
                  <input
                    type="text"
                    value={resGradeLetter}
                    onChange={(e) => setResGradeLetter(e.target.value)}
                    placeholder="e.g. A+"
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Grade Point (Optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={resGradePoint}
                    onChange={(e) => setResGradePoint(e.target.value)}
                    placeholder="e.g. 9.0"
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Internal Obtained / Max</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      value={resIntObt}
                      onChange={(e) => setResIntObt(e.target.value)}
                      placeholder="Obt"
                      className="w-full px-2 py-1.5 app-input rounded-lg font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={resIntMax}
                      onChange={(e) => setResIntMax(e.target.value)}
                      placeholder="Max"
                      className="w-full px-2 py-1.5 app-input rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">External Obtained / Max</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      value={resExtObt}
                      onChange={(e) => setResExtObt(e.target.value)}
                      placeholder="Obt"
                      className="w-full px-2 py-1.5 app-input rounded-lg font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={resExtMax}
                      onChange={(e) => setResExtMax(e.target.value)}
                      placeholder="Max"
                      className="w-full px-2 py-1.5 app-input rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Passed Outcome</label>
                  <select
                    value={resIsPassed}
                    onChange={(e) => setResIsPassed(e.target.value)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    <option value="true">Passed</option>
                    <option value="false">Failed</option>
                    <option value="pending">Pending / Unconfirmed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Total % (Optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={resTotalPct}
                    onChange={(e) => setResTotalPct(e.target.value)}
                    placeholder="e.g. 84.5"
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
              </div>

              {results.length > 0 && (
                <div>
                  <label className="block text-txt-secondary mb-1">
                    Explicit Link to Prior Attempt (Optional, for Arrear / Repeat)
                  </label>
                  <select
                    value={resLinkedPrevId}
                    onChange={(e) => setResLinkedPrevId(e.target.value)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    <option value="">No prior attempt link</option>
                    {results
                      .filter((x) => !editingResult || x.id !== editingResult.id)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          #{x.id} {x.subject_code} Attempt #{x.attempt_number} ({x.result_status})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-4">
                <label className="inline-flex items-center space-x-2">
                  <input type="checkbox" checked={resIsOfficial} onChange={(e) => setResIsOfficial(e.target.checked)} />
                  <span>Official Institutional Result</span>
                </label>
                <label className="inline-flex items-center space-x-2">
                  <input type="checkbox" checked={resIsAbsent} onChange={(e) => setResIsAbsent(e.target.checked)} />
                  <span>Marked Absent</span>
                </label>
              </div>

              <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
                <button type="button" onClick={() => setIsResultModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-surface-elevated">
                  Cancel
                </button>
                <button type="submit" disabled={savingResult} className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium disabled:opacity-50">
                  {savingResult ? 'Saving...' : 'Save Result'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          isOpen={!!deleteTarget}
          title="Delete Subject Result"
          message={`Delete Attempt #${deleteTarget.attempt_number} for ${deleteTarget.subject_code}?`}
          confirmText="Delete Result"
          isDanger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            try {
              await api.performance.deleteResult(deleteTarget.id);
              setDeleteTarget(null);
              await onRefresh();
              onNotify('info', 'Result Removed', 'Subject result deleted.');
            } catch (err: any) {
              setDeleteTarget(null);
              onNotify('error', 'Delete Failed', err.message);
            }
          }}
        />
      )}
    </div>
  );
};
