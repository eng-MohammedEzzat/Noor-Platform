import { expect, test } from '@playwright/test';
import express from 'express';
import { build } from 'vite';
import { join, resolve } from 'node:path';
import { resourceFixture } from '../helpers/resources.js';
import { courseTestPassword } from '../helpers/courses.js';
let fixture;
test.beforeAll(async () => {
  await build({
    root: resolve('frontend'),
    build: { outDir: resolve('frontend/dist') },
    logLevel: 'warn',
  });
});
test.beforeEach(async () => {
  const web = express.Router();
  web.use(express.static(resolve('frontend/dist')));
  web.use((req, res) =>
    res.sendFile(join(resolve('frontend/dist'), 'index.html')),
  );
  fixture = await resourceFixture(undefined, web);
});
test.afterEach(async () => fixture?.close());
async function login(page, account = fixture.student) {
  await page.goto(fixture.origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
}
async function draw(page) {
  const canvas = page.getByRole('img', { name: 'Whiteboard drawing area' });
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeInViewport();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 100, { steps: 6 });
  await page.mouse.up();
}
for (const variant of ['local-only', 'conflict']) {
  test(`assignment snapshot includes latest local drawing after immediate navigation (${variant})`, async ({ page, context }) => {
    const assignmentResponse = await fetch(fixture.origin + '/api/assignments/' + fixture.school.id + '/' + fixture.courseId, {
      method: 'POST', headers: { Cookie: fixture.teacherCookie, 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
      body: JSON.stringify({ title: 'Latest drawing', instructions: 'Attach your drawing.', maxPoints: 10, dueAt: null, allowText: true, allowFiles: false, allowBoard: true }),
    });
    expect(assignmentResponse.status).toBe(201);
    const assignment = await assignmentResponse.json();
    await login(page);
    await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/boards');
    await page.getByRole('button', { name: 'New personal board', exact: true }).click();
    await expect(page.getByRole('img', { name: 'Whiteboard drawing area' })).toBeVisible();
    if (variant === 'conflict') {
      await draw(page);
      await expect(page.getByRole('main').getByRole('status')).toHaveText('Saved and synchronized');
    }
    const boardId = page.url().split('/').at(-1);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    await page.getByLabel('Text to place on board').fill('LATEST LOCAL ANSWER');
    await page.getByRole('img', { name: 'Whiteboard drawing area' }).click({ position: { x: 50, y: 50 } });
    await expect(page.getByRole('main').getByRole('status')).toContainText('Saved on this device');
    if (variant === 'conflict') {
      const remote = await fetch(fixture.origin + '/api/boards/' + fixture.school.id + '/' + boardId, { headers: { Cookie: fixture.studentCookie } }).then((r) => r.json());
      const updated = await fetch(fixture.origin + '/api/boards/' + fixture.school.id + '/' + boardId, { method: 'PUT', headers: { Cookie: fixture.studentCookie, 'X-Learning-Request': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRevision: remote.revision, document: { ...remote, elements: [] } }) });
      expect(updated.status).toBe(200);
    }
    // Navigate while offline so reconnect cannot sync the board page first.
    await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId + '/assignments/' + assignment.id);
    await context.setOffline(false);
    await page.reload();
    await page.getByLabel('Choose a saved board').selectOption(boardId);
    await page.getByRole('button', { name: 'Attach immutable snapshot' }).click();
    const snapshotLink = page.getByRole('link', { name: 'Board snapshot', exact: true });
    await expect(snapshotLink).toBeVisible();
    await page.getByRole('button', { name: 'Submit assignment', exact: true }).click();
    const submittedLink = page.getByRole('link', { name: 'Board snapshot', exact: true });
    await expect(submittedLink).toBeVisible();
    await expect(submittedLink).toHaveAttribute('href', /api\/assignments\//);
    const image = await page.request.get(fixture.origin + await submittedLink.getAttribute('href'));
    expect(image.status()).toBe(200);
    expect(await image.text()).toContain('LATEST LOCAL ANSWER');
  });
}
test('draw_reload_offline_preserves_work and export on a phone', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page);
  await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/boards');
  await page
    .getByRole('button', { name: 'New personal board', exact: true })
    .click();
  await draw(page);
  await expect(page.locator('[data-board-element]')).toHaveCount(1);
  await expect(page.getByRole('main').getByRole('status')).toContainText('Saved');
  await context.setOffline(true);
  await draw(page);
  await expect(page.locator('[data-board-element]')).toHaveCount(2);
  await expect(page.getByRole('main').getByRole('status')).toContainText('Saved on this device');
  await page.reload();
  await expect(page.locator('[data-board-element]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo my last change' }).click();
  await expect(page.locator('[data-board-element]')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export image' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
test('shared_phone_board_partition and logout clears unsynced board', async ({
  page,
  context,
}) => {
  await login(page);
  const url = fixture.origin + '/schools/' + fixture.school.id + '/boards';
  await page.goto(url);
  await page
    .getByRole('button', { name: 'New personal board', exact: true })
    .click();
  await draw(page);
  await expect(page.locator('[data-board-element]')).toHaveCount(1);
  await context.clearCookies();
  await login(page, fixture.otherStudent);
  await page.goto(url);
  await expect(page.getByRole('link', { name: /Personal board / })).toHaveCount(
    0,
  );
  await context.setOffline(true);
  await page
    .getByRole('button', { name: 'New personal board', exact: true })
    .click();
  await draw(page);
  await expect(page.getByRole('main').getByRole('status')).toContainText('Saved on this device');
  await page.goto(fixture.origin + '/account');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      (userId) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('learning-boards', 1);
          request.onsuccess = () => {
            const db = request.result;
            const read = db
              .transaction('boards')
              .objectStore('boards')
              .getAll();
            read.onsuccess = () => {
              db.close();
              resolve(
                read.result.filter((row) => row.userId === userId).length,
              );
            };
          };
          request.onerror = () => reject(request.error);
        }),
      fixture.otherStudent.id,
    ),
  ).toBe(0);
});
test('stale_revision_creates_conflict_copy with second-device work preserved', async ({
  page,
  context,
  browser,
}) => {
  await login(page);
  await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/boards');
  await page
    .getByRole('button', { name: 'New personal board', exact: true })
    .click();
  await draw(page);
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Saved and synchronized');
  const original = page.url();
  const secondContext = await browser.newContext();
  try {
    const second = await secondContext.newPage();
    await login(second);
    await second.goto(original);
    await expect(second.locator('[data-board-element]')).toHaveCount(1);
    await context.setOffline(true);
    await draw(page);
    await expect(page.getByRole('main').getByRole('status')).toContainText(
      'Saved on this device',
    );
    await draw(second);
    await expect(second.getByRole('main').getByRole('status')).toHaveText(
      'Saved and synchronized',
    );
    await context.setOffline(false);
    await expect(page).not.toHaveURL(original);
    await expect(page.getByRole('alert')).toContainText(
      'separate conflict copy',
    );
    await expect(page.locator('[data-board-element]')).toHaveCount(2);
    await second.reload();
    await expect(second.locator('[data-board-element]')).toHaveCount(2);
  } finally {
    await secondContext.close();
  }
});
test('edits during a slow sync drain every local revision to the server', async ({
  page,
}) => {
  await login(page);
  await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/boards');
  await page
    .getByRole('button', { name: 'New personal board', exact: true })
    .click();
  await expect(
    page.getByRole('img', { name: 'Whiteboard drawing area' }),
  ).toBeVisible();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let started;
  const requestStarted = new Promise((resolve) => {
    started = resolve;
  });
  let first = true;
  await page.route('**/api/boards/**', async (route) => {
    if (route.request().method() === 'PUT' && first) {
      first = false;
      started();
      await gate;
    }
    await route.continue();
  });
  await draw(page);
  await requestStarted;
  await draw(page);
  await expect(page.getByRole('main').getByRole('status')).toContainText('Saved on this device');
  await page.waitForTimeout(700);
  release();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Saved and synchronized');
  const boardId = page.url().split('/').at(-1);
  const remote = await page.evaluate(
    async ({ schoolId, boardId }) =>
      (await fetch('/api/boards/' + schoolId + '/' + boardId)).json(),
    { schoolId: fixture.school.id, boardId },
  );
  expect(remote.elements).toHaveLength(2);
});
test('Arabic mobile tools accept touch, text, shapes and erasing', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await login(page);
    await page.goto(
      fixture.origin + '/schools/' + fixture.school.id + '/boards',
    );
    await page
      .getByRole('button', { name: 'New personal board', exact: true })
      .click();
    await expect(
      page.getByRole('img', { name: 'Whiteboard drawing area' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'العربية', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByRole('button', { name: 'نص', exact: true }).click();
    await page.getByLabel('النص المراد إضافته للسبورة').fill('معادلة x = 5');
    const canvas = page.getByRole('img', { name: 'مساحة رسم السبورة' });
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    await page.touchscreen.tap(box.x + 30, box.y + 25);
    await expect(page.locator('[data-board-element]')).toHaveCount(1);
    await expect(page.locator('svg text')).toHaveText('معادلة x = 5');
    await page.getByRole('button', { name: 'مستطيل', exact: true }).click();
    await canvas.scrollIntoViewIfNeeded();
    const shapeBox = await canvas.boundingBox();
    await page.mouse.move(shapeBox.x + 90, shapeBox.y + 40);
    await page.mouse.down();
    await page.mouse.move(shapeBox.x + 140, shapeBox.y + 90);
    await page.mouse.up();
    await expect(page.locator('[data-board-element]')).toHaveCount(2);
    await page.getByRole('button', { name: 'ممحاة', exact: true }).click();
    await canvas.scrollIntoViewIfNeeded();
    const eraseBox = await canvas.boundingBox();
    await page.touchscreen.tap(eraseBox.x + 110, eraseBox.y + 60);
    await expect(page.locator('[data-board-element]')).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
  } finally {
    await context.close();
  }
});
