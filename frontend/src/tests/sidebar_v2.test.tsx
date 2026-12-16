import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  computeAttendanceBadge,
  computeTodayAndUpNext,
  computeWorkDueCount,
  formatBadgeCount,
} from '../utils/sidebarMetrics';
import { Sidebar } from '../components/Sidebar';
import { PageTransition } from '../components/PageTransition';
import { Assignment, CalendarEvent, ClassSession, Exam, OverallAttendanceSummary } from '../types';

const makeSession = (overrides: Partial<ClassSession> = {}): ClassSession => ({
  id: 1,
  subject_id: 10,
  semester_id: 1,
  day_of_week: 2, // Wednesday
  start_time: '10:00',
  end_time: '10:50',
  room: 'Room 204',
  session_type: 'Lecture',
  subject_name: 'Data Structures',
  subject_code: 'CS201',
  ...overrides,
});

describe('Sidebar v2 Live Metrics & Edge Cases', () => {
  it('displays genuine 0% attendance when eligible records exist and hides only when 0 eligible', () => {
    const zeroAtt: OverallAttendanceSummary = {
      total_attended: 0,
      total_absent: 4,
      total_excused: 0,
      total_cancelled: 1,
      total_eligible: 4,
      overall_percentage: 0,
      is_warning: true,
      warning_threshold: 75,
      subjects: [],
    };
    const badge = computeAttendanceBadge(zeroAtt, 75);
    expect(badge).not.toBeNull();
    expect(badge?.label).toBe('0% att.');
    expect(badge?.tier).toBe('low');
    expect(badge?.ariaLabel).toContain('0 percent');

    const emptyAtt: OverallAttendanceSummary = {
      ...zeroAtt,
      total_absent: 0,
      total_eligible: 0,
      overall_percentage: null,
    };
    expect(computeAttendanceBadge(emptyAtt, 75)).toBeNull();
  });

  it('uses unrounded percentage for attendance threshold comparisons', () => {
    const base: OverallAttendanceSummary = {
      total_attended: 0,
      total_absent: 0,
      total_excused: 0,
      total_cancelled: 0,
      total_eligible: 10,
      overall_percentage: 74.9,
      is_warning: true,
      warning_threshold: 75,
      subjects: [],
    };
    expect(computeAttendanceBadge(base, 75)?.tier).toBe('low');
    expect(computeAttendanceBadge(base, 75)?.label).toBe('75% att.');

    expect(computeAttendanceBadge({ ...base, overall_percentage: 75.0 }, 75)?.tier).toBe('warning');
    expect(computeAttendanceBadge({ ...base, overall_percentage: 79.9 }, 75)?.tier).toBe('warning');
    expect(computeAttendanceBadge({ ...base, overall_percentage: 80.0 }, 75)?.tier).toBe('good');
  });

  it('caps large badge counts at 99+ and hides zero counts', () => {
    expect(formatBadgeCount(0)).toBeNull();
    expect(formatBadgeCount(-2)).toBeNull();
    expect(formatBadgeCount(5)).toBe('5');
    expect(formatBadgeCount(99)).toBe('99');
    expect(formatBadgeCount(100)).toBe('99+');
  });

  it('counts incomplete assignments and upcoming exams within 3-day window', () => {
    const now = new Date('2026-12-16T10:00:00');
    const assignments: Assignment[] = [
      {
        id: 1,
        subject_id: 1,
        title: 'Due today',
        due_date: '2026-12-16',
        priority: 'high',
        status: 'todo',
        created_at: '',
        updated_at: '',
        is_overdue: false,
      },
      {
        id: 2,
        subject_id: 1,
        title: 'Done',
        due_date: '2026-12-16',
        priority: 'high',
        status: 'completed',
        created_at: '',
        updated_at: '',
        is_overdue: false,
      },
      {
        id: 3,
        subject_id: 1,
        title: 'Next week',
        due_date: '2026-12-25',
        priority: 'low',
        status: 'todo',
        created_at: '',
        updated_at: '',
        is_overdue: false,
      },
    ];
    const exams: Exam[] = [
      {
        id: 1,
        subject_id: 1,
        title: 'Midterm',
        exam_date: '2026-12-18',
        start_time: '09:00',
        created_at: '',
        days_remaining: 2,
        is_imminent: true,
        is_past: false,
      },
    ];
    expect(computeWorkDueCount(assignments, exams, now)).toBe(2);
  });

  it('handles upcoming, ongoing, back-to-back, cancelled, holiday, and invalid durations safely', () => {
    // 2026-12-16 is Wednesday (day_of_week = 2)
    const s1 = makeSession({ id: 1, start_time: '09:00', end_time: '10:00', subject_name: 'Algorithms', room: '' });
    const s2 = makeSession({ id: 2, start_time: '10:00', end_time: '11:30', subject_name: 'Operating Systems Lab', room: 'Lab 3' });
    const invalidZero = makeSession({ id: 3, start_time: '12:00', end_time: '12:00', subject_name: 'Broken Slot' });
    const invalidBad = makeSession({ id: 4, start_time: 'bad', end_time: '13:00', subject_name: 'Bad Time' });

    // Before first class (08:30): upcoming s1, missing venue -> null
    const before = computeTodayAndUpNext({
      sessions: [s1, s2, invalidZero, invalidBad],
      now: new Date('2026-12-16T08:30:00'),
    });
    expect(before.todayRemainingCount).toBe(2);
    expect(before.upNext.state).toBe('upcoming');
    if (before.upNext.state === 'upcoming') {
      expect(before.upNext.subjectName).toBe('Algorithms');
      expect(before.upNext.venue).toBeNull();
      expect(before.upNext.progress).toBeCloseTo(0.5, 2);
    }

    // Exact boundary 10:00 (back-to-back): switches immediately to ongoing s2 (90 min custom duration)
    const boundary = computeTodayAndUpNext({
      sessions: [s1, s2],
      now: new Date('2026-12-16T10:00:00'),
    });
    expect(boundary.upNext.state).toBe('ongoing');
    if (boundary.upNext.state === 'ongoing') {
      expect(boundary.upNext.subjectName).toBe('Operating Systems Lab');
      expect(boundary.upNext.minsLeft).toBe(90);
      expect(boundary.upNext.progress).toBe(0);
    }

    // Cancelled s1 at 08:30 -> shows cancelled state with s2 as next
    const cancelledEvent: CalendarEvent = {
      id: 99,
      semester_id: 1,
      subject_id: 10,
      title: 'Cancelled',
      event_type: 'cancelled_session',
      event_date: '2026-12-16',
      start_time: '09:00',
      is_all_day: false,
      created_at: '',
      updated_at: '',
    };
    const cancelled = computeTodayAndUpNext({
      sessions: [s1, s2],
      calendarEvents: [cancelledEvent],
      now: new Date('2026-12-16T08:30:00'),
    });
    expect(cancelled.todayRemainingCount).toBe(1);
    expect(cancelled.upNext.state).toBe('cancelled');
    if (cancelled.upNext.state === 'cancelled') {
      expect(cancelled.upNext.nextSubjectName).toBe('Operating Systems Lab');
    }

    // Holiday overrides everything
    const holidayEvent: CalendarEvent = {
      id: 100,
      semester_id: 1,
      title: 'Founders Day',
      event_type: 'holiday',
      event_date: '2026-12-16',
      is_all_day: true,
      created_at: '',
      updated_at: '',
    };
    const holiday = computeTodayAndUpNext({
      sessions: [s1, s2],
      calendarEvents: [holidayEvent],
      now: new Date('2026-12-16T08:30:00'),
    });
    expect(holiday.todayRemainingCount).toBe(0);
    expect(holiday.upNext.state).toBe('holiday');
  });
});

