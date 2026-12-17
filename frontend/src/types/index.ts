export type SemesterStatus = 'planned' | 'active' | 'archived';
export type MotionPreference = 'system' | 'full' | 'reduced';

export interface Semester {
  id: number;
  name: string;
  semester_number?: number | null;
  academic_year?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status: SemesterStatus;
  is_current: boolean;
  is_legacy_migrated: boolean;
  is_historical_only: boolean;
  official_gpa?: number | null;
  official_credits?: number | null;
  regulation_version_id?: number | null;
  regulation_profile_name?: string | null;
  regulation_version_label?: string | null;
  notes?: string | null;
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
  subjects_count: number;
  assignments_count: number;
  exams_count: number;
  attendance_count: number;
  notes_count: number;
  calendar_events_count?: number;
}

export interface SemesterCreatePayload {
  name: string;
  semester_number?: number | null;
  academic_year?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status?: SemesterStatus;
  set_as_current?: boolean;
  is_historical_only?: boolean;
  official_gpa?: number | null;
  official_credits?: number | null;
  regulation_version_id?: number | null;
  notes?: string | null;
  copy_from_semester_id?: number | null;
  copy_subject_ids?: number[] | null;
  copy_timetable?: boolean;
  copy_assessments?: boolean;
}

export interface SemesterRolloverSubjectPreview {
  id: number;
  name: string;
  code: string;
  credits: number;
  category: string;
  subject_type: string;
}

export interface SemesterRolloverPreview {
  source_semester_id: number;
  source_semester_name: string;
  regulation_version_id?: number | null;
  regulation_profile_name?: string | null;
  regulation_version_label?: string | null;
  subjects: SemesterRolloverSubjectPreview[];
  subjects_count: number;
  timetable_sessions_count: number;
  period_timings_count: number;
  assessment_schemes_count: number;
  subject_specific_schemes_count: number;
}

export type BulkOutcomeChoice = 'passed' | 'failed' | 'unconfirmed';

export interface BulkSubjectResultItem {
  subject_id: number;
  action: 'upsert' | 'clear';
  result_id?: number | null;
  grade_letter?: string | null;
  grade_point?: number | null;
  outcome?: BulkOutcomeChoice | null;
}

export interface SemesterUpdatePayload {
  name?: string;
  semester_number?: number | null;
  academic_year?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  is_historical_only?: boolean;
  official_gpa?: number | null;
  official_credits?: number | null;
  regulation_version_id?: number | null;
  notes?: string | null;
}

