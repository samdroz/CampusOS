import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Edit2,
  Trash2,
  User,
  GraduationCap,
  Calendar,
  CheckSquare,
  FileText,
  X,
} from 'lucide-react';
import { Subject } from '../types';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicLoader } from '../components/AcademicLoader';

interface SubjectsPageProps {
  subjects: Subject[];
  loading: boolean;
  isReadOnly?: boolean;
  onCreateSubject: (data: Partial<Subject>) => Promise<void>;
  onUpdateSubject: (id: number, data: Partial<Subject>) => Promise<void>;
  onDeleteSubject: (id: number) => Promise<void>;
  onNavigate: (page: string) => void;
}

const PRESET_COLORS = [
  '#2563eb', // Cobalt Blue
  '#4cc38a', // Mint Green
  '#f59e0b', // Amber
  '#e5484d', // Rose
  '#8b5cf6', // Violet
  '#0891b2', // Teal
];

export const SubjectsPage: React.FC<SubjectsPageProps> = ({
  subjects,
  loading,
  isReadOnly = false,
  onCreateSubject,
  onUpdateSubject,
  onDeleteSubject,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<Subject | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    color: '#2563eb',
    instructor: '',
    credits: 3,
    category: 'theory',
    attendance_target_override: '',
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openCreateModal = () => {
    setEditingSubject(null);
    setFormData({
      name: '',
      code: '',
      description: '',
      color: PRESET_COLORS[0],
      instructor: '',
      credits: 3,
      category: 'theory',
      attendance_target_override: '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (s: Subject) => {
    setEditingSubject(s);
    setFormData({
      name: s.name,
      code: s.code,
      description: s.description || '',
      color: s.color || '#2563eb',
      instructor: s.instructor || '',
      credits: s.credits ?? 3,
      category: s.category || 'theory',
      attendance_target_override:
        s.attendance_target_override !== null && s.attendance_target_override !== undefined
          ? String(s.attendance_target_override)
          : '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError('Subject name is required');
      return;
    }
    if (!formData.code.trim()) {
      setFormError('Subject code is required (e.g. CS101)');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const overrideTrimmed = formData.attendance_target_override.trim();
      let parsedOverride: number | null = null;
      if (overrideTrimmed !== '') {
        const num = parseFloat(overrideTrimmed);
        if (!Number.isFinite(num) || num < 1 || num > 100) {
          setFormError('Attendance target override must be between 1 and 100%.');
          setSubmitting(false);
          return;
        }
        parsedOverride = num;
      }
      const payload: Partial<Subject> = {
        name: formData.name,
        code: formData.code,
        description: formData.description,
        color: formData.color,
        instructor: formData.instructor,
        credits: formData.credits,
        category: formData.category,
        attendance_target_override: parsedOverride,
      };
      if (editingSubject) {
        await onUpdateSubject(editingSubject.id, payload);
      } else {
        await onCreateSubject(payload);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = subjects.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.code.toLowerCase().includes(search.toLowerCase()) ||
      (s.instructor && s.instructor.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
            Academic Courses & Subjects
          </h2>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Manage enrolled courses, faculty instructors, credits, and syllabus details.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          disabled={isReadOnly}
          title={isReadOnly ? 'Archived semester is read-only' : undefined}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors self-start sm:self-auto disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Course</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-xs">
        <Search className="w-4 h-4 text-txt-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter courses..."
          className="w-full pl-9 pr-3 py-1.5 text-xs app-input rounded-lg placeholder-txt-muted"
        />
      </div>

      {/* Subjects Grid */}
      {loading && subjects.length === 0 ? (
        <AcademicLoader module="subjects" message="Cataloging courses and instructors..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses found"
          description={
            search ? `No courses match "${search}". Try adjusting your query.` : "You haven't added any courses yet. Add your first course to organize timetable, tasks, and attendance."
          }
          actionText={search || isReadOnly ? undefined : 'Add First Course'}
          onAction={search || isReadOnly ? undefined : openCreateModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((subject) => (
            <div
              key={subject.id}
              className="app-card rounded-xl p-4 flex flex-col justify-between group"
              style={{ borderLeftWidth: 3, borderLeftColor: subject.color || 'var(--accent-primary)' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <span
                    className="font-mono text-xs font-medium px-1.5 py-0.5 rounded"
                    style={{
                      backgroundColor: `${subject.color || '#2563eb'}12`,
                      color: subject.color || '#2563eb',
                    }}
                  >
                    {subject.code}
                  </span>

                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => openEditModal(subject)}
                      disabled={isReadOnly}
                      className="p-1 text-txt-muted hover:text-txt-primary rounded hover:bg-surface-elevated transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      title={isReadOnly ? 'Archived semester is read-only' : 'Edit Course'}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteSubjectTarget(subject)}
                      disabled={isReadOnly}
                      className="p-1 text-txt-muted hover:text-semantic-danger rounded hover:bg-surface-elevated transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      title={isReadOnly ? 'Archived semester is read-only' : 'Delete Course'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="text-sm font-medium text-txt-primary mt-2">
                  {subject.name}
                </h3>

                {subject.description && (
                  <p className="text-xs text-txt-secondary mt-1 line-clamp-2 leading-relaxed">
                    {subject.description}
                  </p>
                )}

                <div className="mt-3 pt-2.5 border-t border-border-subtle space-y-1 text-xs text-txt-secondary">
                  <div className="flex items-center space-x-2">
                    <User className="w-3.5 h-3.5 text-txt-muted" />
                    <span>{subject.instructor || 'Faculty TBA'}</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <GraduationCap className="w-3.5 h-3.5 text-txt-muted" />
                    <span>
                      {subject.credits} Credit Units
                      {subject.category && subject.category !== 'theory' ? ` · ${subject.category}` : ''}
                    </span>
                  </div>
                </div>
              </div>

              {/* Navigation Footer */}
              <div className="mt-4 pt-2.5 border-t border-border-subtle flex items-center justify-between text-xs text-txt-muted">
                <button
                  onClick={() => onNavigate('timetable')}
                  className="hover:text-txt-primary flex items-center space-x-1 transition-colors"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Schedule</span>
                </button>
                <button
                  onClick={() => onNavigate('assignments')}
                  className="hover:text-txt-primary flex items-center space-x-1 transition-colors"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Tasks</span>
                </button>
                <button
                  onClick={() => onNavigate('notes')}
                  className="hover:text-txt-primary flex items-center space-x-1 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Notes</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-lg w-full p-5 shadow-xl animate-fadeIn">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">
                {editingSubject ? 'Edit Course' : 'Add Course'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-txt-muted hover:text-txt-primary p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-3 p-2.5 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger">
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-normal text-txt-secondary mb-1">
                  Course Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Distributed Operating Systems"
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Course Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. CS305"
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Credits
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max="30"
                    value={formData.credits}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setFormData({ ...formData, credits: Number.isFinite(val) ? Math.max(0, val) : 0 });
                    }}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Category
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
                  >
                    <option value="theory">Theory</option>
                    <option value="lab">Lab / Practical</option>
                    <option value="project">Project</option>
                    <option value="elective">Elective</option>
                    <option value="audit">Audit / Non-credit</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Instructor
                  </label>
                  <input
                    type="text"
                    value={formData.instructor}
                    onChange={(e) => setFormData({ ...formData, instructor: e.target.value })}
                    placeholder="e.g. Dr. Leslie Lamport"
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Attendance Target % Override
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="100"
                    value={formData.attendance_target_override}
                    onChange={(e) =>
                      setFormData({ ...formData, attendance_target_override: e.target.value })
                    }
                    placeholder="Default policy"
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-normal text-txt-secondary mb-1">
                  Accent Color
                </label>
                <div className="flex items-center space-x-2">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormData({ ...formData, color: c })}
                      className={`w-5 h-5 rounded-md border-2 transition-transform ${
                        formData.color === c ? 'border-txt-primary scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-normal text-txt-secondary mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Syllabus, grading scheme..."
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-border-subtle flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-normal text-txt-primary bg-surface-elevated rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingSubject ? 'Save Changes' : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={!!deleteSubjectTarget}
        title="Delete Course"
        message={`Are you sure you want to delete ${deleteSubjectTarget?.name} (${deleteSubjectTarget?.code})? This will also remove its associated timetable sessions, assignments, notes, and attendance records.`}
        confirmText="Delete Course"
        onConfirm={async () => {
          if (deleteSubjectTarget) {
            await onDeleteSubject(deleteSubjectTarget.id);
            setDeleteSubjectTarget(null);
          }
        }}
        onCancel={() => setDeleteSubjectTarget(null)}
      />
    </div>
  );
};
