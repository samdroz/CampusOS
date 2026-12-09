import React, { useState } from 'react';
import {
  ClipboardList,
  Plus,
  Edit2,
  Trash2,
  Calculator,
  ChevronDown,
  ChevronRight,
  Lock,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  AssessmentStatus,
  Assignment,
  Exam,
  InternalAssessment,
  InternalExternalPredictorResult,
  Semester,
  Subject,
  SubjectInternalBreakdown,
} from '../types';
import { api } from '../api/client';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicLoader } from '../components/AcademicLoader';

interface InternalMarksPageProps {
  semester: Semester | null;
  subjects: Subject[];
  exams?: Exam[];
  assignments?: Assignment[];
  assessments: InternalAssessment[];
  breakdowns: SubjectInternalBreakdown[];
  loading: boolean;
  isReadOnly?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const STRATEGY_LABELS: Record<string, string> = {
  weighted_average: 'Weighted Average',
  simple_average: 'Simple Average',
  best_n: 'Best N Assessments',
  sum_applicable: 'Sum of Applicable Marks',
  normalized: 'Normalized Marks',
  direct: 'Direct Marks',
  threshold: 'Threshold-Based',
  completion: 'Completion-Based',
  manual: 'Manual Official Marks',
};

const STANDARD_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: 'model_exam', label: 'Model Exam' },
  { key: 'internal_exam', label: 'Internal Exam' },
  { key: 'continuous_assessment', label: 'Continuous Assessment' },
  { key: 'assignment', label: 'Assignment' },
  { key: 'quiz', label: 'Quiz' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'lab', label: 'Laboratory' },
  { key: 'practical', label: 'Practical Exam' },
  { key: 'project', label: 'Project' },
  { key: 'presentation', label: 'Presentation' },
  { key: 'certification', label: 'Certification' },
  { key: 'viva', label: 'Viva' },
];

