import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { formatGreeting, getTimeGreeting, getTimePeriod } from '../utils/greeting';
import {
  getPlayfulMessagesEnabled,
  getTotalPlayfulMessageCount,
  PLAYFUL_MESSAGES,
  resolveMessageCategory,
  selectPlayfulMessage,
  setPlayfulMessagesEnabled,
} from '../utils/playfulMessages';
import {
  dismissMigrationNotice,
  isMigrationNoticeDismissed,
} from '../utils/migrationNotice';
import { Sidebar } from '../components/Sidebar';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { Drawer, DatePicker, TimePicker, partsTo24Hour, parseDisplayToIso } from '../components/ui';
import { DashboardPage } from '../pages/DashboardPage';
import { SettingsPage } from '../pages/SettingsPage';
import { ToastProvider } from '../components/Toast';
import { DashboardOverview, SettingsMap } from '../types';

vi.mock('../api/client', () => ({
  api: {
    profile: {
      get: vi.fn().mockResolvedValue({
        full_name: 'Sam Dhroz',
        preferred_name: 'Sam',
        roll_number: '21CS042',
        attendance_target: 75,
        onboarding_completed: true,
      }),
      update: vi.fn().mockResolvedValue({}),
      resetData: vi.fn().mockResolvedValue({}),
    },
    backup: {
      config: vi.fn().mockResolvedValue({
        auto_backup_enabled: false,
        auto_backup_interval_hours: 24,
        backup_retention_count: 10,
        custom_backup_dir: '',
        effective_backup_dir: 'C:\\Users\\test\\AppData\\Roaming\\CampusOS\\backups',
        local_drive_notice: 'Local backups are stored on this device.',
      }),
      history: vi.fn().mockResolvedValue([]),
      export: vi.fn().mockResolvedValue({}),
    },
  },
}));

describe('Greeting Capitalisation and Time Boundaries', () => {
  it('maps all 24h boundaries accurately and never returns Good Night', () => {
    const cases: Array<[number, number, string]> = [
      [5, 0, 'Good Morning'],
      [11, 59, 'Good Morning'],
      [12, 0, 'Good Afternoon'],
      [16, 59, 'Good Afternoon'],
      [17, 0, 'Good Evening'],
      [23, 59, 'Good Evening'],
      [0, 0, 'Good Evening'],
      [4, 59, 'Good Evening'],
    ];

    for (const [h, m, expected] of cases) {
      const dt = new Date(2026, 11, 9, h, m, 0);
      const text = getTimeGreeting(dt);
      expect(text).toBe(expected);
      expect(text.toLowerCase()).not.toContain('night');
    }

    expect(getTimePeriod(new Date(2026, 11, 9, 0, 15))).toBe('late_night');
  });

  it('formats preferred name and falls back cleanly without trailing comma', () => {
    const morning = new Date(2026, 11, 9, 9, 30);
    expect(formatGreeting('Sam Dhroz', morning)).toBe('Good Morning, Sam');
    expect(formatGreeting('  ', morning)).toBe('Good Morning');
    expect(formatGreeting(null, morning)).toBe('Good Morning');
  });
});

describe('Playful Dashboard Messages', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('contains 100-150+ original emoji-free messages', () => {
    const total = getTotalPlayfulMessageCount();
    expect(total).toBeGreaterThanOrEqual(100);

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const list of Object.values(PLAYFUL_MESSAGES)) {
      for (const msg of list) {
        expect(emojiRegex.test(msg)).toBe(false);
      }
    }
  });

  it('selects context-specific categories deterministically and remains stable across renders', () => {
    const afternoon = new Date(2026, 11, 9, 14, 10, 0);
    expect(resolveMessageCategory({ overdueAssignmentsCount: 2 }, afternoon)).toBe('overdue_assignment');
    expect(resolveMessageCategory({ attendanceIsWarning: true }, afternoon)).toBe('low_attendance');
    expect(resolveMessageCategory({ upcomingExamsCount: 1 }, afternoon)).toBe('upcoming_exam');
    expect(resolveMessageCategory({ overallAttendancePct: 97 }, afternoon)).toBe('perfect_attendance');
    expect(
      resolveMessageCategory({ pendingAssignmentsCount: 0, totalSubjectsCount: 5 }, afternoon)
    ).toBe('no_pending_assignments');
    expect(resolveMessageCategory({ isArchivedSemester: true }, afternoon)).toBe('completed_semester');

    const first = selectPlayfulMessage({ upcomingExamsCount: 1 }, afternoon);
    const second = selectPlayfulMessage({ upcomingExamsCount: 1 }, new Date(2026, 11, 9, 14, 20, 0));
    expect(first.text).toBe(second.text);
  });

  it('persists Playful Messages preference locally and defaults to true', () => {
    expect(getPlayfulMessagesEnabled()).toBe(true);
    setPlayfulMessagesEnabled(false);
    expect(getPlayfulMessagesEnabled()).toBe(false);
    setPlayfulMessagesEnabled(true);
    expect(getPlayfulMessagesEnabled()).toBe(true);
  });
});

