import React, { useState, useEffect } from 'react';
import {
  Layers,
  Plus,
  Archive,
  RotateCcw,
  CheckCircle2,
  Lock,
  Trash2,
  Edit2,
  Eye,
  Copy,
  X,
  Calendar,
  BookOpen,
} from 'lucide-react';
import {
  AcademicRegulationProfile,
  Semester,
  SemesterCreatePayload,
  SemesterStatus,
  SemesterUpdatePayload,
  Subject,
} from '../types';
import { api } from '../api/client';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicLoader } from '../components/AcademicLoader';

interface SemestersPageProps {
  semesters: Semester[];
  regulationProfiles?: AcademicRegulationProfile[];
  viewedSemesterId: number | null;
  loading: boolean;
  onSelectSemester: (semesterId: number) => void;
  onCreateSemester: (payload: SemesterCreatePayload) => Promise<void>;
  onUpdateSemester: (id: number, payload: SemesterUpdatePayload) => Promise<void>;
  onActivateSemester: (id: number) => Promise<void>;
  onArchiveSemester: (id: number) => Promise<void>;
  onReopenSemester: (id: number) => Promise<void>;
  onDeleteSemester: (id: number) => Promise<void>;
}

export const SemestersPage: React.FC<SemestersPageProps> = ({
  semesters,
  regulationProfiles = [],
  viewedSemesterId,
  loading,
  onSelectSemester,
  onCreateSemester,
  onUpdateSemester,
  onActivateSemester,
  onArchiveSemester,
  onReopenSemester,
  onDeleteSemester,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSemester, setEditingSemester] = useState<Semester | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Semester | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Semester | null>(null);

  const [name, setName] = useState('');
  const [semesterNumber, setSemesterNumber] = useState<string>('');
  const [academicYear, setAcademicYear] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<SemesterStatus>('active');
  const [setAsCurrent, setSetAsCurrent] = useState(true);
  const [isHistoricalOnly, setIsHistoricalOnly] = useState(false);
  const [officialGpa, setOfficialGpa] = useState('');
  const [officialCredits, setOfficialCredits] = useState('');
  const [regulationVersionId, setRegulationVersionId] = useState<string>('');
  const [notes, setNotes] = useState('');

  // Template Copy State
  const [copySourceId, setCopySourceId] = useState<string>('');
  const [sourceSubjects, setSourceSubjects] = useState<Subject[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<number[]>([]);
  const [copyTimetable, setCopyTimetable] = useState(false);
  const [loadingSourceSubjects, setLoadingSourceSubjects] = useState(false);

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!copySourceId || editingSemester) {
      return;
    }
    const srcId = parseInt(copySourceId, 10);
    if (!srcId) return;

    let cancelled = false;
    api.subjects
      .list(srcId)
      .then((list) => {
        if (!cancelled) {
          setSourceSubjects(list);
          setSelectedSubjectIds(list.map((s) => s.id));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSourceSubjects([]);
          setSelectedSubjectIds([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSourceSubjects(false);
      });

    return () => {
      cancelled = true;
    };
  }, [copySourceId, editingSemester]);

  const openCreateModal = () => {
    setEditingSemester(null);
    const nextNum = semesters.length + 1;
    setName(`Semester ${nextNum}`);
    setSemesterNumber(String(nextNum));
    setAcademicYear('');
    setStartDate('');
    setEndDate('');
    setStatus('active');
    setSetAsCurrent(true);
    setIsHistoricalOnly(false);
    setOfficialGpa('');
    setOfficialCredits('');
    setRegulationVersionId('');
    setNotes('');
    setCopySourceId('');
    setSourceSubjects([]);
    setSelectedSubjectIds([]);
    setCopyTimetable(false);
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (sem: Semester) => {
    setEditingSemester(sem);
    setName(sem.name);
    setSemesterNumber(sem.semester_number ? String(sem.semester_number) : '');
    setAcademicYear(sem.academic_year || '');
    setStartDate(sem.start_date || '');
    setEndDate(sem.end_date || '');
    setStatus(sem.status);
    setSetAsCurrent(sem.is_current);
    setIsHistoricalOnly(sem.is_historical_only);
    setOfficialGpa(sem.official_gpa !== null && sem.official_gpa !== undefined ? String(sem.official_gpa) : '');
    setOfficialCredits(
      sem.official_credits !== null && sem.official_credits !== undefined ? String(sem.official_credits) : ''
    );
    setRegulationVersionId(
      sem.regulation_version_id !== null && sem.regulation_version_id !== undefined
        ? String(sem.regulation_version_id)
        : ''
    );
    setNotes(sem.notes || '');
    setCopySourceId('');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Semester name is required.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setFormError('End date must be on or after start date.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const parsedNum = semesterNumber.trim() ? parseInt(semesterNumber, 10) : null;
      const parsedGpa = officialGpa.trim() ? parseFloat(officialGpa) : null;
      const parsedCredits = officialCredits.trim() ? parseFloat(officialCredits) : null;
      const parsedRegVerId = regulationVersionId.trim() ? parseInt(regulationVersionId, 10) : null;

      if (editingSemester) {
        await onUpdateSemester(editingSemester.id, {
          name: name.trim(),
          semester_number: parsedNum,
          academic_year: academicYear.trim() || null,
          start_date: startDate || null,
          end_date: endDate || null,
          is_historical_only: isHistoricalOnly,
          official_gpa: parsedGpa,
          official_credits: parsedCredits,
          regulation_version_id: parsedRegVerId,
          notes: notes.trim() || null,
        });
      } else {
        await onCreateSemester({
          name: name.trim(),
          semester_number: parsedNum,
          academic_year: academicYear.trim() || null,
          start_date: startDate || null,
          end_date: endDate || null,
          status,
          set_as_current: status !== 'archived' ? setAsCurrent : false,
          is_historical_only: isHistoricalOnly,
          official_gpa: parsedGpa,
          official_credits: parsedCredits,
          regulation_version_id: parsedRegVerId,
          notes: notes.trim() || null,
          copy_from_semester_id: copySourceId ? parseInt(copySourceId, 10) : null,
          copy_subject_ids: copySourceId ? selectedSubjectIds : null,
          copy_timetable: copySourceId ? copyTimetable : false,
        });
      }
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Failed to save semester.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && semesters.length === 0) {
    return (
      <div className="p-4 sm:p-8 max-w-6xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="subjects" size="lg" message="Loading academic semesters..." />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
            Academic Semesters
          </h2>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Organize your entire degree across active, planned, and archived terms.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Semester</span>
        </button>
      </div>

      {/* Semester Cards */}
      {semesters.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No semesters configured yet"
          description="Create your first semester to organize courses, schedules, attendance, and historical GPA records."
          actionText="Create First Semester"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {semesters.map((sem) => {
            const isViewed = viewedSemesterId === sem.id;
            const isArchived = sem.status === 'archived';
            const totalRecords =
              sem.subjects_count +
              sem.assignments_count +
              sem.exams_count +
              sem.attendance_count +
              sem.notes_count;

            return (
              <div
                key={sem.id}
                className={`app-card rounded-xl p-5 flex flex-col justify-between space-y-4 ${
                  sem.is_current ? 'border-accent/40' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <h3 className="text-sm font-medium text-txt-primary truncate">{sem.name}</h3>
                        {sem.is_current && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-semantic-success-subtle text-semantic-success font-medium">
                            Active Semester
                          </span>
                        )}
                        {isArchived && (
                          <span className="inline-flex items-center space-x-1 text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                            <Lock className="w-2.5 h-2.5" />
                            <span>Archived (Read-only)</span>
                          </span>
                        )}
                        {sem.status === 'planned' && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-accent-subtle text-accent-text">
                            Planned
                          </span>
                        )}
                        {sem.is_historical_only && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-secondary">
                            Historical GPA
                          </span>
                        )}
                        {sem.is_legacy_migrated && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle text-txt-muted">
                            Migrated v1.0
                          </span>
                        )}
                        {sem.regulation_profile_name && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-accent-subtle text-accent-text">
                            {sem.regulation_profile_name}
                            {sem.regulation_version_label ? ` (${sem.regulation_version_label})` : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-txt-muted mt-1">
                        {sem.semester_number && <span>Term #{sem.semester_number}</span>}
                        {sem.academic_year && <span>{sem.academic_year}</span>}
                        {(sem.start_date || sem.end_date) && (
                          <span className="inline-flex items-center space-x-1 font-mono">
                            <Calendar className="w-3 h-3" />
                            <span>
                              {sem.start_date || '—'} to {sem.end_date || '—'}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {isViewed && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-accent-subtle text-accent-text shrink-0">
                        Viewing
                      </span>
                    )}
                  </div>

                  {/* Counts & Historical Summary */}
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-border-subtle text-center">
                    <div className="p-1.5 rounded-lg bg-surface-elevated">
                      <p className="text-xs font-mono font-medium text-txt-primary">{sem.subjects_count}</p>
                      <p className="text-[10px] text-txt-muted">Courses</p>
                    </div>
                    <div className="p-1.5 rounded-lg bg-surface-elevated">
                      <p className="text-xs font-mono font-medium text-txt-primary">{sem.assignments_count}</p>
                      <p className="text-[10px] text-txt-muted">Tasks</p>
                    </div>
                    <div className="p-1.5 rounded-lg bg-surface-elevated">
                      <p className="text-xs font-mono font-medium text-txt-primary">{sem.exams_count}</p>
                      <p className="text-[10px] text-txt-muted">Exams</p>
                    </div>
                    <div className="p-1.5 rounded-lg bg-surface-elevated">
                      <p className="text-xs font-mono font-medium text-txt-primary">{sem.notes_count}</p>
                      <p className="text-[10px] text-txt-muted">Notes</p>
                    </div>
                  </div>

                  {(sem.official_gpa !== null && sem.official_gpa !== undefined) && (
                    <div className="text-xs text-txt-secondary bg-surface-elevated border border-border-subtle rounded-lg px-3 py-1.5 flex items-center justify-between">
                      <span>Official Semester GPA</span>
                      <span className="font-mono font-medium text-txt-primary">
                        {sem.official_gpa}
                        {sem.official_credits ? ` (${sem.official_credits} cr)` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-border-subtle">
                  <div className="flex items-center flex-wrap gap-1.5">
                    {!isViewed && (
                      <button
                        type="button"
                        onClick={() => onSelectSemester(sem.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary transition-colors"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    )}

                    {!sem.is_current && !isArchived && (
                      <button
                        type="button"
                        onClick={() => onActivateSemester(sem.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 text-xs rounded-lg bg-accent-subtle hover:opacity-90 text-accent-text transition-colors"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Set Active</span>
                      </button>
                    )}

                    {isArchived ? (
                      <button
                        type="button"
                        onClick={() => onReopenSemester(sem.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-primary transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reopen</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(sem)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 text-xs rounded-lg bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-txt-secondary transition-colors"
                      >
                        <Archive className="w-3 h-3" />
                        <span>Archive</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center space-x-1">
                    <button
                      type="button"
                      disabled={isArchived}
                      onClick={() => openEditModal(sem)}
                      title={isArchived ? 'Reopen semester to edit' : 'Edit semester'}
                      className="p-1.5 text-txt-muted hover:text-txt-primary rounded-lg hover:bg-surface-elevated transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isArchived || sem.is_current}
                      onClick={() => setDeleteTarget(sem)}
                      title={
                        isArchived
                          ? 'Reopen semester before deleting'
                          : sem.is_current
                          ? 'Activate another semester before deleting the active semester'
                          : totalRecords > 0
                          ? `Delete semester (${totalRecords} records backed up automatically)`
                          : 'Delete semester'
                      }
                      className="p-1.5 text-txt-muted hover:text-semantic-danger rounded-lg hover:bg-surface-elevated transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">
                {editingSemester ? `Edit ${editingSemester.name}` : 'Create New Semester'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-txt-muted hover:text-txt-primary p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 mt-4">
              {formError && (
                <div className="p-2.5 rounded-lg bg-semantic-danger-subtle border border-semantic-danger/20 text-xs text-semantic-danger">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-txt-secondary mb-1">
                    Semester Name <span className="text-semantic-danger">*</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Semester 5 or Fall 2026"
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Semester Number</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={semesterNumber}
                    onChange={(e) => setSemesterNumber(e.target.value)}
                    placeholder="e.g. 5"
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder="e.g. 2026-2027"
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Start Date (Optional)</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs text-txt-secondary mb-1">End Date (Optional)</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                  />
                </div>
              </div>

              {regulationProfiles.length > 0 && (
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">
                    Academic Regulation Version (Optional)
                  </label>
                  <select
                    value={regulationVersionId}
                    onChange={(e) => setRegulationVersionId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                  >
                    <option value="">Basic / No regulation assigned</option>
                    {regulationProfiles.map((prof) =>
                      prof.versions.map((ver) => (
                        <option key={ver.id} value={ver.id}>
                          {prof.name} — {ver.version_label || `v${ver.version_number}`} ({prof.mode})
                          {ver.is_locked ? ' [Locked]' : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {!editingSemester && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-xs text-txt-secondary mb-1">Initial Status</label>
                    <select
                      value={status}
                      onChange={(e) => {
                        const val = e.target.value as SemesterStatus;
                        setStatus(val);
                        if (val === 'archived') setSetAsCurrent(false);
                      }}
                      className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                    >
                      <option value="active">Active</option>
                      <option value="planned">Planned</option>
                      <option value="archived">Archived (Historical)</option>
                    </select>
                  </div>

                  <label className="flex items-center space-x-2 text-xs text-txt-primary pt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setAsCurrent}
                      disabled={status === 'archived'}
                      onChange={(e) => setSetAsCurrent(e.target.checked)}
                      className="rounded border-border-default"
                    />
                    <span>Set as current active semester</span>
                  </label>
                </div>
              )}

              {/* Historical / Mid-Degree GPA Option */}
              <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle space-y-2.5">
                <label className="flex items-center space-x-2 text-xs font-medium text-txt-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isHistoricalOnly}
                    onChange={(e) => setIsHistoricalOnly(e.target.checked)}
                    className="rounded border-border-default"
                  />
                  <span>Historical / GPA-only term (no timetable or attendance required)</span>
                </label>

                {isHistoricalOnly && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">Official GPA</label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        value={officialGpa}
                        onChange={(e) => setOfficialGpa(e.target.value)}
                        placeholder="e.g. 8.75"
                        className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">Total Credits</label>
                      <input
                        type="number"
                        step="0.001"
                        min={0}
                        max={500}
                        value={officialCredits}
                        onChange={(e) => setOfficialCredits(e.target.value)}
                        placeholder="e.g. 22"
                        className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Template Copy (Create Mode Only) */}
              {!editingSemester && semesters.length > 0 && (
                <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle space-y-2.5">
                  <div className="flex items-center space-x-1.5 text-xs font-medium text-txt-primary">
                    <Copy className="w-3.5 h-3.5 text-accent" />
                    <span>Copy Course Templates (Optional)</span>
                  </div>
                  <select
                    value={copySourceId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCopySourceId(val);
                      if (!val) {
                        setSourceSubjects([]);
                        setSelectedSubjectIds([]);
                        setLoadingSourceSubjects(false);
                      } else {
                        setLoadingSourceSubjects(true);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
                  >
                    <option value="">Start with empty course list</option>
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        Copy from: {s.name} ({s.subjects_count} courses)
                      </option>
                    ))}
                  </select>

                  {copySourceId && (
                    <div className="space-y-2 pt-1">
                      {loadingSourceSubjects ? (
                        <p className="text-[11px] text-txt-muted">Loading courses...</p>
                      ) : sourceSubjects.length === 0 ? (
                        <p className="text-[11px] text-txt-muted">No courses in selected semester.</p>
                      ) : (
                        <>
                          <div className="max-h-28 overflow-y-auto space-y-1">
                            {sourceSubjects.map((sub) => (
                              <label
                                key={sub.id}
                                className="flex items-center space-x-2 text-xs text-txt-secondary cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedSubjectIds.includes(sub.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedSubjectIds((prev) => [...prev, sub.id]);
                                    } else {
                                      setSelectedSubjectIds((prev) => prev.filter((id) => id !== sub.id));
                                    }
                                  }}
                                />
                                <BookOpen className="w-3 h-3 text-txt-muted" />
                                <span className="font-mono text-[11px]">{sub.code}</span>
                                <span className="truncate">{sub.name}</span>
                              </label>
                            ))}
                          </div>
                          <label className="flex items-center space-x-2 text-xs text-txt-primary cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={copyTimetable}
                              onChange={(e) => setCopyTimetable(e.target.checked)}
                            />
                            <span>Also copy weekly timetable slots</span>
                          </label>
                          <p className="text-[10px] text-txt-muted">
                            Historical attendance, exams, marks, and assignment records are never copied.
                          </p>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-border-subtle text-txt-secondary hover:text-txt-primary hover:bg-surface-elevated"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-accent hover:bg-accent-hover text-white disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingSemester ? 'Save Changes' : 'Create Semester'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Confirmation */}
      <ConfirmModal
        isOpen={Boolean(archiveTarget)}
        title="Archive Semester"
        isDanger={false}
        message={
          archiveTarget
            ? `Archive "${archiveTarget.name}"? Archived semesters become read-only to protect historical records. You can reopen it anytime.`
            : ''
        }
        confirmText="Archive Semester"
        onConfirm={async () => {
          if (archiveTarget) {
            await onArchiveSemester(archiveTarget.id);
            setArchiveTarget(null);
          }
        }}
        onCancel={() => setArchiveTarget(null)}
      />

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Semester"
        isDanger={true}
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" and all ${deleteTarget.subjects_count} courses, ${deleteTarget.assignments_count} assignments, ${deleteTarget.exams_count} exams, ${deleteTarget.attendance_count} attendance logs, and ${deleteTarget.notes_count} notes inside it? A pre-delete database backup will be saved automatically.`
            : ''
        }
        confirmText="Delete Semester"
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteSemester(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
