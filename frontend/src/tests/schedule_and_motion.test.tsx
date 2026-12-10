import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PeriodScheduleEditor, validateScheduleRows } from '../components/PeriodScheduleEditor';
import { SettingsPage } from '../pages/SettingsPage';
import { Semester, SemesterSchedule } from '../types';
import { ToastProvider } from '../components/Toast';
import { api } from '../api/client';

const mockSemester: Semester = {
  id: 1,
  name: 'Semester 5',
  semester_number: 5,
  status: 'active',
  is_current: true,
  is_legacy_migrated: false,
  is_historical_only: false,
  created_at: '2026-08-01T00:00:00',
  updated_at: '2026-08-01T00:00:00',
  subjects_count: 0,
  assignments_count: 0,
  exams_count: 0,
  notes_count: 0,
  attendance_count: 0,
};

const baseSchedule: SemesterSchedule = {
  semester_id: 1,
  default_timings: [
    { id: 10, label: 'Period 1', start_time: '09:00', end_time: '09:50', kind: 'class', sort_order: 0 },
    { id: 11, label: 'Period 2', start_time: '09:50', end_time: '10:40', kind: 'class', sort_order: 1 },
    { id: 12, label: 'Tea Break', start_time: '10:40', end_time: '11:00', kind: 'break', sort_order: 2 },
  ],
  day_overrides: {},
  non_teaching_days: [],
  effective_by_day: {
    0: [
      { id: 10, label: 'Period 1', start_time: '09:00', end_time: '09:50', kind: 'class', sort_order: 0 },
      { id: 11, label: 'Period 2', start_time: '09:50', end_time: '10:40', kind: 'class', sort_order: 1 },
      { id: 12, label: 'Tea Break', start_time: '10:40', end_time: '11:00', kind: 'break', sort_order: 2 },
    ],
  },
};

describe('Customisable Timetable Schedule & Motion Preferences', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('adds, inserts, duplicates, reorders, and validates overlapping periods', async () => {
    const onSaveSchedule = vi.fn().mockResolvedValue(baseSchedule);
    render(
      <PeriodScheduleEditor
        schedule={baseSchedule}
        semesters={[mockSemester]}
        viewedSemester={mockSemester}
        onSaveSchedule={onSaveSchedule}
        onCopySemesterSchedule={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    // Add a new class period (suggests previous end_time 11:00)
    fireEvent.click(screen.getByRole('button', { name: /Add period/i }));
    expect(screen.getByLabelText('Period 4 name')).toHaveValue('Period 3');

    // Add a break
    fireEvent.click(screen.getByRole('button', { name: /Add break/i }));
    expect(screen.getByLabelText('Period 5 name')).toHaveValue('Break 2');

    // Move Period 3 up before Tea Break
    fireEvent.click(screen.getByRole('button', { name: /Move Period 3 up/i }));
    expect(screen.getByLabelText('Period 3 name')).toHaveValue('Period 3');

    // Duplicate Period 1
    fireEvent.click(screen.getByRole('button', { name: /Duplicate Period 1/i }));
    expect(screen.getByLabelText('Period 2 name')).toHaveValue('Period 1 (Copy)');

    // Delete the duplicate
    fireEvent.click(screen.getByRole('button', { name: /Delete Period 1 \(Copy\)/i }));
    expect(screen.queryByDisplayValue('Period 1 (Copy)')).toBeNull();

    // Auto-align timings resolves any gaps/overlaps after reordering
    fireEvent.click(screen.getByRole('button', { name: /Auto-align timings/i }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('detects overlap and invalid end_time in validateScheduleRows', () => {
    const errs = validateScheduleRows([
      { label: 'P1', start_time: '09:00', end_time: '10:00', kind: 'class', sort_order: 0 },
      { label: 'P2', start_time: '09:30', end_time: '10:30', kind: 'class', sort_order: 1 },
      { label: '', start_time: '11:00', end_time: '10:30', kind: 'class', sort_order: 2 },
    ]);
    expect(errs.some((e) => e.includes('Overlap'))).toBe(true);
    expect(errs.some((e) => e.includes('Period name cannot be empty'))).toBe(true);
    expect(errs.some((e) => e.includes('End time'))).toBe(true);
  });

  it('generates an editable preview via Quick Schedule Builder and asks confirmation before replacing', () => {
    render(
      <PeriodScheduleEditor
        schedule={baseSchedule}
        semesters={[mockSemester]}
        viewedSemester={mockSemester}
        onSaveSchedule={vi.fn()}
        onCopySemesterSchedule={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Quick schedule builder/i }));
    fireEvent.click(screen.getByRole('button', { name: '60m' }));
    fireEvent.click(screen.getByRole('button', { name: /Generate preview/i }));

    expect(screen.getByText(/Preview \(8 entries\)/i)).toBeInTheDocument();

    // First click asks for confirmation before overwriting existing rows
    fireEvent.click(screen.getByRole('button', { name: /Apply generated schedule/i }));
    expect(screen.getByRole('button', { name: /Confirm replace current schedule/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm replace current schedule/i }));
    expect(screen.getByDisplayValue('Period 6')).toBeInTheDocument();
  });

  it('prompts reassignment modal when saving a schedule that affects existing ClassSessions', async () => {
    vi.spyOn(api.sessions, 'impactCheck').mockResolvedValue({
      affected_sessions: [
        {
          id: 99,
          subject_id: 5,
          subject_code: 'CS501',
          day_of_week: 0,
          start_time: '14:00',
          end_time: '14:50',
          session_type: 'Lecture',
          reason: 'Period removed or timing no longer covers class slot',
        },
      ],
    });
    const onSaveSchedule = vi.fn().mockResolvedValue(baseSchedule);

    render(
      <PeriodScheduleEditor
        schedule={baseSchedule}
        semesters={[mockSemester]}
        viewedSemester={mockSemester}
        onSaveSchedule={onSaveSchedule}
        onCopySemesterSchedule={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Save schedule/i }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /Affected timetable classes/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Confirm & save schedule/i }));
    await waitFor(() => {
      expect(onSaveSchedule).toHaveBeenCalledWith(
        expect.objectContaining({
          reassignments: [expect.objectContaining({ session_id: 99, action: 'reassign' })],
        })
      );
    });
  });

  it('allows switching Motion preference in Settings > Appearance', () => {
    const onChangeMotion = vi.fn();
    render(
      <ToastProvider>
        <SettingsPage
          settings={{
            student_name: 'Sam',
            attendance_target: '75',
            attendance_threshold: '75',
            week_start: 'monday',
            theme: 'light',
          }}
          currentTheme="light"
          activeSection="appearance"
          motionPreference="system"
          onChangeMotion={onChangeMotion}
          onToggleTheme={vi.fn()}
          onUpdateSettings={vi.fn()}
          onResetDemoData={vi.fn()}
        />
      </ToastProvider>
    );

    const reducedBtn = screen.getByRole('radio', { name: 'Reduced motion' });
    fireEvent.click(reducedBtn);
    expect(onChangeMotion).toHaveBeenCalledWith('reduced');

    const fullBtn = screen.getByRole('radio', { name: 'Full motion' });
    fireEvent.click(fullBtn);
    expect(onChangeMotion).toHaveBeenCalledWith('full');
  });
});
