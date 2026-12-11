import { test, expect } from '@playwright/test';

const CSRF = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test.describe('Local Calendar Date & Same-Day Session Matching', () => {
  test.describe('Asia/Kolkata at 01:00 a.m.', () => {
    test.use({ timezoneId: 'Asia/Kolkata' });

    test('uses local IST date (2026-12-12) for Today quick mark, attendance drawer, Quick Add, and Work', async ({
      page,
      request,
    }) => {
      // 2026-12-11T19:30:00Z === 2026-12-12T01:00:00+05:30 (IST)
      await page.clock.install({ time: new Date('2026-12-11T19:30:00Z') });

      const prof = await (await request.get('/api/profile')).json();
      if (!prof.onboarding_completed) {
        await request.post('/api/profile/skip-onboarding', { headers: CSRF });
      }

      const sem = await (
        await request.post('/api/semesters', {
          headers: CSRF,
          data: { name: `QA IST ${Date.now()}`, semester_number: 10, set_as_current: true },
        })
      ).json();

      const sub = await (
        await request.post('/api/subjects', {
          headers: CSRF,
          data: { semester_id: sem.id, name: 'Timezone Lab', code: 'TZ101', credits: 2.0 },
        })
      ).json();

      // Schedule a completed session on all weekdays (00:05–00:15) so backend returns it any day
      for (let dow = 0; dow <= 6; dow++) {
        await request.post('/api/sessions', {
          headers: CSRF,
          data: {
            subject_id: sub.id,
            day_of_week: dow,
            start_time: '00:05',
            end_time: '00:15',
            session_type: 'Lecture',
            room: 'TZ-1',
          },
        });
      }

      await page.addInitScript(() => sessionStorage.setItem('campusos_session_started', 'true'));
      await page.goto('/');

      // 1. Progress → Attendance manual drawer defaults to 12/12/2026 (IST), not 11/12/2026 (UTC)
      await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
      await page.getByRole('button', { name: /Record attendance/i }).click();
      const attDrawer = page.getByRole('dialog');
      await expect(attDrawer.locator('input').first()).toHaveValue('12/12/2026');
      await page.keyboard.press('Escape');

      // 2. Quick Add → Record attendance defaults to 12/12/2026 (IST)
      await page.getByRole('button', { name: /^Add$/i }).click();
      await page.getByRole('menuitem', { name: /Attendance/i }).click();
      const quickDrawer = page.getByRole('dialog');
      await expect(quickDrawer.locator('input').first()).toHaveValue('12/12/2026');
      await page.keyboard.press('Escape');

      // 3. Work → Add assignment defaults to 2026-12-12 + 3 days = 15/12/2026
      await page.getByRole('complementary').locator('button[title="Work"]').click();
      await page.getByRole('button', { name: /Add assignment/i }).first().click();
      const workDrawer = page.getByRole('dialog');
      await expect(workDrawer.getByRole('textbox').nth(1)).toHaveValue('15/12/2026');
      await page.keyboard.press('Escape');

      // 4. Today quick mark saves date "2026-12-12"
      await page.getByRole('complementary').getByRole('button', { name: /Today/i }).click();
      await expect(page.locator('span:text-is("Mark")')).toHaveCount(1);
      await page.getByRole('button', { name: /^Present$/i }).first().click({ force: true });
      await expect(page.locator('span:text-is("Mark")')).toHaveCount(0);

      const records = await (
        await request.get(`/api/attendance?semester_id=${sem.id}&subject_id=${sub.id}`)
      ).json();
      expect(records).toHaveLength(1);
      expect(records[0].date).toBe('2026-12-12');
    });
  });

  test('marks two same-day sessions independently, persists across reload, deletes only first, and handles legacy records', async ({
    page,
    request,
  }) => {
    const FIXED_DATE_ISO = '2026-12-11';
    await page.clock.install({ time: new Date('2026-12-11T10:00:00Z') });

    const prof = await (await request.get('/api/profile')).json();
    if (!prof.onboarding_completed) {
      await request.post('/api/profile/skip-onboarding', { headers: CSRF });
    }

    const sem = await (
      await request.post('/api/semesters', {
        headers: CSRF,
        data: { name: `QA SameDay ${Date.now()}`, semester_number: 11, set_as_current: true },
      })
    ).json();

    const sub = await (
      await request.post('/api/subjects', {
        headers: CSRF,
        data: { semester_id: sem.id, name: 'Operating Systems', code: 'SES101', credits: 4.0 },
      })
    ).json();

    // Schedule two completed sessions for the SAME subject on the same day across all weekdays
    for (let dow = 0; dow <= 6; dow++) {
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: sub.id,
          day_of_week: dow,
          start_time: '00:05',
          end_time: '00:15',
          session_type: 'Lecture',
          room: 'R1',
        },
      });
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: sub.id,
          day_of_week: dow,
          start_time: '00:20',
          end_time: '00:30',
          session_type: 'Lab',
          room: 'L1',
        },
      });
    }

    await page.addInitScript(() => sessionStorage.setItem('campusos_session_started', 'true'));
    await page.goto('/');

    // Both sessions start unmarked
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(2);

    // Mark first (Lecture 00:05) Present → second (Lab 00:20) stays unmarked
    await page.getByRole('button', { name: /^Present$/i }).nth(0).click({ force: true });
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(1);

    // Mark second (Lab 00:20) Absent → both marked
    await page.getByRole('button', { name: /^Absent$/i }).nth(1).click({ force: true });
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(0);

    // Reload and verify persistence
    await page.reload();
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(0);

    // Check Progress → Attendance shows both entries (1/2, 50%)
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    await expect(page.getByText('Attendance register (2)')).toBeVisible();
    await expect(page.getByText('1/2')).toBeVisible();
    await expect(page.getByText('Lecture 00:05', { exact: true })).toBeVisible();
    await expect(page.getByText('Lab 00:20', { exact: true })).toBeVisible();

    // Delete ONLY the first entry (Lecture 00:05)
    await page
      .getByRole('button', {
        name: new RegExp(`Delete attendance for SES101 on ${FIXED_DATE_ISO} \\(Lecture 00:05\\)`, 'i'),
      })
      .click();
    const confirmDialog = page.getByRole('dialog', { name: /Delete attendance entry\?/i });
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: /^Delete$/i }).click();
    await expect(page.getByText('Attendance register (1)')).toBeVisible();
    await expect(page.getByText('0/1')).toBeVisible();

    // Return to Today → ONLY the first session becomes unmarked (1 Mark dot)
    await page.getByRole('complementary').getByRole('button', { name: /Today/i }).click();
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(1);

    // Legacy pre-fix record compatibility check:
    // - A single scheduled subject (LEG101) with a generic "Regular Class" record IS treated as marked
    // - A two-session subject (LEG202) with a generic "Regular Class" record leaves BOTH sessions markable
    const legSingle = await (
      await request.post('/api/subjects', {
        headers: CSRF,
        data: { semester_id: sem.id, name: 'Legacy Single', code: 'LEG101', credits: 2.0 },
      })
    ).json();
    const legDouble = await (
      await request.post('/api/subjects', {
        headers: CSRF,
        data: { semester_id: sem.id, name: 'Legacy Double', code: 'LEG202', credits: 2.0 },
      })
    ).json();

    for (let dow = 0; dow <= 6; dow++) {
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: legSingle.id,
          day_of_week: dow,
          start_time: '00:35',
          end_time: '00:45',
          session_type: 'Lecture',
        },
      });
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: legDouble.id,
          day_of_week: dow,
          start_time: '00:50',
          end_time: '01:00',
          session_type: 'Lecture',
        },
      });
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: legDouble.id,
          day_of_week: dow,
          start_time: '01:05',
          end_time: '01:15',
          session_type: 'Lab',
        },
      });
    }

    await request.post('/api/attendance', {
      headers: CSRF,
      data: {
        subject_id: legSingle.id,
        date: FIXED_DATE_ISO,
        status: 'present',
        session_name: 'Regular Class',
      },
    });
    await request.post('/api/attendance', {
      headers: CSRF,
      data: {
        subject_id: legDouble.id,
        date: FIXED_DATE_ISO,
        status: 'present',
        session_name: 'Regular Class',
      },
    });

    await page.reload();
    // Expected unmarked count = 1 (SES101 Lecture 00:05) + 0 (LEG101 covered by legacy) + 2 (LEG202 both remain markable) = 3
    await expect(page.locator('span:text-is("Mark")')).toHaveCount(3);
  });
});
