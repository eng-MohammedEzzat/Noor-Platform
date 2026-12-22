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
test.afterEach(async ({ context }) => {
  try {
    await context.close();
  } finally {
    await fixture?.close();
  }
});
async function login(page, account) {
  await page.goto(fixture.origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
}
async function draw(page, offset = 0) {
  await expect(
    page.getByRole('button', { name: 'Pen', exact: true }),
  ).toBeEnabled();
  await page
    .getByRole('img', { name: 'Whiteboard drawing area' })
    .scrollIntoViewIfNeeded();
  const box = await page
    .getByRole('img', { name: 'Whiteboard drawing area' })
    .boundingBox();
  await page.mouse.move(box.x + 20 + offset, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 90 + offset, box.y + 80, { steps: 5 });
  await page.mouse.up();
}
test('teacher and student share durable board with grants, own undo, snapshots and clear', async ({
  page,
  browser,
}) => {
  await login(page, fixture.teacher);
  await page.goto(
    fixture.origin + '/schools/' + fixture.school.id + '/shared-boards',
  );
  await page
    .getByLabel('Board title', { exact: true })
    .fill('Classroom variables');
  await page
    .getByRole('button', { name: 'Create classroom board', exact: true })
    .click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Connected');
  const url = page.url();
  const studentContext = await browser.newContext();
  try {
    const student = await studentContext.newPage();
    await login(student, fixture.student);
    await student.goto(url);
    await expect(
      student.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeDisabled();
    await expect(
      student.getByRole('button', { name: 'Save classroom snapshot' }),
    ).toHaveCount(0);
    await draw(page);
    await expect(student.locator('[data-board-element]')).toHaveCount(1);
    await page.getByRole('checkbox', { name: /Student/ }).check();
    await expect(
      student.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeEnabled();
    await draw(student, 120);
    await expect(page.locator('[data-board-element]')).toHaveCount(2);
    await page.getByRole('button', { name: 'Undo my last change' }).click();
    await expect(page.locator('[data-board-element]')).toHaveCount(1);
    await expect(student.locator('[data-board-element]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Save classroom snapshot' }).click();
    await expect(
      page.getByText('Classroom snapshot saved', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeEnabled();
    await student.reload();
    await expect(student.locator('[data-board-element]')).toHaveCount(1);
    await student.getByRole('button', { name: 'Undo my last change' }).click();
    await expect(page.locator('[data-board-element]')).toHaveCount(0);
    await page.getByRole('checkbox', { name: /Student/ }).uncheck();
    await expect(
      student.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeDisabled();
    await draw(page);
    await expect(student.locator('[data-board-element]')).toHaveCount(1);
    page.on('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Clear classroom board' }).click();
    await expect(student.locator('[data-board-element]')).toHaveCount(0);
  } finally {
    await studentContext.close();
  }
});
test('shared disconnection disables drawing, drops unsent work and restores canonical state', async ({
  page,
  browser,
}) => {
  await login(page, fixture.teacher);
  await page.goto(
    fixture.origin + '/schools/' + fixture.school.id + '/shared-boards',
  );
  await page.getByLabel('Board title', { exact: true }).fill('Reconnect board');
  await page
    .getByRole('button', { name: 'Create classroom board', exact: true })
    .click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Connected');
  const url = page.url();
  const studentContext = await browser.newContext();
  try {
    const student = await studentContext.newPage();
    await login(student, fixture.student);
    await student.goto(url);
    await page.getByRole('checkbox', { name: /Student/ }).check();
    await expect(
      student.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeEnabled();
    const drawingArea = student.getByRole('img', {
      name: 'Whiteboard drawing area',
    });
    await drawingArea.scrollIntoViewIfNeeded();
    const draftBox = await drawingArea.boundingBox();
    await student.mouse.move(draftBox.x + 30, draftBox.y + 30);
    await student.mouse.down();
    await student.mouse.move(draftBox.x + 80, draftBox.y + 60);
    await expect(student.locator('[data-board-element]')).toHaveCount(1);
    await studentContext.setOffline(true);
    await expect(student.getByRole('main').getByRole('status')).toContainText(
      'Unsent changes were dropped',
      { timeout: 10000 },
    );
    await expect(
      student.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeDisabled();
    await expect(student.locator('[data-board-element]')).toHaveCount(0);
    await student.mouse.up();
    await draw(page);
    await expect(page.locator('[data-board-element]')).toHaveCount(1);
    await studentContext.setOffline(false);
    await expect(student.getByRole('main').getByRole('status')).toContainText('Connected', {
      timeout: 15000,
    });
    await expect(student.locator('[data-board-element]')).toHaveCount(1);
    await fixture.database.pool.query(
      "UPDATE school_memberships SET status='suspended' WHERE school_id=$1 AND user_id=$2",
      [fixture.school.id, fixture.student.id],
    );
    await expect(student.getByRole('alert')).toContainText(
      'Access to this classroom board has ended.',
    );
    await expect(
      student.getByRole('button', { name: 'Pen', exact: true }),
    ).toBeDisabled();
  } finally {
    await studentContext.close();
  }
});
for (const responseKind of ['operation acknowledgement', 'recovery GET']) {
  test(
    'late ' + responseKind + ' cannot restore revoked editing permissions',
    async ({ page, browser }) => {
      await login(page, fixture.teacher);
      await page.goto(
        fixture.origin + '/schools/' + fixture.school.id + '/shared-boards',
      );
      await page
        .getByLabel('Board title', { exact: true })
        .fill('Permission race');
      await page
        .getByRole('button', { name: 'Create classroom board', exact: true })
        .click();
      await expect(page.getByRole('main').getByRole('status')).toContainText('Connected');
      const url = page.url();
      const boardId = url.split('/').at(-1);
      const studentContext = await browser.newContext();
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      try {
        const student = await studentContext.newPage();
        await login(student, fixture.student);
        await student.goto(url);
        await page.getByRole('checkbox', { name: /Student/ }).check();
        await expect(
          student.getByRole('button', { name: 'Pen', exact: true }),
        ).toBeEnabled();
        let signalHeld;
        const held = new Promise((resolve) => {
          signalHeld = resolve;
        });
        const apiPath =
          '**/api/shared-boards/' + fixture.school.id + '/' + boardId;
        if (responseKind === 'recovery GET') {
          await student.route(apiPath, async (route) => {
            const response = await route.fetch();
            signalHeld();
            await gate;
            await route.fulfill({ response });
          });
        }
        await student.route(apiPath + '/operations', async (route) => {
          if (responseKind === 'recovery GET') {
            await route.fulfill({
              status: 409,
              contentType: 'application/json',
              body: JSON.stringify({
                code: 'boardEpochConflict',
                messageKey: 'boardEpochConflict',
              }),
            });
          } else {
            const response = await route.fetch();
            signalHeld();
            await gate;
            await route.fulfill({ response });
          }
        });
        await draw(student);
        await held;
        await page.getByRole('checkbox', { name: /Student/ }).uncheck();
        await expect(
          student.getByText('View only', { exact: true }),
        ).toBeVisible();
        const expectedPath =
          '/api/shared-boards/' +
          fixture.school.id +
          '/' +
          boardId +
          (responseKind === 'recovery GET' ? '' : '/operations');
        const returned = student.waitForResponse(
          (response) => new URL(response.url()).pathname === expectedPath,
        );
        release();
        await (await returned).finished();
        await student.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await expect(
          student.getByRole('button', { name: 'Pen', exact: true }),
        ).toBeDisabled();
        await expect(
          student.getByText('View only', { exact: true }),
        ).toBeVisible();
        await student.reload();
        await expect(
          student.getByText('View only', { exact: true }),
        ).toBeVisible();
      } finally {
        release();
        await studentContext.close();
      }
    },
  );
}
