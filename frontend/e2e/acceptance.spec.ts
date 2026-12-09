import { test, expect } from '@playwright/test';

const CSRF = {
  'X-CampusOS-Request': '1',
  Origin: 'http://127.0.0.1:18439',
};

test.describe.serial('CampusOS v1.1.0 — End-to-End Acceptance Suite', () => {
  test('1. Onboarding completion, dark/light themes, and Dashboard health', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to CampusOS' })).toBeVisible();
    await page.getByRole('button', { name: /Skip for Now/i }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    // Verify theme toggle switches html class between dark and light
    const html = page.locator('html');
    await expect(html).toHaveClass(/dark/);
    await page.getByRole('button', { name: /Toggle theme/i }).click();
    await expect(html).toHaveClass(/light/);
    await page.getByRole('button', { name: /Toggle theme/i }).click();
    await expect(html).toHaveClass(/dark/);
  });

  test('2. Multi-semester lifecycle, archiving read-only protection, and semester switching', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Semesters', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Semesters' })).toBeVisible();

    // Create Semester 5 (Current)
    await page.getByRole('button', { name: /New Semester/i }).click();
    await page.getByPlaceholder(/e\.g\. Semester 5/i).fill('Semester 5');
    await page.getByRole('button', { name: /Create Semester/i }).click();
    await expect(page.getByText('Semester 5').first()).toBeVisible();

    // Create Semester 4 (Archived) and verify read-only banner when viewed
    await page.getByRole('button', { name: /New Semester/i }).click();
    await page.getByPlaceholder(/e\.g\. Semester 5/i).fill('Semester 4');
    await page.getByRole('button', { name: /Create Semester/i }).click();
    await expect(page.getByText('Semester 4').first()).toBeVisible();

    // Archive Semester 4 & activate Semester 5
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
    await page.getByRole('button', { name: /Select semester/i }).click();
    await page.getByRole('button', { name: /Semester 4/i }).first().click();
    await expect(page.getByText(/Read-Only/i).first()).toBeVisible();

    // Switch back to Semester 5 and verify Academic Health & Risk Alerts on Dashboard
    await page.getByRole('button', { name: /Select semester/i }).click();
    await page.locator('div.fixed, div.absolute').getByRole('button', { name: /Semester 5/i }).first().click();
    await expect(page.getByRole('button', { name: /Select semester/i })).toContainText('Semester 5');
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await expect(page.getByText('Academic Health & Risk Alerts')).toBeVisible();
  });

  test('3. Subjects (fractional credits), Academic Rules, Internal Marks & Predictor (no 0% fallback)', async ({ page }) => {
    await page.goto('/');
    // Create Subject CS501 (3.5 credits)
    await page.getByRole('button', { name: 'Subjects', exact: true }).click();
    await page.getByRole('button', { name: /Add Course/i }).click();
    await page.getByPlaceholder(/Distributed Operating Systems/i).fill('Artificial Intelligence');
    await page.getByPlaceholder(/CS305/i).fill('CS501');
    const creditsInput = page.locator('input[step="0.001"]');
    await creditsInput.fill('3.5');
    await page.getByRole('button', { name: /Create Course/i }).click();
    await expect(page.getByText('Artificial Intelligence')).toBeVisible();

    // Navigate to Internal Marks -> verify header reads "Internal Marks" (not "Internal-Marks")
    await page.getByRole('button', { name: 'Internal Marks', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Internal Marks', exact: true })).toBeVisible();
    // Verify human-readable strategy label (never raw weighted_average)
    await expect(page.getByText('Weighted Average').first()).toBeVisible();
    await expect(page.getByText('weighted_average')).toHaveCount(0);

    // Run Predictor when no marks exist -> must explain missing marks, never fabricate 125%
    await page.getByRole('button', { name: /Examination & Internal Marks Predictor/i }).click();
    await page.getByRole('button', { name: /Predict Required Score/i }).click();
    await expect(page.getByText(/Internal marks are missing or ungraded/i)).toBeVisible();
    await expect(page.getByText('125%')).toHaveCount(0);

    // Add graded assessment 45/50 (90%) via UI
    await page.getByRole('button', { name: /Add Assessment/i }).first().click();
    await page.getByPlaceholder(/Internal Assessment Test 1/i).fill('Internal Test 1');
    await page.getByPlaceholder(/Blank = pending/i).fill('45');
    await page.getByRole('button', { name: /Save Assessment/i }).click();
    await expect(page.getByText('Internal Test 1')).toBeVisible();

    // Re-run predictor for target 75% under 40:60 with 90% internal -> needs (7500 - 3600)/60 = 65%
    await page.getByRole('button', { name: /Predict Required Score/i }).click();
    await expect(page.getByText(/65%/)).toBeVisible();
  });

  test('4. Attendance thresholds, 76.5% wording, and simulation invalidation', async ({ page }) => {
    await page.goto('/');
    const sems = await page.evaluate(async () => (await fetch('/api/semesters')).json());
    const sem5 = sems.find((s: any) => s.name === 'Semester 5');
    const subjs = await page.evaluate(
      async (sid) => (await fetch(`/api/subjects?semester_id=${sid}`)).json(),
      sem5.id
    );
    const aiSubj = subjs.find((s: any) => s.code === 'CS501');

    // Seed 13 present + 4 absent = 17 classes (76.5% -> above 75%, no margin)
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
    await page.getByRole('complementary').getByRole('button', { name: 'Attendance' }).click();
    await expect(page.getByText('76.5%').first()).toBeVisible();
    await expect(page.getByText(/At exact 75\.0% threshold/i)).toHaveCount(0);
    await expect(page.getByText(/Safe to miss 0 classes/i)).toBeVisible();

    // Open What-If Simulator, run 0+0 simulation -> verifies above-threshold no-margin wording, then change input -> clears
    await page.getByRole('button', { name: /What-If Simulator/i }).click();
    await page.locator('input[type="number"]').first().fill('0');
    await page.getByRole('button', { name: /^Preview$/i }).click();
    await expect(page.getByText(/no margin for another absence/i)).toBeVisible();
    await expect(page.getByText(/At exact 75\.0% threshold/i)).toHaveCount(0);
    await page.locator('input[type="number"]').first().fill('5');
    await expect(page.getByText(/eligible\)/i)).toHaveCount(0);
  });

  test('5. Unified Calendar multi-day horizontal bar, start date preservation, Agenda & empty-date click', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible();

    // Create a multi-day holiday in the current displayed month (days 5..11)
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    await page.getByRole('button', { name: 'Add Event / Holiday' }).click();
    await page.getByPlaceholder(/Mid-Term Break|Institutional Holiday/i).fill('Winter Study Break');
    await page.locator('input[type="date"]').nth(0).fill(`${ym}-05`);
    await page.locator('input[type="date"]').nth(1).fill(`${ym}-11`);
    await page.locator('form button[type="submit"]').click();

    // Continuous multi-day bar appears in Month view; clicking it shows Dec 5 – Dec 11 range
    await expect(page.getByRole('button', { name: 'Winter Study Break' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Winter Study Break' }).first().click();
    await expect(page.getByText(/5, .* – .*11, /)).toBeVisible();
    // Close details modal via its X button
    await page.locator('div.fixed.inset-0.z-50 button').first().click();

    // Agenda view lists multi-day event ONCE with range
    await page.getByRole('button', { name: 'agenda', exact: true }).click();
    await expect(page.getByText('Winter Study Break')).toHaveCount(1);
  });

  test('6. Analytics dark-mode axis labels, Performance simulator scope, Command Palette & Backups', async ({ page }) => {
    await page.goto('/');
    // Record a grade in Performance and check Analytics coverage
    await page.getByRole('button', { name: 'Performance', exact: true }).click();
    await page.getByRole('button', { name: /GPA & CGPA Target Simulator/i }).click();
    await expect(page.getByText(/replacing current semester's recorded courses/i)).toBeVisible();

    await page.getByRole('button', { name: 'Analytics', exact: true }).click();
    await expect(page.getByText('GPA & CGPA Trend')).toBeVisible();
    // Verify SVG axis text does NOT use broken var(--txt-muted)
    const badFills = await page.locator('svg text[fill="var(--txt-muted)"]').count();
    expect(badFills).toBe(0);

    // Command Palette (Ctrl+K) cross-semester search
    await page.getByRole('button', { name: /Search/i }).first().click();
    await expect(page.getByPlaceholder(/Search courses, assignments, exams, notes/i)).toBeVisible();
    await page.getByPlaceholder(/Search courses, assignments, exams, notes/i).fill('Artificial');
    await expect(page.locator('div.fixed.inset-0.z-50').getByText('Artificial Intelligence').first()).toBeVisible();
    await page.keyboard.press('Escape');

    // Profile dock popover -> Backup & Recovery -> Create verified SQLite snapshot
    await page.getByTitle(/Open settings/i).click();
    await expect(page.getByRole('menuitem', { name: /Profile/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Appearance/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Preferences/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /About CampusOS/i })).toBeVisible();
    await page.getByRole('menuitem', { name: /Backup & Recovery/i }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Data Management & Persistence' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'About CampusOS' })).toHaveCount(0);
    await page.getByRole('button', { name: /Create SQLite Snapshot/i }).click();
    await expect(page.getByText(/Snapshot Verified/i)).toBeVisible();

    await page.getByRole('tab', { name: /About CampusOS/i }).click();
    await expect(page.getByRole('heading', { name: 'About CampusOS' })).toBeVisible();
    await expect(page.getByText(/Offline-First & Local Data Privacy/i)).toBeVisible();

    await page.getByRole('tab', { name: /Appearance/i }).click();
    await expect(page.getByText('Dark Theme')).toBeVisible();
    await expect(page.getByText('Light Theme')).toBeVisible();
    const shotDir = 'C:/Users/samdh/.gemini/antigravity/brain/98e30dfe-1663-4dc8-a8f2-d31f6c3a8562/scratch/screenshots';
    await page.screenshot({ path: `${shotDir}/settings_appearance_dark.png` });

    // Capture representative Dark & Light theme screenshots of redesigned pages
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await expect(page.getByText('Academic Health & Risk Alerts')).toBeVisible();
    await page.screenshot({ path: `${shotDir}/dashboard_dark.png` });
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await page.getByRole('button', { name: 'week', exact: true }).click();
    await page.screenshot({ path: `${shotDir}/calendar_week_dark.png` });
    await page.getByRole('button', { name: 'Performance', exact: true }).click();
    await page.screenshot({ path: `${shotDir}/performance_dark.png` });
    await page.getByRole('button', { name: 'Analytics', exact: true }).click();
    await page.screenshot({ path: `${shotDir}/analytics_dark.png` });

    // Switch to Light theme and capture Dashboard + Calendar
    await page.getByRole('button', { name: /Toggle theme/i }).click();
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await page.screenshot({ path: `${shotDir}/dashboard_light.png` });
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await page.getByRole('button', { name: 'month', exact: true }).click();
    await page.screenshot({ path: `${shotDir}/calendar_month_light.png` });
  });
});
