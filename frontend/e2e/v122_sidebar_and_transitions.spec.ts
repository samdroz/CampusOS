import { test, expect, Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const SCREENSHOT_DIR = path.resolve(
  'C:/Users/samdh/.gemini/antigravity/brain/be60ae08-5514-4530-850e-a7f5b9864956/screenshots_v122'
);

async function ensureDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function dismissOnboardingIfOpen(page: Page) {
  await page.waitForSelector('aside[aria-label="Sidebar"], button[aria-label="Open navigation menu"]', {
    timeout: 15000,
  });
  const skipBtn = page.getByRole('button', { name: /Skip for Now/i });
  try {
    await skipBtn.waitFor({ state: 'visible', timeout: 5000 });
    await skipBtn.click();
    await expect(page.getByRole('dialog', { name: 'Welcome to CampusOS' })).toBeHidden({ timeout: 5000 });
  } catch {
    // Onboarding modal already dismissed or not shown
  }
}

async function seedSampleData(page: Page) {
  await page.evaluate(async () => {
    const semRes = await fetch('/api/semesters');
    const semesters = await semRes.json();
    const semesterId = semesters[0]?.id ?? null;

    const subjectsRes = await fetch(`/api/subjects${semesterId ? `?semester_id=${semesterId}` : ''}`);
    const subjects = await subjectsRes.json();
    let subjectId = subjects[0]?.id;

    const headers = {
      'Content-Type': 'application/json',
      'X-CampusOS-Request': '1',
    };

    if (!subjectId) {
      const createSub = await fetch('/api/subjects', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          semester_id: semesterId,
          name: 'Data Structures & Algorithms',
          code: 'CS201',
          credits: 4,
          color: '#5b5ff0',
        }),
      });
      if (createSub.ok) {
        const sub = await createSub.json();
        subjectId = sub.id;
      }
    }

    if (subjectId) {
      const now = new Date();
      const todayDow = (now.getDay() + 6) % 7;
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;

      const startMin = Math.min(23 * 60, now.getHours() * 60 + now.getMinutes() + 30);
      const endMin = Math.min(23 * 60 + 50, startMin + 50);
      const fmt = (m: number) =>
        `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

      await fetch('/api/sessions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          semester_id: semesterId,
          subject_id: subjectId,
          day_of_week: todayDow,
          start_time: fmt(startMin),
          end_time: fmt(endMin),
          room: 'Room 204',
          session_type: 'Lecture',
        }),
      });

      await fetch('/api/assignments', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          semester_id: semesterId,
          subject_id: subjectId,
          title: 'Graph Traversal Lab Sheet',
          due_date: todayIso,
          priority: 'high',
        }),
      });

      await fetch('/api/attendance', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          semester_id: semesterId,
          subject_id: subjectId,
          date: todayIso,
          status: 'present',
          session_name: 'Morning Lecture',
        }),
      });
    }
  });
}

test.describe('CampusOS v1.2.2 Sidebar v2, Navigation, Transitions & Responsive E2E', () => {
  test.beforeAll(async () => {
    await ensureDir();
  });

  test('verifies sidebar v2, navigation, page transitions, themes, viewports, and captures screenshots', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await dismissOnboardingIfOpen(page);
    await seedSampleData(page);
    await page.reload();
    await dismissOnboardingIfOpen(page);

    // 1. Verify 280px expanded sidebar and 4 primary nav items + Settings + Up Next card
    const sidebar = page.locator('aside[aria-label="Sidebar"]');
    await expect(sidebar).toBeVisible();
    const expandedBox = await sidebar.boundingBox();
    expect(Math.round(expandedBox?.width ?? 0)).toBe(280);

    await expect(sidebar.getByRole('button', { name: /^Today/i })).toHaveAttribute('aria-current', 'page');
    await expect(sidebar.getByRole('button', { name: /^Classes/i })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /^Work/i })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /^Progress/i })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: 'Settings' })).toBeVisible();

    // Verify Up Next card is visible in sidebar
    await expect(sidebar.getByText(/UP NEXT|NOW/i)).toBeVisible();

    // Screenshot: Today + Expanded Sidebar (Light)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-today-expanded-light.png') });

    // 2. Quick Add menu open & keyboard navigation
    const quickAddBtn = sidebar.getByRole('button', { name: 'Quick add' });
    await quickAddBtn.focus();
    await page.keyboard.press('ArrowDown');
    const quickMenu = page.getByRole('menu', { name: 'Quick add menu' });
    await expect(quickMenu).toBeVisible();
    await expect(quickMenu.getByRole('menuitem', { name: 'Task' })).toBeVisible();
    await expect(quickMenu.getByRole('menuitem', { name: 'Exam' })).toBeVisible();
    await expect(quickMenu.getByRole('menuitem', { name: 'Note' })).toBeVisible();
    await expect(quickMenu.getByRole('menuitem', { name: 'Event' })).toBeVisible();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-quick-add-menu.png') });
    await page.keyboard.press('Escape');
    await expect(quickMenu).toBeHidden();

    // 3. Navigate across pages & verify 600ms .campus-page-enter transition
    await sidebar.getByRole('button', { name: /^Classes/i }).click();
    await expect(sidebar.getByRole('button', { name: /^Classes/i })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.campus-page-enter')).toBeVisible();
    const animDur = await page
      .locator('.campus-page-enter')
      .evaluate((el) => getComputedStyle(el).animationDuration);
    expect(animDur).toBe('0.6s');
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-classes.png') });

    await sidebar.getByRole('button', { name: /^Work/i }).click();
    await expect(sidebar.getByRole('button', { name: /^Work/i })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('tab', { name: 'Calendar' })).toBeVisible();
    await page.getByRole('tab', { name: 'Calendar' }).click();
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-work-calendar.png') });

    await sidebar.getByRole('button', { name: /^Progress/i }).click();
    await expect(sidebar.getByRole('button', { name: /^Progress/i })).toHaveAttribute('aria-current', 'page');
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-progress.png') });

    await sidebar.getByRole('button', { name: 'Settings' }).click();
    await expect(sidebar.getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('tab', { name: 'Academic Rules' })).toBeVisible();
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-settings.png') });

    // 4. Switch to Dark theme & verify persistence
    await page.getByRole('tab', { name: 'Appearance' }).click();
    await page.getByRole('button', { name: /Dark/i }).first().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await sidebar.getByRole('button', { name: /^Today/i }).click();
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-today-expanded-dark.png') });

    // 5. Collapse sidebar via button and verify 72px width + persistence across reload
    await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.waitForTimeout(250);
    const collapsedBox = await sidebar.boundingBox();
    expect(Math.round(collapsedBox?.width ?? 0)).toBe(72);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-today-collapsed-dark.png') });

    await page.reload();
    await dismissOnboardingIfOpen(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const reloadedBox = await page.locator('aside[aria-label="Sidebar"]').boundingBox();
    expect(Math.round(reloadedBox?.width ?? 0)).toBe(72);

    // Toggle back via Ctrl+B
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(250);
    const reExpandedBox = await page.locator('aside[aria-label="Sidebar"]').boundingBox();
    expect(Math.round(reExpandedBox?.width ?? 0)).toBe(280);

    // 6. Reduced motion verification
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('aside[aria-label="Sidebar"]').getByRole('button', { name: /^Work/i }).click();
    const reducedAnim = await page
      .locator('.campus-page-enter')
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(reducedAnim).toBe('none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 7. Rapid consecutive navigation without stuck/overlapping states
    for (const nav of ['Classes', 'Work', 'Progress', 'Today']) {
      await page
        .locator('aside[aria-label="Sidebar"]')
        .getByRole('button', { name: new RegExp(`^${nav}`, 'i') })
        .click();
    }
    await expect(
      page.locator('aside[aria-label="Sidebar"]').getByRole('button', { name: /^Today/i })
    ).toHaveAttribute('aria-current', 'page');

    // 8. Responsive viewport checks (no horizontal overflow)
    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1280, height: 720 },
      { width: 1024, height: 768 },
      { width: 800, height: 600 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }

    // Narrow < 640px mobile drawer
    await page.setViewportSize({ width: 500, height: 750 });
    await page.waitForTimeout(100);
    const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeVisible();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-mobile-drawer.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeHidden();
  });
});