describe('Persistent Migration Welcome Banner Dismissal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists dismissal independently by version', () => {
    expect(isMigrationNoticeDismissed('1.1.0')).toBe(false);
    dismissMigrationNotice('1.1.0');
    expect(isMigrationNoticeDismissed('1.1.0')).toBe(true);
    expect(isMigrationNoticeDismissed('1.2.0')).toBe(false);
  });
});

describe('Sidebar Branding and Navigation', () => {
  it('renders 4-category navigation, Settings below divider, and CampusOS brand', () => {
    render(
      <Sidebar
        currentSection="today"
        onSelectSection={vi.fn()}
        onOpenSettingsSection={vi.fn()}
        studentName="Sam"
      />
    );

    expect(screen.getByText('CampusOS')).toBeTruthy();
    expect(screen.queryByText(/Academic Suite/i)).toBeNull();
    expect(screen.getAllByText('Today').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Classes').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Work').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Settings').length).toBeGreaterThan(0);
    expect(screen.queryByText('Setup')).toBeNull();
  });
});

describe('Independent Settings Sections', () => {
  const baseSettings: SettingsMap = {
    student_name: 'Sam',
    attendance_threshold: '75.0',
    week_start: 'monday',
    theme: 'dark',
  };

  it('renders only the selected section and switches sections via secondary nav', () => {
    render(
      <ToastProvider>
        <SettingsPage
          settings={baseSettings}
          currentTheme="dark"
          activeSection="appearance"
          onToggleTheme={vi.fn()}
          onUpdateSettings={vi.fn().mockResolvedValue(undefined)}
          onResetDemoData={vi.fn().mockResolvedValue(undefined)}
        />
      </ToastProvider>
    );

    expect(screen.getByText('Light')).toBeTruthy();
    expect(screen.getByText('Dark')).toBeTruthy();
    expect(screen.getByText('System')).toBeTruthy();
    expect(screen.queryByText('Save Profile Changes')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /About CampusOS/i }));
    expect(screen.getByText(/Design & Experience Update/i)).toBeTruthy();
    expect(screen.getByText(/Schema v7/i)).toBeTruthy();
    expect(screen.getByText(/Offline-First & Local Data Privacy/i)).toBeTruthy();
    expect(screen.queryByText('Warm paper default for daytime study')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Preferences/i }));
    expect(screen.getByRole('switch')).toBeTruthy();
    expect(screen.queryByLabelText(/Default Attendance Threshold/i)).toBeNull();
  });
});

describe('Sidebar Settings Highlighting & ProfileAvatar', () => {
  it('does not highlight Today when currentSection is null (Settings active)', () => {
    render(
      <Sidebar
        currentSection={null}
        isInSettings
        onSelectSection={vi.fn()}
        onOpenSettingsSection={vi.fn()}
        onOpenAvatarPicker={vi.fn()}
        studentName="Sam Droz"
      />
    );

    const todayBtns = screen.getAllByRole('button', { name: /Today/i });
    todayBtns.forEach((btn) => {
      expect(btn.getAttribute('aria-current')).toBeNull();
    });
    const settingsBtn = screen.getByRole('button', { name: 'Settings' });
    expect(settingsBtn.getAttribute('aria-current')).toBe('page');
  });

  it('renders ProfileAvatar for initials, builtin, and broken image fallback', () => {
    const { rerender } = render(
      <ProfileAvatar name="Sam Droz" avatarMode="initials" avatarInitialsColor="#2E7D5B" />
    );
    expect(screen.getByText('SD')).toBeTruthy();

    rerender(<ProfileAvatar name="Sam Droz" avatarMode="builtin" avatarId="astronaut" />);
    const img = screen.getByRole('img', { name: /Sam Droz profile picture/i }) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/avatars/astronaut.png');
    fireEvent.error(img);
    expect(screen.getByText('SD')).toBeTruthy();
  });
});

