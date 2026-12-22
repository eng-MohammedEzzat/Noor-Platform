import { expect, test } from '@playwright/test';
import { createServer as createViteServer } from 'vite';
import { courseTestPassword } from '../helpers/courses.js';
import { pdf, resourceFixture } from '../helpers/resources.js';

async function signIn(page, origin, email) {
  await page.goto(origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
}

test('teacher creates and grades an assignment, student saves a draft and receives feedback', async ({ page, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to run the assignment database fixture.');
  const vite = await createViteServer({ root: 'frontend', server: { middlewareMode: true, hmr: false } });
  let fixture;
  let student;
  try {
    fixture = await resourceFixture(undefined, vite.middlewares);
    const coursePage = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
    student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await signIn(page, fixture.origin, fixture.teacher.email);
    await page.goto(coursePage + '/edit');
    await page.getByRole('link', { name: 'Assignments', exact: true }).click();
    await page.getByText('New assignment', { exact: true }).click();
    await page.locator('input[name=title]').fill('Solve for x');
    await page.locator('textarea[name=instructions]').fill('Show your steps.');
    await page.getByRole('checkbox', { name: /file/i }).check();
    await page.getByRole('button', { name: 'Create assignment' }).click();
    await expect(page.getByRole('heading', { name: 'Solve for x' })).toBeVisible();

    await signIn(student, fixture.origin, fixture.student.email);
    await student.goto(coursePage);
    await student.getByRole('link', { name: 'Assignments', exact: true }).click();
    await student.getByRole('link', { name: 'Solve for x' }).click();
    await student.getByLabel('Your answer').fill('x = 2');
    await student.locator('input[type=file]').setInputFiles({ name: 'Steps.pdf', mimeType: 'application/pdf', buffer: pdf });
    await expect(student.getByText('Steps.pdf', { exact: true })).toBeVisible();
    await student.getByRole('button', { name: 'Save draft' }).click();
    await expect(student.getByRole('status').filter({ hasText: /draft saved/i })).toBeVisible();
    await student.reload();
    await expect(student.getByLabel('Your answer')).toHaveValue('x = 2');
    await student.getByRole('button', { name: 'Submit assignment' }).click();
    await expect(student.getByText(/submission 1/i)).toBeVisible();
    expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    await page.reload();
    await page.getByText('Grade submission', { exact: true }).click();
    await page.locator('input[name=points]').fill('9');
    await page.locator('textarea[name=feedback]').fill('Good reasoning.');
    await page.getByRole('button', { name: 'Save grade' }).click();
    await expect(page.getByRole('status').filter({ hasText: /grade saved/i })).toBeVisible();
    await student.reload();
    await expect(student.getByText('Good reasoning.', { exact: true })).toBeVisible();
    await expect(student.getByText(/9\s*\/\s*10/)).toBeVisible();
  } finally {
    await student?.close();
    await vite.close();
    await fixture?.close();
  }
});
