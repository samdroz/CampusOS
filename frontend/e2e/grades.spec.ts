import { expect, test } from '@playwright/test';

const headers = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test('Progress Grades saves official results and semester GPA without losing existing data', async ({ page, request }) => {
  const semesterResponse = await request.post('/api/semesters', {
    headers,
    data: { name: 'Transcript semester' },
  });
  expect(semesterResponse.ok()).toBeTruthy();
  const semester = await semesterResponse.json();
  expect((await request.post(`/api/semesters/${semester.id}/activate`, { headers })).ok()).toBeTruthy();

  const subjectResponse = await request.post('/api/subjects', {
    headers,
    data: { semester_id: semester.id, name: 'Algorithms', code: 'CS410', credits: 3.5, color: '#2563eb' },
  });
  expect(subjectResponse.ok()).toBeTruthy();
  const subject = await subjectResponse.json();
  const recordUrl = `/api/performance/semesters/${semester.id}/record`;
  const resultsUrl = `/api/performance/results?semester_id=${semester.id}`;
  const existingRecord = {
    official_gpa: 8.125,
    official_cgpa: 8.25,
    official_earned_credits: 18,
    official_attempted_credits: 21.5,
    official_internal_marks_note: 'Transcript on file',
    is_official_confirmed: true,
    is_historical_rounded: true,
    notes: 'Imported transcript metadata',
  };
  expect((await request.put(recordUrl, { headers, data: existingRecord })).ok()).toBeTruthy();
  const existingResult = {
    subject_id: subject.id,
    grade_letter: 'B',
    grade_point: 7.125,
    internal_marks_obtained: 38.125,
    internal_marks_max: 50,
    total_marks_obtained: 78.125,
    total_marks_max: 100,
    canonical_course_key: 'ALGORITHMS',
    exam_date: '2026-08-01',
    notes: 'Prior attempt',
    is_official: true,
    result_status: 'passed',
    is_passed: true,
  };
  expect((await request.post('/api/performance/results', { headers, data: existingResult })).ok()).toBeTruthy();
  expect((await request.post('/api/profile/skip-onboarding', { headers })).ok()).toBeTruthy();

  await page.goto('/');
  await page.getByRole('complementary').getByRole('button', { name: /^Progress/i }).click();
  await page.getByRole('tab', { name: 'Grades' }).click();
  await expect(page.getByText('B (7.125)', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Record Official GPA / CGPA' }).click();
  const recordForm = page.getByRole('dialog', { name: 'Official Semester Record' });
  const gpa = recordForm.getByLabel('Official GPA', { exact: true });
  const cgpa = recordForm.getByLabel('Official CGPA', { exact: true });
  await expect(gpa).toHaveValue('8.125');
  await expect(cgpa).toHaveValue('8.25');
  await gpa.fill('9.125');
  await cgpa.fill('8.875');
  await recordForm.getByRole('button', { name: 'Save Official Record' }).click();
  await expect(page.getByText('CGPA 8.875', { exact: true })).toBeVisible();
  expect(await (await request.get(recordUrl)).json()).toMatchObject({
    ...existingRecord, official_gpa: 9.125, official_cgpa: 8.875,
  });

  await page.getByRole('button', { name: 'Edit CS410 attempt 1' }).click();
  const editForm = page.getByRole('dialog', { name: 'Edit Subject Result' });
  await editForm.getByLabel('Grade Letter (Optional)').fill('B+');
  await editForm.getByRole('button', { name: 'Save Result' }).click();
  await expect(page.getByText('B+ (7.125)', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add Subject Result' }).click();
  const addForm = page.getByRole('dialog', { name: 'Record Subject Result' });
  await addForm.getByLabel('Grade Letter (Optional)').fill('A');
  await addForm.getByLabel('Grade Point (Optional)').fill('9.25');
  await addForm.getByLabel('Official Institutional Result').check();
  await addForm.getByRole('button', { name: 'Save Result' }).click();
  await expect(page.getByText('A (9.25)', { exact: true })).toBeVisible();
  expect(await (await request.get(resultsUrl)).json()).toMatchObject([
    { ...existingResult, grade_letter: 'B+', attempt_number: 1 },
    { subject_id: subject.id, grade_letter: 'A', grade_point: 9.25, is_official: true, attempt_number: 2 },
  ]);

  await page.reload();
  await page.getByRole('button', { name: /Search CampusOS/ }).click();
  await page.getByPlaceholder('Search courses, assignments, exams, notes...').fill('GPA');
  await page.getByRole('button', { name: /Progress · Grades/ }).click();
  await expect(page.getByRole('tab', { name: 'Grades' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('CGPA 8.875', { exact: true })).toBeVisible();
  await expect(page.getByText('A (9.25)', { exact: true })).toBeVisible();

  const nextSemester = await request.post('/api/semesters', { headers, data: { name: 'Next term' } });
  expect(nextSemester.ok()).toBeTruthy();
  expect((await request.post(`/api/semesters/${(await nextSemester.json()).id}/activate`, { headers })).ok()).toBeTruthy();
  expect((await request.post(`/api/semesters/${semester.id}/archive`, { headers })).ok()).toBeTruthy();
  await page.reload();
  await page.getByRole('button', { name: 'Switch semester' }).click();
  await page.getByRole('menuitem', { name: /Transcript semester/ }).click();
  await page.getByRole('complementary').getByRole('button', { name: /^Progress/i }).click();
  await page.getByRole('tab', { name: 'Grades' }).click();
  await expect(page.getByText('A (9.25)', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record Official GPA / CGPA' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add Subject Result' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Edit CS410 attempt 1' })).toHaveCount(0);
});
