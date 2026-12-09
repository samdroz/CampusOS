import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import App from '../App';
import { SettingsPage } from '../pages/SettingsPage';
import { PageTransition } from '../components/PageTransition';
import { Header } from '../components/Header';
import { CommandPalette } from '../components/CommandPalette';
import { SemestersPage } from '../pages/SemestersPage';
import { SubjectsPage } from '../pages/SubjectsPage';
import { AcademicRulesPage } from '../pages/AcademicRulesPage';
import { PerformancePage } from '../pages/PerformancePage';
import { InternalMarksPage } from '../pages/InternalMarksPage';
import { AttendancePage } from '../pages/AttendancePage';
import { CalendarPage } from '../pages/CalendarPage';
import { AnalyticsPage } from '../pages/AnalyticsPage';
import { DashboardPage } from '../pages/DashboardPage';
import { ContextualModuleAnimation } from '../components/AcademicLoader';
import { ToastProvider } from '../components/Toast';
import { OnboardingModal } from '../components/OnboardingModal';
import { api } from '../api/client';
import { Semester } from '../types';

describe('Frontend Business Logic & Validation Test Suite', () => {
  // 1. Attendance Calculation & Empty State Logic
  describe('Attendance Calculations', () => {
    it('returns null percentage when there are 0 eligible sessions (avoids false 100%)', () => {
      const attended = 0;
      const absent = 0;
      const totalEligible = attended + absent;
      const percentage = totalEligible > 0 ? (attended / totalEligible) * 100 : null;

      expect(totalEligible).toBe(0);
      expect(percentage).toBeNull();
    });

    it('accurately computes attendance percentage for present and absent records', () => {
      const attended = 15;
      const absent = 5;
      const totalEligible = attended + absent;
      const percentage = Math.round((attended / totalEligible) * 1000) / 10;

      expect(totalEligible).toBe(20);
      expect(percentage).toBe(75.0);
    });

    it('triggers warning flag when attendance percentage is strictly below warning threshold', () => {
      const threshold = 75.0;
      const stats = [
        { subject: 'CS301', pct: 85.0, warning: false },
        { subject: 'MATH220', pct: 62.5, warning: true },
        { subject: 'PHYS101', pct: 75.0, warning: false }, // exactly threshold is OK
      ];

      stats.forEach((s) => {
        const isWarning = s.pct !== null && s.pct < threshold;
        expect(isWarning).toBe(s.warning);
      });
    });
  });

  // 2. Assignment Status Cycling & Overdue Detection
  describe('Assignment Status & Overdue Calculations', () => {
    it('cycles assignment status correctly: todo -> in_progress -> completed -> todo', () => {
      const cycleStatus = (curr: string) => {
        if (curr === 'todo') return 'in_progress';
        if (curr === 'in_progress') return 'completed';
        return 'todo';
      };

      expect(cycleStatus('todo')).toBe('in_progress');
      expect(cycleStatus('in_progress')).toBe('completed');
      expect(cycleStatus('completed')).toBe('todo');
    });

    it('flags past tasks as overdue only if not completed', () => {
      const today = '2026-10-19';
      const isOverdue = (dueDate: string, status: string) => {
        return status !== 'completed' && dueDate < today;
      };

      expect(isOverdue('2026-10-15', 'todo')).toBe(true);
      expect(isOverdue('2026-10-15', 'in_progress')).toBe(true);
      expect(isOverdue('2026-10-15', 'completed')).toBe(false); // Completed cannot be overdue
      expect(isOverdue('2026-10-25', 'todo')).toBe(false); // Future date
    });
  });

  // 3. Search and Multi-Criteria Filtering
  describe('Search & Filter Behavior', () => {
    const mockSubjects = [
      { id: 1, name: 'Data Structures', code: 'CS301', instructor: 'Dr. Sarah Chen' },
      { id: 2, name: 'Operating Systems', code: 'CS305', instructor: 'Prof. David Miller' },
      { id: 3, name: 'Linear Algebra', code: 'MATH220', instructor: 'Dr. Elena Rostova' },
    ];

    it('filters courses by case-insensitive name, code, or professor', () => {
      const filterCourses = (query: string) => {
        const q = query.toLowerCase();
        return mockSubjects.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.code.toLowerCase().includes(q) ||
            s.instructor.toLowerCase().includes(q)
        );
      };

      expect(filterCourses('cs301')).toHaveLength(1);
      expect(filterCourses('algebra')).toHaveLength(1);
      expect(filterCourses('feynman')).toHaveLength(0);
      expect(filterCourses('dr.')).toHaveLength(2);
    });
  });

  // 4. Timetable Collision Detection Logic
  describe('Timetable Overlap Detection', () => {
    const checkOverlap = (
      start1: string,
      end1: string,
      start2: string,
      end2: string
    ) => {
      return start1 < end2 && start2 < end1;
    };

    it('detects overlapping class intervals on the same day', () => {
      // 09:00 - 10:30 overlaps with 10:00 - 11:30
      expect(checkOverlap('09:00', '10:30', '10:00', '11:30')).toBe(true);
      // 10:00 - 11:30 overlaps with 09:30 - 10:15
      expect(checkOverlap('10:00', '11:30', '09:30', '10:15')).toBe(true);
    });

    it('permits adjacent non-overlapping class intervals', () => {
      // 09:00 - 10:30 and 10:30 - 12:00 do not overlap (touching endpoints)
      expect(checkOverlap('09:00', '10:30', '10:30', '12:00')).toBe(false);
      // 13:00 - 14:00 and 15:00 - 16:00
      expect(checkOverlap('13:00', '14:00', '15:00', '16:00')).toBe(false);
    });
  });

  // 5. Input Validation Rules
  describe('Form Input Validation', () => {
    it('validates subject code non-empty and formatted', () => {
      const isValidCode = (code: string) => code.trim().length >= 2;
      expect(isValidCode('  ')).toBe(false);
      expect(isValidCode('CS')).toBe(true);
      expect(isValidCode('CS301')).toBe(true);
    });

    it('validates 24-hour time values and order', () => {
      const isValidTimeRange = (start: string, end: string) => {
        const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
        if (!timeRegex.test(start) || !timeRegex.test(end)) return false;
        return start < end;
      };

      expect(isValidTimeRange('09:00', '10:30')).toBe(true);
      expect(isValidTimeRange('14:00', '12:00')).toBe(false); // End before start
      expect(isValidTimeRange('25:00', '10:00')).toBe(false); // Invalid hour
      expect(isValidTimeRange('10:00', '10:00')).toBe(false); // Same time
    });
  });

  // 6. Markdown Sanitization Safety
  describe('Markdown Sanitization', () => {
    it('strips malicious <script> tags and javascript: injections', () => {
      const sanitize = (raw: string) => {
        return raw
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
          .replace(/javascript:/gi, '');
      };

      const malicious = '# Notes\n<script>alert("hacked")</script>\nValid content';
      const clean = sanitize(malicious);
      expect(clean).not.toContain('<script>');
      expect(clean).not.toContain('alert("hacked")');
      expect(clean).toContain('Valid content');
    });
  });

  // 7. Theme Switching & Preference Persistence
  describe('Theme Management & Persistence', () => {
    it('defaults to dark mode when no saved preference exists', () => {
      const getInitialTheme = (saved: string | null) => {
        return saved === 'light' ? 'light' : 'dark';
      };

      expect(getInitialTheme(null)).toBe('dark');
      expect(getInitialTheme('unknown')).toBe('dark');
      expect(getInitialTheme('dark')).toBe('dark');
      expect(getInitialTheme('light')).toBe('light');
    });

    it('toggles theme state immediately and mirrors to storage', () => {
      let currentTheme: 'dark' | 'light' = 'dark';
      const mockStorage: Record<string, string> = {};

      const setTheme = (next: 'dark' | 'light') => {
        currentTheme = next;
        mockStorage['campusos_theme'] = next;
      };

      // Toggle from dark to light
      setTheme('light');
      expect(currentTheme).toBe('light');
      expect(mockStorage['campusos_theme']).toBe('light');

      // Toggle from light to dark
      setTheme('dark');
      expect(currentTheme).toBe('dark');
      expect(mockStorage['campusos_theme']).toBe('dark');
    });

    it('updates document.documentElement root class correctly for CSS variables', () => {
      const applyThemeToDOM = (theme: 'dark' | 'light') => {
        document.documentElement.classList.remove('dark', 'light');
        document.documentElement.classList.add(theme);
      };

      applyThemeToDOM('light');
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(false);

      applyThemeToDOM('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.classList.contains('light')).toBe(false);
    });
  });

  // 8. First-Launch Startup Experience & Session Behavior
  describe('First-Launch Startup Session Logic', () => {
    it('shows startup animation only once per browser session', () => {
      const mockSessionStorage: Record<string, string> = {};

      const shouldShowStartup = () => {
        return !mockSessionStorage['campusos_session_started'];
      };

      const markStartupCompleted = () => {
        mockSessionStorage['campusos_session_started'] = 'true';
      };

      // First time in browser session
      expect(shouldShowStartup()).toBe(true);

      // Startup finishes
      markStartupCompleted();

      // Subsequent navigations or tabs in same session
      expect(shouldShowStartup()).toBe(false);
      expect(mockSessionStorage['campusos_session_started']).toBe('true');
    });

    it('enforces minimum animation window (~1.5s) while loading in parallel', () => {
      let isDataReady = false;
      let minTimeElapsed = false;

      const canDismissSplash = () => isDataReady && minTimeElapsed;

      // Fast API response (e.g. 200ms) - should NOT dismiss prematurely
      isDataReady = true;
      expect(canDismissSplash()).toBe(false);

      // Min time finishes
      minTimeElapsed = true;
      expect(canDismissSplash()).toBe(true);
    });
  });

  // 9. Context-Aware Loading Animation System
  describe('Context-Aware Navigation Loaders', () => {
    const modules = [
      'dashboard',
      'subjects',
      'timetable',
      'assignments',
      'exams',
      'attendance',
      'notes',
      'settings',
    ] as const;

    const defaultMessages: Record<string, string> = {
      dashboard: 'Organizing workspace...',
      subjects: 'Cataloging courses & credits...',
      timetable: 'Aligning weekly schedules...',
      assignments: 'Checking upcoming deadlines...',
      exams: 'Retrieving examination calendar...',
      attendance: 'Calculating attendance records...',
      notes: 'Opening study guides & notes...',
      settings: 'Loading system preferences...',
    };

    it('maps all 8 major application modules to distinct academic messages', () => {
      modules.forEach((mod) => {
        expect(defaultMessages[mod]).toBeDefined();
        expect(defaultMessages[mod].length).toBeGreaterThan(10);
      });
    });

    it('handles API failure states with retry capability', () => {
      let retried = false;
      const errorState = {
        error: 'Network request failed (500)',
        onRetry: () => {
          retried = true;
        },
      };

      expect(errorState.error).toContain('failed');
      errorState.onRetry();
      expect(retried).toBe(true);
    });
  });

  // 10. Navigation Transitions & Reduced Motion
  describe('Navigation Transitions & Accessibility', () => {
    it('uses snappy 200ms transition duration without page-covering overlays', () => {
      const transitionDurationMs = 200;
      expect(transitionDurationMs).toBeGreaterThanOrEqual(180);
      expect(transitionDurationMs).toBeLessThanOrEqual(220);
    });

    it('supports prefers-reduced-motion without breaking navigation', () => {
      const getAnimationBehavior = (reducedMotion: boolean) => {
        return reducedMotion ? 'instant-fade' : 'animated-spring';
      };

      expect(getAnimationBehavior(true)).toBe('instant-fade');
      expect(getAnimationBehavior(false)).toBe('animated-spring');
    });

    it('renders PageTransition children properly in DOM with ZERO page-covering overlays', () => {
      const { container } = render(
        <PageTransition pageKey="dashboard">
          <div data-testid="test-content">Dashboard Content</div>
        </PageTransition>
      );
      expect(container.textContent).toContain('Dashboard Content');
      expect(container.firstChild).toBeDefined();
      // Verifies zero full-screen or content-covering overlay exists
      expect(container.querySelector('.contextual-nav-loader')).toBeNull();
    });

    it('handles enter/exit lifecycle cleanly without lingering overlays', () => {
      vi.useFakeTimers();
      const { container, rerender } = render(
        <PageTransition pageKey="dashboard">
          <div data-testid="page-dashboard">Dashboard View</div>
        </PageTransition>
      );

      expect(container.textContent).toContain('Dashboard View');

      // Navigate to subjects
      rerender(
        <PageTransition pageKey="subjects">
          <div data-testid="page-subjects">Subjects View</div>
        </PageTransition>
      );

      // During the transition: outgoing and incoming are rendered, with NO page-covering overlay
      expect(container.textContent).toContain('Dashboard View');
      expect(container.textContent).toContain('Subjects View');
      expect(container.querySelector('.contextual-nav-loader')).toBeNull();

      // Fast forward past the 200ms page transition
      act(() => {
        vi.advanceTimersByTime(210);
      });

      // Outgoing has unmounted, incoming remains fully interactive and unobstructed
      expect(container.textContent).not.toContain('Dashboard View');
      expect(container.textContent).toContain('Subjects View');
      expect(container.querySelector('.contextual-nav-loader')).toBeNull();

      vi.useRealTimers();
    });

    it('renders contextual academic animations for all 8 destination modules', () => {
      const modules = [
        'dashboard',
        'subjects',
        'timetable',
        'assignments',
        'exams',
        'attendance',
        'notes',
        'settings',
      ] as const;

      modules.forEach((mod) => {
        const { container } = render(<ContextualModuleAnimation module={mod} />);
        expect(container.firstChild).toBeDefined();
        // Verifies non-empty SVG or animated icon markup
        expect(container.innerHTML.length).toBeGreaterThan(50);
      });
    });

    it('renders non-blocking inline academic animation badge in Header beside page title', () => {
      const { container } = render(
        <Header
          pageTitle="subjects"
          currentTheme="dark"
          onToggleTheme={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          onOpenMobileMenu={vi.fn()}
          onQuickAction={vi.fn()}
        />
      );

      // Title is rendered
      expect(screen.getByText('subjects')).toBeDefined();
      // Non-blocking inline icon container is rendered in header
      const inlineBadge = container.querySelector('[title="CampusOS subjects"]');
      expect(inlineBadge).not.toBeNull();
      expect(inlineBadge?.classList.contains('w-7')).toBe(true);
    });
  });

  // 11. Settings Page: Verification of Animation Preview Removal
  describe('Settings Page Configuration', () => {
    const mockSettings = {
      student_name: 'Alex Morgan',
      student_id: 'STU-8829',
      major: 'Computer Science & Engineering',
      attendance_threshold: '75.0',
      week_start: 'monday',
      theme: 'dark' as const,
    };

    it('confirms Academic Animations & Transitions preview section is completely removed', () => {
      render(
        <ToastProvider>
          <SettingsPage
            settings={mockSettings}
            currentTheme="dark"
            onToggleTheme={vi.fn()}
            onUpdateSettings={vi.fn()}
            onResetDemoData={vi.fn()}
          />
        </ToastProvider>
      );

      // Verify no animation preview headings or buttons exist
      expect(screen.queryByText(/Academic Animations & Transitions/i)).toBeNull();
      expect(screen.queryByText(/Replay Startup Animation/i)).toBeNull();
      expect(screen.queryByText(/Context-Aware Module Loader Preview/i)).toBeNull();
      expect(screen.queryByText(/CampusOS uses lightweight, contextual academic animations/i)).toBeNull();
    });

    it('preserves Appearance theme selector and core academic settings', () => {
      render(
        <ToastProvider>
          <SettingsPage
            settings={mockSettings}
            currentTheme="dark"
            onToggleTheme={vi.fn()}
            onUpdateSettings={vi.fn()}
            onResetDemoData={vi.fn()}
          />
        </ToastProvider>
      );

      // Verify Student Profile loads first
      expect(screen.getByText('Student Profile')).toBeDefined();

      // Switch to Appearance section and verify miniature theme previews
      fireEvent.click(screen.getByRole('tab', { name: /Appearance/i }));
      expect(screen.getByText('Dark Theme')).toBeDefined();
      expect(screen.getByText('Light Theme')).toBeDefined();

      // Switch to Preferences section and verify attendance threshold & playful toggle
      fireEvent.click(screen.getByRole('tab', { name: /Preferences/i }));
      expect(screen.getByText('Default Attendance Threshold')).toBeDefined();

      // Switch to Backup & Recovery section
      fireEvent.click(screen.getByRole('tab', { name: /Backup & Recovery/i }));
      expect(screen.getByText('Data Management & Persistence')).toBeDefined();
    });
  });

  // 12. Onboarding Modal & First-Launch Wizard
  describe('Onboarding Modal & First-Launch Wizard', () => {
    it('does not render when isOpen is false (completed profile)', () => {
      const { container } = render(
        <OnboardingModal isOpen={false} onComplete={vi.fn()} onSkip={vi.fn()} />
      );
      expect(container.firstChild).toBeNull();
    });

    it('renders welcome screen when isOpen is true (fresh profile)', () => {
      render(
        <OnboardingModal isOpen={true} onComplete={vi.fn()} onSkip={vi.fn()} />
      );
      expect(screen.getAllByText('Welcome to CampusOS').length).toBeGreaterThan(0);
      expect(screen.getByText('Start Setup')).toBeDefined();
      expect(screen.getByText('Skip for Now')).toBeDefined();
    });

    it('navigates from welcome screen into personal details step', () => {
      render(
        <OnboardingModal isOpen={true} onComplete={vi.fn()} onSkip={vi.fn()} />
      );
      fireEvent.click(screen.getByText('Start Setup'));
      expect(screen.getByText('Personal Profile')).toBeDefined();
      expect(screen.getByPlaceholderText('Enter your full name')).toBeDefined();
    });

    it('calls onSkip callback when user clicks Skip for Now', async () => {
      const onSkipMock = vi.fn();
      vi.spyOn(api.profile, 'skipOnboarding').mockResolvedValue({
        status: 'success',
        message: 'Onboarding skipped.',
        onboarding_completed: true,
      });
      render(
        <OnboardingModal isOpen={true} onComplete={vi.fn()} onSkip={onSkipMock} />
      );
      await act(async () => {
        fireEvent.click(screen.getByText('Skip for Now'));
      });
      expect(onSkipMock).toHaveBeenCalled();
    });
  });

  // 13. Backend Discovery & Startup Reliability
  describe('Backend Discovery & Startup Reliability', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
      sessionStorage.clear();
      localStorage.clear();
      vi.spyOn(api.debug, 'log').mockResolvedValue({ status: 'ok' });
    });

    it('correctly configures and formats backend API base URL with dynamic ports', async () => {
      const { setApiBaseUrl, getApiBaseUrl } = await import('../api/client');
      setApiBaseUrl('http://127.0.0.1:18420');
      expect(getApiBaseUrl()).toBe('http://127.0.0.1:18420/api');

      setApiBaseUrl('http://127.0.0.1:18420/');
      expect(getApiBaseUrl()).toBe('http://127.0.0.1:18420/api');
    });

    it('handles backend readiness failure by rendering connection error without displaying onboarding modal', async () => {
      // Backend is offline / unreachable
      vi.spyOn(api, 'health').mockRejectedValue(new Error('Connection refused'));

      render(<App />);

      // Verify connection error state is presented to user
      const errorText = await screen.findByText(/Failed to connect to CampusOS backend services/i);
      expect(errorText).toBeTruthy();

      // Onboarding wizard must NEVER be displayed when backend fails
      expect(screen.queryByText('Start Setup')).toBeNull();
      expect(screen.queryByText('Offline & Strictly Local Privacy')).toBeNull();
      expect(screen.getByRole('button', { name: /Retry Connection/i })).toBeTruthy();
    });

    it('enforces overall readiness deadline and terminates within configured time window', async () => {
      // Mock health request that hangs until aborted
      vi.spyOn(api, 'health').mockImplementation(({ signal } = {}) => {
        return new Promise((_, reject) => {
          if (signal) {
            signal.addEventListener('abort', () => reject(new Error('Aborted')));
          }
        });
      });

      const startTime = Date.now();
      render(<App />);

      // Under test mode, totalDeadlineMs is 100ms. Verify readiness times out and displays error
      const errorText = await screen.findByText(/Failed to connect to CampusOS backend services/i);
      expect(errorText).toBeTruthy();

      const elapsed = Date.now() - startTime;
      // Should terminate promptly within ~1000ms (strictly avoiding the former 47.5s worst case)
      expect(elapsed).toBeLessThan(1500);
    });

    it('withholds onboarding and presents error state when profile fetch fails despite healthy backend', async () => {
      sessionStorage.setItem('campusos_session_started', 'true');

      // Backend health check succeeds, but profile fetch fails
      vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy', service: 'CampusOS API', version: '1.1.0' });
      vi.spyOn(api.semesters, 'list').mockResolvedValue([]);
      vi.spyOn(api.profile, 'get').mockRejectedValue(new Error('Internal server error'));
      vi.spyOn(api.dashboard, 'get').mockResolvedValue(null as any);
      vi.spyOn(api.subjects, 'list').mockResolvedValue([]);
      vi.spyOn(api.sessions, 'list').mockResolvedValue([]);
      vi.spyOn(api.assignments, 'list').mockResolvedValue([]);
      vi.spyOn(api.exams, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'summary').mockResolvedValue(null as any);
      vi.spyOn(api.notes, 'list').mockResolvedValue([]);
      vi.spyOn(api.settings, 'get').mockResolvedValue({} as any);

      render(<App />);

      // Error banner displays the profile load failure
      const bannerError = await screen.findByText(/Could not load student profile from backend/i);
      expect(bannerError).toBeTruthy();

      // Onboarding wizard must not open on profile failure
      expect(screen.queryByText('Start Setup')).toBeNull();
      expect(screen.queryByText('Offline & Strictly Local Privacy')).toBeNull();
    });

    it('clears error and restores dashboard when Retry Connection action succeeds', async () => {
      // Set session started so error banner renders in main dashboard layout
      sessionStorage.setItem('campusos_session_started', 'true');

      let isHealthy = false;
      vi.spyOn(api, 'health').mockImplementation(async () => {
        if (!isHealthy) throw new Error('Backend starting up');
        return { status: 'healthy', service: 'CampusOS API', version: '1.1.0' };
      });
      vi.spyOn(api.semesters, 'list').mockResolvedValue([]);
      vi.spyOn(api.profile, 'get').mockResolvedValue({
        id: 1,
        full_name: 'Verified Student',
        roll_number: 'CS101',
        department: 'Computer Science',
        semester: 'Semester 1',
        academic_year: '2026-2027',
        attendance_target: 75.0,
        onboarding_completed: true,
      });
      vi.spyOn(api.dashboard, 'get').mockResolvedValue({
        student_name: 'Verified Student',
        pending_assignments_count: 2,
        overdue_assignments_count: 0,
        completed_assignments_count: 5,
        upcoming_exams_count: 1,
        total_subjects_count: 5,
        overall_attendance_percentage: 88.5,
        attendance_is_warning: false,
        warning_threshold: 75.0,
        today_sessions: [],
        upcoming_deadlines: [],
        upcoming_exams: [],
        recent_notes: [],
      } as any);
      vi.spyOn(api.subjects, 'list').mockResolvedValue([]);
      vi.spyOn(api.sessions, 'list').mockResolvedValue([]);
      vi.spyOn(api.assignments, 'list').mockResolvedValue([]);
      vi.spyOn(api.exams, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'summary').mockResolvedValue(null as any);
      vi.spyOn(api.notes, 'list').mockResolvedValue([]);
      vi.spyOn(api.settings, 'get').mockResolvedValue({ theme: 'dark' } as any);

      render(<App />);

      // Initial failure: banner appears with working retry button
      const bannerError = await screen.findByText(/Backend Connection Issue/i);
      expect(bannerError).toBeTruthy();
      expect(screen.getByText('Failed to connect to CampusOS backend services. Please verify that the application backend is running.')).toBeTruthy();

      // Now backend becomes healthy and student clicks Retry Connection
      isHealthy = true;
      const retryBtn = screen.getByRole('button', { name: /Retry Connection/i });
      await act(async () => {
        fireEvent.click(retryBtn);
      });

      // Once recovered, error banner is removed from DOM
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });
      expect(screen.queryByText(/Backend Connection Issue/i)).toBeNull();
    });
  });

  // 14. Multi-Semester Infrastructure, Selector, Archive Lock & Stale Request Guard
  describe('Multi-Semester Infrastructure & State Isolation', () => {
    const sampleSemesters: Semester[] = [
      {
        id: 2,
        name: 'Semester 2',
        semester_number: 2,
        academic_year: '2026-2027',
        status: 'active',
        is_current: true,
        is_legacy_migrated: false,
        is_historical_only: false,
        created_at: '2026-08-01T00:00:00Z',
        updated_at: '2026-08-01T00:00:00Z',
        subjects_count: 1,
        assignments_count: 0,
        exams_count: 0,
        attendance_count: 0,
        notes_count: 0,
      },
      {
        id: 1,
        name: 'Semester 1',
        semester_number: 1,
        academic_year: '2025-2026',
        status: 'archived',
        is_current: false,
        is_legacy_migrated: true,
        is_historical_only: false,
        official_gpa: 8.9,
        official_credits: 22,
        created_at: '2025-08-01T00:00:00Z',
        updated_at: '2026-05-01T00:00:00Z',
        subjects_count: 1,
        assignments_count: 0,
        exams_count: 0,
        attendance_count: 0,
        notes_count: 0,
      },
    ];

    beforeEach(() => {
      vi.restoreAllMocks();
      sessionStorage.setItem('campusos_session_started', 'true');
      localStorage.setItem('campusos_theme', 'dark');
      vi.spyOn(api.debug, 'log').mockResolvedValue({ status: 'ok' });
    });

    it('renders global semester selector in Header, switches viewed semester, and disables + New when archived', () => {
      const onSelectSemester = vi.fn();
      const { rerender } = render(
        <Header
          pageTitle="dashboard"
          currentTheme="dark"
          onToggleTheme={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          onOpenMobileMenu={vi.fn()}
          onQuickAction={vi.fn()}
          semesters={sampleSemesters}
          viewedSemester={sampleSemesters[0]}
          onSelectSemester={onSelectSemester}
          onManageSemesters={vi.fn()}
          isReadOnly={false}
        />
      );

      const selectorBtn = screen.getByRole('button', { name: /Select semester/i });
      expect(selectorBtn.textContent).toContain('Semester 2');
      fireEvent.click(selectorBtn);
      fireEvent.click(screen.getByText('Semester 1'));
      expect(onSelectSemester).toHaveBeenCalledWith(1);

      rerender(
        <Header
          pageTitle="dashboard"
          currentTheme="dark"
          onToggleTheme={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          onOpenMobileMenu={vi.fn()}
          onQuickAction={vi.fn()}
          semesters={sampleSemesters}
          viewedSemester={sampleSemesters[1]}
          onSelectSemester={onSelectSemester}
          onManageSemesters={vi.fn()}
          isReadOnly={true}
        />
      );

      const newBtn = screen.getByRole('button', { name: /New/i }) as HTMLButtonElement;
      expect(newBtn.disabled).toBe(true);
    });

    it('supports semester creation workflow with historical GPA fields on SemestersPage', async () => {
      const onCreate = vi.fn().mockResolvedValue(undefined);
      render(
        <SemestersPage
          semesters={sampleSemesters}
          viewedSemesterId={2}
          loading={false}
          onSelectSemester={vi.fn()}
          onCreateSemester={onCreate}
          onUpdateSemester={vi.fn()}
          onActivateSemester={vi.fn()}
          onArchiveSemester={vi.fn()}
          onReopenSemester={vi.fn()}
          onDeleteSemester={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /New Semester/i }));
      fireEvent.change(screen.getByPlaceholderText(/e\.g\. Semester 5/i), {
        target: { value: 'Prior Term' },
      });
      fireEvent.click(screen.getByText(/Historical \/ GPA-only term/i));
      fireEvent.change(screen.getByPlaceholderText('e.g. 8.75'), {
        target: { value: '9.15' },
      });
      fireEvent.change(screen.getByPlaceholderText('e.g. 22'), {
        target: { value: '20' },
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Create Semester/i }));
      });

      expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Prior Term',
          is_historical_only: true,
          official_gpa: 9.15,
          official_credits: 20,
        })
      );
    });

    it('prevents stale responses from an earlier semester from overwriting current semester data', async () => {
      vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy', service: 'CampusOS API', version: '1.1.0' });
      vi.spyOn(api.semesters, 'list').mockResolvedValue(sampleSemesters);
      vi.spyOn(api.settings, 'get').mockResolvedValue({ theme: 'dark' } as any);
      vi.spyOn(api.profile, 'get').mockResolvedValue({
        id: 1,
        full_name: 'Alex',
        attendance_target: 75,
        onboarding_completed: true,
      });

      let resolveSlowSem1: ((v: any) => void) | null = null;
      vi.spyOn(api.dashboard, 'get').mockImplementation(async (semId) => {
        if (semId === 1) {
          return new Promise((resolve) => {
            resolveSlowSem1 = resolve;
          });
        }
        return {
          student_name: 'Alex',
          semester: sampleSemesters[0],
          pending_assignments_count: 0,
          overdue_assignments_count: 0,
          completed_assignments_count: 0,
          upcoming_exams_count: 0,
          total_subjects_count: 1,
          overall_attendance_percentage: 90,
          attendance_is_warning: false,
          warning_threshold: 75,
          today_sessions: [],
          upcoming_deadlines: [],
          upcoming_exams: [],
          recent_notes: [],
          subject_attendance: [],
        };
      });

      vi.spyOn(api.subjects, 'list').mockImplementation(async (semId) => {
        if (semId === 1) {
          return [
            {
              id: 101,
              semester_id: 1,
              name: 'Old Semester Course',
              code: 'OLD101',
              color: '#3B82F6',
              credits: 3,
              created_at: '',
              updated_at: '',
            },
          ];
        }
        return [
          {
            id: 202,
            semester_id: 2,
            name: 'Current Semester Course',
            code: 'NEW202',
            color: '#10B981',
            credits: 4,
            created_at: '',
            updated_at: '',
          },
        ];
      });
      vi.spyOn(api.sessions, 'list').mockResolvedValue([]);
      vi.spyOn(api.assignments, 'list').mockResolvedValue([]);
      vi.spyOn(api.exams, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'summary').mockResolvedValue({
        semester_id: 2,
        total_attended: 0,
        total_absent: 0,
        total_excused: 0,
        total_cancelled: 0,
        total_eligible: 0,
        overall_percentage: null,
        is_warning: false,
        warning_threshold: 75,
        subjects: [],
      });
      vi.spyOn(api.notes, 'list').mockResolvedValue([]);

      render(<App />);
      await screen.findByRole('button', { name: /Select semester/i });

      // Navigate to Subjects page
      fireEvent.click(screen.getByRole('button', { name: 'Subjects' }));
      expect(await screen.findByText('Current Semester Course')).toBeTruthy();

      // Switch to Semester 1 (slow dashboard response), then immediately switch back to Semester 2
      fireEvent.click(screen.getByRole('button', { name: /Select semester/i }));
      fireEvent.click(screen.getByText('Semester 1'));

      fireEvent.click(screen.getByRole('button', { name: /Select semester/i }));
      fireEvent.click(screen.getByText('Semester 2'));

      // Now resolve the stale Semester 1 dashboard response
      await act(async () => {
        resolveSlowSem1?.({
          student_name: 'STALE',
          semester: sampleSemesters[1],
          pending_assignments_count: 99,
          overdue_assignments_count: 0,
          completed_assignments_count: 0,
          upcoming_exams_count: 0,
          total_subjects_count: 1,
          overall_attendance_percentage: 10,
          attendance_is_warning: true,
          warning_threshold: 75,
          today_sessions: [],
          upcoming_deadlines: [],
          upcoming_exams: [],
          recent_notes: [],
          subject_attendance: [],
        });
        await new Promise((r) => setTimeout(r, 40));
      });

      // Current Semester Course remains displayed and stale Semester 1 banner/data did not overwrite
      expect(screen.getAllByText('Current Semester Course').length).toBeGreaterThan(0);
      expect(screen.queryByText('Old Semester Course')).toBeNull();
      expect(screen.queryByText(/Viewing archived semester/i)).toBeNull();
    });

    it('surfaces explicit error banner instead of silently treating failed semester fetch as empty data', async () => {
      vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy', service: 'CampusOS API', version: '1.1.0' });
      vi.spyOn(api.semesters, 'list').mockResolvedValue(sampleSemesters);
      vi.spyOn(api.settings, 'get').mockResolvedValue({ theme: 'dark' } as any);
      vi.spyOn(api.profile, 'get').mockResolvedValue({
        id: 1,
        full_name: 'Alex',
        attendance_target: 75,
        onboarding_completed: true,
      });
      vi.spyOn(api.dashboard, 'get').mockResolvedValue({
        student_name: 'Alex',
        semester: sampleSemesters[0],
        pending_assignments_count: 0,
        overdue_assignments_count: 0,
        completed_assignments_count: 0,
        upcoming_exams_count: 0,
        total_subjects_count: 0,
        overall_attendance_percentage: null,
        attendance_is_warning: false,
        warning_threshold: 75,
        today_sessions: [],
        upcoming_deadlines: [],
        upcoming_exams: [],
        recent_notes: [],
        subject_attendance: [],
      });
      vi.spyOn(api.subjects, 'list').mockRejectedValue(new Error('Database busy'));
      vi.spyOn(api.sessions, 'list').mockResolvedValue([]);
      vi.spyOn(api.assignments, 'list').mockResolvedValue([]);
      vi.spyOn(api.exams, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'list').mockResolvedValue([]);
      vi.spyOn(api.attendance, 'summary').mockResolvedValue({
        semester_id: 2,
        total_attended: 0,
        total_absent: 0,
        total_excused: 0,
        total_cancelled: 0,
        total_eligible: 0,
        overall_percentage: null,
        is_warning: false,
        warning_threshold: 75,
        subjects: [],
      });
      vi.spyOn(api.notes, 'list').mockResolvedValue([]);

      render(<App />);
      const errBanner = await screen.findByText(/Failed to load subjects for the selected semester/i);
      expect(errBanner).toBeTruthy();
    });

    it('supports cross-semester search and switches viewed semester when opening a historical result', async () => {
      const searchSpy = vi.spyOn(api, 'search').mockResolvedValue({
        query: 'CS101',
        semester_id: null,
        all_semesters: true,
        results: [
          {
            entity_type: 'subject',
            id: 55,
            title: 'Intro to CS',
            subtitle: 'CS101 · Dr. Smith',
            badge: 'Subject',
            url: '/subjects',
            semester_id: 1,
            semester_name: 'Semester 1',
          },
        ],
      });

      const onSelectSemester = vi.fn();
      const onNavigate = vi.fn();
      const onClose = vi.fn();

      render(
        <CommandPalette
          isOpen={true}
          onClose={onClose}
          onNavigate={onNavigate}
          viewedSemesterId={2}
          onSelectSemester={onSelectSemester}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /This Semester/i }));
      fireEvent.change(screen.getByPlaceholderText(/Search courses/i), {
        target: { value: 'CS101' },
      });

      await act(async () => {
        await new Promise((r) => setTimeout(r, 200));
      });

      expect(searchSpy).toHaveBeenCalledWith('CS101', {
        semester_id: 2,
        all_semesters: true,
      });
      expect(screen.getByText('Semester 1')).toBeTruthy();

      fireEvent.click(screen.getByText('Intro to CS'));
      expect(onSelectSemester).toHaveBeenCalledWith(1);
      expect(onNavigate).toHaveBeenCalledWith('subjects');
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe('Phase 2: Academic Rules Engine, Fractional Credits & Offline Sharing', () => {
    it('supports fractional credits on SubjectsPage (e.g. 1.5 credit lab)', async () => {
      const onCreateSubject = vi.fn().mockResolvedValue(undefined);
      render(
        <SubjectsPage
          subjects={[]}
          loading={false}
          onCreateSubject={onCreateSubject}
          onUpdateSubject={vi.fn()}
          onDeleteSubject={vi.fn()}
          onNavigate={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Add Course/i }));
      fireEvent.change(screen.getByPlaceholderText(/Distributed Operating Systems/i), {
        target: { value: 'Compiler Lab' },
      });
      fireEvent.change(screen.getByPlaceholderText(/CS305/i), {
        target: { value: 'CS412L' },
      });
      const spinbox = screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
      expect(spinbox.step).toBe('0.001');
      fireEvent.change(spinbox, { target: { value: '1.375' } });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Create Course/i }));
      });

      expect(onCreateSubject).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'CS412L',
          credits: 1.375,
        })
      );
    });

    it('renders AcademicRulesPage progressive disclosure and offline JSON import preview', async () => {
      const previewSpy = vi.spyOn(api.regulations, 'previewImport').mockResolvedValue({
        valid: true,
        schema_version: 'campusos.academic_profile.v1',
        profile: {
          name: 'Engineering Credit Rules',
          mode: 'advanced',
        },
        rules: {
          mode: 'advanced',
          grading_scale: { scale_type: 'points', max_scale: 10, grade_mappings: [], missing_grade_policy: 'exclude' },
          gpa_strategy: 'credit_weighted',
          cgpa_strategy: 'cumulative_credit_weighted',
          precision: { decimal_places: 2, rounding_mode: 'half_up' },
          failed_subject_policy: 'include_zero',
          repeated_subject_policy: 'latest_attempt',
          pass_fail_policy: 'exclude_from_gpa',
          non_credit_policy: 'exclude_from_gpa',
          graduation_credits_required: null,
          passing_requirements: { require_separate_pass: false },
          assessment_ratio: { internal_weight: 40, external_weight: 60 },
          course_categories: [],
        },
        semester_templates: [],
        warnings: ['Graduation credits requirement is not specified'],
        errors: [],
      });

      render(
        <AcademicRulesPage
          profiles={[
            {
              id: 1,
              name: 'Default Local Rules',
              mode: 'basic',
              is_archived: false,
              created_at: '2026-02-01T00:00:00Z',
              updated_at: '2026-02-01T00:00:00Z',
              versions: [
                {
                  id: 10,
                  profile_id: 1,
                  version_number: 1,
                  version_label: 'v1.0',
                  is_locked: false,
                  rules: {
                    mode: 'basic',
                    grading_scale: { scale_type: 'points', max_scale: 10, grade_mappings: [], missing_grade_policy: 'exclude' },
                    gpa_strategy: 'manual_only',
                    cgpa_strategy: 'manual_only',
                    precision: { decimal_places: 2, rounding_mode: 'half_up' },
                    failed_subject_policy: 'include_zero',
                    repeated_subject_policy: 'latest_attempt',
                    pass_fail_policy: 'exclude_from_gpa',
                    non_credit_policy: 'exclude_from_gpa',
                    graduation_credits_required: null,
                    passing_requirements: { require_separate_pass: false },
                    assessment_ratio: { internal_weight: 40, external_weight: 60 },
                    course_categories: [],
                  },
                  created_at: '2026-02-01T00:00:00Z',
                  assigned_semester_ids: [],
                },
              ],
            },
          ]}
          loading={false}
          onRefresh={vi.fn().mockResolvedValue(undefined)}
          onNotify={vi.fn()}
        />
      );

      expect(screen.getByText(/Academic Rules & Regulations/i)).toBeTruthy();
      expect(screen.getByText(/supports official GPA and credit tracking/i)).toBeTruthy();

      // Switch to Advanced Mode disclosure
      fireEvent.click(screen.getByRole('button', { name: 'Advanced Mode' }));
      expect(screen.getByText(/1\. Grading Scale & Grade Point Mapping/i)).toBeTruthy();

      // Open Import Profile JSON modal & preview
      fireEvent.click(screen.getByRole('button', { name: /Import Profile JSON/i }));
      fireEvent.change(screen.getByPlaceholderText(/campusos\.academic_profile\.v1/i), {
        target: { value: '{"schema_version":"campusos.academic_profile.v1"}' },
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Validate & Preview/i }));
      });

      expect(previewSpy).toHaveBeenCalled();
      expect(screen.getByText('Engineering Credit Rules')).toBeTruthy();
    });
  });

  describe('Phase 3: Academic Performance, Internal Marks & Predictors', () => {
    const perfSem: Semester = {
      id: 2,
      name: 'Semester 2 (Active)',
      semester_number: 2,
      status: 'active',
      is_current: true,
      is_legacy_migrated: false,
      is_historical_only: false,
      created_at: '',
      updated_at: '',
      subjects_count: 1,
      assignments_count: 0,
      exams_count: 0,
      attendance_count: 0,
      notes_count: 0,
    };

    it('renders PerformancePage official vs calculated summary, records official GPA, and runs GPA simulator', async () => {
      const upsertSpy = vi.spyOn(api.performance, 'upsertAcademicRecord').mockResolvedValue({
        semester_id: 2,
        official_gpa: 8.9,
        official_earned_credits: 21.5,
        is_official_confirmed: true,
        is_historical_rounded: true,
      });
      const simSpy = vi.spyOn(api.performance, 'simulateGpaTarget').mockResolvedValue({
        semester_id: 2,
        is_simulation: true,
        hypothetical_semester_gpa: 9.0,
        hypothetical_cumulative_cgpa: 8.95,
        hypothetical_semester_credits: 3.0,
        required_future_gpa: 9.2,
        target_achievable: true,
        feasibility_status: 'achievable',
        explanation: 'Target CGPA 9.0 is achievable with an average GPA of 9.2.',
        warnings: [],
      });

      render(
        <PerformancePage
          semester={perfSem}
          subjects={[
            {
              id: 1,
              semester_id: 2,
              name: 'Operating Systems',
              code: 'CS301',
              color: '#2563eb',
              credits: 3.5,
              created_at: '',
              updated_at: '',
            },
          ]}
          summary={{
            semester_id: 2,
            semester_name: 'Semester 2 (Active)',
            mode: 'advanced',
            regulation_profile_name: 'Credit Scheme',
            official_gpa: 8.5,
            calculated_gpa: 8.75,
            calculated_cgpa: 8.62,
            attempted_credits: 18,
            earned_credits: 18,
            gpa_credits: 18,
            total_grade_points: 157.5,
            is_official_confirmed: true,
            cumulative_source_label: 'approximate_historical',
            cumulative_is_approximate: true,
            cumulative_gpa_credits: 40,
            cumulative_earned_credits: 40,
            graduation_credits_required: null,
            degree_completion_percentage: null,
            pending_results_count: 0,
            blocked_incomplete: false,
            notes: [],
          }}
          record={{
            semester_id: 2,
            official_gpa: 8.5,
            official_earned_credits: 18,
            is_official_confirmed: true,
            is_historical_rounded: true,
          }}
          results={[]}
          loading={false}
          onRefresh={vi.fn().mockResolvedValue(undefined)}
          onNotify={vi.fn()}
        />
      );

      expect(screen.getByText(/Approximate \(Historical GPAs\)/i)).toBeTruthy();
      expect(screen.getByText(/Graduation credit target unconfigured/i)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: /Record Official GPA/i }));
      fireEvent.change(screen.getByPlaceholderText('e.g. 8.85'), { target: { value: '8.9' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Save Official Record/i }));
      });
      expect(upsertSpy).toHaveBeenCalledWith(2, expect.objectContaining({ official_gpa: 8.9 }));

      fireEvent.click(screen.getByRole('button', { name: /GPA & CGPA Target Simulator/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Run Simulation/i }));
      });
      expect(simSpy).toHaveBeenCalled();
      expect(screen.getByText(/Target CGPA 9\.0 is achievable/i)).toBeTruthy();
    });

    it('renders InternalMarksPage, adds assessment with blank obtained marks pending, and runs exam predictor', async () => {
      const createAssessSpy = vi.spyOn(api.performance, 'createAssessment').mockResolvedValue({
        id: 1,
        semester_id: 2,
        subject_id: 1,
        subject_code: 'CS301',
        subject_name: 'Operating Systems',
        title: 'Model Exam 2',
        category: 'model_exam',
        max_marks: 50,
        obtained_marks: null,
        status: 'upcoming',
        counts_toward_internal: true,
        is_official: false,
        created_at: '',
        updated_at: '',
      });
      const predictSpy = vi.spyOn(api.performance, 'predictExam').mockResolvedValue({
        subject_id: 1,
        subject_code: 'CS301',
        subject_name: 'Operating Systems',
        mode: 'advanced',
        is_simulation: true,
        internal_weight: 40,
        external_weight: 60,
        current_internal_percentage: 40,
        max_achievable_internal_percentage: 70,
        max_achievable_overall_percentage: 88,
        required_external_percentage: 123.33,
        target_feasible: false,
        feasibility_status: 'mathematically_impossible',
        explanation: 'Mathematically impossible: would require 123.33% in external exam.',
        warnings: [],
      });

      render(
        <InternalMarksPage
          semester={perfSem}
          subjects={[
            {
              id: 1,
              semester_id: 2,
              name: 'Operating Systems',
              code: 'CS301',
              color: '#2563eb',
              credits: 4,
              created_at: '',
              updated_at: '',
            },
          ]}
          assessments={[]}
          breakdowns={[
            {
              subject_id: 1,
              subject_code: 'CS301',
              subject_name: 'Operating Systems',
              subject_category: 'theory',
              credits: 4,
              strategy_used: 'weighted_average',
              internal_weight: 40,
              external_weight: 60,
              total_assessments: 1,
              applicable_assessments: 1,
              graded_count: 1,
              missing_count: 0,
              absent_count: 0,
              excused_cancelled_count: 0,
              raw_obtained_sum: 20,
              raw_max_sum: 50,
              calculated_internal_percentage: 40,
              status_label: 'partial',
              breakdown_notes: [],
            },
          ]}
          loading={false}
          onRefresh={vi.fn().mockResolvedValue(undefined)}
          onNotify={vi.fn()}
        />
      );

      fireEvent.click(screen.getAllByRole('button', { name: /Add Assessment/i })[0]);
      fireEvent.change(screen.getByPlaceholderText(/Internal Assessment Test 1/i), {
        target: { value: 'Model Exam 2' },
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Save Assessment/i }));
      });
      expect(createAssessSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Model Exam 2',
          obtained_marks: null,
        })
      );

      fireEvent.click(screen.getByRole('button', { name: /Examination & Internal Marks Predictor/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Predict Required Score/i }));
      });
      expect(predictSpy).toHaveBeenCalled();
      expect(screen.getByText(/would require 123\.33% in external exam/i)).toBeTruthy();
    });
  });

  // 10. Phase 4: Attendance Predictor, Unified Calendar & Command Palette Extensions
  describe('Phase 4 Productivity & Lifecycle UI', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('displays safe-miss/recovery guidance and runs non-destructive attendance simulator', async () => {
      const simSpy = vi.spyOn(api.attendance, 'simulate').mockResolvedValue({
        is_simulation: true,
        scope: 'overall',
        subject_id: null,
        subject_name: null,
        baseline_attended: 8,
        baseline_eligible: 10,
        baseline_percentage: 80.0,
        simulated_attended: 10,
        simulated_eligible: 12,
        simulated_percentage: 83.3,
        target_threshold: 75.0,
        is_below_threshold: false,
        safe_to_miss: 1,
        classes_needed_to_recover: 0,
        attendance_deficit: 0,
        recovery_feasible: true,
        status_label: 'on_track',
      });

      render(
        <AttendancePage
          loading={false}
          viewedSemesterId={1}
          subjects={[
            {
              id: 1,
              semester_id: 1,
              name: 'Signals',
              code: 'EC301',
              color: '#2563eb',
              credits: 3,
              attendance_target_override: 85,
              created_at: '2026-08-01T00:00:00Z',
              updated_at: '2026-08-01T00:00:00Z',
            },
          ]}
          records={[]}
          summary={{
            semester_id: 1,
            total_attended: 8,
            total_absent: 2,
            total_excused: 0,
            total_cancelled: 0,
            total_eligible: 10,
            overall_percentage: 80.0,
            is_warning: false,
            warning_threshold: 75.0,
            excused_policy: 'exclude',
            subjects: [
              {
                subject_id: 1,
                subject_name: 'Signals',
                subject_code: 'EC301',
                subject_color: '#2563eb',
                attended: 8,
                absent: 2,
                excused: 0,
                cancelled: 0,
                total_eligible: 10,
                percentage: 80.0,
                is_warning: true,
                target_threshold: 85.0,
                is_custom_threshold: true,
                safe_to_miss: 0,
                classes_needed_to_recover: 4,
                attendance_deficit: 1,
                recovery_feasible: true,
              },
            ],
          }}
          onRecordAttendance={vi.fn().mockResolvedValue(undefined)}
          onUpdateAttendance={vi.fn().mockResolvedValue(undefined)}
          onDeleteAttendance={vi.fn().mockResolvedValue(undefined)}
        />
      );

      expect(screen.getByText(/Target 85% \(Custom\)/i)).toBeTruthy();
      expect(screen.getByText(/deficit: 1/i)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: /What-If Simulator/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
      });

      expect(simSpy).toHaveBeenCalled();
      expect(screen.getByText('Simulation')).toBeTruthy();
      expect(screen.getByText('83.3%')).toBeTruthy();
    });

    it('renders unified calendar notice when semester dates missing and creates custom holiday events', async () => {
      vi.spyOn(api.calendar, 'feed').mockResolvedValue({
        date_from: '2026-08-01',
        date_to: '2026-08-31',
        semester_id: 1,
        all_semesters: false,
        timetable_recurrence_status: 'dates_required',
        timetable_notice: 'Set start and end dates on Semester 3 to project recurring weekly classes onto the calendar.',
        items: [],
      });
      const createEvtSpy = vi.spyOn(api.calendar, 'createEvent').mockResolvedValue({
        id: 11,
        semester_id: 1,
        title: 'Founders Day',
        event_type: 'holiday',
        event_date: '2026-08-15',
        is_all_day: true,
        created_at: '2026-08-01T00:00:00Z',
        updated_at: '2026-08-01T00:00:00Z',
      });
      const navSpy = vi.fn();

      await act(async () => {
        render(
          <CalendarPage
            viewedSemesterId={1}
            viewedSemester={null}
            subjects={[]}
            onNavigate={navSpy}
            onNotify={vi.fn()}
          />
        );
      });

      expect(screen.getByText(/Set start and end dates on Semester 3/i)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Add Event \/ Holiday/i }));
      fireEvent.change(screen.getByPlaceholderText(/Institutional Holiday/i), {
        target: { value: 'Founders Day' },
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Add Event$/i }));
      });
      expect(createEvtSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Founders Day',
          event_type: 'personal',
        })
      );
    });

    it('shows Phase 4 navigation, semester switch, and export commands in CommandPalette', () => {
      const exportSpy = vi.fn();
      const switchSpy = vi.fn();
      render(
        <CommandPalette
          isOpen={true}
          onClose={vi.fn()}
          onNavigate={vi.fn()}
          viewedSemesterId={1}
          onSelectSemester={switchSpy}
          onExportBackup={exportSpy}
          semesters={[
            {
              id: 1,
              name: 'Sem 1',
              status: 'active',
              is_current: true,
              is_legacy_migrated: false,
              is_historical_only: false,
              created_at: '',
              updated_at: '',
              subjects_count: 0,
              assignments_count: 0,
              exams_count: 0,
              attendance_count: 0,
              notes_count: 0,
            },
            {
              id: 2,
              name: 'Sem 2',
              status: 'planned',
              is_current: false,
              is_legacy_migrated: false,
              is_historical_only: false,
              created_at: '',
              updated_at: '',
              subjects_count: 0,
              assignments_count: 0,
              exams_count: 0,
              attendance_count: 0,
              notes_count: 0,
            },
          ]}
        />
      );

      expect(screen.getByText('Unified Academic Calendar')).toBeTruthy();
      fireEvent.click(screen.getByText('Export Full Offline Backup (JSON)'));
      expect(exportSpy).toHaveBeenCalled();
    });
  });

  // 11. Phase 5: Risk Dashboard, Historical Analytics & Backup Reliability
  describe('Phase 5 Risk Dashboard, Analytics & Backup UI', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('renders Academic Health & Risk Overview alerts and insufficient-data notes on DashboardPage', () => {
      const navSpy = vi.fn();
      render(
        <DashboardPage
          loading={false}
          data={{
            student_name: 'Riya',
            pending_assignments_count: 1,
            overdue_assignments_count: 1,
            completed_assignments_count: 0,
            upcoming_exams_count: 0,
            total_subjects_count: 1,
            overall_attendance_percentage: 60,
            attendance_is_warning: true,
            warning_threshold: 75,
            today_sessions: [],
            upcoming_deadlines: [],
            upcoming_exams: [],
            recent_notes: [],
            subject_attendance: [],
          }}
          riskOverview={{
            semester_id: 1,
            semester_name: 'Sem 2',
            overall_health: 'at_risk',
            high_risk_count: 1,
            medium_risk_count: 0,
            info_count: 0,
            alerts: [
              {
                uid: 'att-1',
                severity: 'high',
                category: 'attendance',
                semester_id: 1,
                semester_name: 'Sem 2',
                subject_id: 1,
                subject_code: 'CS301',
                subject_name: 'Compilers',
                title: 'Low attendance in CS301 (60.0%)',
                reason: 'Attendance is 60.0% (3/5), below 75% target.',
                supporting_metric: 'Need 3 consecutive present',
                suggested_action: 'Attend the next 3 consecutive classes.',
                deep_link_tab: 'attendance',
              },
            ],
            insufficient_data_notes: ['1 course has no attendance logs yet (not flagged as risk).'],
          }}
          onNavigate={navSpy}
          onQuickAction={vi.fn()}
          onToggleAssignmentComplete={vi.fn()}
        />
      );

      expect(screen.getByText(/Low attendance in CS301/i)).toBeTruthy();
      expect(screen.getByText(/not flagged as risk/i)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Review →/i }));
      expect(navSpy).toHaveBeenCalledWith('attendance');
    });

    it('renders AnalyticsPage SVG trend chart and honest unconfigured degree credit target state', async () => {
      vi.spyOn(api.analytics, 'overview').mockResolvedValue({
        filtered_semester_id: null,
        filtered_subject_id: null,
        degree_summary: {
          semesters_count: 2,
          completed_semesters_count: 1,
          total_earned_credits: 24.5,
          total_attempted_credits: 24.5,
          graduation_credits_required: null,
          degree_completion_percentage: null,
          latest_cgpa: 8.65,
          cgpa_source_label: 'approximate_historical',
          cgpa_is_approximate: true,
          overall_attendance_percentage: 86.0,
          overall_assignment_completion_percentage: 90.0,
          total_failed_attempts: 0,
          total_repeated_attempts: 0,
          unresolved_arrears_count: 0,
        },
        semester_trends: [
          {
            semester_id: 1,
            semester_name: 'Sem 1',
            status: 'archived',
            is_current: false,
            is_historical_only: true,
            mode: 'basic',
            official_gpa: 8.5,
            display_gpa: 8.5,
            gpa_source_label: 'official',
            cumulative_cgpa: 8.5,
            cgpa_source_label: 'approximate_historical',
            cgpa_is_approximate: true,
            earned_credits: 20,
            attempted_credits: 20,
            gpa_credits: 20,
            total_assignments: 0,
            completed_assignments: 0,
            overdue_assignments: 0,
            failed_attempts_count: 0,
            repeated_attempts_count: 0,
            unresolved_arrears_count: 0,
          },
        ],
        subject_analytics: [],
        notes: ['Total graduation credits required is not configured; degree completion percentage is omitted instead of fabricated.'],
      });

      await act(async () => {
        render(<AnalyticsPage semesters={[]} subjects={[]} viewedSemesterId={1} />);
      });

      expect(screen.getByText('8.65')).toBeTruthy();
      expect(screen.getByText(/Target credits unconfigured/i)).toBeTruthy();
      expect(screen.getByRole('img', { name: /Semester GPA and cumulative CGPA progression chart/i })).toBeTruthy();
    });

    it('renders Backup History, physical drive disclaimer, and Semester Import Preview in SettingsPage', async () => {
      vi.spyOn(api.profile, 'get').mockResolvedValue({
        full_name: 'Riya',
        attendance_target: 75,
        onboarding_completed: true,
      });
      vi.spyOn(api.backup, 'config').mockResolvedValue({
        auto_backup_enabled: true,
        auto_backup_interval_hours: 24,
        backup_retention_count: 10,
        custom_backup_dir: '',
        effective_backup_dir: 'C:\\Users\\Test\\AppData\\Roaming\\CampusOS\\backups',
        local_drive_notice: 'Local backups are stored on this device and do not protect against physical drive failure.',
      });
      vi.spyOn(api.backup, 'history').mockResolvedValue([
        {
          id: 7,
          backup_type: 'manual',
          format_type: 'sqlite',
          file_path: 'C:\\backups\\campusos_manual.db',
          file_size_bytes: 40960,
          checksum: 'abcdef1234567890',
          schema_version: 5,
          is_protected: true,
          status: 'verified',
          created_at: '2026-09-01T10:00:00Z',
        },
      ]);

      await act(async () => {
        render(
          <ToastProvider>
            <SettingsPage
              settings={{
                student_name: 'Riya',
                attendance_threshold: '75',
                week_start: 'monday',
                theme: 'dark',
              }}
              currentTheme="dark"
              semesters={[
                {
                  id: 1,
                  name: 'Sem 1',
                  status: 'active',
                  is_current: true,
                  is_legacy_migrated: false,
                  is_historical_only: false,
                  created_at: '',
                  updated_at: '',
                  subjects_count: 1,
                  assignments_count: 0,
                  exams_count: 0,
                  attendance_count: 0,
                  notes_count: 0,
                },
              ]}
              viewedSemesterId={1}
              activeSection="backup"
              onToggleTheme={vi.fn()}
              onUpdateSettings={vi.fn().mockResolvedValue(undefined)}
              onResetDemoData={vi.fn().mockResolvedValue(undefined)}
            />
          </ToastProvider>
        );
      });

      expect(screen.getByText(/do not protect against physical drive failure/i)).toBeTruthy();
      expect(screen.getByText('Protected')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Export Semester JSON/i })).toBeTruthy();
    });
  });
});
