import { expect, test } from '@playwright/test';

test('Add subject covers the viewport and saves from a short window with page transitions enabled', async ({ page, request }) => {
  const onboarding = await request.post('/api/profile/skip-onboarding', {
    headers: {
      'X-CampusOS-Request': '1',
      Origin: 'http://127.0.0.1:18439',
    },
  });
  expect(onboarding.ok()).toBeTruthy();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('complementary').getByRole('button', { name: /^Classes/i }).click();
  await page.getByRole('tab', { name: 'Subjects' }).click();
  await page.getByRole('button', { name: 'Add subject', exact: true }).first().click();

  const drawer = page.getByRole('dialog', { name: 'Add subject' });
  const subjectName = drawer.getByPlaceholder('e.g. Operating Systems');
  await expect(subjectName).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByRole('button', { name: 'Save subject' })).toBeInViewport({ ratio: 1 });
  expect(await drawer.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });

  const compactViewport = { width: 390, height: 500 };
  await page.setViewportSize(compactViewport);
  expect(await drawer.boundingBox()).toEqual({ x: 0, y: 0, ...compactViewport });
  await expect(drawer.getByRole('button', { name: 'Save subject' })).toBeInViewport({ ratio: 1 });
  await subjectName.fill('Computer Architecture');
  await drawer.getByPlaceholder('e.g. CS501').fill('CS510');
  await drawer.getByPlaceholder('e.g. Dr. Elena Vance').fill('Dr. Chen');
  await drawer.getByRole('button', { name: 'Save subject' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText('Computer Architecture', { exact: true }).first()).toBeVisible();
});
