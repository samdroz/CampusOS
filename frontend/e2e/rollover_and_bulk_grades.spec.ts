import { expect, test } from '@playwright/test';

const headers = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test('Semester rollover and bulk official grade entry work end-to-end with persistence and rollback', async ({
  page,
  request,
}) => {
  // 1. Seed source semester with subjects, timetable, attendance, and multi-attempt grades
  const semRes = await request.post('/api/semesters', {
    headers,
    data: { name: 'Source Sem 5', set_as_current: true },
  });
  expect(semRes.ok()).toBeTruthy();
  const srcSem = await semRes.json();
  expect((await request.post(`/api/semesters/${srcSem.id}/activate`, { headers })).ok()).toBeTruthy();

  const sub1 = await (
    await request.post('/api/subjects', {
      headers,
      data: { semester_id: srcSem.id, name: 'Machine Learning', code: 'CS501', credits: 4 },
    })
  ).json();
  const sub2 = await (
    await request.post('/api/subjects', {
      headers,
      data: { semester_id: srcSem.id, name: 'Cloud Systems', code: 'CS502', credits: 3 },
    })
  ).json();

  expect(
    (
      await request.post('/api/sessions', {
        headers,
        data: {
          subject_id: sub1.id,
          day_of_week: 0,
          start_time: '09:00',
          end_time: '09:50',
          room: 'Room 301',
          session_type: 'Lecture',
        },
      })
    ).ok()
  ).toBeTruthy();

  expect(
    (
      await request.post('/api/attendance', {
        headers,
        data: {
          semester_id: srcSem.id,
          subject_id: sub1.id,
          date: '2026-12-17',
          status: 'present',
          session_name: 'Lecture',
        },
      })
    ).ok()
  ).toBeTruthy();

  // Multi-attempt results on sub1
  expect(
    (
      await request.post('/api/performance/results', {
        headers,
        data: {
          semester_id: srcSem.id,
          subject_id: sub1.id,
          grade_letter: 'C',
          grade_point: 6.0,
          notes: 'First attempt note',
          is_official: true,
        },
      })
    ).ok()
  ).toBeTruthy();
  expect(
    (
      await request.post('/api/performance/results', {
        headers,
        data: {
          semester_id: srcSem.id,
          subject_id: sub1.id,
          grade_letter: 'B+',
          grade_point: 8.5,
          is_official: true,
        },
      })
    ).ok()
  ).toBeTruthy();

  expect((await request.post('/api/profile/skip-onboarding', { headers })).ok()).toBeTruthy();

  await page.goto('/');

  // 2. Test Bulk Official Grade Entry under Progress -> Grades
  await page.getByRole('complementary').getByRole('button', { name: /^Progress/i }).click();
  await page.getByRole('tab', { name: 'Grades' }).click();
  await page.getByRole('button', { name: 'Bulk grade entry' }).click();

  const bulkDrawer = page.getByRole('dialog', { name: 'Bulk Official Grade Entry' });
  await expect(bulkDrawer).toBeVisible();
  await expect(bulkDrawer.getByText('2 attempts recorded')).toBeVisible();

  // Verify prefilled latest official grade on CS501 and enter invalid grade on CS502
  await expect(bulkDrawer.getByLabel('Grade letter for CS501')).toHaveValue('B+');
  await bulkDrawer.getByLabel('Grade letter for CS502').fill('A');
  await bulkDrawer.getByLabel('Grade points for CS502').fill('-2');
  await bulkDrawer.getByRole('button', { name: /Save Changed/i }).click();
  await expect(bulkDrawer.getByText(/between 0 and 1000/i)).toBeVisible();

  // Fix CS502 (leave outcome Unconfirmed -> must not earn credits) and select Attempt #1 on CS501 to update it, then save
  await bulkDrawer.getByLabel('Grade points for CS502').fill('9.25');
  await expect(bulkDrawer.getByLabel('Outcome for CS502')).toHaveValue('unconfirmed');
  await bulkDrawer.getByLabel('Attempt for CS501').selectOption({ index: 0 });
  await bulkDrawer.getByLabel('Grade letter for CS501').fill('B');
  await bulkDrawer.getByLabel('Grade points for CS501').fill('7.5');
  await bulkDrawer.getByRole('button', { name: /Save Changed \(2\)/i }).click();
  await expect(bulkDrawer).toBeHidden();

  await expect(page.getByText('A (9.25)', { exact: true })).toBeVisible();
  await expect(page.getByText('B (7.5)', { exact: true })).toBeVisible();

  // Verify Clear preserves the attempt rather than deleting it
  await page.getByRole('button', { name: 'Bulk grade entry' }).click();
  await expect(bulkDrawer).toBeVisible();
  await bulkDrawer.locator('[data-testid="bulk-row-CS502"]').getByRole('button', { name: 'Clear' }).click();
  await bulkDrawer.getByRole('button', { name: /Save Changed \(1\)/i }).click();
  await expect(bulkDrawer).toBeHidden();
  const cs502Results = await (await request.get(`/api/performance/results?semester_id=${srcSem.id}&subject_id=${sub2.id}`)).json();
  expect(cs502Results.length).toBe(1);
  expect(cs502Results[0].grade_letter).toBeNull();
  expect(cs502Results[0].grade_point).toBeNull();

  // 3. Test Semester Rollover under Classes -> Semesters
  await page.getByRole('complementary').getByRole('button', { name: /^Classes/i }).click();
  await page.getByRole('tab', { name: 'Semesters' }).click();
  await page.getByRole('button', { name: 'Create from existing semester' }).click();

  const rolloverDrawer = page.getByRole('dialog', { name: 'Create from existing semester' });
  await expect(rolloverDrawer).toBeVisible();
  await expect(rolloverDrawer.getByLabel('Rollover preview')).toContainText('2 will be copied');

  // Unchecking Copy subjects disables Copy timetable and clarifies dependency
  await rolloverDrawer.getByLabel(/Copy subjects/i).uncheck();
  await expect(rolloverDrawer.getByLabel(/Copy timetable/i)).toBeDisabled();
  await expect(rolloverDrawer.getByText(/Timetable entries require copied subjects/i)).toBeVisible();

  // Re-enable both and create Rollover Sem 6 (leaving Source Sem 5 active)
  await rolloverDrawer.getByRole('checkbox', { name: /^Copy subjects/i }).check();
  await rolloverDrawer.getByLabel(/Copy timetable/i).check();
  await rolloverDrawer.getByLabel('New semester name').fill('Rollover Sem 6');
  await rolloverDrawer.getByRole('button', { name: 'Create semester' }).click();
  await expect(rolloverDrawer).toBeHidden();

  // Verify Rollover Sem 6 appears in switcher & copied subjects exist, while Source Sem 5 remains active
  await page.reload();
  await page.getByRole('button', { name: 'Switch semester' }).click();
  const switcherMenu = page.getByRole('menu', { name: 'Semester switcher' });
  await expect(switcherMenu.getByRole('menuitem', { name: /Rollover Sem 6/i })).toBeVisible();
  await expect(switcherMenu.getByRole('menuitem', { name: /Source Sem 5.*Active/i })).toBeVisible();
});

