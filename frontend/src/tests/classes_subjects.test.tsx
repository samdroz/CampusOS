import '@testing-library/jest-dom/vitest';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ClassesPage } from '../pages/ClassesPage';
import type { Subject } from '../types';

const subjects: Subject[] = [
  { id: 1, semester_id: 1, name: 'Zoology', code: 'AA101', credits: 2, subject_type: 'theory', color: '#6366F1', created_at: '', updated_at: '' },
  { id: 2, semester_id: 1, name: 'Algebra', code: 'ZZ101', credits: 4, subject_type: 'theory', color: '#6366F1', created_at: '', updated_at: '' },
  { id: 3, semester_id: 1, name: 'Zoology Lab', code: 'AA101', credits: 1.5, subject_type: 'lab', color: '#6366F1', created_at: '', updated_at: '' },
];

const noop = async () => {};
function Harness({ onUpdateSubject = noop }: { onUpdateSubject?: (id: number, data: any) => Promise<void> }) {
  const [selected, setSelected] = useState<number | null>(null);
  return <ClassesPage activeTab="subjects" onChangeTab={() => {}} viewedSemester={null}
    subjects={subjects} sessions={[]} periodTimings={[]} assignments={[]} exams={[]} notes={[]}
    attendanceRecords={[]} attendanceSummary={null} internalBreakdowns={[]}
    selectedSubjectId={selected} onSelectSubject={setSelected}
    onCreateSession={noop} onUpdateSession={noop} onDeleteSession={noop} onSaveTimings={noop}
    onCreateSubject={noop} onUpdateSubject={onUpdateSubject} onDeleteSubject={noop}
    onRefreshData={noop} onNotify={() => {}} />;
}

describe('Classes subject controls', () => {
  beforeEach(() => localStorage.clear());

  it('opens the edit drawer immediately in detail view and saves zero credits', async () => {
    const onUpdateSubject = vi.fn().mockResolvedValue(undefined);
    render(<Harness onUpdateSubject={onUpdateSubject} />);
    fireEvent.click(screen.getByRole('button', { name: /AA101 · Theory.*Zoology/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit subject' }));
    const drawer = screen.getByRole('dialog', { name: 'Edit subject' });
    expect(within(drawer).getByLabelText('Subject name')).toHaveValue('Zoology');
    fireEvent.change(within(drawer).getByLabelText('Credits'), { target: { value: '0' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save subject' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onUpdateSubject).toHaveBeenCalledWith(1, expect.objectContaining({ credits: 0 }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to subjects' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sorts by name, code and numerical credits in either direction and remembers the preference', () => {
    const { unmount } = render(<Harness />);
    const names = () => screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    const sort = screen.getByLabelText('Sort by');
    expect(names()).toEqual(['Algebra', 'Zoology', 'Zoology Lab']);
    for (const [value, expected] of [
      ['name-desc', ['Zoology Lab', 'Zoology', 'Algebra']],
      ['code-asc', ['Zoology', 'Zoology Lab', 'Algebra']],
      ['code-desc', ['Algebra', 'Zoology', 'Zoology Lab']],
      ['credits-asc', ['Zoology Lab', 'Zoology', 'Algebra']],
      ['credits-desc', ['Algebra', 'Zoology', 'Zoology Lab']],
    ] as const) {
      fireEvent.change(sort, { target: { value } });
      expect(names()).toEqual(expected);
    }
    expect(screen.getByText('AA101 · Theory')).toBeVisible();
    expect(screen.getByText('AA101 · Lab')).toBeVisible();
    unmount();
    render(<Harness />);
    expect(screen.getByLabelText('Sort by')).toHaveValue('credits-desc');
    expect(names()).toEqual(['Algebra', 'Zoology', 'Zoology Lab']);
  });
});


