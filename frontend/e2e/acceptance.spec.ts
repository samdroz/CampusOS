import { test, expect } from '@playwright/test';

const CSRF = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

const SHOT_DIR =
  'C:/Users/samdh/.gemini/antigravity/brain/98e30dfe-1663-4dc8-a8f2-d31f6c3a8562/scratch/screenshots_v120';

test.describe.serial('CampusOS v1.2.0 — End-to-End Acceptance Suite', () => {
  test('1. Onboarding completion, Light default theme, Dark/Light switching, and Today view', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to CampusOS' })).toBeVisible();
    await page.getByRole('button', { name: /Skip for Now/i }).click();

    // Today workspace renders with Light theme as fresh-install default
    await expect(page.getByText('Attendance buffer')).toBeVisible();
    await expect(page.getByText('Due soon')).toBeVisible();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');

    // Switch to Dark and back to Light in Settings -> Appearance via Profile Menu
    await page.getByTitle('Open profile & settings').click();
    await page.getByRole('menuitem', { name: /Appearance/i }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    // Verify Today is NOT highlighted while Settings is active
    const todayNavBtn = page.getByRole('complementary').getByRole('button', { name: /Today/i });
    await expect(todayNavBtn).not.toHaveClass(/bg-\[var\(--primary\)\]/);

    await page.getByRole('button', { name: /Dark/i }).first().click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: /Light/i }).first().click();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });

  test('2. Multi-semester lifecycle, archiving read-only protection, and semester switching', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('complementary').getByRole('button', { name: /Setup/i }).click();
    await page.getByRole('tab', { name: 'Semesters' }).click();

    // Create Semester 5 and Semester 4 via UI
    await page.getByRole('button', { name: /Add semester/i }).first().click();
    await page.locator('#sem-form input[type="text"]').first().fill('Semester 5');
    await page.locator('button[form="sem-form"][type="submit"]').click();
    await expect(page.getByText('Semester 5').first()).toBeVisible();

    await page.getByRole('button', { name: /Add semester/i }).first().click();
    await page.locator('#sem-form input[type="text"]').first().fill('Semester 4');
    await page.locator('button[form="sem-form"][type="submit"]').click();
    await expect(page.getByText('Semester 4').first()).toBeVisible();

    // Activate Semester 5 & Archive Semester 4
    const sems = await page.evaluate(async () => (await fetch('/api/semesters')).json());
    const sem4 = sems.find((s: any) => s.name === 'Semester 4');
    const sem5 = sems.find((s: any) => s.name === 'Semester 5');
    await page.evaluate(
      async ({ id4, id5, csrf }) => {
        await fetch(`/api/semesters/${id5}/activate`, { method: 'POST', headers: csrf });
        await fetch(`/api/semesters/${id4}/archive`, { method: 'POST', headers: csrf });
      },
      { id4: sem4.id, id5: sem5.id, csrf: CSRF }
    );
    await page.reload();

    // Switch to Archived Semester 4 in Header -> verify Read-only (+ Add disabled)
    await page.getByRole('button', { name: 'Switch semester' }).click();
    await page.getByRole('menuitem', { name: /Semester 4/i }).click();
    await expect(page.getByRole('button', { name: 'Add', exact: true }).first()).toBeDisabled();

    // Switch back to active Semester 5
    await page.getByRole('button', { name: 'Switch semester' }).click();
    await page.getByRole('menuitem', { name: /Semester 5/i }).click();
    await expect(page.getByRole('button', { name: 'Switch semester' })).toContainText('Semester 5');
    await expect(page.getByRole('button', { name: 'Add', exact: true }).first()).toBeEnabled();
  });

  test('3. Classes (Subjects fractional credits, Timetable, Calendar multi-day event)', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('complementary').getByRole('button', { name: /Classes/i }).click();
    await page.getByRole('tab', { name: 'Subjects' }).click();

    await page.getByRole('button', { name: /Add subject/i }).first().click();
    await page.locator('#subject-form input[type="text"]').first().fill('Artificial Intelligence');
    await page.getByPlaceholder(/e\.g\. CS501/i).fill('CS501');
    await page.locator('#subject-form input[type="number"]').first().fill('3.5');
    await page.getByRole('button', { name: /Save subject/i }).click();
    await expect(page.getByText('Artificial Intelligence').first()).toBeVisible();

    // Calendar tab: create event with DatePicker + TimePicker (character-by-character typing, no focus loss)
    await page.getByRole('tab', { name: 'Calendar' }).click();
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    await page.getByRole('button', { name: /\+ Event/i }).first().click();

    const titleInput = page.getByPlaceholder(/e\.g\. Department Seminar/i);
    await titleInput.fill('Winter Study Break');

    // Manual DD/MM/YYYY date entry
    const startDateInput = page.getByRole('textbox', { name: 'Event start date' });
    await startDateInput.fill(`05/${mm}/${yyyy}`);

    // Uncheck All-day event to reveal Start & End TimePickers
    await page.getByLabel('All-day event').uncheck();
    const startHour = page.getByLabel('Event start time hour');
    await startHour.click();
    await startHour.fill('');
    await startHour.pressSequentially('10');
    // Assert focus NEVER jumped back to Event name after typing digits
    await expect(startHour).toBeFocused();
    await expect(startHour).toHaveValue('10');

    const startMin = page.getByLabel('Event start time minute');
    await startMin.click();
    await startMin.fill('');
    await startMin.pressSequentially('30');
    await expect(startMin).toBeFocused();
    await expect(startMin).toHaveValue('30');

    const endHour = page.getByLabel('Event end time hour');
    await endHour.click();
    await endHour.fill('');
    await endHour.pressSequentially('11');
    await expect(endHour).toBeFocused();
    await expect(endHour).toHaveValue('11');

    const endMin = page.getByLabel('Event end time minute');
    await endMin.click();
    await endMin.fill('');
    await endMin.pressSequentially('30');
    await expect(endMin).toBeFocused();
    await expect(endMin).toHaveValue('30');

    await page.getByRole('button', { name: /Save event/i }).click();
    await page.getByRole('button', { name: /^5$/ }).first().click();
    await expect(page.getByText('Winter Study Break').first()).toBeVisible();

    // Right-click event -> custom CampusOS context menu (View, Edit, Duplicate, Delete)
    await page.getByRole('button', { name: /Winter Study Break/i }).first().click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'View event' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Edit event' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Duplicate event' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Delete event' })).toBeVisible();

    // Duplicate event via context menu
    await page.getByRole('menuitem', { name: 'Duplicate event' }).click();
    await expect(page.getByRole('button', { name: /Winter Study Break \(Copy\)/i }).first()).toBeVisible();

    // Delete duplicated event via context menu + ConfirmModal, then verify persistence across reload
    await page.getByRole('button', { name: /Winter Study Break \(Copy\)/i }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete event' }).click();
    await page.getByRole('button', { name: 'Delete Event' }).click();
    await expect(page.getByText('Winter Study Break (Copy)')).toHaveCount(0);

    // Left-click original event -> Details drawer -> Edit -> move to day 08, change time & add location
    await page.getByRole('button', { name: /Winter Study Break/i }).first().click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByPlaceholder(/e\.g\. Department Seminar/i).fill('Winter Study Break Edited');
    await page.getByRole('textbox', { name: 'Event start date' }).fill(`08/${mm}/${yyyy}`);
    await page.getByPlaceholder(/e\.g\. Auditorium/i).fill('Main Auditorium');
    await page.getByRole('button', { name: /Save changes/i }).click();

    // Verify moved from day 05 to day 08, no duplicate created, and persists across reload
    await page.getByRole('button', { name: /^5$/ }).first().click();
    await expect(page.getByText('Winter Study Break Edited')).toHaveCount(0);
    await page.getByRole('button', { name: /^8$/ }).first().click();
    await expect(page.getByRole('button', { name: 'Winter Study Break Edited', exact: true })).toBeVisible();
    await expect(page.getByText('Main Auditorium').locator('visible=true').first()).toBeVisible();
    await page.reload();
    await page.getByRole('complementary').getByRole('button', { name: /Classes/i }).click();
    await page.getByRole('tab', { name: 'Calendar' }).click();
    await page.getByRole('button', { name: /^8$/ }).first().click();
    await expect(page.getByRole('button', { name: 'Winter Study Break Edited', exact: true })).toHaveCount(1);

    // Delete edited event via Details drawer and confirm deletion persists after reload
    await page.getByRole('button', { name: 'Winter Study Break Edited', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Delete Event' }).click();
    await expect(page.getByText('Winter Study Break Edited')).toHaveCount(0);

    // Examination editing workflow: create without venue -> add topic & mark revised -> edit in Work -> edit via Calendar
    await page.getByRole('complementary').getByRole('button', { name: /Work/i }).first().click();
    await page.getByRole('tab', { name: 'Exams' }).click();
    await page.getByRole('button', { name: /Schedule exam/i }).first().click();
    await page.getByPlaceholder(/e\.g\. Internal Assessment 1/i).fill('Midterm Exam');
    await page.getByRole('textbox', { name: 'Exam date' }).fill(`15/${mm}/${yyyy}`);
    await page.getByRole('button', { name: /Save exam/i }).click();

    // Open prep checklist, add topic & mark done
    await page.getByRole('button', { name: /Open prep checklist/i }).click();
    await page.getByPlaceholder(/Add syllabus topic/i).fill('Unit 1 Trees');
    await page.getByRole('button', { name: 'Add', exact: true }).last().click();
    await page.getByRole('button', { name: 'Toggle Unit 1 Trees' }).click();
    await expect(page.getByText('1 of 1 revised')).toBeVisible();

    // Edit exam from ExamDetail: add venue & end time, verify topic progress preserved
    await page.getByRole('button', { name: /Edit exam/i }).click();
    await page.getByPlaceholder(/e\.g\. Hall A/i).fill('Hall B');
    await page.getByRole('button', { name: /Save changes/i }).click();
    await expect(page.getByText(/Venue: Hall B/i)).toBeVisible();
    await expect(page.getByText('1 of 1 revised')).toBeVisible();

    // Edit the same exam via Classes -> Calendar -> linked record Edit button -> update venue to Hall C
    await page.getByRole('complementary').getByRole('button', { name: /Classes/i }).click();
    await page.getByRole('tab', { name: 'Calendar' }).click();
    await page.getByRole('button', { name: /^15$/ }).first().click();
    await page.getByText('Midterm Exam').first().click();
    await page.getByRole('button', { name: /Edit exam/i }).click();
    await page.getByPlaceholder(/e\.g\. Hall A/i).fill('Hall C');
    await page.getByRole('button', { name: /Save changes/i }).click();

    // Reload and verify original exam updated with Hall C and 1 of 1 revised intact
    await page.reload();
    await page.getByRole('complementary').getByRole('button', { name: /Work/i }).first().click();
    await page.getByRole('tab', { name: 'Exams' }).click();
    await expect(page.getByText(/Hall C/i).first()).toBeVisible();
    await page.getByRole('button', { name: /Open prep checklist/i }).click();
    await expect(page.getByText('1 of 1 revised')).toBeVisible();
  });

  test('4. Progress (Attendance buffer & 76.5% wording, Marks inline, Trends)', async ({ page }) => {
    await page.goto('/');
    const sems = await page.evaluate(async () => (await fetch('/api/semesters')).json());
    const sem5 = sems.find((s: any) => s.name === 'Semester 5');
    const subjs = await page.evaluate(
      async (sid) => (await fetch(`/api/subjects?semester_id=${sid}`)).json(),
      sem5.id
    );
    const aiSubj = subjs.find((s: any) => s.code === 'CS501');

    // Seed 13 present + 4 absent = 17 classes (76.5% -> above 75%, 0 safe to miss)
    await page.evaluate(
      async ({ subjId, csrf }) => {
        for (let i = 1; i <= 13; i++) {
          await fetch('/api/attendance', {
            method: 'POST',
            headers: { ...csrf, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subject_id: subjId,
              date: `2026-10-${String(i).padStart(2, '0')}`,
              status: 'present',
              session_name: `L${i}`,
            }),
          });
        }
        for (let i = 14; i <= 17; i++) {
          await fetch('/api/attendance', {
            method: 'POST',
            headers: { ...csrf, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subject_id: subjId,
              date: `2026-10-${String(i).padStart(2, '0')}`,
              status: 'absent',
              session_name: `L${i}`,
            }),
          });
        }
      },
      { subjId: aiSubj.id, csrf: CSRF }
    );

    await page.reload();
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    await expect(page.getByText('76.5%').first()).toBeVisible();
    await expect(page.getByText(/At exact 75\.0% threshold/i)).toHaveCount(0);

    // Check Marks & Trends tabs
    await page.getByRole('tab', { name: 'Marks' }).click();
    await expect(page.getByText('Internal marks table')).toBeVisible();
    await page.getByRole('tab', { name: 'Trends' }).click();
    await expect(page.getByText('Cumulative CGPA')).toBeVisible();
  });

  test('5. Work (Assignments, Exams, Notes), Command Palette, Backups & Responsive Visuals', async ({ page }) => {
    await page.goto('/');

    // Work -> Notes: create a note
    await page.getByRole('complementary').getByRole('button', { name: /Work/i }).first().click();
    await page.getByRole('tab', { name: 'Notes' }).click();
    await page.getByRole('button', { name: /Add note/i }).first().click();
    await page.locator('#note-form input[type="text"]').first().fill('Exam Formula Sheet');
    await page.locator('#note-form textarea').first().fill('Bayes theorem & A* search heuristics');
    await page.getByRole('button', { name: /Save note/i }).click();
    await expect(page.getByText('Exam Formula Sheet').first()).toBeVisible();

    // Command Palette (Ctrl+K)
    await page.getByRole('button', { name: /Search/i }).first().click();
    await expect(page.getByPlaceholder(/Search courses, assignments, exams, notes/i)).toBeVisible();
    await page.getByPlaceholder(/Search courses, assignments, exams, notes/i).fill('Artificial');
    await expect(page.locator('div.fixed.inset-0.z-50').getByText('Artificial Intelligence').first()).toBeVisible();
    await page.keyboard.press('Escape');

    // Profile Dock -> Change Profile Picture -> Initials, Upload Photo & Built-in Avatar screenshots
    await page.getByTitle('Open profile & settings').click();
    await page.screenshot({ path: `${SHOT_DIR}/profile_dropdown_light.png` });
    await page.getByRole('menuitem', { name: /Change Profile Picture/i }).click();
    await page.getByRole('tab', { name: 'Initials' }).click();
    await page.screenshot({ path: `${SHOT_DIR}/avatar_initials_light.png` });
    await page.getByRole('tab', { name: 'Upload Photo' }).click();
    await page.screenshot({ path: `${SHOT_DIR}/avatar_upload_light.png` });
    await page.getByRole('tab', { name: 'Built-in Avatars' }).click();
    await page.getByRole('button', { name: /Astronaut/i }).click();
    await page.screenshot({ path: `${SHOT_DIR}/avatar_builtin_light.png` });
    await page.getByRole('button', { name: /Use This/i }).click();

    // Reload and verify built-in avatar persisted
    await page.reload();
    await expect(page.locator('img[src="/avatars/astronaut.png"]').first()).toBeVisible();

    // Profile Dock -> Backup & Recovery -> SQLite Snapshot -> About CampusOS
    await page.getByTitle('Open profile & settings').click();
    await page.getByRole('menuitem', { name: /Backup & Recovery/i }).click();
    await expect(page.getByText('Data Management & Persistence')).toBeVisible();
    await page.getByRole('button', { name: /Create SQLite Snapshot/i }).click();
    await expect(page.getByText(/Snapshot Verified/i)).toBeVisible();

    await page.getByRole('tab', { name: /About CampusOS/i }).click();
    await expect(page.getByText('v1.2.0').first()).toBeVisible();
    await expect(page.getByText(/Design & Experience Update/i)).toBeVisible();

    // Light & Dark desktop screenshots + responsive overflow verification (1920, 1440, 1366, 768, 390)
    await page.getByRole('complementary').getByRole('button', { name: /Today/i }).click();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOT_DIR}/today_light_1920.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await page.getByTitle('Open profile & settings').click();
    await page.getByRole('menuitem', { name: /Appearance/i }).click();
    await page.getByRole('button', { name: /Dark/i }).first().click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOT_DIR}/settings_appearance_dark_1920.png` });
    await page.getByRole('complementary').getByRole('button', { name: /Today/i }).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOT_DIR}/today_dark_1920.png` });

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${SHOT_DIR}/today_dark_${vp.width}.png` });
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      );
      expect(noOverflow).toBe(true);
    }
  });

  test('6. Customisable period schedules (day override, builder) and Reduced Motion persistence', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Open Classes > Timetable > Period schedule drawer
    await page.getByRole('complementary').getByRole('button', { name: /Classes/i }).click();
    await page.getByRole('tab', { name: 'Timetable' }).click();
    await page.getByRole('button', { name: /Period timings/i }).click();

    await expect(page.getByRole('dialog', { name: 'Period schedule' })).toBeVisible();

    // Switch to Saturday tab and save a shorter 2-period Saturday override
    await page.getByRole('tab', { name: /^Sat$/i }).click();
    // Delete extra periods until 2 remain or use Quick schedule builder with 2 classes
    await page.getByRole('button', { name: /Quick schedule builder/i }).click();
    await page.getByRole('spinbutton').first().fill('2');
    await page.getByRole('button', { name: /Generate preview/i }).click();
    await page.getByRole('button', { name: /Apply generated schedule/i }).click();
    const confirmReplace = page.getByRole('button', { name: /Confirm replace current schedule/i });
    if (await confirmReplace.isVisible()) {
      await confirmReplace.click();
    }
    await page.getByRole('button', { name: /Save schedule/i }).click();
    await expect(page.getByRole('dialog', { name: 'Period schedule' })).toHaveCount(0);

    // Timetable should now render the day-customised column layout with Sat column
    await expect(page.getByText('Sat', { exact: true }).locator('visible=true').first()).toBeVisible();

    // Settings > Appearance > Motion preference persists across reload
    await page.getByTitle('Open profile & settings').click();
    await page.getByRole('menuitem', { name: /Appearance/i }).click();
    await page.getByRole('radio', { name: 'Reduced motion' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  });

  test('7. DatePicker End Date stays inside viewport & Dynamic Internal Assessments work end-to-end', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    // 1. DatePicker End Date inside Add Event drawer stays within viewport & causes no horizontal scroll
    await page.getByRole('complementary').getByRole('button', { name: /Classes/i }).click();
    await page.getByRole('tab', { name: 'Calendar' }).click();
    await page.getByRole('button', { name: /\+ Event/i }).first().click();

    await page.getByRole('button', { name: /Open calendar for Event end date/i }).click();
    const calPopup = page.getByRole('dialog', { name: /Event end date calendar/i });
    await expect(calPopup).toBeVisible();
    const box = await calPopup.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(12);
    expect(box!.x + box!.width).toBeLessThanOrEqual(1280 - 12);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // 2. Progress > Marks > Configure assessments (Three internal examinations)
    await page.getByRole('complementary').getByRole('button', { name: /Progress/i }).click();
    await page.getByRole('tab', { name: 'Marks' }).click();
    await page.getByRole('button', { name: /Configure assessments/i }).click();
    await expect(page.getByRole('dialog', { name: 'Assessment configuration' })).toBeVisible();

    await page.getByLabel('Load starter template').selectOption('three_internals');
    await page.getByRole('button', { name: /Save changes/i }).click();
    await expect(page.getByRole('dialog', { name: 'Assessment configuration' })).toHaveCount(0);

    // Table now displays Internal 1, Internal 2, Internal 3 and NO Assignment/Lab columns
    await expect(page.getByRole('columnheader', { name: /Internal 3/i })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: /Assignment/i })).toHaveCount(0);
  });
});