describe('Sidebar v2 & PageTransition UI', () => {
  it('renders permanently visible collapse toggle (>=44px) and Quick add keyboard menu', () => {
    const onQuickAdd = vi.fn();
    const onToggleCollapse = vi.fn();
    render(
      <Sidebar
        currentSection="today"
        collapsed={false}
        onToggleCollapse={onToggleCollapse}
        onSelectSection={vi.fn()}
        onQuickAdd={onQuickAdd}
        studentName="A very long student name that should truncate cleanly"
      />
    );

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(collapseBtn.className).toContain('min-w-[44px]');
    expect(collapseBtn.className).toContain('min-h-[44px]');
    fireEvent.click(collapseBtn);
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);

    const quickAddBtn = screen.getByRole('button', { name: 'Quick add' });
    fireEvent.keyDown(quickAddBtn, { key: 'ArrowDown' });
    expect(screen.getByRole('menu', { name: 'Quick add menu' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Task' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Exam' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Note' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Event' })).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Event' }));
    expect(onQuickAdd).toHaveBeenCalledWith('event');
  });

  it('applies campus-page-enter transition class on PageTransition', () => {
    const { container } = render(
      <PageTransition pageKey="work">
        <div>Work content</div>
      </PageTransition>
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('campus-page-enter');
  });
});
