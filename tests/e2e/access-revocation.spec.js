import { expect, test } from '@playwright/test';
import express from 'express';
import { build } from 'vite';
import { join, resolve } from 'node:path';
import { pdf, resourceFixture } from '../helpers/resources.js';
import { courseTestPassword } from '../helpers/courses.js';

let fixture;
test.use({ actionTimeout: 10_000 });
test.beforeAll(async () => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL for disposable PostgreSQL.');
  await build({ root: resolve('frontend'), build: { outDir: resolve('frontend/dist') }, logLevel: 'warn' });
});
test.beforeEach(async () => {
  const web = express.Router();
  web.use(express.static(resolve('frontend/dist')));
  web.use((request, response) => response.sendFile(join(resolve('frontend/dist'), 'index.html')));
  fixture = await resourceFixture(undefined, web);
});
test.afterEach(async ({ page }) => { await page.close(); await fixture?.close(); });

async function login(page, account) {
  await page.goto(fixture.origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
}

test('archiving a course purges its offline copy after reconnect but retains historical submissions', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const course = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
  const upload = await fixture.upload(pdf);
  expect(upload.status).toBe(201);
  const teacher = await browser.newPage();
  try {
    await login(teacher, fixture.teacher);
    await teacher.goto(course + '/assignments');
    await teacher.getByText('New assignment', { exact: true }).click();
    await teacher.getByLabel('Assignment title').fill('Evidence');
    await teacher.getByLabel('Instructions').fill('Describe your work in words.');
    await teacher.getByRole('button', { name: 'Create assignment' }).click();
    await expect(teacher).toHaveURL(/\/assignments\/[\da-f-]{36}$/);
    const assignment = teacher.url();

    await page.setViewportSize({ width: 360, height: 740 });
    await login(page, fixture.student);
    await page.goto(assignment);
    await page.getByLabel('Your answer').fill('I solved it by subtracting.');
    await page.getByRole('button', { name: 'Submit assignment' }).click();
    await expect(page.getByText(/submission 1/i)).toBeVisible();
    expect(await fixture.database.prisma.assignment_submissions.count()).toBe(1);

    await page.goto(course);
    await page.getByText('Download course', { exact: true }).click();
    await page.getByRole('checkbox', { name: /Lesson.pdf/ }).check();
    await page.getByRole('button', { name: 'Save selected files' }).click();
    await expect(page.getByText(/Available offline/)).toBeVisible();
    await page.evaluate(async () => navigator.serviceWorker.ready);
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Algebra' })).toBeVisible();
    await page.getByRole('button', { name: 'Mark lesson complete' }).click();
    await expect(page.getByRole('button', { name: 'Lesson completed' })).toBeDisabled();

    await fixture.database.prisma.courses.update({ where: { id: fixture.courseId }, data: { archived_at: new Date() } });
    await page.context().setOffline(false);
    await page.goto(fixture.origin + '/downloads');
    await page.getByRole('button', { name: 'Sync progress' }).click();
    await expect(page.getByRole('heading', { name: 'Algebra' })).toHaveCount(0);
    await page.goto(course);
    await expect(page.getByText('Solve for x.', { exact: true })).toHaveCount(0);
    expect(await fixture.database.prisma.assignment_submissions.count()).toBe(1);
  } finally { await teacher.close(); }
});
