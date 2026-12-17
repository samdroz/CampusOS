import {
  Semester,
  SemesterCreatePayload,
  SemesterRolloverPreview,
  SemesterUpdatePayload,
  Subject,
  ClassSession,
  Assignment,
  Exam,
  AttendanceRecord,
  OverallAttendanceSummary,
  AttendanceSimulationResult,
  CalendarEvent,
  UnifiedCalendarFeed,
  Note,
  AssessmentImpactItem,
  AssessmentScheme,
  AssessmentSchemeBundle,
  PeriodTiming,
  SemesterSchedule,
  ScheduleAffectedSession,
  ScheduleSessionReassignment,
  SemesterMilestone,
  SettingsMap,
  DashboardOverview,
  SearchResult,
  StudentProfile,
  OnboardingPayload,
  AcademicRegulationProfile,
  AcademicRegulationProfileCreatePayload,
  AcademicRegulationVersion,
  AcademicRulesConfig,
  AcademicProfileImportPreview,
  GpaSubjectEntryPayload,
  GpaPreviewResult,
  SemesterAcademicRecord,
  SubjectResult,
  BulkSubjectResultItem,
  InternalAssessment,
  SubjectInternalBreakdown,
  SemesterPerformanceSummary,
  InternalExternalPredictorResult,
  GpaTargetSimulatorResult,
  AcademicRiskOverview,
  HistoricalAnalyticsOverview,
  BackupHistoryEntry,
  BackupConfig,
  SemesterImportPreview,
} from '../types';

let currentBaseUrl = typeof window !== 'undefined' && window.location?.origin && !window.location.origin.startsWith('file:') && window.location.origin !== 'null'
  ? `${window.location.origin.replace(/\/$/, '')}/api`
  : '/api';

export function setApiBaseUrl(url: string) {
  currentBaseUrl = url.replace(/\/$/, '') + '/api';
  if (typeof window !== 'undefined') {
    (window as any).__CAMPUSOS_BACKEND_URL__ = url;
  }
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && (window as any).__CAMPUSOS_BACKEND_URL__) {
    const raw = (window as any).__CAMPUSOS_BACKEND_URL__;
    return raw.endsWith('/api') ? raw : `${raw.replace(/\/$/, '')}/api`;
  }
  return currentBaseUrl;
}

class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const base = getApiBaseUrl();
  const url = `${base}${endpoint}`;

  const headers = {
    'Content-Type': 'application/json',
    'X-CampusOS-Request': '1',
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return {} as T;
  }

  const contentType = response.headers.get('content-type');
  let data: any = null;
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    let errorMessage = response.statusText || 'Request failed';
    if (data && typeof data === 'object') {
      if (typeof data.detail === 'string') {
        errorMessage = data.detail;
      } else if (Array.isArray(data.detail)) {
        errorMessage = data.detail.map((d: any) => d.msg || JSON.stringify(d)).join(', ');
      }
    }
    throw new ApiError(response.status, errorMessage, data);
  }

  return data as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.append(k, String(v));
    }
  });
  const q = sp.toString();
  return q ? `?${q}` : '';
}