export interface Subject {
  id: number;
  semester_id: number;
  name: string;
  code: string;
  short_name?: string | null;
  subject_type?: 'theory' | 'lab' | string;
  description?: string | null;
  color: string;
  instructor?: string | null;
  credits: number;
  category?: string;
  rule_override_json?: string | null;
  attendance_target_override?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ClassSession {
  id: number;
  subject_id: number;
  semester_id?: number | null;
  day_of_week: number; // 0=Mon, 6=Sun
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  room?: string | null;
  instructor?: string | null;
  session_type: string;
  subject_name?: string | null;
  subject_code?: string | null;
  subject_color?: string | null;
}

export interface PeriodTiming {
  id?: number;
  semester_id?: number | null;
  day_of_week?: number | null;
  label: string;
  start_time: string;
  end_time: string;
  kind: 'class' | 'break';
  sort_order: number;
}

export interface SemesterSchedule {
  semester_id?: number | null;
  default_timings: PeriodTiming[];
  day_overrides: Record<number, PeriodTiming[]>;
  non_teaching_days: number[];
  effective_by_day: Record<number, PeriodTiming[]>;
}

export interface ScheduleAffectedSession {
  id: number;
  subject_id: number;
  subject_name?: string | null;
  subject_code?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room?: string | null;
  session_type: string;
  reason: string;
}

export interface ScheduleSessionReassignment {
  session_id: number;
  action: 'reassign' | 'delete';
  new_start_time?: string;
  new_end_time?: string;
}

export interface SemesterMilestone {
  id: number;
  semester_id: number;
  title: string;
  target_date?: string | null;
  is_completed: boolean;
  sort_order: number;
}

export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type AssignmentStatus = 'todo' | 'in_progress' | 'completed';

export interface Assignment {
  id: number;
  subject_id: number;
  semester_id?: number | null;
  title: string;
  description?: string | null;
  due_date: string;
  priority: Priority;
  status: AssignmentStatus;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  subject_name?: string | null;
  subject_code?: string | null;
  subject_color?: string | null;
  is_overdue: boolean;
}

export interface ExamTopicItem {
  text: string;
  done: boolean;
}

export interface Exam {
  id: number;
  subject_id: number;
  semester_id?: number | null;
  title: string;
  exam_date: string;
  start_time: string;
  end_time?: string | null;
  location?: string | null;
  weight?: number | null;
  notes?: string | null;
  topics?: ExamTopicItem[] | null;
  created_at: string;
  subject_name?: string | null;
  subject_code?: string | null;
  subject_color?: string | null;
  days_remaining: number;
  is_imminent: boolean;
  is_past: boolean;
}

export type AttendanceStatus = 'present' | 'absent' | 'excused' | 'cancelled';

export interface AttendanceRecord {
  id: number;
  subject_id: number;
  semester_id?: number | null;
  date: string;
  status: AttendanceStatus;
  session_name: string;
  notes?: string | null;
  created_at: string;
  subject_name?: string | null;
  subject_code?: string | null;
  subject_color?: string | null;
}

export interface PeriodTiming {
  id?: number;
  semester_id?: number | null;
  day_of_week?: number | null;
  label: string;
  start_time: string;
  end_time: string;
  kind: 'class' | 'break';
  sort_order: number;
}

export interface SemesterSchedule {
  semester_id?: number | null;
  default_timings: PeriodTiming[];
  day_overrides: Record<number, PeriodTiming[]>;
  non_teaching_days: number[];
  effective_by_day: Record<number, PeriodTiming[]>;
}

export interface ScheduleAffectedSession {
  id: number;
  subject_id: number;
  subject_name?: string | null;
  subject_code?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room?: string | null;
  session_type: string;
  reason: string;
}

export interface ScheduleSessionReassignment {
  session_id: number;
  action: 'reassign' | 'delete';
  new_start_time?: string;
  new_end_time?: string;
}

export interface SemesterMilestone {
  id: number;
  semester_id: number;
  title: string;
  target_date?: string | null;
  is_completed: boolean;
  sort_order: number;
}

export interface SubjectAttendanceStats {
  subject_id: number;
  subject_name: string;
  subject_code: string;
  subject_color: string;
  attended: number;
  absent: number;
  excused: number;
  cancelled: number;
  total_eligible: number;
  percentage: number | null;
  is_warning: boolean;
  target_threshold?: number | null;
  is_custom_threshold?: boolean;
  safe_to_miss?: number;
  classes_needed_to_recover?: number | null;
  attendance_deficit?: number;
  recovery_feasible?: boolean;
  remaining_scheduled_classes?: number | null;
  projected_max_percentage?: number | null;
  achievable_in_remaining?: boolean | null;
  projection_note?: string | null;
  status_label?: string;
}

export interface OverallAttendanceSummary {
  semester_id?: number | null;
  total_attended: number;
  total_absent: number;
  total_excused: number;
  total_cancelled: number;
  total_eligible: number;
  overall_percentage: number | null;
  is_warning: boolean;
  warning_threshold: number;
  excused_policy?: 'exclude' | 'count_as_attended';
  cancelled_policy?: string;
  safe_to_miss?: number;
  classes_needed_to_recover?: number | null;
  attendance_deficit?: number;
  recovery_feasible?: boolean;
  status_label?: string;
  subjects: SubjectAttendanceStats[];
}

export interface AttendanceSimulationResult {
  is_simulation: boolean;
  scope: 'subject' | 'overall';
  subject_id?: number | null;
  subject_name?: string | null;
  baseline_attended: number;
  baseline_eligible: number;
  baseline_percentage?: number | null;
  simulated_attended: number;
  simulated_eligible: number;
  simulated_percentage?: number | null;
  target_threshold?: number | null;
  is_below_threshold: boolean;
  safe_to_miss: number;
  classes_needed_to_recover?: number | null;
  attendance_deficit: number;
  recovery_feasible: boolean;
  status_label: string;
  projection_note?: string | null;
}

export type CalendarEventType = 'holiday' | 'personal' | 'exam' | 'milestone' | 'cancelled_session';

export interface CalendarEvent {
  id: number;
  semester_id: number;
  subject_id?: number | null;
  subject_code?: string | null;
  subject_name?: string | null;
  title: string;
  event_type: CalendarEventType;
  event_date: string;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  is_all_day: boolean;
  location?: string | null;
  description?: string | null;
  color?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UnifiedCalendarItem {
  uid: string;
  source: 'custom_event' | 'timetable' | 'assignment' | 'exam' | 'internal_assessment' | 'semester_boundary';
  source_id?: number | null;
  semester_id: number;
  semester_name?: string | null;
  subject_id?: number | null;
  subject_code?: string | null;
  subject_name?: string | null;
  title: string;
  category: string;
  date: string;
  start_date?: string | null;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  is_all_day: boolean;
  is_editable: boolean;
  status?: string | null;
  location?: string | null;
  description?: string | null;
  color: string;
  deep_link_tab: string;
}

export interface UnifiedCalendarFeed {
  date_from: string;
  date_to: string;
  semester_id?: number | null;
  all_semesters: boolean;
  timetable_recurrence_status: 'active' | 'dates_required' | 'no_sessions';
  timetable_notice?: string | null;
  items: UnifiedCalendarItem[];
}

export interface Note {
  id: number;
  semester_id: number;
  subject_id?: number | null;
  title: string;
  content: string;
  tags?: string | null;
  color?: 'yellow' | 'blue' | 'green' | null;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  subject_name?: string | null;
  subject_code?: string | null;
  subject_color?: string | null;
}

export interface PeriodTiming {
  id?: number;
  semester_id?: number | null;
  day_of_week?: number | null;
  label: string;
  start_time: string;
  end_time: string;
  kind: 'class' | 'break';
  sort_order: number;
}

export interface SemesterSchedule {
  semester_id?: number | null;
  default_timings: PeriodTiming[];
  day_overrides: Record<number, PeriodTiming[]>;
  non_teaching_days: number[];
  effective_by_day: Record<number, PeriodTiming[]>;
}

export interface ScheduleAffectedSession {
  id: number;
  subject_id: number;
  subject_name?: string | null;
  subject_code?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room?: string | null;
  session_type: string;
  reason: string;
}

export interface ScheduleSessionReassignment {
  session_id: number;
  action: 'reassign' | 'delete';
  new_start_time?: string;
  new_end_time?: string;
}

export interface SemesterMilestone {
  id: number;
  semester_id: number;
  title: string;
  target_date?: string | null;
  is_completed: boolean;
  sort_order: number;
}

export interface SettingsMap {
  student_name: string;
  student_id?: string;
  major?: string;
  attendance_threshold: string;
  attendance_excused_policy?: 'exclude' | 'count_as_attended' | string;
  attendance_cancelled_policy?: string;
  week_start: string;
  theme: string;
  enable_notifications?: string;
  v110_migration_notice_pending?: string;
  post_migration_notice_dismissed?: string;
  playful_messages?: string;
  [key: string]: string | undefined;
}

export interface NextClassInfo {
  id: number;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  subject_color: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room?: string | null;
  instructor?: string | null;
  session_type: string;
  is_today: boolean;
}

export interface DashboardOverview {
  student_name: string;
  semester?: Semester | null;
  pending_assignments_count: number;
  overdue_assignments_count: number;
  completed_assignments_count: number;
  upcoming_exams_count: number;
  total_subjects_count: number;
  overall_attendance_percentage: number | null;
  attendance_is_warning: boolean;
  warning_threshold: number;
  next_class?: NextClassInfo | null;
  today_sessions: ClassSession[];
  upcoming_deadlines: Assignment[];
  upcoming_exams: Exam[];
  recent_notes: Note[];
  subject_attendance: SubjectAttendanceStats[];
}

export interface SearchItem {
  entity_type: 'subject' | 'assignment' | 'exam' | 'note' | 'semester' | 'calendar_event';
  id: number;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  color?: string | null;
  url: string;
  semester_id?: number | null;
  semester_name?: string | null;
}

export interface SearchResult {
  query: string;
  semester_id?: number | null;
  all_semesters?: boolean;
  results: SearchItem[];
}

export interface StudentProfile {
  id?: number;
  full_name: string;
  preferred_name?: string | null;
  roll_number?: string | null;
  register_number?: string | null;
  email?: string | null;

