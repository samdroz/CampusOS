import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  AssessmentComponentItem,
  AssessmentImpactItem,
  AssessmentScheme,
  AssessmentSchemeBundle,
  Semester,
  Subject,
} from '../types';
import { api } from '../api/client';
import { Button, Chip } from './ui';

const STARTER_TEMPLATES: Array<{
  id: string;
  label: string;
  method: string;
  manualOnly?: boolean;
  finalMax: number;
  components: Omit<AssessmentComponentItem, 'id' | 'sort_order'>[];
}> = [
  {
    id: 'two_internals',
    label: 'Two internal examinations',
    method: 'sum_applicable',
    finalMax: 100,
    components: [
      { name: 'Internal 1', component_type: 'exam', max_marks: 50, weight: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Internal 2', component_type: 'exam', max_marks: 50, weight: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false },
    ],
  },
  {
    id: 'three_internals',
    label: 'Three internal examinations',
    method: 'sum_applicable',
    finalMax: 150,
    components: [
      { name: 'Internal 1', component_type: 'exam', max_marks: 50, weight: 33.33, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Internal 2', component_type: 'exam', max_marks: 50, weight: 33.33, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Internal 3', component_type: 'exam', max_marks: 50, weight: 33.34, is_required: true, is_included: true, is_enabled: true, is_archived: false },
    ],
  },
  {
    id: 'internals_and_assignment',
    label: 'Internal examinations & assignments',
    method: 'sum_applicable',
    finalMax: 100,
    components: [
      { name: 'Internal 1', component_type: 'exam', max_marks: 40, weight: 40, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Internal 2', component_type: 'exam', max_marks: 40, weight: 40, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Assignment', component_type: 'assignment', max_marks: 20, weight: 20, is_required: true, is_included: true, is_enabled: true, is_archived: false },
    ],
  },
  {
    id: 'continuous',
    label: 'Continuous assessment',
    method: 'sum_applicable',
    finalMax: 100,
    components: [
      { name: 'Quiz 1', component_type: 'quiz', max_marks: 20, weight: 20, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Quiz 2', component_type: 'quiz', max_marks: 20, weight: 20, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Midterm', component_type: 'exam', max_marks: 40, weight: 40, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Assignment', component_type: 'assignment', max_marks: 20, weight: 20, is_required: false, is_included: true, is_enabled: true, is_archived: false },
    ],
  },
  {
    id: 'laboratory',
    label: 'Laboratory assessment',
    method: 'sum_applicable',
    finalMax: 100,
    components: [
      { name: 'Lab Record', component_type: 'lab', max_marks: 25, weight: 25, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Practical Exam', component_type: 'lab', max_marks: 50, weight: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Viva', component_type: 'viva', max_marks: 25, weight: 25, is_required: true, is_included: true, is_enabled: true, is_archived: false },
    ],
  },
  {
    id: 'project',
    label: 'Project assessment',
    method: 'sum_applicable',
    finalMax: 100,
    components: [
      { name: 'Review 1', component_type: 'project', max_marks: 30, weight: 30, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Review 2', component_type: 'project', max_marks: 30, weight: 30, is_required: true, is_included: true, is_enabled: true, is_archived: false },
      { name: 'Final Presentation & Viva', component_type: 'presentation', max_marks: 40, weight: 40, is_required: true, is_included: true, is_enabled: true, is_archived: false },
    ],
  },
  {
    id: 'manual',
    label: 'Manual final internal marks',
    method: 'manual',
    manualOnly: true,
    finalMax: 40,
    components: [],
  },
  {
    id: 'blank',
    label: 'Blank custom template',
    method: 'sum_applicable',
    finalMax: 100,
    components: [],
  },
];

const COMPONENT_TYPES = [
  { value: 'exam', label: 'Exam' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'lab', label: 'Lab / Practical' },
  { value: 'project', label: 'Project' },
  { value: 'viva', label: 'Viva' },
  { value: 'presentation', label: 'Presentation' },
  { value: 'other', label: 'Other' },
];

const METHODS = [
  { value: 'sum_applicable', label: 'Sum of marks' },
  { value: 'simple_average', label: 'Average of normalised marks' },
  { value: 'weighted_average', label: 'Weighted average' },
  { value: 'best_n', label: 'Best N assessments' },
  { value: 'highest', label: 'Highest assessment score' },
  { value: 'manual', label: 'Manual final internal marks' },
];

interface AssessmentConfigEditorProps {
  bundle: AssessmentSchemeBundle;
  semesters: Semester[];
  viewedSemester: Semester | null;
  subjects: Subject[];
  isReadOnly?: boolean;
  initialSubjectId?: number | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, msg?: string) => void;
  onClose?: () => void;
}

export const AssessmentConfigEditor: React.FC<AssessmentConfigEditorProps> = ({
  bundle,
  semesters,
  viewedSemester,
  subjects,
  isReadOnly = false,
  initialSubjectId = null,
  onRefresh,
  onNotify,
  onClose,
}) => {
  const [scopeKind, setScopeKind] = useState<'semester' | 'category' | 'subject'>(
    initialSubjectId ? 'subject' : 'semester'
  );
  const [scopeCategory, setScopeCategory] = useState<string>('theory');
  const [scopeSubjectId, setScopeSubjectId] = useState<number>(
    initialSubjectId || subjects[0]?.id || 0
  );

  const [method, setMethod] = useState<string>('sum_applicable');
  const [bestN, setBestN] = useState<number>(2);
  const [finalMax, setFinalMax] = useState<number>(100);
  const [roundingMode, setRoundingMode] = useState<string>('half_up');
  const [minPass, setMinPass] = useState<string>('');
  const [manualOnly, setManualOnly] = useState<boolean>(false);
  const [components, setComponents] = useState<AssessmentComponentItem[]>([]);
  const [activeSchemeId, setActiveSchemeId] = useState<number | null>(null);

  const [saving, setSaving] = useState(false);
  const [copySemId, setCopySemId] = useState<string>('');
  const [templateSaveName, setTemplateSaveName] = useState<string>('');
  const [showTemplateSave, setShowTemplateSave] = useState(false);
  const [impacts, setImpacts] = useState<AssessmentImpactItem[] | null>(null);

  // Load matching scheme into draft whenever scope or bundle changes
  useEffect(() => {
    let found: AssessmentScheme | undefined;
    if (scopeKind === 'semester') {
      found = bundle.schemes.find((s) => !s.subject_id && !s.subject_category);
    } else if (scopeKind === 'category') {
      found = bundle.schemes.find(
        (s) => !s.subject_id && (s.subject_category || '').toLowerCase() === scopeCategory.toLowerCase()
      );
      if (!found) {
        found = bundle.schemes.find((s) => !s.subject_id && !s.subject_category);
      }
    } else {
      found = bundle.schemes.find((s) => s.subject_id === scopeSubjectId);
      if (!found) {
        const resolved = bundle.resolved_by_subject[scopeSubjectId];
        found = resolved?.scheme;
      }
    }

    if (found) {
      const isExact =
        (scopeKind === 'semester' && !found.subject_id && !found.subject_category) ||
        (scopeKind === 'category' &&
          !found.subject_id &&
          (found.subject_category || '').toLowerCase() === scopeCategory.toLowerCase()) ||
        (scopeKind === 'subject' && found.subject_id === scopeSubjectId);

      setActiveSchemeId(isExact ? found.id ?? null : null);
      setMethod(found.manual_final_only ? 'manual' : found.calculation_method);
      setBestN(found.best_n_count || 2);
      setFinalMax(found.final_max_marks || 100);
      setRoundingMode(found.rounding_mode || 'half_up');
      setMinPass(found.min_passing_marks != null ? String(found.min_passing_marks) : '');
      setManualOnly(Boolean(found.manual_final_only));
      setComponents(
        (found.components || [])
          .filter((c) => !c.is_archived)
          .map((c, idx) => ({
            ...c,
            id: isExact ? c.id : undefined,
            sort_order: idx,
          }))
      );
    } else {
      setActiveSchemeId(null);
      const starter = STARTER_TEMPLATES[0];
      setMethod(starter.method);
      setFinalMax(starter.finalMax);
      setManualOnly(false);
      setComponents(starter.components.map((c, idx) => ({ ...c, sort_order: idx })));
    }
  }, [bundle, scopeKind, scopeCategory, scopeSubjectId]);

  const activeIncluded = useMemo(
    () => components.filter((c) => c.is_enabled && c.is_included && !c.is_archived),
    [components]
  );

  const weightSum = useMemo(
    () => activeIncluded.reduce((acc, c) => acc + (c.weight ?? 0), 0),
    [activeIncluded]
  );

  const weightError = useMemo(() => {
    if (manualOnly || method !== 'weighted_average' || activeIncluded.length === 0) return null;
    if (Math.abs(weightSum - 100) > 0.01 && Math.abs(weightSum - finalMax) > 0.01) {
      return `Weighted components must sum to 100% or ${finalMax} (currently ${weightSum.toFixed(2)}).`;
    }
    return null;
  }, [manualOnly, method, activeIncluded.length, weightSum, finalMax]);

  const previewScore = useMemo(() => {
    if (manualOnly || method === 'manual') {
      return `Manual entry out of ${finalMax}`;
    }
    if (activeIncluded.length === 0) return 'No active components';
    // Deterministic 80% sample preview
    const samplePct = 80;
    const score = ((samplePct / 100) * finalMax).toFixed(1);
    return `If 80% across active components → ${score} / ${finalMax} (80.0%)`;
  }, [manualOnly, method, finalMax, activeIncluded.length]);

  const otherSemesters = useMemo(
    () => semesters.filter((s) => s.id !== viewedSemester?.id),
    [semesters, viewedSemester?.id]
  );

  const moveComponent = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= components.length) return;
    setComponents((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((c, i) => ({ ...c, sort_order: i }));
    });
  };

  const applyStarterTemplate = (tplId: string) => {
    const builtIn = STARTER_TEMPLATES.find((t) => t.id === tplId);
    if (builtIn) {
      setMethod(builtIn.method);
      setManualOnly(Boolean(builtIn.manualOnly));
      setFinalMax(builtIn.finalMax);
      setComponents(builtIn.components.map((c, idx) => ({ ...c, sort_order: idx })));
      return;
    }
    const custom = bundle.templates.find((t) => `custom-${t.id}` === tplId);
    if (custom) {
      setMethod(custom.manual_final_only ? 'manual' : custom.calculation_method);
      setManualOnly(Boolean(custom.manual_final_only));
      setFinalMax(custom.final_max_marks);
      setBestN(custom.best_n_count || 2);
      setComponents(
        custom.components.map((c, idx) => ({ ...c, id: undefined, sort_order: idx }))
      );
    }
  };

  const buildPayload = () => ({
    semester_id: viewedSemester?.id ?? null,
    subject_category: scopeKind === 'category' ? scopeCategory : null,
    subject_id: scopeKind === 'subject' ? scopeSubjectId : null,
    calculation_method: manualOnly || method === 'manual' ? 'manual' : method,
    best_n_count: method === 'best_n' ? bestN : null,
    final_max_marks: finalMax,
    rounding_mode: roundingMode,
    min_passing_marks: minPass.trim() ? Number(minPass) : null,
    manual_final_only: manualOnly || method === 'manual',
    components: components.map((c, idx) => ({ ...c, sort_order: idx })),
  });

  const commitSave = async (opts?: { archive?: boolean; deleteMarks?: boolean }) => {
    setSaving(true);
    try {
      await api.performance.saveAssessmentScheme({
        ...buildPayload(),
        archive_removed_with_marks: Boolean(opts?.archive),
        delete_removed_marks: Boolean(opts?.deleteMarks),
      });
      setImpacts(null);
      await onRefresh();
      onNotify('success', 'Assessment configuration saved', 'Marks table and predictor updated.');
      onClose?.();
    } catch (err: unknown) {
      onNotify('error', 'Could not save assessment configuration', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClick = async () => {
    if (weightError) return;
    if (components.some((c) => !c.name.trim() || c.max_marks <= 0)) {
      onNotify('error', 'Invalid component', 'Every assessment component needs a name and positive max marks.');
      return;
    }
    setSaving(true);
    try {
      const check = await api.performance.assessmentSchemeImpactCheck(buildPayload());
      if (check.impacts.length > 0) {
        setImpacts(check.impacts);
        setSaving(false);
        return;
      }
    } catch {
      // Fallback to direct save validation
    }
    await commitSave();
  };

  return (
    <div className="space-y-5">
      {/* Scope Selector */}
      <div className="p-3.5 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Configuration scope">
            {(
              [
                { id: 'semester', label: 'Semester default' },
                { id: 'category', label: 'Subject category' },
                { id: 'subject', label: 'Individual subject' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={scopeKind === tab.id}
                onClick={() => setScopeKind(tab.id)}
                className={`px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors ${
                  scopeKind === tab.id
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                    : 'bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {!isReadOnly && otherSemesters.length > 0 && viewedSemester && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Copy assessment config from semester"
                value={copySemId}
                onChange={(e) => setCopySemId(e.target.value)}
                className="px-2.5 py-1 text-[12px] app-input min-h-[34px]"
              >
                <option value="">Copy from semester...</option>
                {otherSemesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="secondary"
                size="compact"
                disabled={!copySemId}
                onClick={async () => {
                  if (!copySemId || !viewedSemester) return;
                  await api.performance.copySemesterAssessmentSchemes(Number(copySemId), viewedSemester.id);
                  setCopySemId('');
                  await onRefresh();
                  onNotify('success', 'Configuration copied', 'Copied assessment structure from selected semester.');
                }}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </Button>
            </div>
          )}
        </div>

        {scopeKind === 'category' && (
          <div className="flex items-center gap-2">
            <label htmlFor="scope-cat" className="text-[12px] font-semibold text-[var(--ink-2)]">
              Category:
            </label>
            <select
              id="scope-cat"
              value={scopeCategory}
              onChange={(e) => setScopeCategory(e.target.value)}
              className="px-3 py-1.5 text-[13px] app-input min-h-[36px]"
            >
              <option value="theory">Theory</option>
              <option value="lab">Laboratory</option>
              <option value="project">Project</option>
              <option value="elective">Elective</option>
            </select>
            {activeSchemeId && !isReadOnly && (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                onClick={async () => {
                  await api.performance.deleteAssessmentScheme(activeSchemeId);
                  await onRefresh();
                  onNotify('info', 'Category reset', `${scopeCategory} now inherits semester default.`);
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to semester default</span>
              </Button>
            )}
          </div>
        )}

        {scopeKind === 'subject' && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="scope-subj" className="text-[12px] font-semibold text-[var(--ink-2)]">
              Subject:
            </label>
            <select
              id="scope-subj"
              value={scopeSubjectId}
              onChange={(e) => setScopeSubjectId(Number(e.target.value))}
              className="px-3 py-1.5 text-[13px] app-input min-h-[36px]"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
            <Chip variant={activeSchemeId ? 'saffron' : 'neutral'}>
              {activeSchemeId
                ? 'Subject override active'
                : `Inheriting (${bundle.resolved_by_subject[scopeSubjectId]?.source || 'default'})`}
            </Chip>
            {activeSchemeId && !isReadOnly && (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                onClick={async () => {
                  await api.performance.deleteAssessmentScheme(activeSchemeId);
                  await onRefresh();
                  onNotify('info', 'Override cleared', 'Subject now uses its inherited configuration.');
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to inherited</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Starter Templates & Save Custom Template */}
      {!isReadOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Load starter template"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  applyStarterTemplate(e.target.value);
                  e.target.value = '';
                }
              }}
              className="px-3 py-1.5 text-[13px] app-input min-h-[36px]"
            >
              <option value="">Apply starter template...</option>
              {STARTER_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
              {bundle.templates.map((t) => (
                <option key={`custom-${t.id}`} value={`custom-${t.id}`}>
                  Saved: {t.template_name}
                </option>
              ))}
            </select>
          </div>

          {!showTemplateSave ? (
            <Button
              type="button"
              variant="ghost"
              size="compact"
              onClick={() => setShowTemplateSave(true)}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save as template</span>
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Template name..."
                value={templateSaveName}
                onChange={(e) => setTemplateSaveName(e.target.value)}
                className="px-3 py-1 text-[12px] app-input min-h-[34px]"
              />
              <Button
                type="button"
                size="compact"
                disabled={!templateSaveName.trim()}
                onClick={async () => {
                  await api.performance.saveAssessmentTemplate({
                    template_name: templateSaveName.trim(),
                    calculation_method: method,
                    best_n_count: method === 'best_n' ? bestN : null,
                    final_max_marks: finalMax,
                    rounding_mode: roundingMode,
                    min_passing_marks: minPass.trim() ? Number(minPass) : null,
                    manual_final_only: manualOnly || method === 'manual',
                    components,
                  });
                  setTemplateSaveName('');
                  setShowTemplateSave(false);
                  await onRefresh();
                  onNotify('success', 'Template saved', 'Available across all semesters.');
                }}
              >
                Save
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Calculation Rules */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)]">
        <div className="sm:col-span-2">
          <label htmlFor="calc-method" className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
            Calculation method
          </label>
          <select
            id="calc-method"
            disabled={isReadOnly}
            value={manualOnly ? 'manual' : method}
            onChange={(e) => {
              const val = e.target.value;
              setMethod(val);
              setManualOnly(val === 'manual');
            }}
            className="w-full px-3 text-[13px] app-input min-h-[38px]"
          >
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="final-max" className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
            Final internal max
          </label>
          <input
            id="final-max"
            type="number"
            min={1}
            step="0.5"
            disabled={isReadOnly}
            value={finalMax}
            onChange={(e) => setFinalMax(Math.max(1, Number(e.target.value) || 100))}
            className="w-full px-3 text-[13px] app-input min-h-[38px]"
          />
        </div>

        {method === 'best_n' && !manualOnly ? (
          <div>
            <label htmlFor="best-n" className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
              Best N count
            </label>
            <input
              id="best-n"
              type="number"
              min={1}
              max={20}
              disabled={isReadOnly}
              value={bestN}
              onChange={(e) => setBestN(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 text-[13px] app-input min-h-[38px]"
            />
          </div>
        ) : (
          <div>
            <label htmlFor="min-pass" className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
              Min passing (opt)
            </label>
            <input
              id="min-pass"
              type="number"
              min={0}
              step="0.5"
              placeholder="None"
              disabled={isReadOnly}
              value={minPass}
              onChange={(e) => setMinPass(e.target.value)}
              className="w-full px-3 text-[13px] app-input min-h-[38px]"
            />
          </div>
        )}
      </div>

      {/* Preview banner */}
      <div className="px-3.5 py-2.5 rounded-[14px] bg-[var(--primary-bg)] text-[var(--primary)] text-[13px] font-medium flex items-center justify-between gap-2">
        <span>Calculation preview</span>
        <span className="tabular-nums font-semibold">{previewScore}</span>
      </div>

      {weightError && (
        <div
          role="alert"
          className="p-3 rounded-[14px] bg-[var(--risk-bg)] border border-[var(--risk)]/30 text-[var(--risk)] text-[13px]"
        >
          {weightError}
        </div>
      )}

      {/* Components List (unless Manual Final Marks mode) */}
      {manualOnly || method === 'manual' ? (
        <div className="p-5 rounded-[16px] bg-[var(--surface-soft)] border border-dashed border-[var(--border-strong)] text-center space-y-1">
          <div className="text-[14px] font-semibold text-[var(--ink)]">
            Manual Final Internal Marks Mode
          </div>
          <p className="text-[13px] text-[var(--muted)]">
            Enter final internal marks directly in the Marks table (out of {finalMax}). Individual assessment columns are not required.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {!isReadOnly && (
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="secondary"
                size="compact"
                onClick={() =>
                  setComponents((prev) => [
                    ...prev,
                    {
                      name: `Assessment ${prev.length + 1}`,
                      component_type: 'exam',
                      max_marks: 50,
                      weight: 25,
                      is_required: true,
                      is_included: true,
                      is_enabled: true,
                      is_archived: false,
                      sort_order: prev.length,
                    },
                  ])
                }
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add assessment</span>
              </Button>
              <span className="text-[12px] text-[var(--muted)] tabular-nums">
                {activeIncluded.length} active component(s)
              </span>
            </div>
          )}

          <div className="space-y-2">
            {components.map((comp, idx) => (
              <div
                key={comp.id ?? `new-${idx}`}
                className={`p-3 rounded-[16px] border space-y-2.5 animate-list-in ${
                  comp.is_enabled && comp.is_included
                    ? 'bg-[var(--surface)] border-[var(--border)]'
                    : 'bg-[var(--surface-soft)] border-dashed border-[var(--border-strong)] opacity-80'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={comp.name}
                    disabled={isReadOnly}
                    aria-label={`Component ${idx + 1} name`}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                      )
                    }
                    className="flex-1 min-w-[140px] px-3 py-1.5 text-[13px] app-input min-h-[38px]"
                  />

                  <select
                    value={comp.component_type}
                    disabled={isReadOnly}
                    aria-label={`Component ${idx + 1} type`}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, component_type: e.target.value } : x
                        )
                      )
                    }
                    className="px-2.5 py-1.5 text-[13px] app-input min-h-[38px]"
                  >
                    {COMPONENT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] text-[var(--muted)]">Max</span>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      disabled={isReadOnly}
                      aria-label={`${comp.name} max marks`}
                      value={comp.max_marks}
                      onChange={(e) =>
                        setComponents((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, max_marks: Math.max(1, Number(e.target.value) || 1) }
                              : x
                          )
                        )
                      }
                      className="w-20 px-2.5 py-1.5 text-[13px] tabular-nums app-input min-h-[38px]"
                    />
                  </div>

                  {method === 'weighted_average' && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] text-[var(--muted)]">Wt</span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        disabled={isReadOnly}
                        aria-label={`${comp.name} weight`}
                        value={comp.weight ?? 0}
                        onChange={(e) =>
                          setComponents((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, weight: Number(e.target.value) || 0 } : x
                            )
                          )
                        }
                        className="w-20 px-2.5 py-1.5 text-[13px] tabular-nums app-input min-h-[38px]"
                      />
                    </div>
                  )}

                  {!isReadOnly && (
                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        onClick={() => moveComponent(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${comp.name} up`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveComponent(idx, 1)}
                        disabled={idx === components.length - 1}
                        aria-label={`Move ${comp.name} down`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setComponents((prev) => {
                            const copy = { ...comp, id: undefined, name: `${comp.name} (Copy)` };
                            const next = [...prev];
                            next.splice(idx + 1, 0, copy);
                            return next.map((c, i) => ({ ...c, sort_order: i }));
                          })
                        }
                        aria-label={`Duplicate ${comp.name}`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setComponents((prev) =>
                            prev
                              .filter((_, i) => i !== idx)
                              .map((c, i) => ({ ...c, sort_order: i }))
                          )
                        }
                        aria-label={`Delete ${comp.name}`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--risk)] hover:bg-[var(--risk-bg)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--ink-2)]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={comp.is_enabled}
                      onChange={(e) =>
                        setComponents((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, is_enabled: e.target.checked } : x))
                        )
                      }
                      className="w-3.5 h-3.5 accent-[var(--primary)]"
                    />
                    <span>Enabled</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={comp.is_included}
                      onChange={(e) =>
                        setComponents((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, is_included: e.target.checked } : x))
                        )
                      }
                      className="w-3.5 h-3.5 accent-[var(--primary)]"
                    />
                    <span>Included in calculation</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={comp.is_required}
                      onChange={(e) =>
                        setComponents((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, is_required: e.target.checked } : x))
                        )
                      }
                      className="w-3.5 h-3.5 accent-[var(--primary)]"
                    />
                    <span>Required</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="pt-3 border-t border-[var(--border)] flex items-center justify-end gap-2.5">
        {onClose && (
          <Button type="button" variant="secondary" size="compact" onClick={onClose}>
            Cancel
          </Button>
        )}
        {!isReadOnly && (
          <Button
            type="button"
            size="compact"
            disabled={saving || Boolean(weightError)}
            onClick={handleSaveClick}
          >
            {saving ? 'Saving...' : 'Save changes'}
          </Button>
        )}
      </div>

      {/* Historical Marks Protection Modal */}
      {impacts && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 animate-backdrop-in"
          role="dialog"
          aria-modal="true"
          aria-label="Protect recorded assessment marks"
        >
          <div
            style={{ boxShadow: 'var(--shadow-pop)' }}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-[22px] max-w-lg w-full p-6 space-y-4 animate-modal-in"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[var(--warn-bg)] text-[var(--warn)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-[17px] font-bold text-[var(--ink)]">
                  Recorded marks affected
                </h3>
                <p className="text-[13px] text-[var(--ink-2)] mt-0.5">
                  These assessment components already have recorded marks. Archive them to preserve historical scores, or cancel to adjust.
                </p>
              </div>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {impacts.map((imp) => (
                <div
                  key={imp.component_id}
                  className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] text-[13px]"
                >
                  <div className="font-semibold text-[var(--ink)]">
                    {imp.component_name} ({imp.affected_records_count} record(s))
                  </div>
                  <div className="text-[12px] text-[var(--muted)]">
                    {imp.reason} · {imp.affected_subject_names.join(', ')}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="compact" onClick={() => setImpacts(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="compact"
                disabled={saving}
                onClick={() => commitSave({ deleteMarks: true })}
              >
                Permanently delete marks
              </Button>
              <Button
                type="button"
                size="compact"
                disabled={saving}
                onClick={() => commitSave({ archive: true })}
              >
                Archive &amp; preserve marks
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
