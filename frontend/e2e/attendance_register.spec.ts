import { test, expect } from '@playwright/test';

const CSRF = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test.describe('Attendance Register Regression (Progress → Attendance)', () => {
  test('pagination (30 entries), session names, cancel/confirm delete, reload persistence, re-markable Today session, and archived read-only', async ({
    page,
    request,
  }) => {
    // Use a deterministic fixed clock: Friday 2026-12-11 at 10:00 UTC (well past 00:15 in every timezone)
    const FIXED_DATE_ISO = '2026-12-11';
    const FIXED_CLOCK = new Date('2026-12-11T10:00:00Z');

    await page.clock.install({ time: FIXED_CLOCK });

    // Ensure fresh profile onboarding is skipped (idempotent if acceptance.spec.ts ran first)
    const profRes = await request.get('/api/profile');
    const prof = await profRes.json();
    if (!prof.onboarding_completed) {
      await request.post('/api/profile/skip-onboarding', { headers: CSRF });
    }

    // Create a disposable semester and subject
    const semRes = await request.post('/api/semesters', {
      headers: CSRF,
      data: {
        name: `QA Register ${Date.now()}`,
        semester_number: 9,
        set_as_current: true,
      },
    });
    expect(semRes.ok()).toBeTruthy();
    const sem = await semRes.json();

    const subRes = await request.post('/api/subjects', {
      headers: CSRF,
      data: {
        semester_id: sem.id,
        name: 'Register Verification',
        code: 'REG101',
        credits: 3.0,
      },
    });
    expect(subRes.ok()).toBeTruthy();
    const sub = await subRes.json();

    // Schedule the completed session on all weekdays (0..6) so backend /api/dashboard
    // returns it regardless of the host machine's calendar day, while page.clock controls
    // the browser's date and time deterministically.
    for (let dow = 0; dow <= 6; dow++) {
      const sesRes = await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: sub.id,
          day_of_week: dow,
          start_time: '00:05',
          end_time: '00:15',
          session_type: 'Lecture',
          room: 'QA-1',
        },
      });
      expect(sesRes.ok()).toBeTruthy();
    }

    // Seed 29 historical entries (oldest 2026-11-01 is 'absent', rest 'present')
    for (let i = 1; i <= 29; i++) {
      const day = String(i).padStart(2, '0');
      const attRes = await request.post('/api/attendance', {
        headers: CSRF,
        data: {
          subject_id: sub.id,
          date: `2026-11-${day}`,
          status: i === 1 ? 'absent' : 'present',
          session_name: `Lecture #${i}`,
        },
      });
      expect(attRes.ok()).toBeTruthy();
    }

    // 1. Open Today and mark the scheduled session Present
    await page.addInitScript(() => sessionStorage.setItem('campusos_session_started', 'true'));
    await page.goto('/');
    await expect(page.getByText('REG101').first()).toBeVisible();
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(1);
    await page.getByRole('button', { name: /^Present$/i }).first().click({ force: true });
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(0);

    // 2. Navigate to Progress → Attendance
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    await expect(page.getByText('Attendance register (30)')).toBeVisible();

    // Verify 29/30 eligible (96.7%) before deleting the oldest absent record
    await expect(page.getByText('29/30')).toBeVisible();

    // Initially only 25 rows should be rendered, with "Show more (5 remaining)"
    const rows = page.locator('[data-testid^="attendance-row-"]');
    await expect(rows).toHaveCount(25);
    const showMoreBtn = page.getByRole('button', { name: /Show more \(5 remaining\)/i });
    await expect(showMoreBtn).toBeVisible();

    // 3. Click Show more to reach the 26th and oldest entries
    await showMoreBtn.click();
    await expect(rows).toHaveCount(30);
    await expect(page.getByText('Lecture #1', { exact: true })).toBeVisible();

    // 4. Cancel deletion once on the oldest entry (2026-11-01, Lecture #1)
    const oldestDeleteBtn = page.getByRole('button', {
      name: /Delete attendance for REG101 on 2026-11-01 \(Lecture #1\)/i,
    });
    await oldestDeleteBtn.click();
    const confirmDialog = page.getByRole('dialog', { name: /Delete attendance entry\?/i });
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Lecture #1');
    await confirmDialog.getByRole('button', { name: /^Cancel$/i }).click();
    await expect(confirmDialog).toHaveCount(0);
    await expect(page.getByText('Attendance register (30)')).toBeVisible();
    await expect(page.getByText('Lecture #1', { exact: true })).toBeVisible();

    // 5. Confirm deletion of the oldest absent entry
    await oldestDeleteBtn.click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: /^Delete$/i }).click();
    await expect(page.getByText('Attendance register (29)')).toBeVisible();
    await expect(page.getByText('Lecture #1', { exact: true })).toHaveCount(0);
    // Deleting the sole absent entry updates totals to 29/29 (100%)
    await expect(page.getByText('29/29')).toBeVisible();

    // 6. Reload and verify deletion persisted
    await page.reload();
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    await expect(page.getByText('Attendance register (29)')).toBeVisible();
    await page.getByRole('button', { name: /Show more \(4 remaining\)/i }).click();
    await expect(page.getByText('Lecture #1', { exact: true })).toHaveCount(0);
    await expect(page.getByText('29/29')).toBeVisible();

    // 7. Delete today's scheduled session entry ("Lecture 00:05") and confirm Today shows Mark again
    const todayDeleteBtn = page.getByRole('button', {
      name: new RegExp(`Delete attendance for REG101 on ${FIXED_DATE_ISO} \\(Lecture 00:05\\)`, 'i'),
    });
    await todayDeleteBtn.click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: /^Delete$/i }).click();
    await expect(page.getByText('Attendance register (28)')).toBeVisible();

    await page.getByRole('complementary').getByRole('button', { name: /Today/i }).click();
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(1);

    // 8. Archive semester and verify Delete button is read-only (disabled)
    await request.post(`/api/semesters/${sem.id}/archive`, { headers: CSRF });
    await page.reload();
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    await expect(page.getByText('Attendance register (28)')).toBeVisible();
    const firstDeleteBtn = page.locator('button[aria-label^="Delete attendance for"]').first();
    await expect(firstDeleteBtn).toBeDisabled();
  });
});
