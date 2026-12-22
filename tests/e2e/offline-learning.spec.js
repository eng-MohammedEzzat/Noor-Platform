import { chromium, webkit, expect, test } from '@playwright/test';
import express from 'express';
import { build } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pdf, resourceFixture } from '../helpers/resources.js';
import { sampleVideo } from '../helpers/video.js';
import { courseTestPassword } from '../helpers/courses.js';
import { processVideoJob } from '../../backend/worker/src/resource-jobs.js';
import { createVideoConverter } from '../../backend/worker/src/video-converter.js';

let fixture, courseUrl, resource;
let video;
const ffmpeg = process.env.FFMPEG_PATH;
const ffprobe = process.env.FFPROBE_PATH;

test.beforeAll(async () => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL for disposable PostgreSQL fixtures.');
  await build({ root: resolve('frontend'), build: { outDir: resolve('frontend/dist') }, logLevel: 'warn' });
  if (ffmpeg && ffprobe) video = await sampleVideo(ffmpeg);
});

test.beforeEach(async () => {
  const web = express.Router();
  const dist = resolve('frontend/dist');
  web.use(express.static(dist));
  web.use((request, response) => {
    if (request.path.startsWith('/api/')) return response.status(404).end();
    response.sendFile(join(dist, 'index.html'));
  });
  fixture = await resourceFixture(undefined, web);
  courseUrl = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
  const upload = await fixture.upload(pdf);
  expect(upload.status).toBe(201);
  resource = await upload.json();
});
test.afterEach(async () => fixture?.close());

async function signIn(page, account = fixture.student) {
  await page.goto(fixture.origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
  // The heading renders before the authenticated profile has finished loading.
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

async function saveCourse(page, names = ['Lesson.pdf']) {
  await page.goto(courseUrl);
  await page.getByText('Download course', { exact: true }).click();
  for (const name of names) await page.getByRole('checkbox', { name: new RegExp(name.replaceAll('.', '\\.')) }).check();
  await page.getByRole('button', { name: 'Save selected files', exact: true }).click();
  await expect(page.getByText(/Available offline/)).toBeVisible();
}

async function storedCourses(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('learning-offline', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const request = db.transaction('courses').objectStore('courses').getAll();
      request.onsuccess = () => { db.close(); resolve(request.result.map(({ files, ...row }) => ({
        ...row, files: files.map(({ blob, ...file }) => ({ ...file, actualBytes: blob?.size })),
      }))); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
  }));
}

async function pendingCompletionCount(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('learning-offline', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const request = db.transaction('completions').objectStore('completions').count();
      request.onsuccess = () => { db.close(); resolve(request.result); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
  }));
}

