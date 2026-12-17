import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { AlertCircle, RefreshCw, Lock, RotateCcw, Layers, X } from 'lucide-react';
import { ToastProvider, useToast } from './components/Toast';
import { Sidebar, PrimarySection, SettingsSection, SidebarQuickAddKind } from './components/Sidebar';
import {
  computeAttendanceBadge,
  computeTodayAndUpNext,
  computeWorkDueCount,
  UpNextState,
} from './utils/sidebarMetrics';
import { Header, QuickAddKind } from './components/Header';
import { QuickAddDrawer } from './components/QuickAddDrawer';
import { CommandPalette } from './components/CommandPalette';
import { StartupSplash } from './components/StartupSplash';
import { PageTransition } from './components/PageTransition';
import { OnboardingModal } from './components/OnboardingModal';
import { AcademicLoader } from './components/AcademicLoader';
import { AvatarPickerModal } from './components/AvatarPickerModal';
import { Button, Drawer } from './components/ui';
import { formatGreeting } from './utils/greeting';
import { getLocalIsoDate } from './utils/date';
import { getPlayfulMessagesEnabled, setPlayfulMessagesEnabled } from './utils/playfulMessages';
import { dismissMigrationNotice, isMigrationNoticeDismissed } from './utils/migrationNotice';

import { DashboardPage } from './pages/DashboardPage';
import type { ClassesTab } from './pages/ClassesPage';
import type { WorkTab } from './pages/WorkPage';
import type { ProgressTab } from './pages/ProgressPage';
import type { SetupTab } from './pages/SetupPage';
import type { ThemeMode } from './pages/SettingsPage';

