import { expect, test } from '@playwright/test';

const headers = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test('Manage Semesters opens Classes -> Semesters, creates a semester, and preserves existing academic records', async ({
  page,
  request,
}) => {
  // Seed existing academic records (semester, subject, attendance, official GPA/CGPA)
  const semRes = await request.post('/api/semesters', {
    headers,
    data: { name: 'Baseline Semester' },
  });
  expect(semRes.ok()).toBeTruthy();
  const baseSem = await semRes.json();
  expect((await request.post(`/api/semesters/${baseSem.id}/activate`, { headers })).ok()).toBeTruthy();

  const subRes = await request.post('/api/subjects', {
    headers,
    data: {
      semester_id: baseSem.id,
      name: 'Distributed Systems',
      code: 'CS420',
      credits: 4,
      color: '#5b5ff0',
    },
  });
  expect(subRes.ok()).toBeTruthy();
  const subject = await subRes.json();

  const attRes = await request.post('/api/attendance', {
    headers,
    data: {
      semester_id: baseSem.id,
      subject_id: subject.id,
      date: '2026-12-16',
      status: 'present',
      session_name: 'Lecture 1',
    },
  });
  expect(attRes.ok()).toBeTruthy();

  const recRes = await request.put(`/api/performance/semesters/${baseSem.id}/record`, {
    headers,
    data: {
      official_gpa: 8.75,
      official_cgpa: 8.5,
      official_earned_credits: 20,
      official_attempted_credits: 20,
      is_official_confirmed: true,
    },
  });
  expect(recRes.ok()).toBeTruthy();
  expect((await request.post('/api/profile/skip-onboarding', { headers })).ok()).toBeTruthy();

  await page.goto('/');

  // 1. Open header semester switcher and click "Manage semesters"
  await page.getByRole('button', { name: 'Switch semester' }).click();
  await page.getByRole('button', { name: 'Manage semesters' }).click();

  // Verify Classes -> Semesters opened (not Academic Rules)
  await expect(page.getByRole('complementary').getByRole('button', { name: /^Classes/i })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(page.getByRole('tab', { name: 'Semesters' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Academic Rules & Regulations')).toHaveCount(0);

  // 2. Click visible "Add semester" button, fill form, and save
  const addSemBtn = page.getByRole('button', { name: 'Add semester' });
  await expect(addSemBtn).toBeVisible();
  await addSemBtn.click();

  const semForm = page.locator('#sem-form');
  await expect(semForm).toBeVisible();
  await semForm.locator('input[type="text"]').first().fill('Semester 6');
  await page.locator('button[form="sem-form"][type="submit"]').click();

  // Confirm new semester appears in both the list and the header semester switcher
  await expect(page.getByText('Semester 6').first()).toBeVisible();
  await page.getByRole('button', { name: 'Switch semester' }).click();
  await expect(
    page.getByRole('menu', { name: 'Semester switcher' }).getByRole('menuitem', { name: /Semester 6/i })
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // 3. Reload and confirm persistence + existing records preserved
  await page.reload();
  await page.getByRole('button', { name: 'Switch semester' }).click();
  await expect(
    page.getByRole('menu', { name: 'Semester switcher' }).getByRole('menuitem', { name: /Semester 6/i })
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // Verify existing records in Baseline Semester are preserved
  const subjectsAfter = await (await request.get(`/api/subjects?semester_id=${baseSem.id}`)).json();
  expect(subjectsAfter.some((s: any) => s.code === 'CS420')).toBe(true);
  const attAfter = await (await request.get(`/api/attendance?semester_id=${baseSem.id}`)).json();
  expect(attAfter.length).toBe(1);
  const recAfter = await (await request.get(`/api/performance/semesters/${baseSem.id}/record`)).json();
  expect(recAfter.official_gpa).toBe(8.75);
  expect(recAfter.official_cgpa).toBe(8.5);

  // 4. Verify Command Palette "Manage Semesters" & "Create New Semester" open Classes -> Semesters
  await page.getByRole('button', { name: /Search CampusOS/i }).click();
  const searchInput = page.getByPlaceholder('Search courses, assignments, exams, notes...');
  await searchInput.fill('Create New Semester');
  await page.getByRole('button', { name: /Create New Semester/i }).click();
  await expect(page.getByRole('tab', { name: 'Semesters' })).toHaveAttribute('aria-selected', 'true');

  // 5. Verify Academic Rules remains accessible from Settings
  await page.getByRole('complementary').getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'Academic Rules' }).click();
  await expect(page.getByText('Academic Rules & Regulations')).toBeVisible();
});
