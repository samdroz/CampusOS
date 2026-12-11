import { test, expect } from '@playwright/test';

const CSRF = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test.describe('Manual Attendance Drawer: Session Name, Save Lock & Error Feedback', () => {
  test('supports distinct same-day sessions, blocks duplicates with inline error, locks Save while in flight, and works in Quick Add', async ({
    page,
    request,
  }) => {
    await page.clock.install({ time: new Date('2026-12-11T10:00:00Z') });

    const prof = await (await request.get('/api/profile')).json();
    if (!prof.onboarding_completed) {
      await request.post('/api/profile/skip-onboarding', { headers: CSRF });
    }

    const sem = await (
      await request.post('/api/semesters', {
        headers: CSRF,
        data: { name: `QA Manual ${Date.now()}`, semester_number: 12, set_as_current: true },
      })
    ).json();

    await request.post('/api/subjects', {
      headers: CSRF,
      data: { semester_id: sem.id, name: 'Computer Networks', code: 'NET101', credits: 3.0 },
    });

    await page.addInitScript(() => sessionStorage.setItem('campusos_session_started', 'true'));
    await page.goto('/');
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();

    // 1. Record first manual session: "Morning Lecture"
    await page.getByRole('button', { name: /Record attendance/i }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel(/Session name/i).fill('Morning Lecture');
    await drawer.getByRole('button', { name: /^Save$/i }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page.getByText('Attendance register (1)')).toBeVisible();
    await expect(page.getByText('Morning Lecture', { exact: true })).toBeVisible();

    // 2. Record second distinct session on the same subject & date: "Afternoon Lab"
    await page.getByRole('button', { name: /Record attendance/i }).click();
    await drawer.getByLabel(/Session name/i).fill('Afternoon Lab');
    await drawer.getByRole('button', { name: /^Save$/i }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page.getByText('Attendance register (2)')).toBeVisible();
    await expect(page.getByText('Afternoon Lab', { exact: true })).toBeVisible();

    // 3. Try exact duplicate ("Morning Lecture") → visible inline error, drawer stays open, Save re-enabled
    await page.getByRole('button', { name: /Record attendance/i }).click();
    await drawer.getByLabel(/Session name/i).fill('Morning Lecture');
    await drawer.getByRole('button', { name: /^Save$/i }).click();
    const alert = drawer.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/already recorded/i);
    await expect(drawer.getByRole('button', { name: /^Save$/i })).toBeEnabled();
    await expect(page.getByText('Attendance register (2)')).toBeVisible();

    // 4. Correct session name & verify Save lock prevents double-submit while request is in flight
    let postCount = 0;
    await page.route('**/api/attendance', async (route) => {
      if (route.request().method() === 'POST') {
        postCount += 1;
        await new Promise((r) => setTimeout(r, 350));
      }
      await route.continue();
    });

    await drawer.getByLabel(/Session name/i).fill('Evening Tutorial');
    await expect(alert).toHaveCount(0);
    const saveBtn = drawer.getByRole('button', { name: /^Save$/i });
    await saveBtn.click();
    await expect(drawer.getByRole('button', { name: /Saving\.\.\./i })).toBeDisabled();
    await expect(drawer).toHaveCount(0);
    expect(postCount).toBe(1);
    await expect(page.getByText('Attendance register (3)')).toBeVisible();
    await expect(page.getByText('Evening Tutorial', { exact: true })).toBeVisible();

    // Remove route delay for Quick Add duplicate test
    await page.unroute('**/api/attendance');

    // 5. Quick Add → Attendance also exposes Session name and surfaces duplicate inline error
    await page.getByRole('button', { name: /^Add$/i }).click();
    await page.getByRole('menuitem', { name: /Attendance/i }).click();
    const quickDrawer = page.getByRole('dialog');
    await quickDrawer.getByLabel(/Session name/i).fill('Morning Lecture');
    await quickDrawer.getByRole('button', { name: /^Save$/i }).click();
    await expect(quickDrawer.getByRole('alert')).toContainText(/already recorded/i);
    await expect(quickDrawer.getByRole('button', { name: /^Save$/i })).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Attendance register (3)')).toBeVisible();
  });
});