const ClassesPage = lazy(() => import('./pages/ClassesPage').then((m) => ({ default: m.ClassesPage })));
const WorkPage = lazy(() => import('./pages/WorkPage').then((m) => ({ default: m.WorkPage })));
const ProgressPage = lazy(() => import('./pages/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const SetupPage = lazy(() => import('./pages/SetupPage').then((m) => ({ default: m.SetupPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

import { api, setApiBaseUrl } from './api/client';
import {
  AcademicRegulationProfile,
  AcademicRiskOverview,
  AssessmentSchemeBundle,
  CalendarEvent,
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
  MotionPreference,
  PeriodTiming,
  SemesterSchedule,
  SemesterMilestone,
  SettingsMap,
  StudentProfile,
} from './types';

const defaultSettings: SettingsMap = {
  student_name: '',
  student_id: '',
  major: '',
  attendance_threshold: '75.0',
  week_start: 'monday',
  theme: 'light',
};

function resolveEffectiveTheme(choice: ThemeMode): 'light' | 'dark' {
  if (choice === 'system') {
    return typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return choice;
}

const isAbortError = (err: unknown): boolean =>
  Boolean(err && typeof err === 'object' && (err as any).name === 'AbortError');

const MainApp: React.FC = () => {
  const { success, error, info } = useToast();

  // Persistent Theme State (light default for fresh installs; preserves existing saved preference)
  const [themeChoice, setThemeChoice] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('campusos_theme');
      if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
      return 'light';
    } catch {
      return 'light';
    }
  });

  const theme = resolveEffectiveTheme(themeChoice);

  const handleSelectTheme = useCallback((newChoice: ThemeMode) => {
    setThemeChoice(newChoice);
    const resolved = resolveEffectiveTheme(newChoice);
    try {
      localStorage.setItem('campusos_theme', newChoice);
      document.documentElement.setAttribute('data-theme', resolved);
      document.documentElement.classList.remove('dark', 'light');
      document.documentElement.classList.add(resolved);
    } catch (e) {
      console.error(e);
    }
    api.settings.update({ theme: newChoice }).catch(() => {});
  }, []);

  const [avatarPickerOpen, setAvatarPickerOpen] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(theme);
  }, [theme]);

  const [motionPreference, setMotionPreference] = useState<MotionPreference>(() => {
    try {
      const saved = localStorage.getItem('campusos_motion');
      if (saved === 'full' || saved === 'reduced' || saved === 'system') return saved;
      return 'system';
    } catch {
      return 'system';
    }
  });

  const handleChangeMotion = useCallback((pref: MotionPreference) => {
    setMotionPreference(pref);
    try {
      localStorage.setItem('campusos_motion', pref);
      document.documentElement.setAttribute('data-motion', pref);
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-motion', motionPreference);
  }, [motionPreference]);

  const [currentPage, setCurrentPage] = useState<string>('today');
  const [previousPage, setPreviousPage] = useState<string>('today');
  const [classesTab, setClassesTab] = useState<ClassesTab>('timetable');
  const [workTab, setWorkTab] = useState<WorkTab>('assignments');
  const [progressTab, setProgressTab] = useState<ProgressTab>('attendance');
  const [setupTab, setSetupTab] = useState<SetupTab>('semesters');
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [initialEditExamId, setInitialEditExamId] = useState<number | null>(null);
  const [initialEditAssignId, setInitialEditAssignId] = useState<number | null>(null);
  const [quickDrawerKind, setQuickDrawerKind] = useState<QuickAddKind | null>(null);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const [playfulMessagesEnabled, setPlayfulMessagesEnabledState] = useState<boolean>(() =>
    getPlayfulMessagesEnabled()
  );

  const navigateToPage = useCallback((target: string, subTab?: string) => {
    if (target === 'today' || target === 'dashboard') {
      setCurrentPage('today');
    } else if (
      target === 'classes' ||
      target === 'timetable' ||
      target === 'subjects' ||
      target === 'classes-attendance' ||
      target === 'semesters' ||
      target === 'schedule' ||
      target === 'timings' ||
      target === 'milestones'
    ) {
      setCurrentPage('classes');
      setSelectedSubjectId(null);
      if (
        subTab === 'timetable' ||
        subTab === 'subjects' ||
        subTab === 'attendance' ||
        subTab === 'semesters'
      ) {
        setClassesTab(subTab);
      } else if (target === 'subjects') {
        setClassesTab('subjects');
      } else if (target === 'classes-attendance') {
        setClassesTab('attendance');
      } else if (target === 'semesters') {
        setClassesTab('semesters');
      } else {
        setClassesTab('timetable');
      }
    } else if (
      target === 'work' ||
      target === 'assignments' ||
      target === 'exams' ||
      target === 'notes' ||
      target === 'calendar'
    ) {
      setCurrentPage('work');
      setSelectedExamId(null);
      if (subTab === 'assignments' || subTab === 'exams' || subTab === 'notes' || subTab === 'calendar') {
        setWorkTab(subTab);
      } else if (target === 'assignments' || target === 'exams' || target === 'notes' || target === 'calendar') {
        setWorkTab(target);
      }
    } else if (
      target === 'progress' ||
      target === 'attendance' ||
      target === 'internal-marks' ||
      target === 'marks' ||
      target === 'grades' ||
      target === 'performance' ||
      target === 'analytics' ||
      target === 'trends'
    ) {
      setCurrentPage('progress');
      if (subTab === 'attendance' || subTab === 'marks' || subTab === 'grades' || subTab === 'trends') setProgressTab(subTab);
      else if (target === 'attendance') setProgressTab('attendance');
      else if (target === 'internal-marks' || target === 'marks') setProgressTab('marks');
      else if (target === 'grades' || target === 'performance') setProgressTab('grades');
      else if (target === 'analytics' || target === 'trends') setProgressTab('trends');
    } else if (target === 'setup') {
      if (subTab === 'semesters') {
        setClassesTab('semesters');
        setCurrentPage('classes');
      } else if (subTab === 'schedule') {
        setClassesTab('timetable');
        setCurrentPage('classes');
      } else {
        setSettingsSection('rules');
        setCurrentPage('settings');
      }
    } else if (target === 'regulations' || target === 'rules') {
      setSettingsSection('rules');
      setCurrentPage('settings');
    } else if (
      target === 'appearance' ||
      target === 'preferences' ||
      target === 'backup' ||
      target === 'profile' ||
      target === 'about'
    ) {
      setSettingsSection(target as SettingsSection);
      setCurrentPage('settings');
    } else if (target === 'settings') {
      if (
        subTab === 'profile' ||
        subTab === 'appearance' ||
        subTab === 'rules' ||
        subTab === 'preferences' ||
        subTab === 'backup' ||
        subTab === 'about'
      ) {
        setSettingsSection(subTab);
      }
      setCurrentPage('settings');
    } else {
      setCurrentPage('today');
    }
  }, []);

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
  const [gradesLoad, setGradesLoad] = useState<{ semesterId: number | null; ready: boolean } | null>(null);
  const [internalAssessments, setInternalAssessments] = useState<InternalAssessment[]>([]);
  const [internalBreakdowns, setInternalBreakdowns] = useState<SubjectInternalBreakdown[]>([]);
  const [assessmentBundle, setAssessmentBundle] = useState<AssessmentSchemeBundle>({
    semester_id: null,
    schemes: [],
    templates: [],
    resolved_by_subject: {},
  });
  const [riskOverview, setRiskOverview] = useState<AcademicRiskOverview | null>(null);
  const [periodTimings, setPeriodTimings] = useState<PeriodTiming[]>([]);
  const [semesterSchedule, setSemesterSchedule] = useState<SemesterSchedule>({
    semester_id: null,
    default_timings: [],
    day_overrides: {},
    non_teaching_days: [],
    effective_by_day: {},
  });
  const [milestones, setMilestones] = useState<SemesterMilestone[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('campusos_sidebar_collapsed');
      if (saved === 'true') return true;
      if (saved === 'false') return false;
      return typeof window !== 'undefined' ? window.innerWidth < 1024 : false;
    } catch {
      return false;
    }
  });
  const handleToggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('campusos_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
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
        timingsResp,
        scheduleResp,
        milestonesResp,
        assessBundleResp,
        calEventsResp,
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
              return null;
            })
          : Promise.resolve(null),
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
        api.sessions.timings(reqInit).catch((e) => {
          if (isAbortError(e)) throw e;
          return [] as PeriodTiming[];
        }),
        api.sessions.schedule(targetSemesterId, reqInit).catch((e) => {
          if (isAbortError(e)) throw e;
          return null as SemesterSchedule | null;
        }),
        targetSemesterId !== null
          ? api.semesters.milestones(targetSemesterId, reqInit).catch((e) => {
              if (isAbortError(e)) throw e;
              return [];
            })
          : Promise.resolve([] as SemesterMilestone[]),
        targetSemesterId !== null && typeof api.performance.assessmentSchemes === 'function'
          ? api.performance.assessmentSchemes(targetSemesterId, reqInit).catch((e: unknown) => {
              if (isAbortError(e)) throw e;
              return null as AssessmentSchemeBundle | null;
            })
          : Promise.resolve(null as AssessmentSchemeBundle | null),
        targetSemesterId !== null && typeof api.calendar?.listEvents === 'function'
          ? api.calendar.listEvents({ semester_id: targetSemesterId }, reqInit).catch((e: unknown) => {
              if (isAbortError(e)) throw e;
              return [] as CalendarEvent[];
            })
          : Promise.resolve([] as CalendarEvent[]),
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
      setGradesLoad({ semesterId: targetSemesterId, ready: acadRec !== null && resList !== null && subjList !== null });
      setInternalAssessments(assessList || []);
      setInternalBreakdowns(bkList || []);
      setRiskOverview(riskResp);
      if (scheduleResp) {
        setSemesterSchedule(scheduleResp);
        setPeriodTimings(scheduleResp.default_timings || timingsResp || []);
      } else {
        setPeriodTimings(timingsResp || []);
      }
      setMilestones(milestonesResp || []);
      setCalendarEvents(calEventsResp || []);
      if (assessBundleResp) {
        setAssessmentBundle(assessBundleResp);
      }
    } catch (err: any) {
      if (isAbortError(err)) return;
      if (gen === fetchGenRef.current) {
        setDataError(err?.message || 'Failed to load semester records.');
        setGradesLoad({ semesterId: targetSemesterId, ready: false });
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
          if (!savedLocal && (settMap.theme === 'light' || settMap.theme === 'dark' || settMap.theme === 'system')) {
            handleSelectTheme(settMap.theme as ThemeMode);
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
          viewedSemesterIdRef.current = targetId;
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
    [handleSelectTheme, loadSemesterScopedData, waitForBackendReadiness]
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
      viewedSemesterIdRef.current = semesterId;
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

  // Quick action from Header or Dashboard -> opens global Quick Add Drawer
  const handleQuickAction = useCallback(
    (actionType: QuickAddKind) => {
      if (isViewedReadOnly) {
        error('Archived Semester', 'Reopen this semester before adding records.');
        return;
      }
      setQuickDrawerKind(actionType);
    },
    [isViewedReadOnly, error]
  );

  // Global keyboard shortcuts: Ctrl/Cmd+K for Search, N for Quick Add
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((v) => !v);
        return;
      }
      if (!isEditable && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleSidebarCollapse();
        return;
      }
      if (!isEditable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') {
        if (!isCommandPaletteOpen && !showOnboarding && !quickDrawerKind) {
          e.preventDefault();
          handleQuickAction('assignment');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCommandPaletteOpen, showOnboarding, quickDrawerKind, handleQuickAction, handleToggleSidebarCollapse]);

  // Minute-aligned clock, midnight date change, and focus/visibility recomputation
  useEffect(() => {
    let timeoutId: number | undefined;
    let intervalId: number | undefined;

    const tick = () => setNowTick(new Date());

    const scheduleAligned = () => {
      const d = new Date();
      const msUntilNextMin = (60 - d.getSeconds()) * 1000 - d.getMilliseconds() + 50;
      timeoutId = window.setTimeout(() => {
        tick();
        intervalId = window.setInterval(tick, 60000);
      }, Math.max(100, msUntilNextMin));
    };

    scheduleAligned();

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };

    const onResize = () => {
      try {
        if (localStorage.getItem('campusos_sidebar_collapsed') === null) {
          setSidebarCollapsed(window.innerWidth < 1024);
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('resize', onResize);

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Suppress default Microsoft Edge WebView2 browser context menu on non-editable surfaces
  // while preserving Cut/Copy/Paste/Select All inside editable inputs and textareas.
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (!target) {
        e.preventDefault();
        return;
      }
      const editable = target.closest(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]'
      );
      if (!editable) {
        e.preventDefault();
      }
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);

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

  const studentDisplayName =
    profile?.preferred_name?.trim() ||
    profile?.full_name?.trim() ||
    settings.student_name ||
    dashboardData?.student_name ||
    '';

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const headerEyebrow =
    currentPage === 'today'
      ? todayFormatted
      : currentPage === 'classes'
      ? 'Classes'
      : currentPage === 'work'
      ? 'Work'
      : currentPage === 'progress'
      ? 'Progress'
      : currentPage === 'setup'
      ? 'Setup'
      : 'Account';

  const headerTitle =
    currentPage === 'today'
      ? formatGreeting(studentDisplayName)
      : currentPage === 'classes'
      ? 'Classes'
      : currentPage === 'work'
      ? 'Work'
      : currentPage === 'progress'
      ? 'Progress'
      : currentPage === 'setup'
      ? 'Setup'
      : 'Settings';

  const activeNavSection: PrimarySection | null =
    currentPage === 'today' ||
    currentPage === 'classes' ||
    currentPage === 'work' ||
    currentPage === 'progress'
      ? (currentPage as PrimarySection)
      : null;

  useEffect(() => {
    const label =
      currentPage === 'today'
        ? 'Today'
        : currentPage === 'classes'
        ? 'Classes'
        : currentPage === 'work'
        ? 'Work'
        : currentPage === 'progress'
        ? 'Progress'
        : 'Settings';
    document.title = `${label} · CampusOS`;
  }, [currentPage]);

  const { todayRemainingCount, upNext } = React.useMemo(
    () =>
      computeTodayAndUpNext({
        sessions,
        calendarEvents,
        semesterSchedule,
        now: nowTick,
      }),
    [sessions, calendarEvents, semesterSchedule, nowTick]
  );

  const workDueCount = React.useMemo(
    () => computeWorkDueCount(assignments, exams, nowTick),
    [assignments, exams, nowTick]
  );

  const attendanceBadge = React.useMemo(
    () => computeAttendanceBadge(attendanceSummary, settings.attendance_threshold),
    [attendanceSummary, settings.attendance_threshold]
  );

  return (
    <div className="flex h-screen bg-[var(--bg)] text-[var(--ink)] overflow-hidden font-sans transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-[12px] focus:bg-[var(--primary)] focus:text-[var(--primary-ink)] focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Sidebar Navigation (4 categories + Settings) */}
      <Sidebar
        currentSection={activeNavSection}
        isInSettings={currentPage === 'settings'}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
        onSelectSection={(sec) => {
          setSettingsSection(null);
          navigateToPage(sec);
        }}
        onOpenSettingsSection={(sec) => {
          if (currentPage !== 'settings') {
            setPreviousPage(currentPage);
          }
          setSettingsSection(sec);
          setCurrentPage('settings');
        }}
        onOpenAvatarPicker={() => setAvatarPickerOpen(true)}
        onQuickAdd={(kind: SidebarQuickAddKind) => handleQuickAction(kind)}
        onOpenUpNext={(state: UpNextState) => {
          if (state.state === 'upcoming' || state.state === 'ongoing') {
            navigateToPage('classes', 'timetable');
          } else {
            navigateToPage('today');
          }
        }}
        todayRemainingCount={todayRemainingCount}
        workDueCount={workDueCount}
        attendanceBadge={attendanceBadge}
        upNext={upNext}
        studentName={studentDisplayName}
        studentId={profile?.roll_number?.trim() || profile?.register_number?.trim() || settings.student_id || ''}
        avatarMode={profile?.avatar_mode ?? 'initials'}
        avatarId={profile?.avatar_id}
        avatarInitialsColor={profile?.avatar_initials_color ?? '#2F3A8F'}
        avatarImageData={profile?.avatar_image_data}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-[var(--bg)]">
        {/* Scrollable Workspace Body */}
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto overflow-x-hidden pb-16 sm:pb-10 focus:outline-none">
          {/* Shared Page Header */}
          <Header
            eyebrow={headerEyebrow}
            pageTitle={headerTitle}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onQuickAction={handleQuickAction}
            overdueAssignments={overdueAssignments}
            upcomingExams={exams}
            attendanceWarnings={attendanceWarnings}
            semesters={semesters}
            viewedSemester={viewedSemester}
            onSelectSemester={handleSelectViewedSemester}
            onManageSemesters={() => navigateToPage('classes', 'semesters')}
            isReadOnly={isViewedReadOnly}
            onNavigateTab={(sec, tab) => navigateToPage(sec, tab)}
          />

          <div className="px-5 sm:px-8 lg:px-10 py-6 w-full space-y-5">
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
                    navigateToPage('calendar');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-border-subtle text-txt-primary hover:bg-surface-hover"
                >
                  Open Calendar
                </button>
                <button
                  onClick={() => {
                    handleDismissMigrationBanner();
                    navigateToPage('semesters');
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
            <Suspense fallback={<AcademicLoader module="dashboard" message="Loading workspace..." />}>
            {currentPage === 'today' && (
              <DashboardPage
                data={dashboardData}
                riskOverview={riskOverview}
                loading={loading}
                isReadOnly={isViewedReadOnly}
                sessions={sessions}
                periodTimings={periodTimings}
                semesterSchedule={semesterSchedule}
                attendanceRecords={attendanceRecords}
                milestones={milestones}
                notes={notes}
                onNavigateTab={(sec, tab) => navigateToPage(sec, tab)}
                onQuickAction={handleQuickAction}
                onToggleAssignmentComplete={handleToggleAssignmentComplete}
                onMarkSessionAttendance={async (subjectId, st, sessionName) => {
                  const todayIso = getLocalIsoDate();
                  await handleRecordAttendance({
                    subject_id: subjectId,
                    date: todayIso,
                    status: st,
                    session_name: sessionName,
                  });
                }}
                onToggleMilestone={async (m) => {
                  await api.semesters.updateMilestone(m.id, { is_completed: !m.is_completed });
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                }}
                onAddMilestone={async (title, targetDate) => {
                  if (!viewedSemester?.id) return;
                  await api.semesters.createMilestone(viewedSemester.id, {
                    title,
                    target_date: targetDate || null,
                    sort_order: milestones.length,
                  });
                  await loadSemesterScopedData(viewedSemester.id);
                }}
              />
            )}

            {currentPage === 'classes' && (
              <ClassesPage
                activeTab={classesTab}
                onChangeTab={(t) => {
                  setSelectedSubjectId(null);
                  setClassesTab(t);
                }}
                viewedSemester={viewedSemester}
                semesters={semesters}
                subjects={subjects}
                sessions={sessions}
                periodTimings={periodTimings}
                semesterSchedule={semesterSchedule}
                assignments={assignments}
                exams={exams}
                notes={notes}
                attendanceRecords={attendanceRecords}
                attendanceSummary={attendanceSummary}
                internalBreakdowns={internalBreakdowns}
                isReadOnly={isViewedReadOnly}
                selectedSubjectId={selectedSubjectId}
                onSelectSubject={setSelectedSubjectId}
                onCreateSession={handleCreateSession}
                onUpdateSession={handleUpdateSession}
                onDeleteSession={handleDeleteSession}
                onSaveTimings={async (timings) => {
                  const saved = await api.sessions.saveTimings(timings, viewedSemester?.id ?? null);
                  setPeriodTimings(saved);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                  success('Period timings saved', 'Timetable schedule updated.');
                }}
                onSaveSchedule={async (payload) => {
                  const saved = await api.sessions.saveSchedule(payload);
                  setSemesterSchedule(saved);
                  setPeriodTimings(saved.default_timings);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                  return saved;
                }}
                onCopySemesterSchedule={async (srcId, dstId) => {
                  const saved = await api.sessions.copySemesterSchedule(srcId, dstId);
                  setSemesterSchedule(saved);
                  setPeriodTimings(saved.default_timings);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                  return saved;
                }}
                onCreateSubject={handleCreateSubject}
                onUpdateSubject={handleUpdateSubject}
                onDeleteSubject={handleDeleteSubject}
                onRefreshData={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
                onCreateAttendance={handleRecordAttendance}
                onUpdateAttendance={handleUpdateAttendance}
                onDeleteAttendance={handleDeleteAttendance}
                onOpenAttendanceAnalytics={() => navigateToPage('progress', 'attendance')}
                semestersContent={
                  <SetupPage
                    activeTab="semesters"
                    onChangeTab={setSetupTab}
                    hideTopTabs
                    semesters={semesters}
                    viewedSemester={viewedSemester}
                    subjects={subjects}
                    assessmentBundle={assessmentBundle}
                    onRefreshAssessments={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
                    regulationProfiles={regulationProfiles}
                    settings={settings}
                    periodTimings={periodTimings}
                    semesterSchedule={semesterSchedule}
                    milestones={milestones}
                    onUpdateSettings={handleUpdateSettings}
                    onSelectSemester={(id) => {
                      handleSelectViewedSemester(id);
                      navigateToPage('today');
                    }}
                    onCreateSemester={handleCreateSemester}
                    onUpdateSemester={handleUpdateSemester}
                    onActivateSemester={handleActivateSemester}
                    onArchiveSemester={handleArchiveSemester}
                    onReopenSemester={handleReopenSemester}
                    onDeleteSemester={handleDeleteSemester}
                    onRefreshRegulations={async () => {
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
                }
                onOpenSourceRecord={(item) => {
                  if (item.source === 'exam' && item.source_id) {
                    setInitialEditExamId(item.source_id);
                    navigateToPage('work', 'exams');
                  } else if (item.source === 'assignment' && item.source_id) {
                    setInitialEditAssignId(item.source_id);
                    navigateToPage('work', 'assignments');
                  }
                }}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else error(title, msg);
                }}
              />
            )}

            {currentPage === 'work' && (
              <WorkPage
                activeTab={workTab}
                onChangeTab={(t) => {
                  setSelectedExamId(null);
                  setWorkTab(t);
                }}
                viewedSemester={viewedSemester}
                subjects={subjects}
                assignments={assignments}
                exams={exams}
                notes={notes}
                isReadOnly={isViewedReadOnly}
                onRefreshData={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
                onOpenSourceRecord={(item) => {
                  if (item.source === 'exam' && item.source_id) {
                    setInitialEditExamId(item.source_id);
                    navigateToPage('work', 'exams');
                  } else if (item.source === 'assignment' && item.source_id) {
                    setInitialEditAssignId(item.source_id);
                    navigateToPage('work', 'assignments');
                  }
                }}
                selectedExamId={selectedExamId}
                onSelectExam={setSelectedExamId}
                initialEditExamId={initialEditExamId}
                onClearInitialEditExam={() => setInitialEditExamId(null)}
                initialEditAssignId={initialEditAssignId}
                onClearInitialEditAssign={() => setInitialEditAssignId(null)}
                onCreateAssignment={handleCreateAssignment}
                onUpdateAssignment={handleUpdateAssignment}
                onDeleteAssignment={handleDeleteAssignment}
                onToggleAssignmentComplete={handleToggleAssignmentComplete}
                onCreateExam={handleCreateExam}
                onUpdateExam={handleUpdateExam}
                onDeleteExam={handleDeleteExam}
                onCreateNote={handleCreateNote}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else error(title, msg);
                }}
              />
            )}

            {currentPage === 'progress' && (
              <ProgressPage
                activeTab={progressTab}
                onChangeTab={setProgressTab}
                viewedSemester={viewedSemester}
                semesters={semesters}
                subjects={subjects}
                attendanceRecords={attendanceRecords}
                attendanceSummary={attendanceSummary}
                internalBreakdowns={internalBreakdowns}
                internalAssessments={internalAssessments}
                assessmentBundle={assessmentBundle}
                performanceSummary={performanceSummary}
                academicRecord={academicRecord}
                subjectResults={subjectResults}
                gradesStatus={gradesLoad && gradesLoad.semesterId === viewedSemester?.id
                  ? gradesLoad.ready ? 'ready' : 'error'
                  : 'loading'}
                isReadOnly={isViewedReadOnly}
                onNavigateToday={() => navigateToPage('today')}
                onCreateAttendance={handleRecordAttendance}
                onUpdateAttendance={handleUpdateAttendance}
                onDeleteAttendance={handleDeleteAttendance}
                onRefreshData={async () => {
                  const semesterId = viewedSemester?.id ?? null;
                  if (viewedSemesterIdRef.current === semesterId) await loadSemesterScopedData(semesterId);
                }}
                onNotify={(kind, title, msg) => {
                  if (kind === 'success') success(title, msg);
                  else if (kind === 'error') error(title, msg);
                  else info(title, msg);
                }}
              />
            )}

            {currentPage === 'setup' && (
              <SetupPage
                activeTab={setupTab}
                onChangeTab={setSetupTab}
                semesters={semesters}
                viewedSemester={viewedSemester}
                subjects={subjects}
                assessmentBundle={assessmentBundle}
                onRefreshAssessments={() => loadSemesterScopedData(viewedSemester?.id ?? null)}
                regulationProfiles={regulationProfiles}
                settings={settings}
                periodTimings={periodTimings}
                semesterSchedule={semesterSchedule}
                milestones={milestones}
                onSaveTimings={async (timings) => {
                  const saved = await api.sessions.saveTimings(timings, viewedSemester?.id ?? null);
                  setPeriodTimings(saved);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                }}
                onSaveSchedule={async (payload) => {
                  const saved = await api.sessions.saveSchedule(payload);
                  setSemesterSchedule(saved);
                  setPeriodTimings(saved.default_timings);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                  return saved;
                }}
                onCopySemesterSchedule={async (srcId, dstId) => {
                  const saved = await api.sessions.copySemesterSchedule(srcId, dstId);
                  setSemesterSchedule(saved);
                  setPeriodTimings(saved.default_timings);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                  return saved;
                }}
                onAddMilestone={async (title, targetDate) => {
                  if (!viewedSemester?.id) return;
                  await api.semesters.createMilestone(viewedSemester.id, {
                    title,
                    target_date: targetDate || null,
                    sort_order: milestones.length,
                  });
                  await loadSemesterScopedData(viewedSemester.id);
                }}
                onToggleMilestone={async (m) => {
                  await api.semesters.updateMilestone(m.id, { is_completed: !m.is_completed });
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                }}
                onDeleteMilestone={async (id) => {
                  await api.semesters.deleteMilestone(id);
                  await loadSemesterScopedData(viewedSemester?.id ?? null);
                }}
                onUpdateSettings={handleUpdateSettings}
                onSelectSemester={(id) => {
                  handleSelectViewedSemester(id);
                  navigateToPage('today');
                }}
                onCreateSemester={handleCreateSemester}
                onUpdateSemester={handleUpdateSemester}
                onActivateSemester={handleActivateSemester}
                onArchiveSemester={handleArchiveSemester}
                onReopenSemester={handleReopenSemester}
                onDeleteSemester={handleDeleteSemester}
                onRefreshRegulations={async () => {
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

            {currentPage === 'settings' && (
              <SettingsPage
                settings={settings}
                currentTheme={themeChoice}
                profileData={profile}
                semesters={semesters}
                viewedSemesterId={viewedSemester?.id ?? null}
                activeSection={settingsSection}
                playfulMessagesEnabled={playfulMessagesEnabled}
                previousPageLabel="Today"
                onSelectSection={(sec) => setSettingsSection(sec)}
                onBack={() => navigateToPage(previousPage || 'today')}
                onToggleTheme={handleSelectTheme}
                motionPreference={motionPreference}
                onChangeMotion={handleChangeMotion}
                onTogglePlayfulMessages={handleTogglePlayfulMessages}
                onOpenAvatarPicker={() => setAvatarPickerOpen(true)}
                onUpdateSettings={handleUpdateSettings}
                onResetDemoData={handleResetDemoData}
                onLaunchOnboarding={() => setShowOnboarding(true)}
                onDataMutated={() => refreshAllData(viewedSemester?.id ?? null)}
                regulationProfiles={regulationProfiles}
                onRefreshRegulations={async () => {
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
            </Suspense>
          </PageTransition>
          </div>
        </main>
      </div>

      {/* Profile Picture Customisation Drawer */}
      <AvatarPickerModal
        isOpen={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        studentName={studentDisplayName}
        currentMode={profile?.avatar_mode ?? 'initials'}
        currentAvatarId={profile?.avatar_id}
        currentInitialsColor={profile?.avatar_initials_color ?? '#2F3A8F'}
        currentImageData={profile?.avatar_image_data}
        onSave={async (payload) => {
          const updated = await api.profile.updateAvatar(payload);
          setProfile(updated);
          success('Profile picture updated', 'Your avatar has been saved locally.');
        }}
        onResetToInitials={async () => {
          const updated = await api.profile.resetAvatar();
          setProfile(updated);
          success('Profile picture reset', 'Restored initials avatar.');
        }}
      />

      {/* Global Quick Add Drawer */}
      <QuickAddDrawer
        kind={quickDrawerKind}
        subjects={subjects}
        onClose={() => setQuickDrawerKind(null)}
        onCreateSubject={handleCreateSubject}
        onCreateAssignment={handleCreateAssignment}
        onCreateExam={handleCreateExam}
        onCreateNote={handleCreateNote}
        onCreateSession={handleCreateSession}
        onCreateAttendance={handleRecordAttendance}
        onCreateEvent={async (payload) => {
          if (!viewedSemester?.id) return;
          await api.calendar.createEvent({
            semester_id: viewedSemester.id,
            ...payload,
          });
          success('Event added', 'Your calendar event has been saved.');
          await loadSemesterScopedData(viewedSemester.id);
        }}
      />

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={(page) => navigateToPage(page)}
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