describe('Drawer Focus Stability, DatePicker & TimePicker', () => {
  it('keeps focus inside TimePicker hour input while typing digits even when parent re-renders with inline onClose', () => {
    const Wrapper: React.FC = () => {
      const [title, setTitle] = React.useState('');
      const [time, setTime] = React.useState('09:00');
      const [open, setOpen] = React.useState(true);
      return (
        <Drawer isOpen={open} onClose={() => setOpen(false)} title="Event">
          <input
            aria-label="Event name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <TimePicker value={time} onChange={setTime} ariaLabel="Start time" />
        </Drawer>
      );
    };

    render(<Wrapper />);
    const hourInput = screen.getByLabelText('Start time hour') as HTMLInputElement;
    hourInput.focus();
    expect(document.activeElement).toBe(hourInput);

    fireEvent.change(hourInput, { target: { value: '1' } });
    expect(document.activeElement).toBe(hourInput);

    fireEvent.change(hourInput, { target: { value: '11' } });
    expect(document.activeElement).toBe(hourInput);
    expect(hourInput.value).toBe('11');
  });

  it('validates leap years, invalid dates, and AM/PM conversions accurately', () => {
    expect(parseDisplayToIso('29/02/2024')).toEqual({ valid: true, iso: '2024-02-29' });
    expect(parseDisplayToIso('29/02/2025').valid).toBe(false);
    expect(parseDisplayToIso('31/04/2026').valid).toBe(false);

    expect(partsTo24Hour('12', '30', 'AM', false)).toEqual({ valid: true, hhmm: '00:30' });
    expect(partsTo24Hour('12', '30', 'PM', false)).toEqual({ valid: true, hhmm: '12:30' });
    expect(partsTo24Hour('02', '45', 'PM', false)).toEqual({ valid: true, hhmm: '14:45' });
    expect(partsTo24Hour('13', '00', 'AM', false).valid).toBe(false);
    expect(partsTo24Hour('10', '75', 'AM', false).valid).toBe(false);
  });

  it('renders DatePicker manual entry and updates ISO date on valid DD/MM/YYYY', () => {
    const onChange = vi.fn();
    render(<DatePicker value="2026-12-10" onChange={onChange} ariaLabel="Due date" />);
    const input = screen.getByLabelText('Due date') as HTMLInputElement;
    expect(input.value).toBe('10/12/2026');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '29/02/2024' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith('2024-02-29');
  });
});

describe('Dashboard Layout and Empty States', () => {
  it('renders balanced cards with contextual empty-state actions', () => {
    const emptyOverview: DashboardOverview = {
      student_name: 'Sam',
      total_subjects_count: 0,
      pending_assignments_count: 0,
      overdue_assignments_count: 0,
      completed_assignments_count: 0,
      upcoming_exams_count: 0,
      overall_attendance_percentage: null,
      attendance_is_warning: false,
      warning_threshold: 75,
      next_class: null,
      upcoming_deadlines: [],
      upcoming_exams: [],
      today_sessions: [],
      subject_attendance: [],
      recent_notes: [],
    };

    render(
      <DashboardPage
        data={emptyOverview}
        loading={false}
        onNavigateTab={vi.fn()}
        onQuickAction={vi.fn()}
        onToggleAssignmentComplete={vi.fn()}
      />
    );

    expect(screen.getByText('Due soon')).toBeTruthy();
    expect(screen.getByText('Attendance buffer')).toBeTruthy();
    expect(screen.getByText('No classes today')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add assignment/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Open timetable/i })).toBeTruthy();
  });
});