test('Bulk grade entry shows saved outcome vs rule suggestion, supports undo, and flags conflicts', async ({
  page,
  request,
}) => {
  const reg = await (
    await request.post('/api/regulations', {
      headers,
      data: {
        name: 'Rule Outcome Scale',
        mode: 'advanced',
        rules: {
          mode: 'advanced',
          grading_scale: {
            scale_type: 'points',
            max_scale: 10.0,
            grade_mappings: [
              { letter: 'A', grade_point: 9.0, is_passing: true, counts_in_gpa: true },
              { letter: 'F', grade_point: 0.0, is_passing: false, counts_in_gpa: true },
            ],
            missing_grade_policy: 'exclude',
          },
          gpa_strategy: 'credit_weighted',
          cgpa_strategy: 'cumulative_credit_weighted',
          failed_subject_policy: 'include_zero',
        },
      },
    })
  ).json();

  const verId = reg.versions[0].id;
  const sem = await (
    await request.post('/api/semesters', {
      headers,
      data: { name: 'Rule Outcome Term', regulation_version_id: verId, set_as_current: true },
    })
  ).json();
  expect((await request.post(`/api/semesters/${sem.id}/activate`, { headers })).ok()).toBeTruthy();

  const sub = await (
    await request.post('/api/subjects', {
      headers,
      data: { semester_id: sem.id, name: 'Signals', code: 'EC301', credits: 4 },
    })
  ).json();

  // Seed an existing unconfirmed attempt
  await request.post('/api/performance/results', {
    headers,
    data: {
      semester_id: sem.id,
      subject_id: sub.id,
      grade_letter: 'Z',
      grade_point: 5.0,
      result_status: 'pending',
      is_passed: null,
      is_official: true,
    },
  });

  expect((await request.post('/api/profile/skip-onboarding', { headers })).ok()).toBeTruthy();

  await page.goto('/');
  await page.getByRole('complementary').getByRole('button', { name: /^Progress/i }).click();
  await page.getByRole('tab', { name: 'Grades' }).click();

  // 1. Edit existing unconfirmed attempt to mapped 'F' WITHOUT applying suggestion
  await page.getByRole('button', { name: 'Bulk grade entry' }).click();
  const bulkDrawer = page.getByRole('dialog', { name: 'Bulk Official Grade Entry' });
  const row = bulkDrawer.locator('[data-testid="bulk-row-EC301"]');
  await bulkDrawer.getByLabel('Grade letter for EC301').fill('F');
  await bulkDrawer.getByLabel('Grade points for EC301').fill('0');

  await expect(row.getByText('Saved: Unconfirmed')).toBeVisible();
  await expect(row.getByText('Rule suggests: Failed')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Apply Failed' })).toBeVisible();
  await expect(row.getByText('Failed (Rule)')).toHaveCount(0);

  await bulkDrawer.getByRole('button', { name: /Save Changed \(1\)/i }).click();
  await expect(bulkDrawer).toBeHidden();

  // Saved outcome must still be pending/unconfirmed
  const afterGradeOnly = await (
    await request.get(`/api/performance/results?semester_id=${sem.id}&subject_id=${sub.id}`)
  ).json();
  expect(afterGradeOnly[0].grade_letter).toBe('F');
  expect(afterGradeOnly[0].is_passed).toBeNull();
  expect(afterGradeOnly[0].result_status).toBe('pending');

  // 2. Reopen, stage Apply Failed, test Undo outcome, then re-apply and save
  await page.getByRole('button', { name: 'Bulk grade entry' }).click();
  await expect(row.getByText('Saved: Unconfirmed')).toBeVisible();
  await row.getByRole('button', { name: 'Apply Failed' }).click();
  await expect(row.getByText('Staged: Failed')).toBeVisible();
  await row.getByRole('button', { name: 'Undo outcome' }).click();
  await expect(row.getByText('Saved: Unconfirmed')).toBeVisible();

  await row.getByRole('button', { name: 'Apply Failed' }).click();
  await bulkDrawer.getByRole('button', { name: /Save Changed \(1\)/i }).click();
  await expect(bulkDrawer).toBeHidden();

  await page.reload();
  await page.getByRole('complementary').getByRole('button', { name: /^Progress/i }).click();
  await page.getByRole('tab', { name: 'Grades' }).click();
  await expect(page.getByText('Failed / Arrear')).toBeVisible();

  // 3. Edit failed attempt to passing 'A' -> conflict flagged until Apply Passed is clicked
  await page.getByRole('button', { name: 'Bulk grade entry' }).click();
  await expect(row.getByText('Saved: Failed')).toBeVisible();
  await bulkDrawer.getByLabel('Grade letter for EC301').fill('A');
  await bulkDrawer.getByLabel('Grade points for EC301').fill('9');
  await expect(row.getByText(/Existing outcome \(failed\) conflicts with new grade/i)).toBeVisible();
  await bulkDrawer.getByRole('button', { name: /Save Changed \(1\)/i }).click();
  await expect(bulkDrawer).toBeVisible();

  await row.getByRole('button', { name: 'Apply Passed' }).click();
  await expect(row.getByText('Staged: Passed')).toBeVisible();
  await bulkDrawer.getByRole('button', { name: /Save Changed \(1\)/i }).click();
  await expect(bulkDrawer).toBeHidden();

  const afterResolve = await (
    await request.get(`/api/performance/results?semester_id=${sem.id}&subject_id=${sub.id}`)
  ).json();
  expect(afterResolve[0].grade_letter).toBe('A');
  expect(afterResolve[0].is_passed).toBe(true);
  expect(afterResolve[0].result_status).toBe('passed');
});