  institution?: string | null;
  degree?: string | null;
  department?: string | null;
  admission_year?: string | null;
  academic_year?: string | null;
  semester?: string | null;
  university?: string | null;
  total_semesters?: number | null;

  attendance_target: number;
  onboarding_completed: boolean;
  avatar_mode?: 'initials' | 'builtin' | 'upload';
  avatar_id?: string | null;
  avatar_initials_color?: string;
  avatar_image_data?: string | null;
  active_semester_id?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface OnboardingSubjectInput {
  name: string;
  code: string;
  credits: number;
  instructor?: string;
  color: string;
}

export interface OnboardingExamInput {
  subject_code: string;
  title: string;
  exam_date: string;
  start_time: string;
  end_time?: string;
  location?: string;
}

export interface OnboardingAssignmentInput {
  subject_code: string;
  title: string;
  due_date: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
}

export interface OnboardingScheduleInput {
  subject_code: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room?: string;
  session_type: string;
}

export interface OnboardingPayload {
  profile: StudentProfile;
  subjects: OnboardingSubjectInput[];
  exams: OnboardingExamInput[];
  assignments: OnboardingAssignmentInput[];
  sessions: OnboardingScheduleInput[];
  semester_start_date?: string | null;
  semester_end_date?: string | null;
  academic_mode?: 'basic' | 'advanced';
  graduation_credits_required?: number | null;
}

// ===================== PHASE 2: ACADEMIC RULES ENGINE & PROFILE SHARING =====================
export type RegulationMode = 'basic' | 'advanced';
export type ScaleType = 'points' | 'percentage' | 'letter_only';
export type GpaStrategy = 'credit_weighted' | 'simple_average' | 'manual_only';
export type CgpaStrategy = 'cumulative_credit_weighted' | 'semester_gpa_average' | 'manual_only';
export type RoundingMode = 'half_up' | 'half_even' | 'truncate' | 'ceiling' | 'floor';
export type MissingGradePolicy = 'exclude' | 'zero' | 'incomplete_block';
export type FailedSubjectPolicy = 'include_zero' | 'exclude_until_passed' | 'manual_only';
export type RepeatedSubjectPolicy = 'latest_attempt' | 'best_attempt' | 'all_attempts' | 'average_attempts';
export type PassFailPolicy = 'exclude_from_gpa' | 'use_grade_point';
export type AssessmentAggregationStrategy =
  | 'simple_average'
  | 'weighted_average'
  | 'best_n'
  | 'sum_applicable'
  | 'normalized'
  | 'direct'
  | 'threshold'
  | 'completion'
  | 'manual';

export interface GradeMappingRule {
  letter: string;
  grade_point: number;
  min_percentage?: number | null;
  max_percentage?: number | null;
  counts_in_gpa: boolean;
  is_passing: boolean;
  is_pass_fail: boolean;
}

export interface GradingScaleConfig {
  scale_type: ScaleType;
  max_scale: number;
  grade_mappings: GradeMappingRule[];
  missing_grade_policy: MissingGradePolicy;
}

export interface PrecisionConfig {
  decimal_places: number;
  rounding_mode: RoundingMode;
}

export interface PassingRequirementsConfig {
  min_overall_percentage?: number | null;
  min_internal_percentage?: number | null;
  min_external_percentage?: number | null;
  require_separate_pass: boolean;
}

export interface AssessmentRatioConfig {
  internal_weight: number;
  external_weight: number;
}

export interface CourseCategoryRule {
  key: string;
  label: string;
  counts_in_gpa: boolean;
  is_credit_bearing: boolean;
  internal_weight: number;
  external_weight: number;
  default_assessment_strategy: AssessmentAggregationStrategy;
  best_n_count?: number | null;
  normalize_to?: number | null;
  threshold_min_percentage?: number | null;
  passing_requirements: PassingRequirementsConfig;
}

export interface AcademicRulesConfig {
  mode: RegulationMode;
  grading_scale: GradingScaleConfig;
  gpa_strategy: GpaStrategy;
  cgpa_strategy: CgpaStrategy;
  precision: PrecisionConfig;
  failed_subject_policy: FailedSubjectPolicy;
  repeated_subject_policy: RepeatedSubjectPolicy;
  pass_fail_policy: PassFailPolicy;
  non_credit_policy: 'exclude_from_gpa';
  graduation_credits_required?: number | null;
  passing_requirements: PassingRequirementsConfig;
  assessment_ratio: AssessmentRatioConfig;
  course_categories: CourseCategoryRule[];
}

export interface AcademicRegulationVersion {
  id: number;
  profile_id: number;
  version_number: number;
  version_label?: string | null;
  is_locked: boolean;
  rules: AcademicRulesConfig;
  notes?: string | null;
  created_at: string;
  assigned_semester_ids: number[];
}

export interface AcademicRegulationProfile {
  id: number;
  name: string;
  code?: string | null;
  institution?: string | null;
  university?: string | null;
  degree?: string | null;
  programme?: string | null;
  department?: string | null;
  regulation_year?: string | null;
  mode: RegulationMode;
  description?: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  versions: AcademicRegulationVersion[];
}

export interface AcademicRegulationProfileCreatePayload {
  name: string;
  code?: string | null;
  institution?: string | null;
  university?: string | null;
  degree?: string | null;
  programme?: string | null;
  department?: string | null;
  regulation_year?: string | null;
  mode: RegulationMode;
  description?: string | null;
  version_label?: string | null;
  notes?: string | null;
  rules: AcademicRulesConfig;
}

export interface AcademicProfileImportPreview {
  valid: boolean;
  schema_version: string;
  profile: {
    name: string;
    code?: string | null;
    institution?: string | null;
    university?: string | null;
    degree?: string | null;
    programme?: string | null;
    department?: string | null;
    regulation_year?: string | null;
    mode: RegulationMode;
    description?: string | null;
  };
  version_label?: string | null;
  rules: AcademicRulesConfig;
  semester_templates: Array<{
    semester_number?: number | null;
    label: string;
    subjects: Array<{ code: string; name: string; credits: number; category: string }>;
  }>;
  existing_profile_id?: number | null;
  existing_profile_name?: string | null;
  warnings: string[];
  errors: string[];
}

export interface GpaSubjectEntryPayload {
  code: string;
  name: string;
  credits: number;
  category?: string;
  grade_letter?: string | null;
  grade_point?: number | null;
  percentage?: number | null;
  attempt_number?: number;
  is_passed?: boolean | null;
  is_absent?: boolean;
  is_completed?: boolean;
}

export interface GpaPreviewResult {
  gpa: number | null;
  cgpa: number | null;
  attempted_credits: number;
  earned_credits: number;
  gpa_credits: number;
  total_grade_points: number;
  graduation_credits_required?: number | null;
  degree_completion_percentage?: number | null;
  blocked_incomplete: boolean;
  blocked_reason?: string | null;
  grade_mappings?: Array<{
    letter: string;
    grade_point: number;
    is_passing: boolean;
    is_pass_fail?: boolean;
    counts_in_gpa?: boolean;
  }>;
  notes: string[];
}

// ===================== PHASE 3: ACADEMIC PERFORMANCE, INTERNAL MARKS & PREDICTORS =====================
export type AttemptType = 'regular' | 'supplementary' | 'arrear' | 'repeat' | 'improvement';
export type ResultStatus =
  | 'pending'
  | 'graded'
  | 'passed'
  | 'failed'
  | 'absent'
  | 'withheld'
  | 'incomplete'
  | 'exempt';
export type AssessmentStatus =
  | 'upcoming'
  | 'awaiting_results'
  | 'graded'
  | 'absent'
  | 'excused'
  | 'cancelled'
  | 'exempted'
  | 'not_applicable';

export interface SemesterAcademicRecord {
  id?: number | null;
  semester_id: number;
  official_gpa?: number | null;
  official_cgpa?: number | null;
  official_earned_credits?: number | null;
  official_attempted_credits?: number | null;
  official_internal_marks_note?: string | null;
  is_official_confirmed: boolean;
  is_historical_rounded: boolean;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface SubjectResult {
  id: number;
  semester_id: number;
  subject_id: number;
  subject_code?: string | null;
  subject_name?: string | null;
  subject_category?: string | null;
  canonical_course_key?: string | null;
  linked_previous_result_id?: number | null;
  attempt_number: number;
  attempt_type: AttemptType;
  exam_date?: string | null;
  credits: number;
  internal_marks_obtained?: number | null;
  internal_marks_max?: number | null;
  external_marks_obtained?: number | null;
  external_marks_max?: number | null;
  total_marks_obtained?: number | null;
  total_marks_max?: number | null;
  total_percentage?: number | null;
  grade_letter?: string | null;
  grade_point?: number | null;
  is_passed?: boolean | null;
  is_absent: boolean;
  is_official: boolean;
  result_status: ResultStatus;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InternalAssessment {
  id: number;
  semester_id: number;
  subject_id: number;
  subject_code?: string | null;
  subject_name?: string | null;
  exam_id?: number | null;
  assignment_id?: number | null;
  component_id?: number | null;
  title: string;
  category: string;
  assessment_date?: string | null;
  max_marks: number;
  obtained_marks?: number | null;
  weight?: number | null;
  status: AssessmentStatus;
  counts_toward_internal: boolean;
  is_official: boolean;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubjectInternalBreakdown {
  subject_id: number;
  subject_code: string;
  subject_name: string;
  subject_category: string;
  credits: number;
  strategy_used: string;
  internal_weight: number;
  external_weight: number;
  total_assessments: number;
  applicable_assessments: number;
  graded_count: number;
  missing_count: number;
  absent_count: number;
  excused_cancelled_count: number;
  raw_obtained_sum?: number | null;
  raw_max_sum?: number | null;
  calculated_internal_percentage?: number | null;
  official_internal_obtained?: number | null;
  official_internal_max?: number | null;
  scheme_id?: number | null;
  scheme_source?: 'subject' | 'category' | 'semester' | 'default' | string;
  final_max_marks?: number;
  calculated_internal_score?: number | null;
  is_manual_final?: boolean;
  is_provisional?: boolean;
  status_label: 'complete' | 'partial' | 'empty' | 'blocked';
  breakdown_notes: string[];
}

export interface AssessmentComponentItem {
  id?: number;
  name: string;
  component_type: string;
  max_marks: number;
  weight?: number | null;
  is_required: boolean;
  is_included: boolean;
  is_enabled: boolean;
  is_archived: boolean;
  sort_order: number;
}

export interface AssessmentScheme {
  id?: number | null;
  semester_id?: number | null;
  subject_category?: string | null;
  subject_id?: number | null;
  template_name?: string | null;
  calculation_method: string;
  best_n_count?: number | null;
  final_max_marks: number;
  rounding_mode: string;
  min_passing_marks?: number | null;
  manual_final_only: boolean;
  components: AssessmentComponentItem[];
}

export interface ResolvedSubjectScheme {
  source: 'subject' | 'category' | 'semester' | 'default';
  scheme: AssessmentScheme;
}

export interface AssessmentSchemeBundle {
  semester_id?: number | null;
  schemes: AssessmentScheme[];
  templates: AssessmentScheme[];
  resolved_by_subject: Record<number, ResolvedSubjectScheme>;
}

export interface AssessmentImpactItem {
  component_id: number;
  component_name: string;
  reason: string;
  affected_records_count: number;
  affected_subject_names: string[];
}

export interface SemesterPerformanceSummary {
  semester_id: number;
  semester_name: string;
  mode: RegulationMode;
  regulation_profile_name?: string | null;
  regulation_version_label?: string | null;
  official_gpa?: number | null;
  official_cgpa?: number | null;
  official_earned_credits?: number | null;
  is_official_confirmed: boolean;
  calculated_gpa?: number | null;
  calculated_cgpa?: number | null;
  attempted_credits: number;
  earned_credits: number;
  gpa_credits: number;
  total_grade_points: number;
  cumulative_source_label:
    | 'official_confirmed'
    | 'exact_calculated'
    | 'approximate_historical'
    | 'mixed_incompatible'
    | 'insufficient_data';
  cumulative_is_approximate: boolean;
  cumulative_blocked_reason?: string | null;
  cumulative_gpa_credits: number;
  cumulative_earned_credits: number;
  graduation_credits_required?: number | null;
  degree_completion_percentage?: number | null;
  pending_results_count: number;
  blocked_incomplete: boolean;
  blocked_reason?: string | null;
  grade_mappings?: Array<{
    letter: string;
    grade_point: number;
    is_passing: boolean;
    is_pass_fail?: boolean;
    counts_in_gpa?: boolean;
  }>;
  notes: string[];
}

export interface InternalExternalPredictorResult {
  subject_id: number;
  subject_code: string;
  subject_name: string;
  mode: RegulationMode;
  is_simulation: boolean;
  internal_weight: number;
  external_weight: number;
  current_internal_percentage?: number | null;
  predicted_internal_percentage?: number | null;
  max_achievable_internal_percentage?: number | null;
  max_achievable_overall_percentage?: number | null;
  resolved_target_percentage?: number | null;
  required_remaining_internal_percentage?: number | null;
  required_external_percentage?: number | null;
  projected_overall_percentage?: number | null;
  projected_grade_letter?: string | null;
  meets_internal_pass?: boolean | null;
  meets_external_pass?: boolean | null;
  meets_overall_pass?: boolean | null;
  target_feasible?: boolean | null;
  feasibility_status:
    | 'feasible'
    | 'mathematically_impossible'
    | 'insufficient_configuration'
    | 'no_target_specified';
  explanation: string;
  warnings: string[];
}

export interface GpaTargetSimulatorResult {
  semester_id: number;
  is_simulation: boolean;
  hypothetical_semester_gpa?: number | null;
  hypothetical_cumulative_cgpa?: number | null;
  hypothetical_semester_credits: number;
  required_future_gpa?: number | null;
  target_cgpa?: number | null;
  future_credits?: number | null;
  target_achievable?: boolean | null;
  feasibility_status:
    | 'achievable'
    | 'mathematically_impossible'
    | 'insufficient_configuration'
    | 'no_target_specified';
  explanation: string;
  warnings: string[];
}

// ===================== PHASE 5: RISK DASHBOARD, ANALYTICS & BACKUP RELIABILITY =====================
export type RiskSeverity = 'high' | 'medium' | 'info';
export type RiskCategory = 'attendance' | 'internal_marks' | 'target' | 'arrears' | 'assignment' | 'exam';

export interface AcademicRiskAlert {
  uid: string;
  severity: RiskSeverity;
  category: RiskCategory;
  semester_id: number;
  semester_name: string;
  subject_id?: number | null;
  subject_code?: string | null;
  subject_name?: string | null;
  title: string;
  reason: string;
  supporting_metric?: string | null;
  suggested_action: string;
  deep_link_tab: string;
}

export interface AcademicRiskOverview {
  semester_id?: number | null;
  semester_name?: string | null;
  overall_health: 'healthy' | 'attention_needed' | 'at_risk' | 'insufficient_data';
  high_risk_count: number;
  medium_risk_count: number;
  info_count: number;
  alerts: AcademicRiskAlert[];
  insufficient_data_notes: string[];
}

export interface SemesterAnalyticsRow {
  semester_id: number;
  semester_name: string;
  semester_number?: number | null;
  academic_year?: string | null;
  status: string;
  is_current: boolean;
  is_historical_only: boolean;
  mode: string;
  official_gpa?: number | null;
  calculated_gpa?: number | null;
  display_gpa?: number | null;
  gpa_source_label: 'official' | 'calculated' | 'incomplete';
  cumulative_cgpa?: number | null;
  cgpa_source_label: string;
  cgpa_is_approximate: boolean;
  cgpa_blocked_reason?: string | null;
  earned_credits: number;
  attempted_credits: number;
  gpa_credits: number;
  attendance_percentage?: number | null;
  attendance_threshold?: number | null;
  internal_average_percentage?: number | null;
  subjects_count?: number;
  internal_subjects_with_marks?: number;
  graded_subjects_count?: number;
  total_assignments: number;
  completed_assignments: number;
  overdue_assignments: number;
  assignment_completion_percentage?: number | null;
  failed_attempts_count: number;
  repeated_attempts_count: number;
  unresolved_arrears_count: number;
}

export interface SubjectAnalyticsRow {
  semester_id: number;
  semester_name: string;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  credits: number;
  category: string;
  attendance_percentage?: number | null;
  attendance_is_warning: boolean;
  attendance_threshold?: number | null;
  internal_percentage?: number | null;
  internal_status_label: string;
  official_internal_percentage?: number | null;
  grade_letter?: string | null;
  grade_point?: number | null;
  is_passed?: boolean | null;
  result_source_label: 'official' | 'calculated' | 'pending';
  attempts_count: number;
  has_arrear_history: boolean;
}

export interface DegreeAnalyticsSummary {
  semesters_count: number;
  completed_semesters_count: number;
  total_earned_credits: number;
  total_attempted_credits: number;
  graduation_credits_required?: number | null;
  degree_completion_percentage?: number | null;
  latest_cgpa?: number | null;
  cgpa_source_label: string;
  cgpa_is_approximate: boolean;
  cgpa_blocked_reason?: string | null;
  overall_attendance_percentage?: number | null;
  overall_assignment_completion_percentage?: number | null;
  total_failed_attempts: number;
  total_repeated_attempts: number;
  unresolved_arrears_count: number;
}

export interface HistoricalAnalyticsOverview {
  filtered_semester_id?: number | null;
  filtered_subject_id?: number | null;
  degree_summary: DegreeAnalyticsSummary;
  semester_trends: SemesterAnalyticsRow[];
  subject_analytics: SubjectAnalyticsRow[];
  notes: string[];
}

export interface BackupHistoryEntry {
  id: number;
  backup_type: string;
  format_type: string;
  file_path: string;
  file_size_bytes: number;
  checksum: string;
  schema_version: number;
  is_protected: boolean;
  status: string;
  notes?: string | null;
  created_at: string;
}

export interface BackupConfig {
  auto_backup_enabled: boolean;
  auto_backup_interval_hours: number;
  backup_retention_count: number;
  custom_backup_dir: string;
  effective_backup_dir: string;
  local_drive_notice: string;
}

export interface SemesterImportPreview {
  valid: boolean;
  export_kind?: string | null;
  schema_version?: string | null;
  semester_name?: string | null;
  academic_year?: string | null;
  counts: Record<string, number>;
  conflicting_semester_names: string[];
  has_cross_semester_repeat_links: boolean;
  warnings: string[];
  errors: string[];
}