export const InternalMarksPage: React.FC<InternalMarksPageProps> = ({
  semester,
  subjects,
  exams = [],
  assignments = [],
  assessments,
  breakdowns,
  loading,
  isReadOnly = false,
  onRefresh,
  onNotify,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  // Assessment modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAssessment, setEditingAssessment] = useState<InternalAssessment | null>(null);
  const [formSubjectId, setFormSubjectId] = useState<number>(subjects[0]?.id || 0);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState('continuous_assessment');
  const [formCustomCategory, setFormCustomCategory] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formMax, setFormMax] = useState('50');
  const [formObtained, setFormObtained] = useState('');
  const [formWeight, setFormWeight] = useState('');
  const [formStatus, setFormStatus] = useState<AssessmentStatus>('graded');
  const [formCounts, setFormCounts] = useState(true);
  const [formIsOfficial, setFormIsOfficial] = useState(false);
  const [formExamId, setFormExamId] = useState<string>('');
  const [formAssignId, setFormAssignId] = useState<string>('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<InternalAssessment | null>(null);

  // Predictor state
  const [predOpen, setPredOpen] = useState(false);
  const [predSubjectId, setPredSubjectId] = useState<number>(subjects[0]?.id || 0);
  const [predTargetPct, setPredTargetPct] = useState('75');
  const [predTargetGrade, setPredTargetGrade] = useState('');
  const [predHypRemInt, setPredHypRemInt] = useState('');
  const [predResult, setPredResult] = useState<InternalExternalPredictorResult | null>(null);
  const [predRunning, setPredRunning] = useState(false);

  const openCreateModal = () => {
    setEditingAssessment(null);
    setFormSubjectId(subjects[0]?.id || 0);
    setFormTitle('');
    setFormCategory('continuous_assessment');
    setFormCustomCategory('');
    setFormDate('');
    setFormMax('50');
    setFormObtained('');
    setFormWeight('');
    setFormStatus('graded');
    setFormCounts(true);
    setFormIsOfficial(false);
    setFormExamId('');
    setFormAssignId('');
    setFormNotes('');
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (ia: InternalAssessment) => {
    setEditingAssessment(ia);
    setFormSubjectId(ia.subject_id);
    setFormTitle(ia.title);
    const isStd = STANDARD_CATEGORIES.some((c) => c.key === ia.category);
    setFormCategory(isStd ? ia.category : 'custom');
    setFormCustomCategory(isStd ? '' : ia.category);
    setFormDate(ia.assessment_date || '');
    setFormMax(String(ia.max_marks));
    setFormObtained(ia.obtained_marks !== null && ia.obtained_marks !== undefined ? String(ia.obtained_marks) : '');
    setFormWeight(ia.weight !== null && ia.weight !== undefined ? String(ia.weight) : '');
    setFormStatus(ia.status);
    setFormCounts(ia.counts_toward_internal);
    setFormIsOfficial(ia.is_official);
    setFormExamId(ia.exam_id ? String(ia.exam_id) : '');
    setFormAssignId(ia.assignment_id ? String(ia.assignment_id) : '');
    setFormNotes(ia.notes || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSaveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semester || !formSubjectId) {
      setFormError('Please select a subject.');
      return;
    }
    const resolvedCategory =
      formCategory === 'custom'
        ? formCustomCategory.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'custom'
        : formCategory;
    setSaving(true);
    setFormError('');
    try {
      const payload: Partial<InternalAssessment> = {
        semester_id: semester.id,
        subject_id: formSubjectId,
        title: formTitle.trim(),
        category: resolvedCategory,
        assessment_date: formDate || null,
        max_marks: parseFloat(formMax),
        obtained_marks: formObtained.trim() ? parseFloat(formObtained) : null,
        weight: formWeight.trim() ? parseFloat(formWeight) : null,
        status: formStatus,
        counts_toward_internal: formCounts,
        is_official: formIsOfficial,
        exam_id: formExamId ? parseInt(formExamId, 10) : null,
        assignment_id: formAssignId ? parseInt(formAssignId, 10) : null,
        notes: formNotes.trim() || null,
      };
      if (editingAssessment) {
        await api.performance.updateAssessment(editingAssessment.id, payload);
      } else {
        await api.performance.createAssessment(payload);
      }
      setIsModalOpen(false);
      await onRefresh();
      onNotify('success', editingAssessment ? 'Assessment Updated' : 'Assessment Recorded', 'Internal marks updated.');
    } catch (err: any) {
      setFormError(err.message || 'Failed to save internal assessment.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunPredictor = async () => {
    const sid = predSubjectId || subjects[0]?.id;
    if (!sid) return;
    setPredRunning(true);
    try {
      const res = await api.performance.predictExam({
        subject_id: sid,
        target_overall_percentage: predTargetPct.trim() ? parseFloat(predTargetPct) : null,
        target_grade_letter: predTargetGrade.trim() || null,
        hypothetical_remaining_internal_percentage: predHypRemInt.trim() ? parseFloat(predHypRemInt) : null,
        hypothetical_external_percentage: null,
      });
      setPredResult(res);
    } catch (err: any) {
      onNotify('error', 'Prediction Failed', err.message);
    } finally {
      setPredRunning(false);
    }
  };

  const filteredAssessments = assessments.filter((ia) => {
    if (categoryFilter !== 'all' && ia.category !== categoryFilter) return false;
    if (subjectFilter !== 'all' && String(ia.subject_id) !== subjectFilter) return false;
    return true;
  });

  const subjectExams = exams.filter((ex) => ex.subject_id === formSubjectId);
  const subjectAssignments = assignments.filter((a) => a.subject_id === formSubjectId);

  if (loading && assessments.length === 0 && breakdowns.length === 0) {
    return (
      <div className="p-4 sm:p-8 max-w-6xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="exams" size="lg" message="Loading internal assessments..." />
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
              Internal Marks Centre
            </h2>
            {isReadOnly && (
              <span className="inline-flex items-center space-x-1 text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                <Lock className="w-2.5 h-2.5" />
                <span>Archived Read-only</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Track model exams, continuous assessments, labs, and predict required external exam scores.
          </p>
        </div>

        <button
          type="button"
          disabled={isReadOnly || !semester || subjects.length === 0}
          onClick={openCreateModal}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors self-start sm:self-auto disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Assessment</span>
        </button>
      </div>

      {/* Subject Breakdowns */}
      {breakdowns.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {breakdowns.map((b) => (
            <div key={b.subject_id} className="app-card rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-txt-primary">{b.subject_code}</span>
                    <span className="text-sm font-medium text-txt-primary">{b.subject_name}</span>
                  </div>
                  <p className="text-[11px] text-txt-muted mt-0.5">
                    Strategy: {STRATEGY_LABELS[b.strategy_used] || b.strategy_used} · Int/Ext {b.internal_weight}% / {b.external_weight}%
                  </p>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary capitalize">
                  {b.status_label}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-subtle text-xs">
                <div>
                  <p className="text-[10px] text-txt-muted">Calculated Internal</p>
                  <p className="font-mono font-medium text-txt-primary">
                    {b.calculated_internal_percentage !== null && b.calculated_internal_percentage !== undefined
                      ? `${b.calculated_internal_percentage}%`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-txt-muted">Raw Graded</p>
                  <p className="font-mono text-txt-primary">
                    {b.raw_obtained_sum !== null && b.raw_max_sum !== null
                      ? `${b.raw_obtained_sum}/${b.raw_max_sum}`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-txt-muted">Official Internal</p>
                  <p className="font-mono text-txt-primary">
                    {b.official_internal_obtained !== null && b.official_internal_obtained !== undefined
                      ? `${b.official_internal_obtained}${b.official_internal_max ? `/${b.official_internal_max}` : ''}`
                      : '—'}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-txt-muted">
                Graded: {b.graded_count} · Missing/Pending: {b.missing_count} · Absent: {b.absent_count} · Excused/Cancelled: {b.excused_cancelled_count}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar & Assessments List */}
      <div className="app-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <ClipboardList className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-medium text-txt-primary">
              Assessments ({filteredAssessments.length})
            </h3>
          </div>
          <div className="flex items-center flex-wrap gap-2 text-xs">
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-2.5 py-1 app-input rounded-lg"
            >
              <option value="all">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1 app-input rounded-lg"
            >
              <option value="all">All Categories</option>
              {STANDARD_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredAssessments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ClipboardList}
              title="No assessments recorded"
              description={
                subjects.length === 0
                  ? 'Add courses first on the Subjects page to start recording internal assessments.'
                  : 'Record model exams, continuous assessments, quizzes, assignments, or lab marks. Missing scores remain pending (never forced to zero).'
              }
              actionText={subjects.length > 0 && !isReadOnly ? 'Add Assessment' : undefined}
              onAction={subjects.length > 0 && !isReadOnly ? openCreateModal : undefined}
            />
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {filteredAssessments.map((ia) => (
              <div
                key={ia.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-surface-elevated/40"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="font-mono font-medium text-txt-primary">{ia.subject_code}</span>
                    <span className="font-medium text-txt-primary">{ia.title}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary">
                      {ia.category}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted capitalize">
                      {ia.status.replace('_', ' ')}
                    </span>
                    {ia.is_official && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-subtle text-accent-text">
                        Official
                      </span>
                    )}
                  </div>
                  <div className="flex items-center flex-wrap gap-3 text-[11px] text-txt-muted font-mono">
                    {ia.assessment_date && <span>{ia.assessment_date}</span>}
                    {ia.weight !== null && ia.weight !== undefined && <span>Weight: {ia.weight}</span>}
                    {!ia.counts_toward_internal && <span>Excluded from internal total</span>}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-medium text-txt-primary">
                    {ia.obtained_marks !== null && ia.obtained_marks !== undefined
                      ? `${ia.obtained_marks} / ${ia.max_marks}`
                      : `— / ${ia.max_marks}`}
                  </span>
                  {!isReadOnly && (
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(ia)}
                        className="p-1.5 rounded-lg text-txt-muted hover:text-txt-primary hover:bg-surface-elevated"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ia)}
                        className="p-1.5 rounded-lg text-txt-muted hover:text-semantic-danger hover:bg-surface-elevated"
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

      {/* Internal & External Predictor (Progressive Disclosure) */}
      <div className="app-card rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setPredOpen((v) => !v)}
          className="w-full px-5 py-3.5 bg-surface-elevated flex items-center justify-between text-xs font-medium text-txt-primary"
        >
          <span className="inline-flex items-center space-x-2">
            <Calculator className="w-4 h-4 text-accent" />
            <span>Examination & Internal Marks Predictor (Temporary What-If)</span>
          </span>
          {predOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        {predOpen && (
          <div className="p-5 space-y-4 text-xs border-t border-border-subtle">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] text-txt-secondary mb-1">Subject</label>
                <select
                  value={predSubjectId || subjects[0]?.id || 0}
                  onChange={(e) => setPredSubjectId(parseInt(e.target.value, 10))}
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
                <label className="block text-[11px] text-txt-secondary mb-1">Target Overall %</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={predTargetPct}
                  onChange={(e) => setPredTargetPct(e.target.value)}
                  placeholder="e.g. 75"
                  className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-txt-secondary mb-1">Target Grade (Optional)</label>
                <input
                  type="text"
                  value={predTargetGrade}
                  onChange={(e) => setPredTargetGrade(e.target.value)}
                  placeholder="e.g. A+"
                  className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-txt-secondary mb-1">What-if Remaining Int %</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={predHypRemInt}
                  onChange={(e) => setPredHypRemInt(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                />
              </div>
              <button
                type="button"
                disabled={predRunning || subjects.length === 0}
                onClick={handleRunPredictor}
                className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium hover:bg-accent-hover disabled:opacity-50"
              >
                {predRunning ? 'Calculating...' : 'Predict Required Score'}
              </button>
            </div>

            {predResult && (
              <div className="p-4 rounded-xl bg-surface-elevated border border-border-subtle space-y-2">
                <div className="flex items-center flex-wrap gap-4 font-mono">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-accent-subtle text-accent-text font-sans">
                    Simulation Only
                  </span>
                  <span>Current Int: <strong>{predResult.current_internal_percentage ?? '—'}%</strong></span>
                  <span>Max Achievable Int: <strong>{predResult.max_achievable_internal_percentage ?? '—'}%</strong></span>
                  <span>Max Overall: <strong>{predResult.max_achievable_overall_percentage ?? '—'}%</strong></span>
                  {predResult.required_external_percentage !== null && predResult.required_external_percentage !== undefined && (
                    <span>Required External: <strong>{predResult.required_external_percentage}%</strong></span>
                  )}
                </div>
                <p
                  className={
                    predResult.feasibility_status === 'mathematically_impossible'
                      ? 'text-semantic-danger font-medium flex items-center gap-1.5'
                      : 'text-txt-secondary'
                  }
                >
                  {predResult.feasibility_status === 'mathematically_impossible' && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
                  <span>{predResult.explanation}</span>
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Assessment Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-lg w-full p-5 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">
                {editingAssessment ? 'Edit Internal Assessment' : 'Add Internal Assessment'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-txt-muted hover:text-txt-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError && (
              <div className="p-2.5 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger">{formError}</div>
            )}
            <form onSubmit={handleSaveAssessment} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-txt-secondary mb-1">Subject *</label>
                  <select
                    disabled={!!editingAssessment}
                    value={formSubjectId}
                    onChange={(e) => setFormSubjectId(parseInt(e.target.value, 10))}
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
                  <label className="block text-txt-secondary mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    {STANDARD_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                    <option value="custom">Custom Category...</option>
                  </select>
                </div>
              </div>

              {formCategory === 'custom' && (
                <div>
                  <label className="block text-txt-secondary mb-1">Custom Category Key</label>
                  <input
                    type="text"
                    value={formCustomCategory}
                    onChange={(e) => setFormCustomCategory(e.target.value)}
                    placeholder="e.g. seminar"
                    className="w-full px-3 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-txt-secondary mb-1">Assessment Name *</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Internal Assessment Test 1"
                  className="w-full px-3 py-1.5 app-input rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-txt-secondary mb-1">Obtained Marks</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formObtained}
                    onChange={(e) => setFormObtained(e.target.value)}
                    placeholder="Blank = pending"
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Max Marks *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="0.01"
                    value={formMax}
                    onChange={(e) => setFormMax(e.target.value)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Weight (Opt)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={formWeight}
                    onChange={(e) => setFormWeight(e.target.value)}
                    placeholder="e.g. 25"
                    className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-txt-secondary mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as AssessmentStatus)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  >
                    <option value="graded">Graded</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="awaiting_results">Awaiting Results</option>
                    <option value="absent">Absent</option>
                    <option value="excused">Excused</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Assessment Date</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 app-input rounded-lg"
                  />
                </div>
              </div>

              {(subjectExams.length > 0 || subjectAssignments.length > 0) && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-txt-secondary mb-1">Link Exam (Optional)</label>
                    <select
                      value={formExamId}
                      onChange={(e) => setFormExamId(e.target.value)}
                      className="w-full px-2.5 py-1.5 app-input rounded-lg"
                    >
                      <option value="">None</option>
                      {subjectExams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.title} ({ex.exam_date})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-txt-secondary mb-1">Link Assignment (Optional)</label>
                    <select
                      value={formAssignId}
                      onChange={(e) => setFormAssignId(e.target.value)}
                      className="w-full px-2.5 py-1.5 app-input rounded-lg"
                    >
                      <option value="">None</option>
                      {subjectAssignments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-4">
                <label className="inline-flex items-center space-x-2">
                  <input type="checkbox" checked={formCounts} onChange={(e) => setFormCounts(e.target.checked)} />
                  <span>Counts toward internal total</span>
                </label>
                <label className="inline-flex items-center space-x-2">
                  <input type="checkbox" checked={formIsOfficial} onChange={(e) => setFormIsOfficial(e.target.checked)} />
                  <span>Official Score</span>
                </label>
              </div>

              <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-surface-elevated">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Assessment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          isOpen={!!deleteTarget}
          title="Delete Internal Assessment"
          message={`Remove "${deleteTarget.title}" (${deleteTarget.subject_code})?`}
          confirmText="Delete Assessment"
          isDanger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            try {
              await api.performance.deleteAssessment(deleteTarget.id);
              setDeleteTarget(null);
              await onRefresh();
              onNotify('info', 'Assessment Removed', 'Internal assessment deleted.');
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