export const api = {
  // Health & Risk / Analytics (Phase 5)
  health: (options?: RequestInit) =>
    request<{ status: string; service: string; version?: string }>('/health', options),

  risks: {
    overview: (semesterId?: number | null, options?: RequestInit) =>
      request<AcademicRiskOverview>(
        `/dashboard/risks${buildQuery({ semester_id: semesterId })}`,
        options
      ),
  },

  analytics: {
    overview: (params?: { semester_id?: number | null; subject_id?: number | null }, options?: RequestInit) =>
      request<HistoricalAnalyticsOverview>(
        `/analytics/overview${buildQuery({
          semester_id: params?.semester_id,
          subject_id: params?.subject_id,
        })}`,
        options
      ),
  },

  // Semesters
  semesters: {
    list: (options?: RequestInit) => request<Semester[]>('/semesters', options),
    active: (options?: RequestInit) => request<Semester>('/semesters/active', options),
    get: (id: number, options?: RequestInit) => request<Semester>(`/semesters/${id}`, options),
    rolloverPreview: (id: number, options?: RequestInit) =>
      request<SemesterRolloverPreview>(`/semesters/${id}/rollover-preview`, options),
    create: (data: SemesterCreatePayload) =>
      request<Semester>('/semesters', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: SemesterUpdatePayload) =>
      request<Semester>(`/semesters/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    activate: (id: number) =>
      request<Semester>(`/semesters/${id}/activate`, {
        method: 'POST',
      }),
    archive: (id: number) =>
      request<Semester>(`/semesters/${id}/archive`, {
        method: 'POST',
      }),
    reopen: (id: number, setAsCurrent = false) =>
      request<Semester>(`/semesters/${id}/reopen${buildQuery({ set_as_current: setAsCurrent ? 'true' : undefined })}`, {
        method: 'POST',
      }),
    delete: (id: number, confirm: boolean) =>
      request<{ status: string; message: string; backup_path?: string | null }>(`/semesters/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm }),
      }),
    milestones: (semesterId: number, options?: RequestInit) =>
      request<SemesterMilestone[]>(`/semesters/${semesterId}/milestones`, options),
    createMilestone: (
      semesterId: number,
      data: { title: string; target_date?: string | null; is_completed?: boolean; sort_order?: number }
    ) =>
      request<SemesterMilestone>(`/semesters/${semesterId}/milestones`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateMilestone: (
      milestoneId: number,
      data: { title?: string; target_date?: string | null; is_completed?: boolean; sort_order?: number }
    ) =>
      request<SemesterMilestone>(`/semesters/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    deleteMilestone: (milestoneId: number) =>
      request<void>(`/semesters/milestones/${milestoneId}`, {
        method: 'DELETE',
      }),
  },

  // Academic Regulations & Profile Sharing (Phase 2)
  regulations: {
    list: (options?: RequestInit) =>
      request<AcademicRegulationProfile[]>('/regulations', options),
    get: (id: number, options?: RequestInit) =>
      request<AcademicRegulationProfile>(`/regulations/${id}`, options),
    create: (data: AcademicRegulationProfileCreatePayload) =>
      request<AcademicRegulationProfile>('/regulations', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<AcademicRegulationProfileCreatePayload> & { is_archived?: boolean }) =>
      request<AcademicRegulationProfile>(`/regulations/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/regulations/${id}`, {
        method: 'DELETE',
      }),
    createVersion: (
      profileId: number,
      data: { version_label?: string | null; notes?: string | null; rules: AcademicRulesConfig }
    ) =>
      request<AcademicRegulationVersion>(`/regulations/${profileId}/versions`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateVersion: (
      versionId: number,
      data: { version_label?: string | null; notes?: string | null; rules: AcademicRulesConfig }
    ) =>
      request<AcademicRegulationVersion>(`/regulations/versions/${versionId}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    lockVersion: (versionId: number) =>
      request<AcademicRegulationVersion>(`/regulations/versions/${versionId}/lock`, {
        method: 'POST',
      }),
    deleteVersion: (versionId: number) =>
      request<void>(`/regulations/versions/${versionId}`, {
        method: 'DELETE',
      }),
    assignToSemester: (semesterId: number, regulationVersionId: number | null) =>
      request<Semester>(`/regulations/semesters/${semesterId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ regulation_version_id: regulationVersionId }),
      }),
    previewGpa: (
      versionId: number,
      payload: {
        subjects: GpaSubjectEntryPayload[];
        prior_total_credits?: number;
        prior_total_grade_points?: number;
        manual_official_gpa?: number | null;
      }
    ) =>
      request<GpaPreviewResult>(`/regulations/versions/${versionId}/preview-gpa`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    exportPackage: (
      profileId: number,
      options?: { version_id?: number; include_semester_templates?: boolean; include_notes?: boolean }
    ) =>
      request<any>(
        `/regulations/${profileId}/export${buildQuery({
          version_id: options?.version_id,
          include_semester_templates: options?.include_semester_templates ? 'true' : undefined,
          include_notes: options?.include_notes ? 'true' : undefined,
        })}`
      ),
    previewImport: (payload: string) =>
      request<AcademicProfileImportPreview>('/regulations/import/preview', {
        method: 'POST',
        body: JSON.stringify({ payload, conflict_strategy: 'create_new' }),
      }),
    commitImport: (payload: string, conflictStrategy: 'create_new' | 'new_version' | 'reject') =>
      request<AcademicRegulationProfile>('/regulations/import', {
        method: 'POST',
        body: JSON.stringify({ payload, conflict_strategy: conflictStrategy }),
      }),
  },

  // Academic Performance, Results, Internal Marks & Predictors (Phase 3)
  performance: {
    getSummary: (semesterId: number, options?: RequestInit) =>
      request<SemesterPerformanceSummary>(`/performance/semesters/${semesterId}/summary`, options),
    getAcademicRecord: (semesterId: number, options?: RequestInit) =>
      request<SemesterAcademicRecord>(`/performance/semesters/${semesterId}/record`, options),
    upsertAcademicRecord: (semesterId: number, data: Partial<SemesterAcademicRecord>) =>
      request<SemesterAcademicRecord>(`/performance/semesters/${semesterId}/record`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    bulkSaveResults: (semesterId: number, items: BulkSubjectResultItem[]) =>
      request<SubjectResult[]>(`/performance/semesters/${semesterId}/results/bulk`, {
        method: 'POST',
        body: JSON.stringify({ items }),
      }),
    listResults: (params?: { semester_id?: number | null; subject_id?: number }, options?: RequestInit) =>
      request<SubjectResult[]>(
        `/performance/results${buildQuery({
          semester_id: params?.semester_id,
          subject_id: params?.subject_id,
        })}`,
        options
      ),
    createResult: (data: Partial<SubjectResult>) =>
      request<SubjectResult>('/performance/results', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateResult: (id: number, data: Partial<SubjectResult>) =>
      request<SubjectResult>(`/performance/results/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    deleteResult: (id: number) =>
      request<void>(`/performance/results/${id}`, {
        method: 'DELETE',
      }),
    listAssessments: (params?: { semester_id?: number | null; subject_id?: number }, options?: RequestInit) =>
      request<InternalAssessment[]>(
        `/performance/assessments${buildQuery({
          semester_id: params?.semester_id,
          subject_id: params?.subject_id,
        })}`,
        options
      ),
    createAssessment: (data: Partial<InternalAssessment>) =>
      request<InternalAssessment>('/performance/assessments', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateAssessment: (id: number, data: Partial<InternalAssessment>) =>
      request<InternalAssessment>(`/performance/assessments/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    deleteAssessment: (id: number) =>
      request<void>(`/performance/assessments/${id}`, {
        method: 'DELETE',
      }),
    getInternalBreakdowns: (semesterId: number, options?: RequestInit) =>
      request<SubjectInternalBreakdown[]>(
        `/performance/semesters/${semesterId}/internal-breakdowns`,
        options
      ),
    assessmentSchemes: (semesterId?: number | null, options?: RequestInit) => {
      const qs = semesterId != null ? `?semester_id=${semesterId}` : '';
      return request<AssessmentSchemeBundle>(`/performance/assessment-schemes${qs}`, options);
    },
    saveAssessmentScheme: (payload: {
      semester_id?: number | null;
      subject_category?: string | null;
      subject_id?: number | null;
      calculation_method: string;
      best_n_count?: number | null;
      final_max_marks: number;
      rounding_mode: string;
      min_passing_marks?: number | null;
      manual_final_only: boolean;
      components: AssessmentScheme['components'];
      archive_removed_with_marks?: boolean;
      delete_removed_marks?: boolean;
    }) =>
      request<AssessmentScheme>('/performance/assessment-schemes', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    assessmentSchemeImpactCheck: (payload: {
      semester_id?: number | null;
      subject_category?: string | null;
      subject_id?: number | null;
      calculation_method: string;
      best_n_count?: number | null;
      final_max_marks: number;
      rounding_mode: string;
      min_passing_marks?: number | null;
      manual_final_only: boolean;
      components: AssessmentScheme['components'];
    }) =>
      request<{ impacts: AssessmentImpactItem[] }>('/performance/assessment-schemes/impact-check', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    deleteAssessmentScheme: (schemeId: number) =>
      request<void>(`/performance/assessment-schemes/${schemeId}`, {
        method: 'DELETE',
      }),
    saveAssessmentTemplate: (payload: {
      template_name: string;
      calculation_method: string;
      best_n_count?: number | null;
      final_max_marks: number;
      rounding_mode: string;
      min_passing_marks?: number | null;
      manual_final_only: boolean;
      components: AssessmentScheme['components'];
    }) =>
      request<AssessmentScheme>('/performance/assessment-schemes/templates', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    copySemesterAssessmentSchemes: (sourceSemesterId: number, targetSemesterId: number) =>
      request<AssessmentSchemeBundle>('/performance/assessment-schemes/copy-semester', {
        method: 'POST',
        body: JSON.stringify({ source_semester_id: sourceSemesterId, target_semester_id: targetSemesterId }),
      }),
    predictExam: (payload: {
      subject_id: number;
      target_overall_percentage?: number | null;
      target_grade_letter?: string | null;
      hypothetical_remaining_internal_percentage?: number | null;
      hypothetical_external_percentage?: number | null;
    }) =>
      request<InternalExternalPredictorResult>('/performance/predict/exam', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    simulateGpaTarget: (payload: {
      semester_id: number;
      hypothetical_courses: Array<{
        code: string;
        name: string;
        credits: number;
        grade_letter?: string | null;
        grade_point?: number | null;
        is_passed?: boolean;
      }>;
      target_cgpa?: number | null;
      future_credits?: number | null;
    }) =>
      request<GpaTargetSimulatorResult>('/performance/predict/gpa-target', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  // Dashboard
  dashboard: {
    get: (semesterId?: number | null, options?: RequestInit) =>
      request<DashboardOverview>(`/dashboard${buildQuery({ semester_id: semesterId })}`, options),
  },

  // Subjects
  subjects: {
    list: (semesterId?: number | null, options?: RequestInit) =>
      request<Subject[]>(`/subjects${buildQuery({ semester_id: semesterId })}`, options),
    get: (id: number, semesterId?: number | null) =>
      request<Subject>(`/subjects/${id}${buildQuery({ semester_id: semesterId })}`),
    create: (data: Partial<Subject>) =>
      request<Subject>('/subjects', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<Subject>) =>
      request<Subject>(`/subjects/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/subjects/${id}`, {
        method: 'DELETE',
      }),
  },

  // Timetable Class Sessions
  sessions: {
    list: (params?: { semester_id?: number | null; day_of_week?: number; subject_id?: number }, options?: RequestInit) =>
      request<ClassSession[]>(
        `/sessions${buildQuery({
          semester_id: params?.semester_id,
          day_of_week: params?.day_of_week,
          subject_id: params?.subject_id,
        })}`,
        options
      ),
    get: (id: number) => request<ClassSession>(`/sessions/${id}`),
    create: (data: Partial<ClassSession>) =>
      request<ClassSession>('/sessions', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<ClassSession>) =>
      request<ClassSession>(`/sessions/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/sessions/${id}`, {
        method: 'DELETE',
      }),
    timings: (options?: RequestInit) => request<PeriodTiming[]>('/sessions/timings', options),
    saveTimings: (timings: PeriodTiming[], semesterId?: number | null, dayOfWeek?: number | null) =>
      request<PeriodTiming[]>('/sessions/timings', {
        method: 'PUT',
        body: JSON.stringify({ timings, semester_id: semesterId ?? undefined, day_of_week: dayOfWeek ?? undefined }),
      }),
    schedule: (semesterId?: number | null, options?: RequestInit) => {
      const qs = semesterId != null ? `?semester_id=${semesterId}` : '';
      return request<SemesterSchedule>(`/sessions/schedule${qs}`, options);
    },
    saveSchedule: (payload: {
      semester_id?: number | null;
      day_of_week?: number | null;
      timings?: PeriodTiming[];
      clear_override?: boolean;
      is_non_teaching?: boolean;
      reassignments?: ScheduleSessionReassignment[];
    }) =>
      request<SemesterSchedule>('/sessions/schedule', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    impactCheck: (payload: {
      semester_id?: number | null;
      day_of_week?: number | null;
      timings: PeriodTiming[];
      clear_override?: boolean;
      is_non_teaching?: boolean;
    }) =>
      request<{ affected_sessions: ScheduleAffectedSession[] }>('/sessions/schedule/impact-check', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    copySemesterSchedule: (sourceSemesterId: number, targetSemesterId: number) =>
      request<SemesterSchedule>('/sessions/schedule/copy-semester', {
        method: 'POST',
        body: JSON.stringify({ source_semester_id: sourceSemesterId, target_semester_id: targetSemesterId }),
      }),
  },

  // Assignments
  assignments: {
    list: (
      params?: {
        semester_id?: number | null;
        status?: string;
        subject_id?: number;
        priority?: string;
        search?: string;
        sort_by?: string;
        sort_order?: string;
      },
      options?: RequestInit
    ) =>
      request<Assignment[]>(
        `/assignments${buildQuery({
          semester_id: params?.semester_id,
          status: params?.status,
          subject_id: params?.subject_id,
          priority: params?.priority,
          search: params?.search,
          sort_by: params?.sort_by,
          sort_order: params?.sort_order,
        })}`,
        options
      ),
    get: (id: number) => request<Assignment>(`/assignments/${id}`),
    create: (data: Partial<Assignment>) =>
      request<Assignment>('/assignments', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<Assignment>) =>
      request<Assignment>(`/assignments/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/assignments/${id}`, {
        method: 'DELETE',
      }),
  },

  // Examinations
  exams: {
    list: (params?: { semester_id?: number | null; subject_id?: number; is_past?: boolean }, options?: RequestInit) =>
      request<Exam[]>(
        `/exams${buildQuery({
          semester_id: params?.semester_id,
          subject_id: params?.subject_id,
          is_past: params?.is_past,
        })}`,
        options
      ),
    get: (id: number) => request<Exam>(`/exams/${id}`),
    create: (data: Partial<Exam>) =>
      request<Exam>('/exams', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<Exam>) =>
      request<Exam>(`/exams/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/exams/${id}`, {
        method: 'DELETE',
      }),
  },

  // Attendance
  attendance: {
    list: (
      params?: { semester_id?: number | null; subject_id?: number; status?: string; date_from?: string; date_to?: string },
      options?: RequestInit
    ) =>
      request<AttendanceRecord[]>(
        `/attendance${buildQuery({
          semester_id: params?.semester_id,
          subject_id: params?.subject_id,
          status: params?.status,
          date_from: params?.date_from,
          date_to: params?.date_to,
        })}`,
        options
      ),
    summary: (semesterId?: number | null, options?: RequestInit) =>
      request<OverallAttendanceSummary>(`/attendance/summary${buildQuery({ semester_id: semesterId })}`, options),
    record: (data: Partial<AttendanceRecord>) =>
      request<AttendanceRecord>('/attendance', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<AttendanceRecord>) =>
      request<AttendanceRecord>(`/attendance/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/attendance/${id}`, {
        method: 'DELETE',
      }),
    simulate: (data: {
      subject_id?: number | null;
      semester_id?: number | null;
      additional_present?: number;
      additional_absent?: number;
      additional_excused?: number;
      threshold_override?: number | null;
      excused_policy_override?: 'exclude' | 'count_as_attended' | null;
    }) =>
      request<AttendanceSimulationResult>('/attendance/simulate', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  // Unified Academic Calendar (Phase 4)
  calendar: {
    feed: (
      params?: {
        semester_id?: number | null;
        all_semesters?: boolean;
        date_from?: string;
        date_to?: string;
        categories?: string;
        subject_id?: number | null;
      },
      options?: RequestInit
    ) =>
      request<UnifiedCalendarFeed>(
        `/calendar/feed${buildQuery({
          semester_id: params?.all_semesters ? undefined : params?.semester_id,
          all_semesters: params?.all_semesters ? 'true' : undefined,
          date_from: params?.date_from,
          date_to: params?.date_to,
          categories: params?.categories,
          subject_id: params?.subject_id,
        })}`,
        options
      ),
    listEvents: (params?: { semester_id?: number | null; event_type?: string }, options?: RequestInit) =>
      request<CalendarEvent[]>(
        `/calendar/events${buildQuery({
          semester_id: params?.semester_id,
          event_type: params?.event_type,
        })}`,
        options
      ),
    createEvent: (data: Partial<CalendarEvent>) =>
      request<CalendarEvent>('/calendar/events', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateEvent: (id: number, data: Partial<CalendarEvent>) =>
      request<CalendarEvent>(`/calendar/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    deleteEvent: (id: number) =>
      request<void>(`/calendar/events/${id}`, {
        method: 'DELETE',
      }),
  },

  // Notes
  notes: {
    list: (params?: { semester_id?: number | null; subject_id?: number; tag?: string; search?: string }, options?: RequestInit) =>
      request<Note[]>(
        `/notes${buildQuery({
          semester_id: params?.semester_id,
          subject_id: params?.subject_id,
          tag: params?.tag,
          search: params?.search,
        })}`,
        options
      ),
    get: (id: number) => request<Note>(`/notes/${id}`),
    create: (data: Partial<Note>) =>
      request<Note>('/notes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: number, data: Partial<Note>) =>
      request<Note>(`/notes/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (id: number) =>
      request<void>(`/notes/${id}`, {
        method: 'DELETE',
      }),
  },

  // Settings
  settings: {
    get: (options?: RequestInit) => request<SettingsMap>('/settings', options),
    update: (data: Partial<SettingsMap>) =>
      request<SettingsMap>('/settings', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  // Student Profile & Onboarding
  profile: {
    get: (options?: RequestInit) => request<StudentProfile>('/profile', options),
    update: (data: Partial<StudentProfile>) =>
      request<StudentProfile>('/profile', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    updateAvatar: (data: {
      avatar_mode: 'initials' | 'builtin' | 'upload';
      avatar_id?: string | null;
      avatar_initials_color?: string;
      avatar_image_data?: string | null;
    }) =>
      request<StudentProfile>('/profile/avatar', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    resetAvatar: () =>
      request<StudentProfile>('/profile/avatar', {
        method: 'DELETE',
      }),
    completeOnboarding: (payload: OnboardingPayload) =>
      request<{ status: string; message: string; profile: any }>('/profile/onboarding', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    skipOnboarding: () =>
      request<{ status: string; message: string; onboarding_completed: boolean }>('/profile/skip-onboarding', {
        method: 'POST',
      }),
    resetData: (confirm: boolean) =>
      request<{ status: string; message: string }>('/profile/reset', {
        method: 'POST',
        body: JSON.stringify({ confirm }),
      }),
  },

  // Search
  search: (q: string, options?: { semester_id?: number | null; all_semesters?: boolean }) =>
    request<SearchResult>(
      `/search${buildQuery({
        q,
        semester_id: options?.all_semesters ? undefined : options?.semester_id,
        all_semesters: options?.all_semesters ? 'true' : undefined,
      })}`
    ),

  // Backup & Demo (Phase 5 extended)
  backup: {
    export: () => request<any>('/export'),
    import: (data: any) =>
      request<{ status: string; message: string; imported_counts: any }>('/import', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    seed: (semesterId?: number | null) =>
      request<{ status: string; message: string; counts: any }>('/seed', {
        method: 'POST',
        body: JSON.stringify({ confirm: true, ...(semesterId ? { semester_id: semesterId } : {}) }),
      }),
    history: () => request<BackupHistoryEntry[]>('/backup/history'),
    config: () => request<BackupConfig>('/backup/config'),
    updateConfig: (data: Partial<{
      auto_backup_enabled: boolean;
      auto_backup_interval_hours: number;
      backup_retention_count: number;
      custom_backup_dir: string;
    }>) =>
      request<BackupConfig>('/backup/config', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    createSnapshot: (data: { format_type: 'sqlite' | 'json'; notes?: string }) =>
      request<BackupHistoryEntry>('/backup/create', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    restoreSnapshot: (historyId: number) =>
      request<{ status: string; detail: any }>(`/backup/restore-snapshot/${historyId}`, {
        method: 'POST',
      }),
    deleteHistory: (historyId: number) =>
      request<void>(`/backup/history/${historyId}`, {
        method: 'DELETE',
      }),
    exportSemester: (semesterId: number) =>
      request<any>(`/backup/semesters/${semesterId}/export`),
    previewSemesterImport: (payload: string) =>
      request<SemesterImportPreview>('/backup/semesters/import/preview', {
        method: 'POST',
        body: JSON.stringify({ payload }),
      }),
    commitSemesterImport: (data: {
      payload: string;
      confirm: boolean;
      conflict_mode?: 'create_new' | 'rename';
      custom_semester_name?: string | null;
    }) =>
      request<{ semester_id: number; semester_name: string; subjects_count: number }>(
        '/backup/semesters/import',
        {
          method: 'POST',
          body: JSON.stringify(data),
        }
      ),
  },

  // Diagnostic Onboarding Logging
  debug: {
    log: (stage: string, message: string = '', details: any = null) => {
      try {
        console.log(`[CampusOS-Debug] [${stage}] ${message}`, details || '');
      } catch {}
      return request<{ status: string }>('/debug/log', {
        method: 'POST',
        body: JSON.stringify({ stage, message, details }),
      }).catch((e) => {
        console.warn('[CampusOS-Debug] Failed to report debug log:', e);
      });
    },
  },
};

export { ApiError };
