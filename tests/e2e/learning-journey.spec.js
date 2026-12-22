import { expect, test } from '@playwright/test';
import express from 'express';
import { build } from 'vite';
import { join, resolve } from 'node:path';
import { resourceFixture } from '../helpers/resources.js';
import { courseTestPassword } from '../helpers/courses.js';
import { sampleVideo } from '../helpers/video.js';
import { processVideoJob } from '../../backend/worker/src/resource-jobs.js';
import { createVideoConverter } from '../../backend/worker/src/video-converter.js';

const ffmpeg = process.env.FFMPEG_PATH;
const ffprobe = process.env.FFPROBE_PATH;
const provider = { url: 'wss://media.example.test', async createRoom() {}, async issueToken() { return 'journey-token'; }, async removeParticipant() {}, async muteParticipant() {} };
let fixture;
test.use({ actionTimeout: 12_000 });
test.beforeAll(async () => {
  test.skip(!process.env.TEST_DATABASE_URL || !ffmpeg || !ffprobe, 'Set TEST_DATABASE_URL, FFMPEG_PATH, and FFPROBE_PATH.');
  await build({ root: resolve('frontend'), build: { outDir: resolve('frontend/dist') }, logLevel: 'warn' });
});
test.beforeEach(async () => {
  const web = express.Router();
  web.use(express.static(resolve('frontend/dist')));
  web.use((_request, response) => response.sendFile(join(resolve('frontend/dist'), 'index.html')));
  fixture = await resourceFixture(undefined, web, undefined, { meetingProvider: provider });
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

test('approved student learns offline, completes assessments, and enters authorized live spaces', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const course = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
  const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
  try {
    await login(page, fixture.teacher);
    await page.goto(course + '/edit');
    await page.getByLabel('Lesson text').fill('Solve for x, even when your connection drops.');
    await page.getByRole('button', { name: 'Publish update' }).click();
    await expect(page.getByRole('status')).toContainText('Course published');
    const uploaded = await fixture.upload(await sampleVideo(ffmpeg), 'video/mp4', 'Variables.mp4');
    expect(uploaded.status).toBe(201);
    expect(await processVideoJob({ prisma: fixture.database.prisma, storage: fixture.storage,
      convert: createVideoConverter(ffmpeg, ffprobe) })).toBe(true);

    await login(student, fixture.student);
    await student.goto(course);
    await expect(student.getByText('Solve for x, even when your connection drops.')).toBeVisible();
    await student.getByText('Download course', { exact: true }).click();
    await student.getByRole('checkbox', { name: /Variables.mp4/ }).check();
    await student.getByRole('button', { name: 'Save selected files' }).click();
    await expect(student.getByText(/Available offline/)).toBeVisible();
    await student.evaluate(async () => navigator.serviceWorker.ready);
    await student.context().setOffline(true);
    await student.reload();
    await expect(student.getByText('Solve for x, even when your connection drops.')).toBeVisible();
    await expect(student.locator('video')).toBeVisible();
    await student.getByRole('button', { name: 'Mark lesson complete' }).click();
    await expect(student.getByRole('button', { name: 'Lesson completed' })).toBeDisabled();
    await student.context().setOffline(false);
    await student.goto(fixture.origin + '/downloads');
    await student.getByRole('button', { name: 'Sync progress' }).click();
    await expect.poll(() => fixture.database.prisma.lesson_completions.count()).toBe(1);

    await page.goto(course + '/assignments');
    await page.getByText('New assignment', { exact: true }).click();
    await page.getByLabel('Assignment title').fill('Explain variables');
    await page.getByLabel('Instructions').fill('Write your steps in words.');
    await page.getByRole('button', { name: 'Create assignment' }).click();
    await expect(page).toHaveURL(/\/assignments\/[\da-f-]{36}$/);
    const assignment = page.url();
    await student.goto(assignment);
    await student.getByLabel('Your answer').fill('I moved the number to the other side.');
    await student.getByRole('button', { name: 'Submit assignment' }).click();
    await expect(student.getByText(/submission 1/i)).toBeVisible();
    await page.reload();
    await page.getByText('Grade submission', { exact: true }).click();
    await page.locator('input[name=points]').fill('9');
    await page.locator('textarea[name=feedback]').fill('Clear reasoning.');
    await page.getByRole('button', { name: 'Save grade' }).click();
    await expect(page.getByRole('status')).toContainText('Grade saved');
    await student.reload();
    await expect(student.getByText('Clear reasoning.')).toBeVisible();

    await page.goto(course + '/quizzes');
    await page.getByText('New quiz', { exact: true }).click();
    await page.getByLabel('Quiz title').fill('Variables check');
    await page.getByLabel('Question prompt').fill('Which is a variable?');
    await page.getByLabel('Option 1', { exact: true }).fill('x');
    await page.getByLabel('Option 2', { exact: true }).fill('2');
    await page.getByLabel('Correct option 1').check();
    await page.getByRole('button', { name: 'Create quiz' }).click();
    await expect(page).toHaveURL(/\/quizzes\/[\da-f-]{36}$/);
    await student.goto(page.url());
    await student.getByRole('button', { name: 'Start quiz' }).click();
    await student.getByRole('radio', { name: 'x', exact: true }).check();
    await expect(student.getByRole('status').filter({ hasText: 'Answers saved' })).toBeVisible();
    student.once('dialog', dialog => dialog.accept());
    await student.getByRole('button', { name: 'Submit quiz' }).click();
    await expect(student.getByText(/1\s*\/\s*1/).first()).toBeVisible();

    await student.goto(course + '/progress');
    await expect(student.getByText(/Completed lessons.*1 \/ 1/)).toBeVisible();
    await page.goto(course + '/progress');
    await expect(page.getByText(/Completed lessons.*1 \/ 1/)).toBeVisible();

    await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/meetings');
    await page.getByLabel('Meeting title', { exact: true }).fill('Variables live lesson');
    await page.getByLabel('Starts at (your device time)').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
    await page.getByRole('button', { name: 'Schedule meeting' }).click();
    await page.getByRole('link', { name: 'Variables live lesson' }).click();
    await page.getByRole('button', { name: 'Start meeting' }).click();
    await student.goto(page.url());
    await student.getByRole('button', { name: 'Request to join' }).click();
    await expect(student.getByText('Waiting for teacher admission')).toBeVisible();
    await page.getByRole('button', { name: 'Admit Student' }).click();
    await expect(student.getByRole('button', { name: 'Join audio only' })).toBeVisible();

    await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/shared-boards');
    await page.getByLabel('Board title').fill('Variables board');
    await page.getByRole('button', { name: 'Create classroom board' }).click();
    await expect(page).toHaveURL(/\/shared-boards\/[\da-f-]{36}$/);
    await student.goto(page.url());
    await expect(student.getByRole('img', { name: 'Whiteboard drawing area' })).toBeVisible();
    expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  } finally { await student.close(); }
});
