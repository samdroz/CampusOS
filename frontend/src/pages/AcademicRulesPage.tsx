import React, { useState, useRef } from 'react';
import {
  Scale,
  Plus,
  Upload,
  Download,
  Lock,
  Trash2,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Calculator,
  FileJson,
  X,
  CopyPlus,
} from 'lucide-react';
import {
  AcademicProfileImportPreview,
  AcademicRegulationProfile,
  AcademicRegulationVersion,
  AcademicRulesConfig,
  AssessmentAggregationStrategy,
  CourseCategoryRule,
  GpaPreviewResult,
  GradeMappingRule,
  RegulationMode,
} from '../types';
import { api } from '../api/client';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicLoader } from '../components/AcademicLoader';

interface AcademicRulesPageProps {
  profiles: AcademicRegulationProfile[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const DEFAULT_RULES = (mode: RegulationMode = 'basic'): AcademicRulesConfig => ({
  mode,
  grading_scale: {
    scale_type: 'points',
    max_scale: 10.0,
    grade_mappings: [],
    missing_grade_policy: 'exclude',
  },
  gpa_strategy: mode === 'basic' ? 'manual_only' : 'credit_weighted',
  cgpa_strategy: mode === 'basic' ? 'manual_only' : 'cumulative_credit_weighted',
  precision: { decimal_places: 2, rounding_mode: 'half_up' },
  failed_subject_policy: 'include_zero',
  repeated_subject_policy: 'latest_attempt',
  pass_fail_policy: 'exclude_from_gpa',
  non_credit_policy: 'exclude_from_gpa',
  graduation_credits_required: null,
  passing_requirements: {
    min_overall_percentage: null,
    min_internal_percentage: null,
    min_external_percentage: null,
    require_separate_pass: false,
  },
  assessment_ratio: { internal_weight: 40, external_weight: 60 },
  course_categories: [],
});

const STRATEGY_LABELS: Array<{ value: AssessmentAggregationStrategy; label: string }> = [
  { value: 'weighted_average', label: 'Weighted Average' },
  { value: 'simple_average', label: 'Simple Average' },
  { value: 'best_n', label: 'Best N Assessments' },
  { value: 'sum_applicable', label: 'Sum of Applicable Marks' },
  { value: 'normalized', label: 'Normalized Scale' },
  { value: 'direct', label: 'Direct External Score' },
  { value: 'threshold', label: 'Threshold Pass Check' },
  { value: 'completion', label: 'Completion Ratio' },
  { value: 'manual', label: 'Manual Entry Only' },
];

function cloneRules(rules: AcademicRulesConfig): AcademicRulesConfig {
  return JSON.parse(JSON.stringify(rules));
}

export const AcademicRulesPage: React.FC<AcademicRulesPageProps> = ({
  profiles,
  loading,
  onRefresh,
  onNotify,
}) => {
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(
    profiles[0]?.id ?? null
  );
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(
    profiles[0]?.versions[0]?.id ?? null
  );

  // Create profile modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newInstitution, setNewInstitution] = useState('');
  const [newDegree, setNewDegree] = useState('');
  const [newProgramme, setNewProgramme] = useState('');
  const [newYear, setNewYear] = useState('');
  const [newMode, setNewMode] = useState<RegulationMode>('basic');
  const [creating, setCreating] = useState(false);

  // Import modal
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<AcademicProfileImportPreview | null>(null);
  const [importError, setImportError] = useState('');
  const [conflictStrategy, setConflictStrategy] = useState<'create_new' | 'new_version' | 'reject'>('create_new');
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<AcademicRegulationProfile | null>(null);

  // Active draft editor state (per selected version)
  const [draftVersionId, setDraftVersionId] = useState<number | null>(null);
  const [draftRules, setDraftRules] = useState<AcademicRulesConfig | null>(null);
  const [savingRules, setSavingRules] = useState(false);
  const [includeTemplatesOnExport, setIncludeTemplatesOnExport] = useState(false);
  const [includeNotesOnExport, setIncludeNotesOnExport] = useState(false);
  const [exportPreviewPkg, setExportPreviewPkg] = useState<Record<string, unknown> | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  // Accordion disclosure state (progressive disclosure)
  const [openSection, setOpenSection] = useState<string>('scale');

  // Interactive GPA preview sandbox
  const [previewRows, setPreviewRows] = useState([
    { code: 'CS101', name: 'Core Course', credits: '3.5', grade_letter: '', grade_point: '9.0', is_passed: true },
    { code: 'CS102L', name: 'Lab Course', credits: '1.5', grade_letter: '', grade_point: '10.0', is_passed: true },
  ]);
  const [previewResult, setPreviewResult] = useState<GpaPreviewResult | null>(null);
  const [previewError, setPreviewError] = useState('');

  const activeProfile =
    profiles.find((p) => p.id === selectedProfileId) || profiles[0] || null;
  const activeVersion: AcademicRegulationVersion | null =
    activeProfile?.versions.find((v) => v.id === selectedVersionId) ||
    activeProfile?.versions[0] ||
    null;
  const isVersionImmutable = Boolean(
    activeVersion && (activeVersion.is_locked || activeVersion.assigned_semester_ids.length > 0)
  );

  const workingRules: AcademicRulesConfig =
    activeVersion && draftVersionId === activeVersion.id && draftRules
      ? draftRules
      : activeVersion?.rules || DEFAULT_RULES(activeProfile?.mode || 'basic');

  const beginEditRules = (updater: (prev: AcademicRulesConfig) => AcademicRulesConfig) => {
    if (!activeVersion) return;
    const base =
      draftVersionId === activeVersion.id && draftRules
        ? draftRules
        : cloneRules(activeVersion.rules);
    setDraftVersionId(activeVersion.id);
    setDraftRules(updater(cloneRules(base)));
  };

  const handleSelectProfile = (prof: AcademicRegulationProfile) => {
    setSelectedProfileId(prof.id);
    const topVer = prof.versions[0] ?? null;
    setSelectedVersionId(topVer?.id ?? null);
    setDraftVersionId(null);
    setDraftRules(null);
    setPreviewResult(null);
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const created = await api.regulations.create({
        name: newName.trim(),
        code: newCode.trim() || null,
        institution: newInstitution.trim() || null,
        degree: newDegree.trim() || null,
        programme: newProgramme.trim() || null,
        regulation_year: newYear.trim() || null,
        mode: newMode,
        rules: DEFAULT_RULES(newMode),
      });
      setIsCreateOpen(false);
      setNewName('');
      setNewCode('');
      setNewInstitution('');
      setNewDegree('');
      setNewProgramme('');
      setNewYear('');
      await onRefresh();
      setSelectedProfileId(created.id);
      setSelectedVersionId(created.versions[0]?.id ?? null);
      onNotify('success', 'Regulation Profile Created', `${created.name} is ready offline.`);
    } catch (err: any) {
      onNotify('error', 'Failed to Create Profile', err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleSaveVersion = async (asNewVersion: boolean) => {
    if (!activeProfile || !activeVersion) return;
    setSavingRules(true);
    try {
      if (asNewVersion || isVersionImmutable) {
        const nextNum =
          Math.max(0, ...activeProfile.versions.map((v) => v.version_number)) + 1;
        const created = await api.regulations.createVersion(activeProfile.id, {
          version_label: `v${nextNum}.0`,
          notes: isVersionImmutable ? 'Created from immutable assigned/locked version' : 'New rule revision',
          rules: workingRules,
        });
        await onRefresh();
        setSelectedVersionId(created.id);
        setDraftVersionId(null);
        setDraftRules(null);
        onNotify('success', 'New Regulation Version Saved', `${created.version_label} created.`);
      } else {
        await api.regulations.updateVersion(activeVersion.id, {
          version_label: activeVersion.version_label,
          notes: activeVersion.notes,
          rules: workingRules,
        });
        await onRefresh();
        setDraftVersionId(null);
        setDraftRules(null);
        onNotify('success', 'Regulation Rules Saved', 'Changes committed locally.');
      }
    } catch (err: any) {
      onNotify('error', 'Failed to Save Rules', err.message);
    } finally {
      setSavingRules(false);
    }
  };

  const handleLockVersion = async () => {
    if (!activeVersion) return;
    try {
      await api.regulations.lockVersion(activeVersion.id);
      await onRefresh();
      setDraftVersionId(null);
      setDraftRules(null);
      onNotify('info', 'Version Locked', 'This regulation version is now immutable.');
    } catch (err: any) {
      onNotify('error', 'Lock Failed', err.message);
    }
  };

  const fetchExportPreview = async (includeTemplates: boolean, includeNotes: boolean) => {
    if (!activeProfile || !activeVersion) return;
    setExportLoading(true);
    try {
      const pkg = await api.regulations.exportPackage(activeProfile.id, {
        version_id: activeVersion.id,
        include_semester_templates: includeTemplates,
        include_notes: includeNotes,
      });
      setExportPreviewPkg(pkg as Record<string, unknown>);
    } catch (err: any) {
      onNotify('error', 'Export Preview Failed', err.message);
    } finally {
      setExportLoading(false);
    }
  };

  const handleExportProfile = async () => {
    await fetchExportPreview(includeTemplatesOnExport, includeNotesOnExport);
  };

  const handleConfirmDownloadExport = () => {
    if (!activeProfile || !exportPreviewPkg) return;
    const blob = new Blob([JSON.stringify(exportPreviewPkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = activeProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `campusos-academic-profile-${slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportPreviewPkg(null);
    onNotify(
      'success',
      'Academic Profile Exported',
      'Personal student records excluded; review exported JSON before sharing.'
    );
  };

  const handlePreviewImport = async (rawPayload?: string) => {
    const content = rawPayload ?? importText;
    setImportError('');
    setImportPreview(null);
    try {
      const preview = await api.regulations.previewImport(content);
      setImportPreview(preview);
    } catch (err: any) {
      setImportError(err.message || 'Failed to validate academic profile JSON.');
    }
  };

  const handleCommitImport = async () => {
    if (!importPreview?.valid) return;
    setImporting(true);
    try {
      const imported = await api.regulations.commitImport(importText, conflictStrategy);
      setIsImportOpen(false);
      setImportText('');
      setImportPreview(null);
      await onRefresh();
      setSelectedProfileId(imported.id);
      setSelectedVersionId(imported.versions[0]?.id ?? null);
      onNotify('success', 'Academic Profile Imported', `${imported.name} imported cleanly.`);
    } catch (err: any) {
      setImportError(err.message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleRunGpaPreview = async () => {
    if (!activeVersion) return;
    setPreviewError('');
    try {
      // Save draft first or evaluate via version if unmodified; if modified advise saving
      const res = await api.regulations.previewGpa(activeVersion.id, {
        subjects: previewRows.map((r) => ({
          code: r.code.trim().toUpperCase() || 'SUBJ',
          name: r.name.trim() || 'Course',
          credits: parseFloat(r.credits) || 0,
          category: 'theory',
          grade_letter: r.grade_letter.trim() || null,
          grade_point: r.grade_point.trim() ? parseFloat(r.grade_point) : null,
          is_passed: r.is_passed,
          is_completed: true,
        })),
      });
      setPreviewResult(res);
    } catch (err: any) {
      setPreviewError(err.message || 'Failed to run GPA preview.');
    }
  };

  const addGradeRow = () => {
    beginEditRules((r) => {
      r.grading_scale.grade_mappings.push({
        letter: `G${r.grading_scale.grade_mappings.length + 1}`,
        grade_point: 8.0,
        min_percentage: null,
        max_percentage: null,
        counts_in_gpa: true,
        is_passing: true,
        is_pass_fail: false,
      });
      return r;
    });
  };

  const addCategoryRow = () => {
    beginEditRules((r) => {
      const idx = r.course_categories.length + 1;
      r.course_categories.push({
        key: `cat_${idx}`,
        label: `Custom Category ${idx}`,
        counts_in_gpa: true,
        is_credit_bearing: true,
        internal_weight: 40,
        external_weight: 60,
        default_assessment_strategy: 'weighted_average',
        best_n_count: null,
        normalize_to: null,
        threshold_min_percentage: null,
        passing_requirements: {
          min_overall_percentage: null,
          min_internal_percentage: null,
          min_external_percentage: null,
          require_separate_pass: false,
        },
      });
      return r;
    });
  };

  if (loading && profiles.length === 0) {
    return (
      <div className="p-4 sm:p-8 max-w-6xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="subjects" size="lg" message="Loading academic rules..." />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
            Academic Rules & Regulations
          </h2>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Configure institution-independent grading rules, fractional credits, and share offline JSON profiles.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setImportError('');
              setImportPreview(null);
              setIsImportOpen(true);
            }}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-txt-primary bg-surface-elevated hover:bg-surface-hover border border-border-subtle rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Profile JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Profile</span>
          </button>
        </div>
      </div>

      {profiles.length === 0 ? (
        <EmptyState
          icon={Scale}
          title="No academic regulation profiles yet"
          description="Use CampusOS directly in Basic Mode, or create or import an offline Academic Regulation Profile for your programme."
          actionText="Create Regulation Profile"
          onAction={() => setIsCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Profile List Sidebar */}
          <div className="lg:col-span-4 space-y-2.5">
            {profiles.map((prof) => {
              const isSelected = activeProfile?.id === prof.id;
              const latestVer = prof.versions[0];
              return (
                <div
                  key={prof.id}
                  onClick={() => handleSelectProfile(prof)}
                  className={`app-card rounded-xl p-4 cursor-pointer transition-colors ${
                    isSelected ? 'border-accent/60 bg-surface-elevated' : 'hover:border-border-default'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-txt-primary truncate">{prof.name}</h3>
                      {(prof.institution || prof.degree || prof.regulation_year) && (
                        <p className="text-[11px] text-txt-muted truncate mt-0.5">
                          {[prof.institution, prof.degree, prof.regulation_year].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-medium shrink-0 ${
                        prof.mode === 'advanced'
                          ? 'bg-accent-subtle text-accent-text'
                          : 'bg-surface border border-border-subtle text-txt-secondary'
                      }`}
                    >
                      {prof.mode === 'advanced' ? 'Advanced' : 'Basic'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-txt-muted mt-3 pt-2 border-t border-border-subtle">
                    <span className="font-mono">
                      {prof.versions.length} version{prof.versions.length === 1 ? '' : 's'}
                      {latestVer ? ` · ${latestVer.version_label || `v${latestVer.version_number}`}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(prof);
                      }}
                      title="Delete regulation profile"
                      className="p-1 rounded hover:bg-surface text-txt-muted hover:text-semantic-danger transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Profile Configuration Workspace */}
          {activeProfile && activeVersion && (
            <div className="lg:col-span-8 app-card rounded-xl p-5 space-y-5">
              {/* Top Profile & Version Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-subtle">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-medium text-txt-primary">{activeProfile.name}</h3>
                    {isVersionImmutable && (
                      <span className="inline-flex items-center space-x-1 text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary">
                        <Lock className="w-2.5 h-2.5" />
                        <span>{activeVersion.is_locked ? 'Locked' : 'Assigned · Immutable'}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-txt-muted mt-0.5">
                    Assigned semesters: <span className="font-mono">{activeVersion.assigned_semester_ids.length}</span>
                    {draftVersionId === activeVersion.id && (
                      <span className="ml-2 text-accent-text font-medium">Unsaved changes</span>
                    )}
                  </p>
                </div>

                <div className="flex items-center flex-wrap gap-2">
                  <select
                    aria-label="Regulation version"
                    value={activeVersion.id}
                    onChange={(e) => {
                      setSelectedVersionId(parseInt(e.target.value, 10));
                      setDraftVersionId(null);
                      setDraftRules(null);
                      setPreviewResult(null);
                    }}
                    className="px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                  >
                    {activeProfile.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.version_label || `v${v.version_number}.0`}
                        {v.is_locked ? ' (Locked)' : ''}
                      </option>
                    ))}
                  </select>

                  {!activeVersion.is_locked && (
                    <button
                      type="button"
                      onClick={handleLockVersion}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-secondary"
                      title="Lock version to make it immutable"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Lock</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleExportProfile}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export JSON</span>
                  </button>
                </div>
              </div>

              {/* Export option */}
              <div className="flex items-center justify-between flex-wrap gap-3 text-xs">
                <div className="inline-flex rounded-lg bg-surface-elevated p-0.5 border border-border-subtle">
                  {(['basic', 'advanced'] as RegulationMode[]).map((modeOpt) => (
                    <button
                      key={modeOpt}
                      type="button"
                      disabled={activeVersion.is_locked}
                      onClick={() =>
                        beginEditRules((r) => ({
                          ...r,
                          mode: modeOpt,
                          gpa_strategy:
                            modeOpt === 'basic'
                              ? 'manual_only'
                              : r.gpa_strategy === 'manual_only'
                              ? 'credit_weighted'
                              : r.gpa_strategy,
                          cgpa_strategy:
                            modeOpt === 'basic'
                              ? 'manual_only'
                              : r.cgpa_strategy === 'manual_only'
                              ? 'cumulative_credit_weighted'
                              : r.cgpa_strategy,
                        }))
                      }
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors disabled:opacity-50 ${
                        workingRules.mode === modeOpt
                          ? 'bg-accent text-white'
                          : 'text-txt-secondary hover:text-txt-primary'
                      }`}
                    >
                      {modeOpt === 'basic' ? 'Basic Mode' : 'Advanced Mode'}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center space-x-2 text-xs text-txt-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTemplatesOnExport}
                    onChange={(e) => setIncludeTemplatesOnExport(e.target.checked)}
                    className="rounded border-border-default"
                  />
                  <span>Include non-PII semester templates on export</span>
                </label>
              </div>

              {/* Mode-Specific Configuration */}
              {workingRules.mode === 'basic' ? (
                <div className="p-4 rounded-xl bg-surface-elevated border border-border-subtle space-y-3">
                  <p className="text-xs text-txt-secondary leading-relaxed">
                    <strong>Basic Mode</strong> supports official GPA and credit tracking directly without requiring institutional grade tables, weightages, or passing thresholds.
                  </p>
                  <div className="max-w-xs">
                    <label className="block text-xs text-txt-secondary mb-1">
                      Graduation Credits Required (Optional)
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="1"
                      disabled={isVersionImmutable}
                      value={workingRules.graduation_credits_required ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        beginEditRules((r) => ({
                          ...r,
                          graduation_credits_required: raw ? parseFloat(raw) || null : null,
                        }));
                      }}
                      placeholder="Leave empty if unknown"
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono disabled:opacity-60"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Section 1: Grading Scale */}
                  <div className="rounded-xl border border-border-subtle overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenSection(openSection === 'scale' ? '' : 'scale')}
                      className="w-full px-4 py-3 bg-surface-elevated flex items-center justify-between text-xs font-medium text-txt-primary"
                    >
                      <span>1. Grading Scale & Grade Point Mapping</span>
                      {openSection === 'scale' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    {openSection === 'scale' && (
                      <div className="p-4 space-y-3 bg-surface">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Scale Type</label>
                            <select
                              disabled={activeVersion.is_locked}
                              value={workingRules.grading_scale.scale_type}
                              onChange={(e) =>
                                beginEditRules((r) => ({
                                  ...r,
                                  grading_scale: { ...r.grading_scale, scale_type: e.target.value as any },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
                            >
                              <option value="points">Grade Points (e.g. 10 / 4)</option>
                              <option value="percentage">Percentage</option>
                              <option value="letter_only">Letter Only</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Maximum Scale</label>
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              disabled={activeVersion.is_locked}
                              value={workingRules.grading_scale.max_scale}
                              onChange={(e) =>
                                beginEditRules((r) => ({
                                  ...r,
                                  grading_scale: {
                                    ...r.grading_scale,
                                    max_scale: parseFloat(e.target.value) || 10,
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Missing / Absent Grade</label>
                            <select
                              disabled={activeVersion.is_locked}
                              value={workingRules.grading_scale.missing_grade_policy}
                              onChange={(e) =>
                                beginEditRules((r) => ({
                                  ...r,
                                  grading_scale: { ...r.grading_scale, missing_grade_policy: e.target.value as any },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
                            >
                              <option value="exclude">Exclude from GPA</option>
                              <option value="zero">Count as 0.0</option>
                              <option value="incomplete_block">Block GPA Calculation</option>
                            </select>
                          </div>
                        </div>

                        <div className="space-y-2 pt-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-txt-secondary">
                              Grade Mappings ({workingRules.grading_scale.grade_mappings.length})
                            </span>
                            {!activeVersion.is_locked && (
                              <button
                                type="button"
                                onClick={addGradeRow}
                                className="inline-flex items-center space-x-1 text-[11px] text-accent-text hover:underline"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add Grade</span>
                              </button>
                            )}
                          </div>
                          {workingRules.grading_scale.grade_mappings.map((gm: GradeMappingRule, idx: number) => (
                            <div key={idx} className="grid grid-cols-6 gap-2 items-center text-xs">
                              <input
                                type="text"
                                disabled={activeVersion.is_locked}
                                value={gm.letter}
                                placeholder="Letter"
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    r.grading_scale.grade_mappings[idx].letter = e.target.value;
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded font-mono"
                              />
                              <input
                                type="number"
                                step="0.1"
                                disabled={activeVersion.is_locked}
                                value={gm.grade_point}
                                placeholder="Points"
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    r.grading_scale.grade_mappings[idx].grade_point = parseFloat(e.target.value) || 0;
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded font-mono"
                              />
                              <input
                                type="number"
                                step="0.5"
                                disabled={activeVersion.is_locked}
                                value={gm.min_percentage ?? ''}
                                placeholder="Min %"
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    const v = e.target.value;
                                    r.grading_scale.grade_mappings[idx].min_percentage = v ? parseFloat(v) : null;
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded font-mono"
                              />
                              <input
                                type="number"
                                step="0.5"
                                disabled={activeVersion.is_locked}
                                value={gm.max_percentage ?? ''}
                                placeholder="Max %"
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    const v = e.target.value;
                                    r.grading_scale.grade_mappings[idx].max_percentage = v ? parseFloat(v) : null;
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded font-mono"
                              />
                              <label className="inline-flex items-center space-x-1 text-[11px] text-txt-secondary">
                                <input
                                  type="checkbox"
                                  disabled={activeVersion.is_locked}
                                  checked={gm.is_passing}
                                  onChange={(e) =>
                                    beginEditRules((r) => {
                                      r.grading_scale.grade_mappings[idx].is_passing = e.target.checked;
                                      return r;
                                    })
                                  }
                                />
                                <span>Pass</span>
                              </label>
                              {!activeVersion.is_locked && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    beginEditRules((r) => {
                                      r.grading_scale.grade_mappings.splice(idx, 1);
                                      return r;
                                    })
                                  }
                                  className="text-txt-muted hover:text-semantic-danger justify-self-end p-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 2: GPA, CGPA & Attempt Policies */}
                  <div className="rounded-xl border border-border-subtle overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenSection(openSection === 'policies' ? '' : 'policies')}
                      className="w-full px-4 py-3 bg-surface-elevated flex items-center justify-between text-xs font-medium text-txt-primary"
                    >
                      <span>2. GPA, Precision & Attempt Policies</span>
                      {openSection === 'policies' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    {openSection === 'policies' && (
                      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface text-xs">
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">GPA Strategy</label>
                          <select
                            disabled={activeVersion.is_locked}
                            value={workingRules.gpa_strategy}
                            onChange={(e) =>
                              beginEditRules((r) => ({ ...r, gpa_strategy: e.target.value as any }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg"
                          >
                            <option value="credit_weighted">Credit Weighted</option>
                            <option value="simple_average">Simple Average</option>
                            <option value="manual_only">Manual Entry Only</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">CGPA Strategy</label>
                          <select
                            disabled={activeVersion.is_locked}
                            value={workingRules.cgpa_strategy}
                            onChange={(e) =>
                              beginEditRules((r) => ({ ...r, cgpa_strategy: e.target.value as any }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg"
                          >
                            <option value="cumulative_credit_weighted">Cumulative Credit Weighted</option>
                            <option value="semester_gpa_average">Semester GPA Average</option>
                            <option value="manual_only">Manual Entry Only</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">Rounding Mode</label>
                          <select
                            disabled={activeVersion.is_locked}
                            value={workingRules.precision.rounding_mode}
                            onChange={(e) =>
                              beginEditRules((r) => ({
                                ...r,
                                precision: { ...r.precision, rounding_mode: e.target.value as any },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg"
                          >
                            <option value="half_up">Half Up (Standard)</option>
                            <option value="half_even">Half Even (Banker)</option>
                            <option value="truncate">Truncate</option>
                            <option value="ceiling">Ceiling</option>
                            <option value="floor">Floor</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">Decimal Places</label>
                          <input
                            type="number"
                            min={0}
                            max={4}
                            disabled={activeVersion.is_locked}
                            value={workingRules.precision.decimal_places}
                            onChange={(e) =>
                              beginEditRules((r) => ({
                                ...r,
                                precision: { ...r.precision, decimal_places: Math.min(4, Math.max(0, parseInt(e.target.value, 10) || 2)) },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">Failed Subjects</label>
                          <select
                            disabled={activeVersion.is_locked}
                            value={workingRules.failed_subject_policy}
                            onChange={(e) =>
                              beginEditRules((r) => ({ ...r, failed_subject_policy: e.target.value as any }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg"
                          >
                            <option value="include_zero">Include with 0 Grade Points</option>
                            <option value="exclude_until_passed">Exclude Until Passed</option>
                            <option value="manual_only">Manual Resolution</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">Repeated / Arrear Attempts</label>
                          <select
                            disabled={activeVersion.is_locked}
                            value={workingRules.repeated_subject_policy}
                            onChange={(e) =>
                              beginEditRules((r) => ({ ...r, repeated_subject_policy: e.target.value as any }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg"
                          >
                            <option value="latest_attempt">Latest Attempt</option>
                            <option value="best_attempt">Best Attempt</option>
                            <option value="all_attempts">Include All Attempts</option>
                            <option value="average_attempts">Average Attempts</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">
                            Graduation Credits Required (Optional)
                          </label>
                          <input
                            type="number"
                            step="0.001"
                            min="1"
                            disabled={isVersionImmutable}
                            value={workingRules.graduation_credits_required ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              beginEditRules((r) => ({
                                ...r,
                                graduation_credits_required: raw ? parseFloat(raw) || null : null,
                              }));
                            }}
                            placeholder="Unconfigured"
                            className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">Pass/Fail Courses</label>
                          <select
                            disabled={activeVersion.is_locked}
                            value={workingRules.pass_fail_policy}
                            onChange={(e) =>
                              beginEditRules((r) => ({ ...r, pass_fail_policy: e.target.value as any }))
                            }
                            className="w-full px-2.5 py-1.5 app-input rounded-lg"
                          >
                            <option value="exclude_from_gpa">Exclude from GPA</option>
                            <option value="use_grade_point">Use Mapped Grade Point</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 3: Assessment Ratio & Course Categories */}
                  <div className="rounded-xl border border-border-subtle overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenSection(openSection === 'categories' ? '' : 'categories')}
                      className="w-full px-4 py-3 bg-surface-elevated flex items-center justify-between text-xs font-medium text-txt-primary"
                    >
                      <span>3. Assessment Weightage & Course Categories</span>
                      {openSection === 'categories' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    {openSection === 'categories' && (
                      <div className="p-4 space-y-4 bg-surface text-xs">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Internal %</label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              disabled={activeVersion.is_locked}
                              value={workingRules.assessment_ratio.internal_weight}
                              onChange={(e) =>
                                beginEditRules((r) => ({
                                  ...r,
                                  assessment_ratio: {
                                    internal_weight: parseFloat(e.target.value) || 0,
                                    external_weight: r.assessment_ratio.external_weight,
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">External %</label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              disabled={activeVersion.is_locked}
                              value={workingRules.assessment_ratio.external_weight}
                              onChange={(e) =>
                                beginEditRules((r) => ({
                                  ...r,
                                  assessment_ratio: {
                                    internal_weight: r.assessment_ratio.internal_weight,
                                    external_weight: parseFloat(e.target.value) || 0,
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Min Overall %</label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              disabled={activeVersion.is_locked}
                              value={workingRules.passing_requirements.min_overall_percentage ?? ''}
                              placeholder="Optional"
                              onChange={(e) => {
                                const v = e.target.value;
                                beginEditRules((r) => ({
                                  ...r,
                                  passing_requirements: {
                                    ...r.passing_requirements,
                                    min_overall_percentage: v ? parseFloat(v) : null,
                                  },
                                }));
                              }}
                              className="w-full px-2.5 py-1.5 app-input rounded-lg font-mono"
                            />
                          </div>
                          <label className="inline-flex items-center space-x-2 pt-4 text-txt-secondary">
                            <input
                              type="checkbox"
                              disabled={activeVersion.is_locked}
                              checked={workingRules.passing_requirements.require_separate_pass}
                              onChange={(e) =>
                                beginEditRules((r) => ({
                                  ...r,
                                  passing_requirements: {
                                    ...r.passing_requirements,
                                    require_separate_pass: e.target.checked,
                                  },
                                }))
                              }
                            />
                            <span>Separate Internal/External Pass</span>
                          </label>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-border-subtle">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-txt-secondary">
                              Course Categories ({workingRules.course_categories.length})
                            </span>
                            {!activeVersion.is_locked && (
                              <button
                                type="button"
                                onClick={addCategoryRow}
                                className="inline-flex items-center space-x-1 text-[11px] text-accent-text hover:underline"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add Category</span>
                              </button>
                            )}
                          </div>
                          {workingRules.course_categories.map((cat: CourseCategoryRule, idx: number) => (
                            <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-surface-elevated border border-border-subtle items-center">
                              <input
                                type="text"
                                disabled={activeVersion.is_locked}
                                value={cat.key}
                                placeholder="key"
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    r.course_categories[idx].key = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded font-mono"
                              />
                              <input
                                type="text"
                                disabled={activeVersion.is_locked}
                                value={cat.label}
                                placeholder="Label"
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    r.course_categories[idx].label = e.target.value;
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded"
                              />
                              <select
                                disabled={activeVersion.is_locked}
                                value={cat.default_assessment_strategy}
                                onChange={(e) =>
                                  beginEditRules((r) => {
                                    r.course_categories[idx].default_assessment_strategy = e.target.value as AssessmentAggregationStrategy;
                                    return r;
                                  })
                                }
                                className="px-2 py-1 app-input rounded"
                              >
                                {STRATEGY_LABELS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center justify-between gap-2">
                                <label className="inline-flex items-center space-x-1 text-[11px]">
                                  <input
                                    type="checkbox"
                                    disabled={activeVersion.is_locked}
                                    checked={cat.is_credit_bearing}
                                    onChange={(e) =>
                                      beginEditRules((r) => {
                                        r.course_categories[idx].is_credit_bearing = e.target.checked;
                                        if (!e.target.checked) r.course_categories[idx].counts_in_gpa = false;
                                        return r;
                                      })
                                    }
                                  />
                                  <span>Credit</span>
                                </label>
                                {!activeVersion.is_locked && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      beginEditRules((r) => {
                                        r.course_categories.splice(idx, 1);
                                        return r;
                                      })
                                    }
                                    className="text-txt-muted hover:text-semantic-danger p-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 4: Deterministic GPA Preview */}
                  <div className="rounded-xl border border-border-subtle overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenSection(openSection === 'preview' ? '' : 'preview')}
                      className="w-full px-4 py-3 bg-surface-elevated flex items-center justify-between text-xs font-medium text-txt-primary"
                    >
                      <span className="inline-flex items-center space-x-1.5">
                        <Calculator className="w-3.5 h-3.5 text-accent" />
                        <span>4. Deterministic Calculation Preview</span>
                      </span>
                      {openSection === 'preview' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    {openSection === 'preview' && (
                      <div className="p-4 space-y-3 bg-surface text-xs">
                        {previewRows.map((row, idx) => (
                          <div key={idx} className="grid grid-cols-5 gap-2 items-center">
                            <input
                              type="text"
                              value={row.code}
                              onChange={(e) => {
                                const copy = [...previewRows];
                                copy[idx].code = e.target.value;
                                setPreviewRows(copy);
                              }}
                              placeholder="Code"
                              className="px-2 py-1 app-input rounded font-mono"
                            />
                            <input
                              type="number"
                              step="0.001"
                              value={row.credits}
                              onChange={(e) => {
                                const copy = [...previewRows];
                                copy[idx].credits = e.target.value;
                                setPreviewRows(copy);
                              }}
                              placeholder="Credits"
                              className="px-2 py-1 app-input rounded font-mono"
                            />
                            <input
                              type="text"
                              value={row.grade_letter}
                              onChange={(e) => {
                                const copy = [...previewRows];
                                copy[idx].grade_letter = e.target.value;
                                setPreviewRows(copy);
                              }}
                              placeholder="Letter (opt)"
                              className="px-2 py-1 app-input rounded font-mono"
                            />
                            <input
                              type="number"
                              step="0.1"
                              value={row.grade_point}
                              onChange={(e) => {
                                const copy = [...previewRows];
                                copy[idx].grade_point = e.target.value;
                                setPreviewRows(copy);
                              }}
                              placeholder="Grade Pt"
                              className="px-2 py-1 app-input rounded font-mono"
                            />
                            <label className="inline-flex items-center space-x-1 text-[11px]">
                              <input
                                type="checkbox"
                                checked={row.is_passed}
                                onChange={(e) => {
                                  const copy = [...previewRows];
                                  copy[idx].is_passed = e.target.checked;
                                  setPreviewRows(copy);
                                }}
                              />
                              <span>Passed</span>
                            </label>
                          </div>
                        ))}
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewRows([
                                ...previewRows,
                                { code: `SUB${previewRows.length + 1}`, name: 'Course', credits: '3', grade_letter: '', grade_point: '8', is_passed: true },
                              ])
                            }
                            className="text-[11px] text-accent-text hover:underline"
                          >
                            + Add Sample Course
                          </button>
                          <button
                            type="button"
                            onClick={handleRunGpaPreview}
                            className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover"
                          >
                            Run Preview
                          </button>
                        </div>
                        {previewError && (
                          <p className="text-xs text-semantic-danger">{previewError}</p>
                        )}
                        {previewResult && (
                          <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle flex flex-wrap gap-4 font-mono text-xs">
                            <div>
                              <span className="text-txt-muted">GPA: </span>
                              <span className="text-txt-primary font-medium">{previewResult.gpa ?? '—'}</span>
                            </div>
                            <div>
                              <span className="text-txt-muted">Attempted Cr: </span>
                              <span className="text-txt-primary">{previewResult.attempted_credits}</span>
                            </div>
                            <div>
                              <span className="text-txt-muted">Earned Cr: </span>
                              <span className="text-txt-primary">{previewResult.earned_credits}</span>
                            </div>
                            {previewResult.degree_completion_percentage !== null && previewResult.degree_completion_percentage !== undefined && (
                              <div>
                                <span className="text-txt-muted">Degree %: </span>
                                <span className="text-txt-primary">{previewResult.degree_completion_percentage}%</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Footer Action Bar */}
              <div className="pt-3 border-t border-border-subtle flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingRules}
                  onClick={() => handleSaveVersion(true)}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary disabled:opacity-50"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Save as New Version</span>
                </button>
                {!isVersionImmutable && (
                  <button
                    type="button"
                    disabled={savingRules}
                    onClick={() => handleSaveVersion(false)}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{savingRules ? 'Saving...' : 'Save Rules'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Profile Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-lg w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">New Academic Regulation Profile</h3>
              <button onClick={() => setIsCreateOpen(false)} className="text-txt-muted hover:text-txt-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProfile} className="space-y-3 text-xs">
              <div>
                <label className="block text-txt-secondary mb-1">Profile Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. B.Tech CSE Curriculum Rules"
                  className="w-full px-3 py-1.5 app-input rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-txt-secondary mb-1">Institution (Optional)</label>
                  <input
                    type="text"
                    value={newInstitution}
                    onChange={(e) => setNewInstitution(e.target.value)}
                    placeholder="Your college or university"
                    className="w-full px-3 py-1.5 app-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Regulation Code / Year</label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="e.g. R2023"
                    className="w-full px-3 py-1.5 app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Degree (Optional)</label>
                  <input
                    type="text"
                    value={newDegree}
                    onChange={(e) => setNewDegree(e.target.value)}
                    placeholder="e.g. B.Tech"
                    className="w-full px-3 py-1.5 app-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Initial Mode</label>
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as RegulationMode)}
                    className="w-full px-3 py-1.5 app-input rounded-lg"
                  >
                    <option value="basic">Basic Mode (Simple)</option>
                    <option value="advanced">Advanced Mode (Full Rules)</option>
                  </select>
                </div>
              </div>
              <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-surface-elevated text-txt-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offline JSON Import Preview Modal */}
      {isImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-2xl w-full p-5 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center space-x-2">
                <FileJson className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-medium text-txt-primary">Import Offline Academic Profile JSON</h3>
              </div>
              <button onClick={() => setIsImportOpen(false)} className="text-txt-muted hover:text-txt-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <label className="text-txt-secondary">Paste JSON or load `.json` file from disk</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const text = String(reader.result || '');
                      setImportText(text);
                      handlePreviewImport(text);
                    };
                    reader.readAsText(file);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-accent-text hover:underline"
                >
                  Choose JSON File
                </button>
              </div>
              <textarea
                rows={6}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='{"schema_version": "campusos.academic_profile.v1", ...}'
                className="w-full px-3 py-2 app-input rounded-lg font-mono text-[11px]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!importText.trim()}
                  onClick={() => handlePreviewImport()}
                  className="px-3 py-1.5 rounded-lg bg-surface-elevated border border-border-subtle text-txt-primary hover:bg-surface-hover disabled:opacity-50"
                >
                  Validate & Preview
                </button>
              </div>
            </div>

            {importError && (
              <div className="p-3 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {importPreview && (
              <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-subtle space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-txt-primary">{importPreview.profile.name}</span>
                  <span className="text-[11px] font-mono text-txt-muted">{importPreview.schema_version}</span>
                </div>
                {importPreview.errors.length > 0 && (
                  <div className="text-semantic-danger space-y-1">
                    {importPreview.errors.map((err, i) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                )}
                {importPreview.warnings.length > 0 && (
                  <div className="text-semantic-warning space-y-1">
                    {importPreview.warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </div>
                )}
                {importPreview.valid && (
                  <div className="pt-2 border-t border-border-subtle space-y-2">
                    <p className="text-txt-secondary">
                      Mode: <strong className="text-txt-primary">{importPreview.profile.mode}</strong> · Grade mappings:{' '}
                      <span className="font-mono">{importPreview.rules.grading_scale.grade_mappings.length}</span> · Categories:{' '}
                      <span className="font-mono">{importPreview.rules.course_categories.length}</span>
                    </p>
                    {importPreview.existing_profile_id && (
                      <div>
                        <label className="block text-[11px] text-txt-secondary mb-1">
                          Duplicate Profile Conflict Handling
                        </label>
                        <select
                          value={conflictStrategy}
                          onChange={(e) => setConflictStrategy(e.target.value as any)}
                          className="w-full px-2.5 py-1.5 app-input rounded-lg"
                        >
                          <option value="create_new">Import as separate new profile</option>
                          <option value="new_version">Add as new version on '{importPreview.existing_profile_name}'</option>
                          <option value="reject">Cancel / reject duplicate</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsImportOpen(false)}
                className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated text-txt-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!importPreview?.valid || importing}
                onClick={handleCommitImport}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-accent text-white disabled:opacity-50"
              >
                {importing ? 'Importing...' : 'Confirm Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Preview Modal */}
      {exportPreviewPkg && activeProfile && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-border-default rounded-xl w-full max-w-2xl p-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <FileJson className="w-5 h-5 text-accent" />
                <h3 className="text-base font-medium text-txt-primary">Review Academic Profile Export</h3>
              </div>
              <button
                type="button"
                onClick={() => setExportPreviewPkg(null)}
                className="text-txt-tertiary hover:text-txt-primary"
                aria-label="Close export preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle text-xs text-txt-secondary space-y-1.5">
              <p>
                Personal student records (name, roll number, email, instructors, attendance, marks, and personal notes) are excluded.
              </p>
              <p className="text-txt-tertiary">
                Optional free-text notes are omitted by default. If you choose to include them, verify below that no personal details remain before sharing.
              </p>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-txt-primary">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTemplatesOnExport}
                  disabled={exportLoading}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setIncludeTemplatesOnExport(next);
                    await fetchExportPreview(next, includeNotesOnExport);
                  }}
                />
                <span>Include semester &amp; subject structure templates</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeNotesOnExport}
                  disabled={exportLoading}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setIncludeNotesOnExport(next);
                    await fetchExportPreview(includeTemplatesOnExport, next);
                  }}
                />
                <span>Include optional version notes &amp; description</span>
              </label>
            </div>

            <div>
              <p className="text-[11px] font-medium text-txt-secondary mb-1.5">Exact JSON payload to export</p>
              <pre className="p-3 rounded-lg bg-surface-base border border-border-subtle text-[11px] font-mono text-txt-secondary overflow-auto max-h-64 whitespace-pre-wrap">
                {JSON.stringify(exportPreviewPkg, null, 2)}
              </pre>
            </div>

            <div className="pt-2 border-t border-border-subtle flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExportPreviewPkg(null)}
                className="px-3 py-1.5 text-xs rounded-lg bg-surface-elevated text-txt-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exportLoading}
                onClick={handleConfirmDownloadExport}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-accent text-white disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <ConfirmModal
          isOpen={!!deleteTarget}
          title="Delete Regulation Profile"
          message={`Permanently delete "${deleteTarget.name}"? Any semesters referencing this profile must be reassigned first.`}
          confirmText="Delete Profile"
          isDanger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            try {
              await api.regulations.delete(deleteTarget.id);
              setDeleteTarget(null);
              await onRefresh();
              onNotify('info', 'Profile Deleted', 'Regulation profile removed.');
            } catch (err: any) {
              setDeleteTarget(null);
              onNotify('error', 'Cannot Delete Profile', err.message);
            }
          }}
        />
      )}
    </div>
  );
};
