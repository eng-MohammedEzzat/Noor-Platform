import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer as createViteServer } from 'vite';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { createLocalStorage } from '../../backend/src/storage/local.js';
import { courseTestPassword, createCourseFixtures } from '../helpers/courses.js';
import { createTestDatabase } from '../helpers/database.js';
import { pdf } from '../helpers/resources.js';
import { sampleVideo } from '../helpers/video.js';
import { createVideoConverter } from '../../backend/worker/src/video-converter.js';
import { processVideoJob } from '../../backend/worker/src/resource-jobs.js';

async function openSchools(page, origin, email) {
  await page.goto(origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'My school', exact: true }).click();
}

test('teacher previews and publishes ordered lessons to the assigned student', async ({ page, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to run the course database fixture.');
  const database = await createTestDatabase();
  const directory = await mkdtemp(join(tmpdir(), 'learning-course-test-'));
  const storage = createLocalStorage(directory);
  const vite = await createViteServer({ root: 'frontend', server: { middlewareMode: true, hmr: false } });
  const app = createApp({ prisma: database.prisma, clock: () => new Date(), storage });
  app.use(vite.middlewares);
  const server = app.listen(0, '127.0.0.1');
  let learner;
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture API address');
    const origin = 'http://127.0.0.1:' + address.port;
    await migrate(database.pool);
    const fixture = await createCourseFixtures(database.pool);
    learner = await browser.newPage({ viewport: { width: 360, height: 740 } });

    await openSchools(page, origin, fixture.teacher.email);
    await page.getByLabel('Course title').fill('Algebra basics');
    await page.getByRole('button', { name: 'Create course' }).click();
    await page.getByRole('checkbox', { name: 'Grade 8' }).check();
    await page.getByRole('button', { name: 'Add section' }).click();
    await page.getByLabel('Section title').fill('Variables');
    await page.getByRole('button', { name: 'Add lesson' }).click();
    await page.getByLabel('Lesson title').fill('Practice');
    await page.getByLabel('Lesson text').fill('Solve for x.');
    await page.getByRole('button', { name: 'Add lesson' }).click();
    const introduction = page.getByRole('group', { name: 'Lesson 2', exact: true });
    await introduction.getByLabel('Lesson title').fill('Introduction');
    await introduction.getByLabel('Lesson text').fill('<strong>Written as text</strong>');
    await introduction.getByRole('button', { name: 'Move up' }).click();
    await page.getByRole('button', { name: 'Preview draft' }).click();
    const preview = page.getByRole('region', { name: 'Preview draft' });
    await preview.getByText('Introduction', { exact: true }).click();
    await expect(preview.getByText('<strong>Written as text</strong>', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('status')).toHaveText('Draft saved.');

    const materials = page.getByRole('group', { name: 'Lesson 1', exact: true });
    await materials.getByText('Manage lesson materials').click();
    await materials.getByLabel('Choose a file').setInputFiles({ name: 'Example.pdf', mimeType: 'application/pdf', buffer: pdf });
    await materials.getByRole('button', { name: 'Upload file' }).click();
    await expect(materials.getByText(/Example.pdf.*Ready/)).toBeVisible();
    const { FFMPEG_PATH, FFPROBE_PATH } = process.env;
    if (FFMPEG_PATH && FFPROBE_PATH) {
      await materials.getByLabel('Choose a file').setInputFiles({ name: 'Example.mp4', mimeType: 'video/mp4', buffer: await sampleVideo(FFMPEG_PATH) });
      await materials.getByRole('button', { name: 'Upload file' }).click();
      await expect(materials.getByText(/Example.mp4.*Preparing/)).toBeVisible();
      await processVideoJob({ prisma: database.prisma, storage, convert: createVideoConverter(FFMPEG_PATH, FFPROBE_PATH) });
      await materials.getByRole('button', { name: 'Refresh materials' }).click();
      await expect(materials.getByText(/Example.mp4.*Ready/)).toBeVisible();
    }

    await openSchools(learner, origin, fixture.student.email);
    await learner.getByRole('button', { name: 'العربية' }).click();
    await expect(learner.getByText('لا توجد مقررات منشورة لصفوفك حاليًا.')).toBeVisible();
    await page.getByRole('button', { name: 'Publish course' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Course published.' })).toBeVisible();

    await learner.reload();
    await learner.getByRole('link', { name: 'Algebra basics' }).click();
    const lesson = learner.getByRole('article');
    await expect(lesson.getByRole('heading', { level: 2 })).toHaveText('Introduction');
    await expect(lesson.getByText('<strong>Written as text</strong>', { exact: true })).toBeVisible();
    const downloadPromise = learner.waitForEvent('download');
    await lesson.getByRole('link', { name: 'تنزيل الملف', exact: false }).click();
    const downloadedFile = await downloadPromise;
    expect(downloadedFile.suggestedFilename()).toBe('Example.pdf');
    if (FFMPEG_PATH && FFPROBE_PATH) {
      const video = lesson.locator('video');
      await video.evaluate((element) => element.play());
      await expect.poll(() => video.evaluate((element) => element.currentTime)).toBeGreaterThan(0);
      await expect(lesson.getByRole('link', { name: 'تنزيل النسخة الأقل حجمًا', exact: false })).toBeVisible();
    }
    await lesson.getByRole('link', { name: 'الدرس التالي' }).click();
    await expect(lesson.getByRole('heading', { level: 2 })).toHaveText('Practice');
    await expect(lesson.getByText('Solve for x.')).toBeVisible();
    await learner.goBack();
    await expect(lesson.getByRole('heading', { level: 2 })).toHaveText('Introduction');
    expect(await learner.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await Promise.all([learner?.context().close(), page.context().close()]);
    await vite.close();
    await new Promise((resolve) => server.close(() => resolve()));
    await database.close();
    await rm(directory, { recursive: true, force: true });
  }
});
