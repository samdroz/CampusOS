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

test('Edit from subject details, sort subjects, and allow a theory/lab code pair', async ({ page, request }) => {
  const headers = { 'X-CampusOS-Request': '1', Origin: 'http://127.0.0.1:18439' };
  const sem = await (await request.post('/api/semesters', { headers, data: { name: 'Subject sorting test' } })).json();
  expect((await request.post(`/api/semesters/${sem.id}/activate`, { headers })).ok()).toBeTruthy();
  for (const data of [
    { name: 'Zoology', code: 'AA101', credits: 2 },
    { name: 'Algebra', code: 'ZZ101', credits: 4 },
  ]) {
    expect((await request.post('/api/subjects', { headers, data: { ...data, semester_id: sem.id } })).ok()).toBeTruthy();
  }
  await request.post('/api/profile/skip-onboarding', { headers });
  await page.goto('/');
  await page.getByRole('complementary').getByRole('button', { name: /^Classes/i }).click();
  await page.getByRole('tab', { name: 'Subjects' }).click();
  const sort = page.getByLabel('Sort by');
  const names = page.locator('button').filter({ has: page.locator('h3') }).locator('h3');
  await expect(names).toHaveText(['Algebra', 'Zoology']);
  await sort.selectOption('code-asc');
  await expect(names).toHaveText(['Zoology', 'Algebra']);
  await sort.selectOption('credits-desc');
  await expect(names).toHaveText(['Algebra', 'Zoology']);
  await page.getByRole('button', { name: /Zoology/ }).click();
  await page.getByRole('button', { name: 'Edit subject' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit subject' });
  await expect(edit).toBeVisible();
  await edit.getByLabel('Subject name').fill('Zoology Theory');
  await edit.getByLabel('Credits').fill('0');
  await edit.getByRole('button', { name: 'Save subject' }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Zoology Theory' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to subjects' }).click();
  await expect(edit).toBeHidden();
  await page.getByRole('button', { name: 'Add subject', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add subject' });
  await add.getByLabel('Subject name').fill('Zoology Lab');
  await add.getByLabel('Course code').fill('AA101');
  await add.getByLabel('Type', { exact: true }).selectOption('lab');
  await add.getByLabel('Credits').fill('1.5');
  await add.getByRole('button', { name: 'Save subject' }).click();
  await expect(add).toBeHidden();
  await expect(names).toHaveText(['Algebra', 'Zoology Lab', 'Zoology Theory']);
  await page.reload();
  await page.getByRole('complementary').getByRole('button', { name: /^Classes/i }).click();
  await page.getByRole('tab', { name: 'Subjects' }).click();
  await expect(sort).toHaveValue('credits-desc');
  await expect(names).toHaveText(['Algebra', 'Zoology Lab', 'Zoology Theory']);
});
