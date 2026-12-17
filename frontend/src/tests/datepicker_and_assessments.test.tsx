import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DatePicker } from '../components/ui/DatePicker';
import { ProgressPage } from '../pages/ProgressPage';
import { AssessmentSchemeBundle, Semester, Subject } from '../types';

const mockSem: Semester = {
  id: 1,
  name: 'Semester 5',
  semester_number: 5,
  status: 'active',
  is_current: true,
  is_legacy_migrated: false,
  is_historical_only: false,
  created_at: '2026-08-01T00:00:00',
  updated_at: '2026-08-01T00:00:00',
  subjects_count: 2,
  assignments_count: 0,
  exams_count: 0,
  notes_count: 0,
  attendance_count: 0,
};

const mockSubjects: Subject[] = [
  {
    id: 1,
    semester_id: 1,
    name: 'Operating Systems',
    code: 'CS501',
    credits: 4,
    color: '#2F3A8F',
    category: 'theory',
    created_at: '2026-08-01T00:00:00',
    updated_at: '2026-08-01T00:00:00',
  },
  {
    id: 2,
    semester_id: 1,
    name: 'OS Lab',
    code: 'CS502',
    credits: 2,
    color: '#2E7D5B',
    category: 'lab',
    created_at: '2026-08-01T00:00:00',
    updated_at: '2026-08-01T00:00:00',
  },
];

describe('DatePicker Viewport-Aware Portal & Dynamic Assessment Table', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders DatePicker calendar in document.body portal and clamps within viewport edges', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 500, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true });

    render(
      <div style={{ width: 200, overflowX: 'auto' }} data-testid="drawer-container">
        <DatePicker value="2026-12-10" onChange={vi.fn()} ariaLabel="End date" />
      </div>
    );

    const triggerBtn = screen.getByRole('button', { name: /Open calendar for End date/i });
    vi.spyOn(triggerBtn.parentElement!, 'getBoundingClientRect').mockReturnValue({
      left: 350,
      right: 480,
      top: 520,
      bottom: 560,
      width: 130,
      height: 40,
      x: 350,
      y: 520,
      toJSON: () => {},
    });

    fireEvent.click(triggerBtn);

    const dialog = await screen.findByRole('dialog', { name: /End date calendar/i });
    expect(dialog.parentElement).toBe(document.body);
    const leftVal = parseFloat(dialog.style.left);
    const topVal = parseFloat(dialog.style.top);
    expect(leftVal).toBeGreaterThanOrEqual(12);
    expect(leftVal + 288).toBeLessThanOrEqual(500 - 12);
    expect(topVal).toBeGreaterThanOrEqual(12);

    // Escape closes calendar
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /End date calendar/i })).toBeNull();
    });
  });

  it('renders dynamic assessment columns per scheme and groups Theory vs Lab separately', () => {
    const bundle: AssessmentSchemeBundle = {
      semester_id: 1,
      schemes: [],
      templates: [],
      resolved_by_subject: {
        1: {
          source: 'semester',
          scheme: {
            id: 10,
            calculation_method: 'sum_applicable',
            final_max_marks: 150,
            rounding_mode: 'half_up',
            manual_final_only: false,
            components: [
              { id: 101, name: 'Internal 1', component_type: 'exam', max_marks: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 0 },
              { id: 102, name: 'Internal 2', component_type: 'exam', max_marks: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 1 },
              { id: 103, name: 'Internal 3', component_type: 'exam', max_marks: 50, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 2 },
            ],
          },
        },
        2: {
          source: 'category',
          scheme: {
            id: 11,
            subject_category: 'lab',
            calculation_method: 'sum_applicable',
            final_max_marks: 100,
            rounding_mode: 'half_up',
            manual_final_only: false,
            components: [
              { id: 201, name: 'Lab Record', component_type: 'lab', max_marks: 40, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 0 },
              { id: 202, name: 'Viva', component_type: 'viva', max_marks: 60, is_required: true, is_included: true, is_enabled: true, is_archived: false, sort_order: 1 },
            ],
          },
        },
      },
    };

    render(
      <ProgressPage
        activeTab="marks"
        onChangeTab={vi.fn()}
        viewedSemester={mockSem}
        semesters={[mockSem]}
        subjects={mockSubjects}
        attendanceRecords={[]}
        attendanceSummary={null}
        internalBreakdowns={[]}
        internalAssessments={[
          {
            id: 1,
            semester_id: 1,
            subject_id: 1,
            component_id: 101,
            title: 'Internal 1',
            category: 'exam',
            max_marks: 50,
            obtained_marks: 0,
            status: 'graded',
            counts_toward_internal: true,
            is_official: false,
            created_at: '2026-09-01',
            updated_at: '2026-09-01',
          },
        ]}
        assessmentBundle={bundle}
        performanceSummary={null}
        academicRecord={null}
        subjectResults={[]}
        gradesStatus="ready"
        onNavigateToday={vi.fn()}
        onCreateAttendance={vi.fn()}
        onUpdateAttendance={vi.fn()}
        onRefreshData={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    // Dynamic columns present; hardcoded Assignment absent
    expect(screen.getByText('Internal 1')).toBeInTheDocument();
    expect(screen.getByText('Internal 2')).toBeInTheDocument();
    expect(screen.getByText('Internal 3')).toBeInTheDocument();
    expect(screen.getByText('Lab Record')).toBeInTheDocument();
    expect(screen.getByText('Viva')).toBeInTheDocument();
    expect(screen.queryByText('Assignment')).toBeNull();

    // Zero marks rendered as 0/50 (not Add)
    expect(screen.getByRole('button', { name: '0/50' })).toBeInTheDocument();
    // Configure assessments button visible
    expect(screen.getByRole('button', { name: /Configure assessments/i })).toBeInTheDocument();
  });
});