test('reopen_course_and_seek_video_offline after browser restart', async () => {
  test.skip(!video, 'Set FFMPEG_PATH and FFPROBE_PATH for real offline MP4 playback.');
  test.setTimeout(60_000);
  const upload = await fixture.upload(video, 'video/mp4', 'Seekable.mp4');
  expect(upload.status).toBe(201);
  expect(await processVideoJob({ prisma: fixture.database.prisma, storage: fixture.storage,
    convert: createVideoConverter(ffmpeg, ffprobe) })).toBe(true);
  const directory = await mkdtemp(join(tmpdir(), 'learning-offline-browser-'));
  const launch = { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    headless: true, viewport: { width: 360, height: 740 } };
  let context;
  try {
    context = await chromium.launchPersistentContext(directory, launch);
    let page = await context.newPage();
    await signIn(page);
    await saveCourse(page, ['Lesson.pdf', 'Seekable.mp4']);
    const rows = await storedCourses(page);
    expect(rows[0].files).toHaveLength(2);
    expect(rows[0].files.every((file) => file.actualBytes === file.bytes)).toBe(true);
    await fixture.database.prisma.account_sessions.updateMany({ where: { user_id: fixture.student.id },
      data: { expires_at: new Date(Date.now() - 1000) } });
    await context.close();
    context = await chromium.launchPersistentContext(directory, { ...launch, offline: true });
    page = await context.newPage();
    await page.goto(courseUrl);
    await expect(page.getByRole('heading', { name: 'Algebra', exact: true })).toBeVisible();
    await expect(page.getByText('Solve for x.', { exact: true })).toBeVisible();
    const player = page.locator('video');
    await player.evaluate(async (element) => {
      element.muted = true;
      element.load();
      await element.play();
      element.pause();
      await new Promise((resolve, reject) => {
        element.addEventListener('seeked', resolve, { once: true });
        element.addEventListener('error', () => reject(new Error('Downloaded MP4 failed to seek')), { once: true });
        element.currentTime = 0.9;
      });
    });
    expect(await player.evaluate((element) => element.currentTime)).toBeGreaterThanOrEqual(0.85);
    const source = await player.getAttribute('src');
    expect(source).toContain('/offline-media/');
    const partial = await page.evaluate(async (url) => {
      const response = await fetch(url, { headers: { Range: 'bytes=0-15' } });
      return { status: response.status, range: response.headers.get('content-range'), bytes: [...new Uint8Array(await response.arrayBuffer())] };
    }, source);
    expect(partial.status).toBe(206);
    expect(partial.range).toMatch(/^bytes 0-15\//);
    expect(Buffer.from(partial.bytes).toString('ascii', 4, 8)).toBe('ftyp');
    const documentUrl = '/offline-media/' + [fixture.student.id, fixture.school.id, fixture.courseId, resource.id].join('/');
    const document = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return { status: response.status, text: await response.text() };
    }, documentUrl);
    expect(document).toEqual({ status: 200, text: pdf.toString() });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await context?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('account_b_cannot_open_account_a_download', async ({ page, context }) => {
  await signIn(page);
  await saveCourse(page);
  await context.clearCookies();
  await signIn(page, fixture.otherStudent);
  await context.setOffline(true);
  await page.goto(fixture.origin + '/downloads');
  await expect(page.getByRole('heading', { name: 'Algebra', exact: true })).toHaveCount(0);
  const privateUrl = '/offline-media/' + [fixture.student.id, fixture.school.id, fixture.courseId, resource.id].join('/');
  expect(await page.evaluate(async (url) => (await fetch(url)).status, privateUrl)).toBe(403);
  await page.goto(courseUrl);
  await expect(page.getByText('Solve for x.', { exact: true })).toHaveCount(0);
});

test('logout_clears_local_account downloads and unsynced completion while offline', async ({ page, context }) => {
  await signIn(page);
  await saveCourse(page);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Mark lesson complete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lesson completed', exact: true })).toBeDisabled();
  await page.goto(fixture.origin + '/account');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(await storedCourses(page)).toEqual([]);
  expect(await pendingCompletionCount(page)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('learning-offline-user'))).toBeNull();
  expect(await fixture.database.prisma.lesson_completions.count()).toBe(0);
  await context.setOffline(false);
  await page.goto(courseUrl);
  await expect(page.getByText('Solve for x.', { exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => (await fetch('/api/auth/me')).status)).toBe(401);
});

test('failed_update_preserves_previous_version and complete bytes', async ({ page, context }) => {
  await signIn(page);
  await saveCourse(page);
  const previous = (await storedCourses(page))[0];
  expect((await fixture.upload(Buffer.concat([pdf, Buffer.from('new edition')]), 'application/pdf', 'Updated.pdf', resource.id)).status).toBe(201);
  await page.goto(courseUrl);
  await page.getByText('Download course', { exact: true }).click();
  await page.getByRole('checkbox', { name: /Updated.pdf/ }).check();
  // Network is the fault boundary: a truncated successful response must never replace the ready edition.
  await page.route('**/api/resources/**', (route) => route.fulfill({ status: 200,
    headers: { 'Content-Type': 'application/pdf', 'X-Resource-Version': '2' }, body: '%PDF-' }));
  await page.getByRole('button', { name: 'Save selected files', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect((await storedCourses(page))[0]).toEqual(previous);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Solve for x.', { exact: true })).toBeVisible();
});

test('evicted_file_is_reported_missing', async ({ page, context }) => {
  await signIn(page);
  await saveCourse(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('learning-offline', 1);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('courses', 'readwrite');
      const store = tx.objectStore('courses');
      store.openCursor().onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) { const row = cursor.value; row.files[0].blob = null; cursor.update(row); }
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
    opening.onerror = () => reject(opening.error);
  }));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText(/missing|download/i);
  await expect(page.getByText('Solve for x.', { exact: true })).toHaveCount(0);
});

test('quota_failure_is_recoverable without publishing an incomplete download', async ({ page }) => {
  await signIn(page);
  await page.goto(courseUrl);
  await page.getByText('Download course', { exact: true }).click();
  await page.getByRole('checkbox', { name: /Lesson.pdf/ }).check();
  // Inject each browser storage error at its boundary, leaving application code untouched.
  for (const code of ['QuotaExceededError', 'UnknownError']) {
    await page.evaluate((code) => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'courses') throw new DOMException('Test storage failure', code);
        return original.apply(this, args);
      };
      window.restoreOfflineWrite = () => { IDBObjectStore.prototype.put = original; };
    }, code);
    await page.getByRole('button', { name: 'Save selected files', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(/storage|space|quota/i);
    expect(await storedCourses(page)).toEqual([]);
    await page.evaluate(() => window.restoreOfflineWrite());
  }
  await page.getByRole('button', { name: 'Save selected files', exact: true }).click();
  await expect(page.getByText(/Available offline/)).toBeVisible();
  expect((await storedCourses(page))[0].files[0].actualBytes).toBe(pdf.length);
});

