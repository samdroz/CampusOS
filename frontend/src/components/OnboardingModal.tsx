import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  ShieldCheck,
  User,
  BookOpen,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Plus,
  Trash2,
  Sparkles,
} from 'lucide-react';
import {
  StudentProfile,
  OnboardingSubjectInput,
  OnboardingExamInput,
  OnboardingAssignmentInput,
  OnboardingPayload,
} from '../types';
import { CampusOSLogo } from './CampusOSLogo';
import { api } from '../api/client';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: (studentName: string) => void;
  onSkip: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState<number>(0);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [profile, setProfile] = useState<StudentProfile>({
    full_name: '',
    preferred_name: '',
    roll_number: '',
    register_number: '',
    email: '',
    institution: '',
    degree: '',
    department: '',
    admission_year: '',
    academic_year: '',
    semester: '',
    university: '',
    attendance_target: 75.0,
    onboarding_completed: false,
  });

  // Lifecycle & rules setup (optional & skippable)
  const [semesterStartDate, setSemesterStartDate] = useState('');
  const [semesterEndDate, setSemesterEndDate] = useState('');
  const [academicMode, setAcademicMode] = useState<'basic' | 'advanced'>('basic');
  const [graduationCreditsRequired, setGraduationCreditsRequired] = useState('');

  // Subjects - start empty, student configures their own
  const [subjects, setSubjects] = useState<OnboardingSubjectInput[]>([]);
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubCredits, setNewSubCredits] = useState('3');
  const [newSubInstructor, setNewSubInstructor] = useState('');

  // Initial Assessment / Exam
  const [examTitle, setExamTitle] = useState('');
  const [examSubjectCode, setExamSubjectCode] = useState('');
  const [examDate, setExamDate] = useState('');
  const [examTime, setExamTime] = useState('10:00');

  // Initial Assignment
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [assignmentSubjectCode, setAssignmentSubjectCode] = useState('');
  const [assignmentDueDate, setAssignmentDueDate] = useState('');

  // Diagnostic visibility logging
  useEffect(() => {
    if (isOpen) {
      api.debug.log('ONBOARDING_MODAL_RENDERED', 'OnboardingModal is actively rendered and visible in DOM', {
        step,
        isOpen,
      });
    }
  }, [isOpen, step]);

  if (!isOpen) return null;

  const handleAddSubject = () => {
    if (!newSubName.trim() || !newSubCode.trim()) return;
    const colors = ['#2563eb', '#4cc38a', '#f59e0b', '#e5484d', '#8b5cf6', '#0891b2'];
    const chosenColor = colors[subjects.length % colors.length];
    const parsedCredits = parseFloat(newSubCredits);
    setSubjects([
      ...subjects,
      {
        name: newSubName.trim(),
        code: newSubCode.trim().toUpperCase(),
        credits: Number.isFinite(parsedCredits) ? Math.max(0, parsedCredits) : 3,
        instructor: newSubInstructor.trim() || undefined,
        color: chosenColor,
      },
    ]);
    setNewSubName('');
    setNewSubCode('');
    setNewSubCredits('3');
    setNewSubInstructor('');
  };

  const handleRemoveSubject = (index: number) => {
    setSubjects(subjects.filter((_, i) => i !== index));
  };

  const handleSkip = async () => {
    try {
      setSaving(true);
      api.debug.log('ONBOARDING_MODAL_SKIP_REQUEST', 'Sending skip-onboarding request to backend');
      await api.profile.skipOnboarding();
      onSkip();
    } catch (e: any) {
      console.error('Failed to skip onboarding:', e);
      api.debug.log('ONBOARDING_MODAL_SKIP_ERROR', e?.message || 'Failed to skip onboarding');
      onSkip();
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    try {
      setSaving(true);
      setError(null);

      api.debug.log('ONBOARDING_MODAL_FINISH_REQUEST', 'Submitting completed onboarding payload', {
        student_name: profile.full_name,
        subjects_count: subjects.length,
      });

      const examsPayload: OnboardingExamInput[] = [];
      if (examTitle.trim() && examDate.trim() && examSubjectCode.trim()) {
        examsPayload.push({
          title: examTitle.trim(),
          subject_code: examSubjectCode.trim().toUpperCase(),
          exam_date: examDate,
          start_time: examTime || '10:00',
        });
      }

      const assignmentsPayload: OnboardingAssignmentInput[] = [];
      if (assignmentTitle.trim() && assignmentDueDate.trim() && assignmentSubjectCode.trim()) {
        assignmentsPayload.push({
          title: assignmentTitle.trim(),
          subject_code: assignmentSubjectCode.trim().toUpperCase(),
          due_date: assignmentDueDate,
          priority: 'medium',
        });
      }

      const parsedGradCredits = graduationCreditsRequired.trim()
        ? parseFloat(graduationCreditsRequired)
        : null;

      const payload: OnboardingPayload = {
        profile: {
          ...profile,
          full_name: profile.full_name.trim() || 'Student',
          onboarding_completed: true,
        },
        subjects,
        exams: examsPayload,
        assignments: assignmentsPayload,
        sessions: [],
        semester_start_date: semesterStartDate.trim() || null,
        semester_end_date: semesterEndDate.trim() || null,
        academic_mode: academicMode,
        graduation_credits_required:
          parsedGradCredits && Number.isFinite(parsedGradCredits) && parsedGradCredits > 0
            ? parsedGradCredits
            : null,
      };

      await api.profile.completeOnboarding(payload);
      const studentName = profile.preferred_name?.trim() || profile.full_name.trim() || 'Student';
      onComplete(studentName);
    } catch (err: any) {
      api.debug.log('ONBOARDING_MODAL_FINISH_ERROR', err?.message || 'Failed to submit onboarding');
      setError(err.message || 'Failed to complete setup. Please verify your details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to CampusOS"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 animate-fadeIn"
    >
      <div className="w-full max-w-2xl bg-surface border border-border-default rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Progress Header */}
        <div className="px-6 py-4 border-b border-border-subtle flex items-center justify-between bg-surface-elevated">
          <div className="flex items-center gap-2.5">
            <CampusOSLogo className="w-7 h-7 rounded-md" size={28} />
            <div>
              <h2 className="text-xs font-medium text-txt-primary">
                CampusOS Setup
              </h2>
              <p className="text-[11px] text-txt-secondary">
                {step === 0 && 'Welcome to CampusOS'}
                {step === 1 && 'Step 1 of 4: Personal Profile'}
                {step === 2 && 'Step 2 of 4: Academic Profile'}
                {step === 3 && 'Step 3 of 4: Academic Setup'}
                {step === 4 && 'Step 4 of 4: Review & Finish'}
              </p>
            </div>
          </div>

          {step > 0 && (
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={`w-6 h-1 rounded-full transition-colors duration-200 ${
                    step >= i ? 'bg-accent' : 'bg-border-subtle'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 bg-surface">
          {error && (
            <div className="mb-4 p-3 bg-semantic-danger-subtle border border-semantic-danger/20 rounded-lg text-xs text-semantic-danger">
              {error}
            </div>
          )}

          {/* STEP 0: Welcome Screen */}
          {step === 0 && (
            <div className="text-center py-4 space-y-6">
              <div className="w-12 h-12 mx-auto rounded-xl bg-surface-elevated border border-border-default flex items-center justify-center text-accent">
                <Sparkles className="w-6 h-6" />
              </div>

              <div>
                <h1 className="text-xl font-medium text-txt-primary tracking-tight">
                  Welcome to CampusOS
                </h1>
                <p className="mt-1.5 text-xs text-txt-secondary max-w-md mx-auto leading-relaxed">
                  Your academic life, organized in one place. Your data stays on your device.
                </p>
              </div>

              {/* Privacy Banner */}
              <div className="p-4 rounded-lg bg-surface-elevated border border-border-subtle text-left flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-semantic-success shrink-0 mt-0.5" />
                <div className="text-xs text-txt-secondary leading-relaxed">
                  <span className="font-medium text-txt-primary block mb-0.5">
                    Offline & Strictly Local Privacy
                  </span>
                  CampusOS stores all personal records, subjects, timetable, and notes directly on your computer in an offline SQLite database. No external cloud databases, no tracking, and no internet required for normal use.
                </div>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    api.debug.log('ONBOARDING_START_CLICKED', 'Student clicked Start Setup');
                    setStep(1);
                  }}
                  className="w-full sm:w-auto px-5 py-2 rounded-lg bg-accent hover:bg-accent-hover text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  Start Setup <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  disabled={saving}
                  className="w-full sm:w-auto px-4 py-2 rounded-lg border border-border-default text-txt-primary hover:bg-surface-elevated text-xs font-normal transition-colors"
                >
                  Skip for Now
                </button>
              </div>
            </div>
          )}

          {/* STEP 1: Personal Profile */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <User className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-medium text-txt-primary">
                  Personal Profile
                </h3>
              </div>
              <p className="text-xs text-txt-secondary">
                Only your name is required. Sensitive information like passwords, addresses, or phone numbers are never collected.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Full Name <span className="text-semantic-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.full_name}
                    onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                    placeholder="Enter your full name"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Preferred Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={profile.preferred_name || ''}
                    onChange={(e) => setProfile({ ...profile, preferred_name: e.target.value })}
                    placeholder="Nickname or preferred name"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Student Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={profile.email || ''}
                    onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                    placeholder="student@institution.edu"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Roll Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={profile.roll_number || ''}
                    onChange={(e) => setProfile({ ...profile, roll_number: e.target.value })}
                    placeholder="e.g. 21CS042"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Register Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={profile.register_number || ''}
                    onChange={(e) => setProfile({ ...profile, register_number: e.target.value })}
                    placeholder="e.g. 910021104042"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Academic Profile */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <GraduationCap className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-medium text-txt-primary">
                  Academic Profile
                </h3>
              </div>
              <p className="text-xs text-txt-secondary">
                Enter your institution and degree manually. There are no restrictive hardcoded lists.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    College or Institution Name
                  </label>
                  <input
                    type="text"
                    value={profile.institution || ''}
                    onChange={(e) => setProfile({ ...profile, institution: e.target.value })}
                    placeholder="e.g. National Institute of Technology"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Degree or Programme
                  </label>
                  <input
                    type="text"
                    value={profile.degree || ''}
                    onChange={(e) => setProfile({ ...profile, degree: e.target.value })}
                    placeholder="e.g. B.Tech / B.E. / B.Sc"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Department or Branch
                  </label>
                  <input
                    type="text"
                    value={profile.department || ''}
                    onChange={(e) => setProfile({ ...profile, department: e.target.value })}
                    placeholder="e.g. Computer Science & Engineering"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Current Semester
                  </label>
                  <input
                    type="text"
                    value={profile.semester || ''}
                    onChange={(e) => setProfile({ ...profile, semester: e.target.value })}
                    placeholder="e.g. Semester 5"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Admission Year (Optional)
                  </label>
                  <input
                    type="text"
                    value={profile.admission_year || ''}
                    onChange={(e) => setProfile({ ...profile, admission_year: e.target.value })}
                    placeholder="e.g. 2023"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Academic Year
                  </label>
                  <input
                    type="text"
                    value={profile.academic_year || ''}
                    onChange={(e) => setProfile({ ...profile, academic_year: e.target.value })}
                    placeholder="e.g. 2024–2025"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    University / Affiliated Body (Optional)
                  </label>
                  <input
                    type="text"
                    value={profile.university || ''}
                    onChange={(e) => setProfile({ ...profile, university: e.target.value })}
                    placeholder="e.g. Anna University / APJ Abdul Kalam Technological University"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Total Semesters in Degree (Optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={profile.total_semesters ?? ''}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        total_semesters: e.target.value ? parseInt(e.target.value, 10) : null,
                      })
                    }
                    placeholder="e.g. 8"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Academic Rules Mode (Skippable)
                  </label>
                  <select
                    value={academicMode}
                    onChange={(e) => setAcademicMode(e.target.value as 'basic' | 'advanced')}
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent"
                  >
                    <option value="basic">Basic (Manual GPA / Quick Start)</option>
                    <option value="advanced">Advanced (Custom Grading Scale &amp; Rules)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Semester Start Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={semesterStartDate}
                    onChange={(e) => setSemesterStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Semester End Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={semesterEndDate}
                    onChange={(e) => setSemesterEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Graduation Credits Required (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="1000"
                    value={graduationCreditsRequired}
                    onChange={(e) => setGraduationCreditsRequired(e.target.value)}
                    placeholder="Leave blank if not needed now (configure anytime in Academic Rules)"
                    className="w-full px-3 py-1.5 rounded-lg border border-border-default bg-input text-txt-primary text-xs focus:outline-none focus:border-accent font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Academic Setup */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-medium text-txt-primary">
                  Academic Setup
                </h3>
              </div>
              <p className="text-xs text-txt-secondary">
                Add initial subjects or an upcoming assessment now. You can always configure or modify all of this inside the application later.
              </p>

              {/* Attendance Target */}
              <div className="p-3.5 rounded-lg bg-surface-elevated border border-border-subtle">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-txt-primary">
                    Minimum Attendance Target
                  </label>
                  <span className="text-xs font-mono font-medium text-accent">
                    {profile.attendance_target}%
                  </span>
                </div>
                <input
                  type="range"
                  min="50"
                  max="95"
                  step="1"
                  value={profile.attendance_target}
                  onChange={(e) =>
                    setProfile({ ...profile, attendance_target: parseFloat(e.target.value) })
                  }
                  className="w-full accent-accent"
                />
              </div>

              {/* Subjects List */}
              <div>
                <label className="block text-xs font-medium text-txt-primary mb-2">
                  Enrolled Subjects ({subjects.length})
                </label>
                <div className="space-y-1.5 mb-2.5 max-h-36 overflow-y-auto pr-1">
                  {subjects.map((sub, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-2 rounded-lg border border-border-subtle bg-surface text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="font-mono font-medium text-txt-primary">
                          {sub.code}
                        </span>
                        <span className="text-txt-secondary truncate max-w-xs">
                          {sub.name}
                        </span>
                        <span className="text-txt-muted text-[11px]">({sub.credits} cr)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSubject(idx)}
                        className="text-txt-muted hover:text-semantic-danger transition-colors p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add subject quick form */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder="Subject Name"
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  />
                  <input
                    type="text"
                    value={newSubCode}
                    onChange={(e) => setNewSubCode(e.target.value)}
                    placeholder="Code (e.g. CS303)"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary uppercase font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubject}
                    className="px-3 py-1.5 rounded-lg bg-surface-elevated hover:bg-surface-hover text-txt-primary border border-border-subtle font-medium text-xs flex items-center justify-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Optional Upcoming Assessment */}
              <div className="pt-2 border-t border-border-subtle">
                <label className="block text-xs font-medium text-txt-primary mb-1">
                  Add Upcoming Assessment / Exam (Optional)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="Exam Title (e.g. Midterm 1)"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  />
                  <select
                    value={examSubjectCode}
                    onChange={(e) => setExamSubjectCode(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  >
                    <option value="">Select Subject</option>
                    {subjects.map((s, idx) => (
                      <option key={idx} value={s.code}>
                        {s.code} - {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  />
                </div>
              </div>

              {/* Optional Upcoming Assignment Deadline */}
              <div className="pt-2 border-t border-border-subtle">
                <label className="block text-xs font-medium text-txt-primary mb-1">
                  Add Upcoming Assignment Deadline (Optional)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={assignmentTitle}
                    onChange={(e) => setAssignmentTitle(e.target.value)}
                    placeholder="Assignment Title (e.g. Lab Report 1)"
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  />
                  <select
                    value={assignmentSubjectCode}
                    onChange={(e) => setAssignmentSubjectCode(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  >
                    <option value="">Select Subject</option>
                    {subjects.map((s, idx) => (
                      <option key={idx} value={s.code}>
                        {s.code} - {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={assignmentDueDate}
                    onChange={(e) => setAssignmentDueDate(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-border-default bg-input text-xs text-txt-primary"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Review and Finish */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle2 className="w-4 h-4 text-semantic-success" />
                <h3 className="text-sm font-medium text-txt-primary">
                  Review & Confirm Setup
                </h3>
              </div>
              <p className="text-xs text-txt-secondary">
                Here is a summary of your local profile. You can edit any details at any time in Settings.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Personal Card */}
                <div className="p-3 rounded-lg border border-border-subtle bg-surface-elevated space-y-1.5">
                  <span className="font-medium text-txt-primary block border-b border-border-subtle pb-1">
                    Student Details
                  </span>
                  <div>
                    <span className="text-txt-secondary">Name: </span>
                    <span className="font-medium text-txt-primary">
                      {profile.full_name || 'Student'}
                    </span>
                  </div>
                  {profile.preferred_name && (
                    <div>
                      <span className="text-txt-secondary">Preferred: </span>
                      <span className="text-txt-primary">
                        {profile.preferred_name}
                      </span>
                    </div>
                  )}
                  {profile.roll_number && (
                    <div>
                      <span className="text-txt-secondary">Roll No: </span>
                      <span className="text-txt-primary font-mono">
                        {profile.roll_number}
                      </span>
                    </div>
                  )}
                </div>

                {/* Academic Card */}
                <div className="p-3 rounded-lg border border-border-subtle bg-surface-elevated space-y-1.5">
                  <span className="font-medium text-txt-primary block border-b border-border-subtle pb-1">
                    Academic Details
                  </span>
                  <div>
                    <span className="text-txt-secondary">Institution: </span>
                    <span className="text-txt-primary">
                      {profile.institution || 'Configured in app'}
                    </span>
                  </div>
                  <div>
                    <span className="text-txt-secondary">Programme: </span>
                    <span className="text-txt-primary">
                      {profile.degree} {profile.department ? `· ${profile.department}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-txt-secondary">Target: </span>
                    <span className="text-accent font-mono">
                      {profile.attendance_target}% Attendance
                    </span>
                  </div>
                </div>
              </div>

              {/* Subjects Summary */}
              <div className="p-3 rounded-lg border border-border-subtle bg-surface-elevated text-xs">
                <span className="font-medium text-txt-primary block mb-2">
                  Enrolled Subjects ({subjects.length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {subjects.length === 0 ? (
                    <span className="text-txt-muted text-xs">No subjects added yet</span>
                  ) : (
                    subjects.map((s, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-surface border border-border-default text-txt-primary text-xs"
                      >
                        {s.code}: {s.name}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation Buttons */}
        {step > 0 && (
          <div className="px-6 py-3.5 border-t border-border-subtle flex items-center justify-between bg-surface-elevated">
            <button
              type="button"
              onClick={() => {
                api.debug.log('ONBOARDING_BACK_CLICKED', `Going back from step ${step} to ${step - 1}`);
                setStep(step - 1);
              }}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg border border-border-default text-txt-primary hover:bg-surface text-xs font-normal flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>

            {step < 4 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && !profile.full_name.trim()) {
                    setError('Full name is required to complete profile setup.');
                    return;
                  }
                  setError(null);
                  api.debug.log('ONBOARDING_CONTINUE_CLICKED', `Continuing from step ${step} to ${step + 1}`);
                  setStep(step + 1);
                }}
                className="px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                Continue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                disabled={saving}
                className="px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                {saving ? (
                  'Saving...'
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Launch CampusOS
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
