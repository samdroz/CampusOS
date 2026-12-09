import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { AlertCircle, RefreshCw, Lock, RotateCcw, Layers, X } from 'lucide-react';
import { ToastProvider, useToast } from './components/Toast';
import { Sidebar, SettingsSection } from './components/Sidebar';
import { Header } from './components/Header';
import { CommandPalette } from './components/CommandPalette';
import { StartupSplash } from './components/StartupSplash';
import { PageTransition } from './components/PageTransition';
import { OnboardingModal } from './components/OnboardingModal';
import { AcademicLoader } from './components/AcademicLoader';
import { getPlayfulMessagesEnabled, setPlayfulMessagesEnabled } from './utils/playfulMessages';
import { dismissMigrationNotice, isMigrationNoticeDismissed } from './utils/migrationNotice';

import { DashboardPage } from './pages/DashboardPage';

const SubjectsPage = lazy(() => import('./pages/SubjectsPage').then((m) => ({ default: m.SubjectsPage })));
const TimetablePage = lazy(() => import('./pages/TimetablePage').then((m) => ({ default: m.TimetablePage })));
const AssignmentsPage = lazy(() => import('./pages/AssignmentsPage').then((m) => ({ default: m.AssignmentsPage })));
const ExamsPage = lazy(() => import('./pages/ExamsPage').then((m) => ({ default: m.ExamsPage })));
const AttendancePage = lazy(() => import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const NotesPage = lazy(() => import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const SemestersPage = lazy(() => import('./pages/SemestersPage').then((m) => ({ default: m.SemestersPage })));
const AcademicRulesPage = lazy(() => import('./pages/AcademicRulesPage').then((m) => ({ default: m.AcademicRulesPage })));
const PerformancePage = lazy(() => import('./pages/PerformancePage').then((m) => ({ default: m.PerformancePage })));
const InternalMarksPage = lazy(() => import('./pages/InternalMarksPage').then((m) => ({ default: m.InternalMarksPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

import { api, setApiBaseUrl } from './api/client';
import {
  AcademicRegulationProfile,
  AcademicRiskOverview,
  InternalAssessment,
  Semester,
  SemesterAcademicRecord,
  SemesterCreatePayload,
  SemesterPerformanceSummary,
  SemesterUpdatePayload,
  DashboardOverview,
  Subject,
  SubjectInternalBreakdown,
  SubjectResult,
  ClassSession,
  Assignment,
  Exam,
  AttendanceRecord,
  OverallAttendanceSummary,
  Note,
  SettingsMap,
  StudentProfile,
} from './types';

const defaultSettings: SettingsMap = {
  student_name: '',
  student_id: '',
  major: '',
  attendance_threshold: '75.0',
  week_start: 'monday',
  theme: 'dark',
};

const isAbortError = (err: unknown): boolean =>
  Boolean(err && typeof err === 'object' && (err as any).name === 'AbortError');

const MainApp: React.FC = () => {
  const { success, error, info } = useToast();

  // Persistent Theme State
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('campusos_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const handleToggleTheme = useCallback((newTheme: 'dark' | 'light') => {
    setTheme(newTheme);
    try {
      localStorage.setItem('campusos_theme', newTheme);
      document.documentElement.classList.remove('dark', 'light');
      document.documentElement.classList.add(newTheme);
    } catch (e) {
      console.error(e);
    }
    api.settings.update({ theme: newTheme }).catch(() => {});
  }, []);

  useEffect(() => {
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(theme);
  }, [theme]);

  const [currentPage, setCurrentPage] = useState<string>('dashboard');
  const [previousPage, setPreviousPage] = useState<string>('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const [playfulMessagesEnabled, setPlayfulMessagesEnabledState] = useState<boolean>(() =>
    getPlayfulMessagesEnabled()
  );

  const handleTogglePlayfulMessages = useCallback((enabled: boolean) => {
    setPlayfulMessagesEnabledState(enabled);
    setPlayfulMessagesEnabled(enabled);
    api.settings.update({ playful_messages: enabled ? 'true' : 'false' }).catch(() => {});
  }, []);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  // Semester & Regulation State: active semester vs currently viewed semester
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [regulationProfiles, setRegulationProfiles] = useState<AcademicRegulationProfile[]>([]);
  const [viewedSemesterId, setViewedSemesterId] = useState<number | null>(null);
  const viewedSemesterIdRef = useRef<number | null>(null);
  useEffect(() => {
    viewedSemesterIdRef.current = viewedSemesterId;
  }, [viewedSemesterId]);

  const activeSemester = semesters.find((s) => s.is_current) ?? null;
  const viewedSemester =
    semesters.find((s) => s.id === viewedSemesterId) ?? activeSemester ?? semesters[0] ?? null;
  const isViewedReadOnly = viewedSemester?.status === 'archived';

  // Core Data States
  const [dashboardData, setDashboardData] = useState<DashboardOverview | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [attendanceSummary, setAttendanceSummary] = useState<OverallAttendanceSummary | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [performanceSummary, setPerformanceSummary] = useState<SemesterPerformanceSummary | null>(null);
  const [academicRecord, setAcademicRecord] = useState<SemesterAcademicRecord | null>(null);
  const [subjectResults, setSubjectResults] = useState<SubjectResult[]>([]);
  const [internalAssessments, setInternalAssessments] = useState<InternalAssessment[]>([]);
  const [internalBreakdowns, setInternalBreakdowns] = useState<SubjectInternalBreakdown[]>([]);
  const [riskOverview, setRiskOverview] = useState<AcademicRiskOverview | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [settings, setSettings] = useState<SettingsMap>(defaultSettings);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [showMigrationBanner, setShowMigrationBanner] = useState<boolean>(false);

  // Stale-request protection for semester switching
  const fetchGenRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [showFirstLaunchSplash, setShowFirstLaunchSplash] = useState<boolean>(() => {
    try {
      const alreadyStarted = sessionStorage.getItem('campusos_session_started');
      const shouldShow = !alreadyStarted;
      api.debug.log('APP_SPLASH_INIT_STATE', 'Checking sessionStorage for session startup', {
        alreadyStarted,
        shouldShowSplash: shouldShow,
      });
      return shouldShow;
    } catch {
      return false;
    }
  });

  const handleSplashFinished = useCallback(() => {
    try {
      sessionStorage.setItem('campusos_session_started', 'true');
    } catch {}
    api.debug.log('SPLASH_SCREEN_FINISHED', 'handleSplashFinished called, setting showFirstLaunchSplash=false');
    setShowFirstLaunchSplash(false);
  }, []);

  const readinessPromiseRef = useRef<Promise<boolean> | null>(null);

  const defaultTotalDeadlineMs = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test' ? 100 : 10000;
  const defaultDelayMs = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test' ? 20 : 400;

  const waitForBackendReadiness = useCallback(
    async (totalDeadlineMs = defaultTotalDeadlineMs, delayMs = defaultDelayMs): Promise<boolean> => {
      if (readinessPromiseRef.current) {
        return readinessPromiseRef.current;
      }

      const checkPromise = (async () => {
        if (typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__ && !(window as any).__CAMPUSOS_BACKEND_URL__) {
          try {
            const { invoke } = await import('@tauri-apps/api/core');
            const url = await invoke<string>('get_backend_url');
            if (url) {
              api.debug.log('TAURI_BACKEND_DISCOVERED', 'Discovered backend URL via Tauri IPC', { url });
              setApiBaseUrl(url);
            }
          } catch (err: any) {
            api.debug.log('TAURI_BACKEND_DISCOVERY_ERR', err?.message || String(err));
          }
        }

        const startTime = Date.now();
        const deadline = startTime + totalDeadlineMs;

        while (Date.now() < deadline) {
          const remainingTime = deadline - Date.now();
          if (remainingTime <= 0) break;

          const requestTimeout = Math.min(1500, remainingTime);
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), requestTimeout);

          try {
            const health = await api.health({ signal: controller.signal });
            if (health && health.status === 'healthy') {
              return true;
            }
          } catch {
            // Retry until overall deadline elapses
          } finally {
            clearTimeout(timeoutId);
          }

          const timeAfterRequest = deadline - Date.now();
          if (timeAfterRequest <= 0) break;

          const sleepTime = Math.min(delayMs, timeAfterRequest);
          await new Promise((res) => setTimeout(res, sleepTime));
        }

        return false;
      })();

      readinessPromiseRef.current = checkPromise;
      try {
        return await checkPromise;
      } finally {
        readinessPromiseRef.current = null;
      }
    },
    [defaultDelayMs, defaultTotalDeadlineMs]
  );

  // Fetch semester-scoped data with strict stale-response cancellation
  const loadSemesterScopedData = useCallback(async (targetSemesterId: number | null) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const gen = ++fetchGenRef.current;
    const reqInit: RequestInit = { signal: controller.signal };

    setDataError(null);
    const failedEndpoints: string[] = [];

    const capture = async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch (err: any) {
        if (isAbortError(err)) throw err;
        failedEndpoints.push(label);
        return null;
      }
    };

    try {
      const [
        dash,
        subjList,
        sessList,
        assignList,
        examList,
        attList,
        attSumm,
        noteList,
        perfSumm,
        acadRec,
        resList,
        assessList,
        bkList,
        riskResp,
      ] = await Promise.all([
        capture('dashboard', () => api.dashboard.get(targetSemesterId, reqInit)),
        capture('subjects', () => api.subjects.list(targetSemesterId, reqInit)),
        capture('sessions', () => api.sessions.list({ semester_id: targetSemesterId }, reqInit)),
        capture('assignments', () => api.assignments.list({ semester_id: targetSemesterId }, reqInit)),
        capture('exams', () => api.exams.list({ semester_id: targetSemesterId }, reqInit)),
        capture('attendance', () => api.attendance.list({ semester_id: targetSemesterId }, reqInit)),
        capture('attendance summary', () => api.attendance.summary(targetSemesterId, reqInit)),
        capture('notes', () => api.notes.list({ semester_id: targetSemesterId }, reqInit)),
        targetSemesterId !== null
          ? api.performance.getSummary(targetSemesterId, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return null;
            })
          : Promise.resolve(null),
        targetSemesterId !== null
          ? api.performance.getAcademicRecord(targetSemesterId, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return null;
            })
          : Promise.resolve(null),
        targetSemesterId !== null
          ? api.performance.listResults({ semester_id: targetSemesterId }, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return [];
            })
          : Promise.resolve([] as SubjectResult[]),
        targetSemesterId !== null
          ? api.performance.listAssessments({ semester_id: targetSemesterId }, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return [];
            })
          : Promise.resolve([] as InternalAssessment[]),
        targetSemesterId !== null
          ? api.performance.getInternalBreakdowns(targetSemesterId, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return [];
            })
          : Promise.resolve([] as SubjectInternalBreakdown[]),
        targetSemesterId !== null
          ? api.risks.overview(targetSemesterId, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return null;
            })
          : Promise.resolve(null),
      ]);

      if (gen !== fetchGenRef.current || controller.signal.aborted) {
        return;
      }

      if (failedEndpoints.length > 0) {
        setDataError(`Failed to load ${failedEndpoints.join(', ')} for the selected semester.`);
      }

      if (dash !== null) setDashboardData(dash);
      if (subjList !== null) setSubjects(subjList);
      if (sessList !== null) setSessions(sessList);
      if (assignList !== null) setAssignments(assignList);
      if (examList !== null) setExams(examList);
      if (attList !== null) setAttendanceRecords(attList);
      if (attSumm !== null) setAttendanceSummary(attSumm);
      if (noteList !== null) setNotes(noteList);
      setPerformanceSummary(perfSumm);
      setAcademicRecord(acadRec);
      setSubjectResults(resList || []);
      setInternalAssessments(assessList || []);
      setInternalBreakdowns(bkList || []);
      setRiskOverview(riskResp);
    } catch (err: any) {
      if (isAbortError(err)) return;
      if (gen === fetchGenRef.current) {
        setDataError(err?.message || 'Failed to load semester records.');
      }
    }
  }, []);

  // Fetch global metadata + semesters + scoped semester data
  const refreshAllData = useCallback(
    async (explicitSemesterId?: number | null) => {
      setLoadError(null);
      setDataError(null);

      const isReady = await waitForBackendReadiness();
      if (!isReady) {
        api.debug.log('BACKEND_NOT_READY', 'Backend health check handshake failed after retries');
        setLoadError('Failed to connect to CampusOS backend services. Please verify that the application backend is running.');
        setShowOnboarding(false);
        setLoading(false);
        return;
      }

      let profileFetchFailed = false;
      let settingsFetchFailed = false;
      let semestersFetchFailed = false;

      try {
        const [semList, settMap, prof, regList] = await Promise.all([
          api.semesters.list().catch(() => {
            semestersFetchFailed = true;
            return [] as Semester[];
          }),
          api.settings.get().catch(() => {
            settingsFetchFailed = true;
            return defaultSettings;
          }),
          api.profile.get().catch((e) => {
            api.debug.log('API_PROFILE_ERROR', e?.message || 'Profile fetch failed');
            profileFetchFailed = true;
            return null;
          }),
          api.regulations.list().catch(() => [] as AcademicRegulationProfile[]),
        ]);

        if (!semestersFetchFailed) {
          setSemesters(semList);
        }
        setRegulationProfiles(regList);

        if (!settingsFetchFailed && settMap) {
          setSettings(settMap);
          setShowMigrationBanner(
            !isMigrationNoticeDismissed('1.1.0') && settMap.v110_migration_notice_pending === 'true'
          );
          const savedLocal = localStorage.getItem('campusos_theme');
          if (!savedLocal && (settMap.theme === 'light' || settMap.theme === 'dark')) {
            handleToggleTheme(settMap.theme as 'dark' | 'light');
          }
          if (settMap.playful_messages === 'true' || settMap.playful_messages === 'false') {
            const enabled = settMap.playful_messages !== 'false';
            setPlayfulMessagesEnabledState(enabled);
            setPlayfulMessagesEnabled(enabled);
          }
        }

        if (!profileFetchFailed && prof) {
          setProfile(prof);
          const needsOnboarding = !prof.onboarding_completed;
          setShowOnboarding(needsOnboarding);
        } else {
          setShowOnboarding(false);
          if (profileFetchFailed) {
            setLoadError('Could not load student profile from backend.');
          }
        }

        // Resolve which semester to load
        const currentViewed = explicitSemesterId !== undefined ? explicitSemesterId : viewedSemesterIdRef.current;
        const hasCurrentViewed =
          currentViewed !== null && semList.some((s) => s.id === currentViewed);
        const activeFromList = semList.find((s) => s.is_current);
        const targetId = hasCurrentViewed
          ? currentViewed
          : activeFromList?.id ?? semList[0]?.id ?? null;

        if (targetId !== viewedSemesterIdRef.current) {
          setViewedSemesterId(targetId);
        }

        if (semestersFetchFailed) {
          setDataError('Could not load semesters from backend.');
        }

        await loadSemesterScopedData(targetId);
      } catch (err: any) {
        console.error('Data refresh error:', err);
        setLoadError(err.message || 'Failed to connect to CampusOS services');
      } finally {
        setLoading(false);
      }
    },
    [handleToggleTheme, loadSemesterScopedData, waitForBackendReadiness]
  );

  useEffect(() => {
    refreshAllData();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [refreshAllData]);

  // Switch viewed semester without mutating activeSemester
  const handleSelectViewedSemester = useCallback(
    async (semesterId: number) => {
      setViewedSemesterId(semesterId);
      await loadSemesterScopedData(semesterId);
    },
    [loadSemesterScopedData]
  );

  const handleDismissMigrationBanner = async () => {
    dismissMigrationNotice('1.1.0');
    setShowMigrationBanner(false);
    try {
      await api.settings.update({ v110_migration_notice_pending: 'false' });
    } catch {}
  };

  // Semester lifecycle handlers
  const handleCreateSemester = async (payload: SemesterCreatePayload) => {
    const created = await api.semesters.create(payload);
    success('Semester Created', `"${created.name}" is ready.`);
    await refreshAllData(created.id);
  };

  const handleUpdateSemester = async (id: number, payload: SemesterUpdatePayload) => {
    const updated = await api.semesters.update(id, payload);
    success('Semester Updated', `"${updated.name}" saved.`);
    await refreshAllData(id);
  };

  const handleActivateSemester = async (id: number) => {
    const activated = await api.semesters.activate(id);
    success('Active Semester Changed', `"${activated.name}" is now your active semester.`);
    await refreshAllData(id);
  };

  const handleArchiveSemester = async (id: number) => {
    const archived = await api.semesters.archive(id);
    info('Semester Archived', `"${archived.name}" is now read-only.`);
    await refreshAllData(id);
  };

  const handleReopenSemester = async (id: number) => {
    const reopened = await api.semesters.reopen(id);
    success('Semester Reopened', `"${reopened.name}" can now be modified.`);
    await refreshAllData(id);
  };

  const handleDeleteSemester = async (id: number) => {
    const res = await api.semesters.delete(id, true);
    success(
      'Semester Deleted',
      res.backup_path
        ? 'Semester removed. A safety backup was saved beforehand.'
        : 'Semester removed.'
    );
    const remaining = semesters.filter((s) => s.id !== id);
    const nextId = remaining.find((s) => s.is_current)?.id ?? remaining[0]?.id ?? null;
    await refreshAllData(nextId);
  };

  const guardWritable = (): boolean => {
    if (isViewedReadOnly) {
      error('Archived Semester', 'Reopen this semester before modifying historical records.');
      return false;
    }
    return true;
  };

  // Quick action from Header or Dashboard
  const handleQuickAction = (actionType: 'assignment' | 'note' | 'attendance' | 'subject' | 'session' | 'exam') => {
    if (actionType === 'assignment') setCurrentPage('assignments');
    else if (actionType === 'note') setCurrentPage('notes');
    else if (actionType === 'session') setCurrentPage('timetable');
    else if (actionType === 'exam') setCurrentPage('exams');
    else if (actionType === 'attendance') setCurrentPage('attendance');
    else if (actionType === 'subject') setCurrentPage('subjects');
  };

  // Reset Demo Data
  const handleResetDemoData = async () => {
    try {
      await api.backup.seed();
      success('Demo Data Restored', 'Realistic coursework, schedule, and attendance loaded.');
      await refreshAllData(null);
    } catch (err: any) {
      error('Failed to seed demo data', err.message);
    }
  };

  // Mutations: Subjects
  const handleCreateSubject = async (data: Partial<Subject>) => {
    if (!guardWritable()) return;
    await api.subjects.create({ ...data, semester_id: viewedSemester?.id });
    success('Subject created', `Course ${data.code} added successfully`);
    await refreshAllData(viewedSemester?.id ?? null);
  };

  const handleUpdateSubject = async (id: number, data: Partial<Subject>) => {
    if (!guardWritable()) return;
    await api.subjects.update(id, data);
    success('Subject updated', 'Course details saved');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleDeleteSubject = async (id: number) => {
    if (!guardWritable()) return;
    await api.subjects.delete(id);
    success('Subject deleted', 'Course and associated records removed');
    await refreshAllData(viewedSemester?.id ?? null);
  };

  // Mutations: Sessions
  const handleCreateSession = async (data: Partial<ClassSession>) => {
    if (!guardWritable()) return;
    await api.sessions.create(data);
    success('Session scheduled', 'Timetable slot created');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleUpdateSession = async (id: number, data: Partial<ClassSession>) => {
    if (!guardWritable()) return;
    await api.sessions.update(id, data);
    success('Session updated', 'Timetable slot modified');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleDeleteSession = async (id: number) => {
    if (!guardWritable()) return;
    await api.sessions.delete(id);
    success('Session deleted', 'Timetable slot removed');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  // Mutations: Assignments
  const handleCreateAssignment = async (data: Partial<Assignment>) => {
    if (!guardWritable()) return;
    await api.assignments.create(data);
    success('Assignment created', `"${data.title}" added to task list`);
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleUpdateAssignment = async (id: number, data: Partial<Assignment>) => {
    if (!guardWritable()) return;
    await api.assignments.update(id, data);
    success('Assignment updated', 'Changes saved');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleDeleteAssignment = async (id: number) => {
    if (!guardWritable()) return;
    await api.assignments.delete(id);
    success('Assignment removed', 'Task deleted');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleToggleAssignmentComplete = async (assignment: Assignment) => {
    if (!guardWritable()) return;
    const nextStatus = assignment.status === 'completed' ? 'todo' : 'completed';
    await api.assignments.update(assignment.id, { status: nextStatus });
    if (nextStatus === 'completed') {
      success('Task Completed', `"${assignment.title}" marked as done.`);
    } else {
      info('Task Reopened', `"${assignment.title}" moved to To Do.`);
    }
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  // Mutations: Exams
  const handleCreateExam = async (data: Partial<Exam>) => {
    if (!guardWritable()) return;
    await api.exams.create(data);
    success('Exam scheduled', `"${data.title}" on ${data.exam_date}`);
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleUpdateExam = async (id: number, data: Partial<Exam>) => {
    if (!guardWritable()) return;
    await api.exams.update(id, data);
    success('Exam updated', 'Schedule modified');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleDeleteExam = async (id: number) => {
    if (!guardWritable()) return;
    await api.exams.delete(id);
    success('Exam deleted', 'Schedule record removed');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  // Mutations: Attendance
  const handleRecordAttendance = async (data: Partial<AttendanceRecord>) => {
    if (!guardWritable()) return;
    await api.attendance.record(data);
    success('Attendance recorded', `Marked as ${data.status} for ${data.date}`);
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleUpdateAttendance = async (id: number, data: Partial<AttendanceRecord>) => {
    if (!guardWritable()) return;
    await api.attendance.update(id, data);
    success('Attendance updated', 'Record modified');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleDeleteAttendance = async (id: number) => {
    if (!guardWritable()) return;
    await api.attendance.delete(id);
    success('Record removed', 'Attendance entry deleted');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  // Mutations: Notes
  const handleCreateNote = async (data: Partial<Note>) => {
    if (!guardWritable()) return;
    await api.notes.create({ ...data, semester_id: viewedSemester?.id });
    success('Note created', `"${data.title}" saved`);
    await refreshAllData(viewedSemester?.id ?? null);
  };

  const handleUpdateNote = async (id: number, data: Partial<Note>) => {
    if (!guardWritable()) return;
    await api.notes.update(id, data);
    success('Note updated', 'Markdown saved');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  const handleDeleteNote = async (id: number) => {
    if (!guardWritable()) return;
    await api.notes.delete(id);
    success('Note deleted', 'Item removed');
    await loadSemesterScopedData(viewedSemester?.id ?? null);
  };

  // Mutations: Settings
  const handleUpdateSettings = async (newSettings: Partial<SettingsMap>) => {
    const updated = await api.settings.update(newSettings);
    setSettings(updated);
    await refreshAllData(viewedSemester?.id ?? null);
  };

  const overdueAssignments = assignments.filter((a) => a.is_overdue);
  const attendanceWarnings = attendanceSummary?.subjects.filter((s) => s.is_warning) || [];

  return (
    <div className="flex h-screen bg-app text-txt-primary overflow-hidden font-sans transition-colors duration-150">
      {/* Sidebar Navigation */}
      <Sidebar
        currentPage={currentPage}
        onNavigate={(p) => {
          setSettingsSection(null);
          setCurrentPage(p);
        }}
        onOpenSettingsSection={(sec) => {
          if (currentPage !== 'settings') {
            setPreviousPage(currentPage);
          }
          setSettingsSection(sec);
          setCurrentPage('settings');
        }}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        pendingAssignmentsCount={dashboardData?.pending_assignments_count || 0}
        attendanceIsWarning={dashboardData?.attendance_is_warning || false}
        semestersCount={semesters.length}
        studentName={profile?.preferred_name?.trim() || profile?.full_name?.trim() || settings.student_name || ''}
        studentId={profile?.roll_number?.trim() || profile?.register_number?.trim() || settings.student_id || ''}
        isMobileOpen={isMobileNavOpen}
        onMobileClose={() => setIsMobileNavOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-app">
        {/* Top Header */}
        <Header
          pageTitle={
            ({
              dashboard: 'Dashboard',
              calendar: 'Calendar',
              subjects: 'Subjects',
              timetable: 'Timetable',
              assignments: 'Assignments',
              exams: 'Examinations',
              'internal-marks': 'Internal Marks',
              performance: 'Performance',
              analytics: 'Analytics',
              attendance: 'Attendance',
              notes: 'Notes',
              semesters: 'Semesters',
              regulations: 'Academic Rules',
              settings: 'Settings',
            } as Record<string, string>)[currentPage] || currentPage
          }
          currentTheme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenMobileMenu={() => setIsMobileNavOpen(true)}
          onQuickAction={handleQuickAction}
          overdueAssignments={overdueAssignments}
          upcomingExams={exams}
          attendanceWarnings={attendanceWarnings}
          semesters={semesters}
          viewedSemester={viewedSemester}
          onSelectSemester={handleSelectViewedSemester}
          onManageSemesters={() => setCurrentPage('semesters')}
          isReadOnly={isViewedReadOnly}
        />

        {/* Scrollable Page Body */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden bg-app">
          {/* Backend Connection / Profile Error Banner */}
          {loadError && !showFirstLaunchSplash && (
            <div
              role="alert"
              aria-live="assertive"
              className="mx-6 mt-4 p-3.5 rounded-xl bg-semantic-danger-subtle border border-semantic-danger/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-semantic-danger animate-fadeIn"
            >
              <div className="flex items-center space-x-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <div>
                  <p className="text-xs font-medium">Backend Connection Issue</p>
                  <p className="text-xs text-txt-secondary">{loadError}</p>
                </div>
              </div>
              <button
                onClick={() => refreshAllData()}
                disabled={loading}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-semantic-danger hover:opacity-90 rounded-lg transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Retrying...' : 'Retry Connection'}</span>
              </button>
            </div>
          )}

          {/* Explicit Semester Data Fetch Error Banner (never silently masquerade as empty) */}
          {dataError && !loadError && !showFirstLaunchSplash && (
            <div
              role="alert"
              className="mx-6 mt-4 p-3 rounded-xl bg-semantic-danger-subtle border border-semantic-danger/20 flex items-center justify-between gap-3 text-xs text-semantic-danger animate-fadeIn"
            >
              <div className="flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{dataError}</span>
              </div>
              <button
                onClick={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
                className="px-2.5 py-1 rounded-lg bg-semantic-danger text-white font-medium hover:opacity-90 shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* One-Time Migrated User Introduction Banner */}
          {showMigrationBanner && !showFirstLaunchSplash && (
            <div className="mx-6 mt-4 p-3.5 rounded-xl bg-accent-subtle border border-accent/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-fadeIn">
              <div className="flex items-start space-x-2.5">
                <Layers className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-txt-primary">
                    Welcome to CampusOS v1.1.0 Multi-Semester Workspace
                  </p>
                  <p className="text-txt-secondary mt-0.5">
                    Your existing courses, timetable, attendance, assignments, exams, and notes have been safely preserved in your initial semester.
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  onClick={() => {
                    handleDismissMigrationBanner();
                    setCurrentPage('calendar');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-border-subtle text-txt-primary hover:bg-surface-hover"
                >
                  Open Calendar
                </button>
                <button
                  onClick={() => {
                    handleDismissMigrationBanner();
                    setCurrentPage('semesters');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-accent text-white font-medium hover:bg-accent-hover"
                >
                  Manage Semesters
                </button>
                <button
                  onClick={handleDismissMigrationBanner}
                  aria-label="Dismiss upgrade notice"
                  className="p-1 rounded-lg text-txt-muted hover:text-txt-primary hover:bg-surface-elevated"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Archived Semester Read-Only Banner */}
          {isViewedReadOnly && viewedSemester && currentPage !== 'semesters' && currentPage !== 'settings' && (
            <div
              role="status"
              className="mx-6 mt-4 p-3 rounded-xl bg-surface-elevated border border-border-default flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs animate-fadeIn"
            >
              <div className="flex items-center space-x-2 text-txt-secondary">
                <Lock className="w-3.5 h-3.5 text-txt-muted shrink-0" />
                <span>
                  Viewing archived semester <strong className="text-txt-primary">{viewedSemester.name}</strong> (read-only). Historical records are protected.
                </span>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                {activeSemester && activeSemester.id !== viewedSemester.id && (
                  <button
                    type="button"
                    onClick={() => handleSelectViewedSemester(activeSemester.id)}
                    className="px-2.5 py-1 rounded-lg bg-surface border border-border-subtle text-txt-primary hover:bg-surface-hover"
                  >
                    Switch to {activeSemester.name}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleReopenSemester(viewedSemester.id)}
                  className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-accent text-white hover:bg-accent-hover font-medium"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reopen Semester</span>
                </button>
              </div>
            </div>
          )}

          <PageTransition pageKey={currentPage}>
            <Suspense fallback={<AcademicLoader module="dashboard" message="Loading module..." />}>
            {currentPage === 'dashboard' && (
              <DashboardPage
                data={dashboardData}
                riskOverview={riskOverview}
                loading={loading}
                studentName={profile?.preferred_name?.trim() || profile?.full_name?.trim() || settings.student_name || dashboardData?.student_name || ''}
                isReadOnly={isViewedReadOnly}
                playfulMessagesEnabled={playfulMessagesEnabled}
                onNavigate={(p) => setCurrentPage(p)}
                onQuickAction={handleQuickAction}
                onToggleAssignmentComplete={handleToggleAssignmentComplete}
              />
            )}

            {currentPage === 'calendar' && (
              <CalendarPage
                viewedSemesterId={viewedSemester?.id ?? null}
                viewedSemester={viewedSemester}
                subjects={subjects}
                isReadOnly={isViewedReadOnly}
                onNavigate={(p) => setCurrentPage(p)}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else if (kind === 'error') error(title, msg);
                  else info(title, msg);
                }}
                onChanged={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
              />
            )}

            {currentPage === 'semesters' && (
              <SemestersPage
                semesters={semesters}
                regulationProfiles={regulationProfiles}
                viewedSemesterId={viewedSemester?.id ?? null}
                loading={loading}
                onSelectSemester={(id) => {
                  handleSelectViewedSemester(id);
                  setCurrentPage('dashboard');
                }}
                onCreateSemester={handleCreateSemester}
                onUpdateSemester={handleUpdateSemester}
                onActivateSemester={handleActivateSemester}
                onArchiveSemester={handleArchiveSemester}
                onReopenSemester={handleReopenSemester}
                onDeleteSemester={handleDeleteSemester}
              />
            )}

            {currentPage === 'regulations' && (
              <AcademicRulesPage
                profiles={regulationProfiles}
                loading={loading}
                onRefresh={async () => {
                  const [regList, semList] = await Promise.all([
                    api.regulations.list().catch(() => regulationProfiles),
                    api.semesters.list().catch(() => semesters),
                  ]);
                  setRegulationProfiles(regList);
                  setSemesters(semList);
                }}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else if (kind === 'error') error(title, msg);
                  else info(title, msg);
                }}
              />
            )}

            {currentPage === 'subjects' && (
              <SubjectsPage
                subjects={subjects}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onCreateSubject={handleCreateSubject}
                onUpdateSubject={handleUpdateSubject}
                onDeleteSubject={handleDeleteSubject}
                onNavigate={(p) => setCurrentPage(p)}
              />
            )}

            {currentPage === 'timetable' && (
              <TimetablePage
                sessions={sessions}
                subjects={subjects}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onCreateSession={handleCreateSession}
                onUpdateSession={handleUpdateSession}
                onDeleteSession={handleDeleteSession}
              />
            )}

            {currentPage === 'assignments' && (
              <AssignmentsPage
                assignments={assignments}
                subjects={subjects}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onCreateAssignment={handleCreateAssignment}
                onUpdateAssignment={handleUpdateAssignment}
                onDeleteAssignment={handleDeleteAssignment}
              />
            )}

            {currentPage === 'exams' && (
              <ExamsPage
                exams={exams}
                subjects={subjects}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onCreateExam={handleCreateExam}
                onUpdateExam={handleUpdateExam}
                onDeleteExam={handleDeleteExam}
              />
            )}

            {currentPage === 'internal-marks' && (
              <InternalMarksPage
                semester={viewedSemester}
                subjects={subjects}
                exams={exams}
                assignments={assignments}
                assessments={internalAssessments}
                breakdowns={internalBreakdowns}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onRefresh={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else if (kind === 'error') error(title, msg);
                  else info(title, msg);
                }}
              />
            )}

            {currentPage === 'performance' && (
              <PerformancePage
                semester={viewedSemester}
                subjects={subjects}
                summary={performanceSummary}
                record={academicRecord}
                results={subjectResults}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onRefresh={async () => {
                  await refreshAllData(viewedSemester?.id ?? null);
                }}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else if (kind === 'error') error(title, msg);
                  else info(title, msg);
                }}
              />
            )}

            {currentPage === 'attendance' && (
              <AttendancePage
                summary={attendanceSummary}
                records={attendanceRecords}
                subjects={subjects}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                viewedSemesterId={viewedSemester?.id ?? null}
                onUpdatePolicy={async (policy) => {
                  await handleUpdateSettings({ attendance_excused_policy: policy });
                  success('Attendance Policy Updated', `Excused absences now: ${policy === 'count_as_attended' ? 'Count as present' : 'Excluded'}.`);
                }}
                onRecordAttendance={handleRecordAttendance}
                onUpdateAttendance={handleUpdateAttendance}
                onDeleteAttendance={handleDeleteAttendance}
              />
            )}

            {currentPage === 'notes' && (
              <NotesPage
                notes={notes}
                subjects={subjects}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                onCreateNote={handleCreateNote}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
              />
            )}

            {currentPage === 'analytics' && (
              <AnalyticsPage
                semesters={semesters}
                subjects={subjects}
                viewedSemesterId={viewedSemester?.id ?? null}
              />
            )}

            {currentPage === 'settings' && (
              <SettingsPage
                settings={settings}
                currentTheme={theme}
                semesters={semesters}
                viewedSemesterId={viewedSemester?.id ?? null}
                activeSection={settingsSection}
                playfulMessagesEnabled={playfulMessagesEnabled}
                previousPageLabel={
                  ({
                    dashboard: 'Dashboard',
                    calendar: 'Calendar',
                    subjects: 'Subjects',
                    timetable: 'Timetable',
                    assignments: 'Assignments',
                    exams: 'Examinations',
                    'internal-marks': 'Internal Marks',
                    performance: 'Performance',
                    analytics: 'Analytics',
                    attendance: 'Attendance',
                    notes: 'Notes',
                    semesters: 'Semesters',
                    regulations: 'Academic Rules',
                  } as Record<string, string>)[previousPage] || 'Workspace'
                }
                onSelectSection={(sec) => setSettingsSection(sec)}
                onBack={() => setCurrentPage(previousPage || 'dashboard')}
                onToggleTheme={handleToggleTheme}
                onTogglePlayfulMessages={handleTogglePlayfulMessages}
                onUpdateSettings={handleUpdateSettings}
                onResetDemoData={handleResetDemoData}
                onLaunchOnboarding={() => setShowOnboarding(true)}
                onDataMutated={() => refreshAllData(viewedSemester?.id ?? null)}
              />
            )}
            </Suspense>
          </PageTransition>
        </main>
      </div>

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={(page) => setCurrentPage(page)}
        viewedSemesterId={viewedSemester?.id ?? null}
        onSelectSemester={handleSelectViewedSemester}
        semesters={semesters}
        isReadOnly={isViewedReadOnly}
        onExportBackup={async () => {
          try {
            const payload = await api.backup.export();
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const d = new Date();
            const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            a.href = url;
            a.download = `campusos-backup-${stamp}.json`;
            a.click();
            URL.revokeObjectURL(url);
            success('Backup Exported', 'Full offline JSON backup downloaded.');
          } catch (err: any) {
            error('Backup Export Failed', err?.message || 'Unable to export backup');
          }
        }}
      />

      {/* First-Launch Startup Splash */}
      {showFirstLaunchSplash && (
        <StartupSplash
          isDataReady={!loading}
          onFinished={handleSplashFinished}
          loadError={loadError}
          onRetry={() => refreshAllData()}
        />
      )}

      {/* First-Launch Multi-Step Onboarding Modal */}
      <OnboardingModal
        isOpen={showOnboarding && !showFirstLaunchSplash}
        onComplete={(name) => {
          api.debug.log('ONBOARDING_MODAL_ON_COMPLETE', 'Onboarding completed by student', { name });
          setShowOnboarding(false);
          success('Welcome to CampusOS!', `Welcome, ${name}. Your local academic workspace is ready.`);
          refreshAllData(null);
        }}
        onSkip={() => {
          api.debug.log('ONBOARDING_MODAL_ON_SKIP', 'Onboarding skipped by student');
          setShowOnboarding(false);
          info('Setup Skipped', 'You can finish configuring your profile and subjects anytime in Settings.');
          refreshAllData(null);
        }}
      />
    </div>
  );
};

export default function App() {
  return (
    <ToastProvider>
      <MainApp />
    </ToastProvider>
  );
}