test('revoked_membership_blocks_sync and removes cached access', async ({ page, context }) => {
  await signIn(page);
  await saveCourse(page);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Mark lesson complete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lesson completed', exact: true })).toBeDisabled();
  expect(await pendingCompletionCount(page)).toBe(1);
  await fixture.database.pool.query("UPDATE school_memberships SET status = 'suspended' WHERE school_id = $1 AND user_id = $2",
    [fixture.school.id, fixture.student.id]);
  await context.setOffline(false);
  await page.goto(fixture.origin + '/downloads');
  await page.getByRole('button', { name: /sync/i }).click();
  await expect.poll(() => storedCourses(page)).toEqual([]);
  expect(await fixture.database.prisma.lesson_completions.count()).toBe(0);
  await context.setOffline(true);
  await page.goto(courseUrl);
  await expect(page.getByText('Solve for x.', { exact: true })).toHaveCount(0);
});

test('offline_completion_survives_reload_and_download_removal then syncs exactly once', async ({ page, context }) => {
  await signIn(page);
  await saveCourse(page);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Mark lesson complete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lesson completed', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Lesson completed', exact: true })).toBeDisabled();
  await page.goto(fixture.origin + '/downloads');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Remove download', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Algebra', exact: true })).toHaveCount(0);
  await context.setOffline(false);
  await page.goto(fixture.origin + '/downloads');
  await page.getByRole('button', { name: 'Sync progress', exact: true }).click();
  await expect.poll(() => fixture.database.prisma.lesson_completions.count()).toBe(1);
  await page.getByRole('button', { name: 'Sync progress', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(/synchronized/i);
  expect(await fixture.database.prisma.lesson_completions.count()).toBe(1);
});

test('webkit_reopens_course_and_reads_downloaded_document_offline after restart', async () => {
  test.skip(process.env.RUN_WEBKIT_OFFLINE !== '1', 'Set RUN_WEBKIT_OFFLINE=1 to check this platform\'s persistent service worker support.');
  const directory = await mkdtemp(join(tmpdir(), 'learning-offline-webkit-'));
  let context;
  try {
    context = await webkit.launchPersistentContext(directory, { executablePath: webkit.executablePath(), headless: true, timeout: 10_000 });
    let page = await context.newPage();
    await test.step('Sign in and activate production service worker', () => signIn(page), { timeout: 10_000 });
    await test.step('Save complete document', () => saveCourse(page), { timeout: 10_000 });
    await context.close();
    context = await webkit.launchPersistentContext(directory, { executablePath: webkit.executablePath(), headless: true, offline: true, timeout: 10_000 });
    page = await context.newPage();
    await page.goto(courseUrl);
    await expect(page.getByText('Solve for x.', { exact: true })).toBeVisible();
    const url = '/offline-media/' + [fixture.student.id, fixture.school.id, fixture.courseId, resource.id].join('/');
    const saved = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return { status: response.status, text: await response.text() };
    }, url);
    expect(saved).toEqual({ status: 200, text: pdf.toString() });
  } finally {
    await context?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('webkit_reloads_course_and_reads_downloaded_document_offline', async () => {
  test.skip(process.env.RUN_WEBKIT_OFFLINE !== '1', 'Set RUN_WEBKIT_OFFLINE=1 to verify offline reload in WebKit.');
  const browser = await webkit.launch({ executablePath: webkit.executablePath(), headless: true, timeout: 10_000 });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await test.step('Sign in and activate production service worker', () => signIn(page), { timeout: 10_000 });
    await saveCourse(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Solve for x.', { exact: true })).toBeVisible();
    const url = '/offline-media/' + [fixture.student.id, fixture.school.id, fixture.courseId, resource.id].join('/');
    const saved = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return { status: response.status, text: await response.text() };
    }, url);
    expect(saved).toEqual({ status: 200, text: pdf.toString() });
  } finally { await browser.close(); }
});
