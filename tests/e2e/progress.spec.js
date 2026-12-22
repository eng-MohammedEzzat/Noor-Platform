import { expect, test } from '@playwright/test';
import { createServer as createViteServer } from 'vite';
import { resourceFixture } from '../helpers/resources.js';
import { courseTestPassword } from '../helpers/courses.js';

test('student explicitly completes a lesson and teacher sees the same progress', async ({ page, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL for the progress fixture.');
  const vite = await createViteServer({ root: 'frontend', server: { middlewareMode: true, hmr: false } });
  let fixture, teacher;
  async function login(client, email) {
    await client.goto(fixture.origin + '/login');
    await client.getByRole('button', { name: 'English', exact: true }).click();
    await client.getByLabel('Email address').fill(email);
    await client.getByLabel('Password', { exact: true }).fill(courseTestPassword);
    await client.getByRole('button', { name: 'Sign in', exact: true }).click();
    await client.getByRole('heading', { name: 'Your account' }).waitFor();
  }
  try {
    fixture = await resourceFixture(undefined, vite.middlewares);
    const url = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page, fixture.student.email);
    await page.goto(url);
    await page.getByRole('button', { name: 'Mark lesson complete' }).click();
    await expect(page.getByRole('button', { name: 'Lesson completed', exact: true })).toBeDisabled();
    await page.getByRole('main').getByRole('link', { name: 'Progress and results', exact: true }).click();
    await expect(page.locator('.progress-metrics > div').filter({ hasText: /Completed lessons.*1 \/ 1/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    teacher = await browser.newPage();
    await login(teacher, fixture.teacher.email);
    await teacher.goto(url + '/edit');
    await teacher.getByRole('main').getByRole('link', { name: 'Progress and results', exact: true }).click();
    await expect(teacher.getByRole('heading', { name: 'Student', exact: true })).toBeVisible();
    await expect(teacher.locator('.progress-metrics > div').filter({ hasText: /Completed lessons.*1 \/ 1/ })).toBeVisible();
  } finally {
    await teacher?.close();
    await vite.close();
    await fixture?.close();
  }
});
