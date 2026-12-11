import { test, expect } from '@playwright/test';

const CSRF = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test.describe('Local Calendar Date & Same-Day Session Matching', () => {
  test.describe('Asia/Kolkata at 01:00 a.m.', () => {
    test.use({ timezoneId: 'Asia/Kolkata' });

    test('uses local IST date (2026-12-12) and Saturday timetable at 01:00 a.m. Saturday IST', async ({
      page,
      request,
    }) => {
      // 2026-12-11T19:30:00Z === Saturday 2026-12-12T01:00:00+05:30 (IST), while UTC is still Friday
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

      const friSub = await (
        await request.post('/api/subjects', {
          headers: CSRF,
          data: { semester_id: sem.id, name: 'Friday Physics', code: 'FRI101', credits: 3.0 },
        })
      ).json();
      const satSub = await (
        await request.post('/api/subjects', {
          headers: CSRF,
          data: { semester_id: sem.id, name: 'Saturday Chemistry', code: 'SAT202', credits: 3.0 },
        })
      ).json();

      // Give Friday (dow=4) and Saturday (dow=5) different timetables
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: friSub.id,
          day_of_week: 4,
          start_time: '00:05',
          end_time: '00:15',
          session_type: 'Lecture',
          room: 'FRI-R1',
        },
      });
      await request.post('/api/sessions', {
        headers: CSRF,
        data: {
          subject_id: satSub.id,
          day_of_week: 5,
          start_time: '00:05',
          end_time: '00:15',
          session_type: 'Lab',
          room: 'SAT-L1',
        },
      });

      await page.addInitScript(() => sessionStorage.setItem('campusos_session_started', 'true'));
      await page.goto('/');

      // 0. Today MUST show Saturday's class (SAT202), NOT Friday's (FRI101)
      await expect(page.getByText('SAT202').first()).toBeVisible();
      await expect(page.getByText('FRI101')).toHaveCount(0);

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

      // 4. Today quick mark saves Saturday's class (SAT202) to date "2026-12-12"
      await page.getByRole('complementary').getByRole('button', { name: /Today/i }).click();
      await expect(page.locator('span:text-is("Mark")')).toHaveCount(1);
      await page.getByRole('button', { name: /^Present$/i }).first().click({ force: true });
      await expect(page.locator('span:text-is("Mark")')).toHaveCount(0);

      const records = await (
        await request.get(`/api/attendance?semester_id=${sem.id}&subject_id=${satSub.id}`)
      ).json();
      expect(records).toHaveLength(1);
      expect(records[0].date).toBe('2026-12-12');
      expect(records[0].session_name).toBe('Lab 00:05');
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

    // Mark both LEG202 sessions so 3 rows exist (legacy "Regular Class" + 2 real sessions)
    await request.post('/api/attendance', {
      headers: CSRF,
      data: { subject_id: legDouble.id, date: FIXED_DATE_ISO, status: 'present', session_name: 'Lecture 00:50' },
    });
    await request.post('/api/attendance', {
      headers: CSRF,
      data: { subject_id: legDouble.id, date: FIXED_DATE_ISO, status: 'absent', session_name: 'Lab 01:05' },
    });

    // Reload so the client fetches the two newly seeded LEG202 session records
    await page.reload();

    // Progress → Attendance must flag the overlapping legacy "Regular Class" row and let student resolve it
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    const legacyAlert = page.getByRole('alert');
    await expect(legacyAlert).toContainText(/1 legacy 'Regular Class' entry/i);
    await expect(page.getByText('Legacy · review')).toBeVisible();

    // Verify exact LEG202 totals BEFORE deleting the extra legacy "Regular Class" entry: 2/3 (66.7%)
    const beforeSummary = await (
      await request.get(`/api/attendance/summary?semester_id=${sem.id}`)
    ).json();
    const leg202Before = beforeSummary.subjects.find((s: any) => s.subject_id === legDouble.id);
    expect(leg202Before.attended).toBe(2);
    expect(leg202Before.total_eligible).toBe(3);
    expect(leg202Before.percentage).toBe(66.7);
    await expect(page.getByText('66.7%', { exact: true })).toBeVisible();
    await expect(page.getByText('Attended 2 of 3')).toBeVisible();

    await page.getByRole('button', { name: new RegExp(`Review & delete LEG202 \\(${FIXED_DATE_ISO}\\)`, 'i') }).click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: /^Delete$/i }).click();
    await expect(page.getByText('Legacy · review')).toHaveCount(0);
    await expect(legacyAlert).toHaveCount(0);

    // Verify exact LEG202 totals AFTER deleting "Regular Class": 1/2 (50%) and both named sessions preserved
    await expect(page.getByText('50%', { exact: true })).toBeVisible();
    await expect(page.getByText('Attended 1 of 2')).toBeVisible();
    await expect(page.getByText('Lecture 00:50', { exact: true })).toBeVisible();
    await expect(page.getByText('Lab 01:05', { exact: true })).toBeVisible();

    const afterSummary = await (
      await request.get(`/api/attendance/summary?semester_id=${sem.id}`)
    ).json();
    const leg202After = afterSummary.subjects.find((s: any) => s.subject_id === legDouble.id);
    expect(leg202After.attended).toBe(1);
    expect(leg202After.total_eligible).toBe(2);
    expect(leg202After.percentage).toBe(50);

    const remainingLeg202 = await (
      await request.get(`/api/attendance?semester_id=${sem.id}&subject_id=${legDouble.id}`)
    ).json();
    expect(remainingLeg202.map((r: any) => r.session_name).sort()).toEqual(['Lab 01:05', 'Lecture 00:50']);
  });
});
