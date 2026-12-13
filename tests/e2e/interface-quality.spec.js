import { expect, test } from '@playwright/test';
import { installInterfaceFixture, uiCoursePath, uiIds } from '../helpers/interface-fixture.js';

const schoolBase = '/schools/' + uiIds.school;
const screens = [
  ['home', '/'], ['login', '/login'], ['register', '/register'], ['forgot', '/forgot-password'],
  ['resend', '/resend-verification'], ['verify', '/verify'], ['reset', '/reset-password'],
  ['invitation', '/accept-invitation'], ['account', '/account'], ['school', '/schools'],
  ['lesson', uiCoursePath], ['editor', uiCoursePath + '/edit'],
  ['assignments', uiCoursePath + '/assignments'], ['submission', uiCoursePath + '/assignments/' + uiIds.activity],
  ['quizzes', uiCoursePath + '/quizzes'], ['quiz', uiCoursePath + '/quizzes/' + uiIds.activity],
  ['attempt', uiCoursePath + '/quizzes/' + uiIds.activity + '/attempts/' + uiIds.attempt],
  ['progress', uiCoursePath + '/progress'], ['downloads', '/downloads'],
  ['boards', schoolBase + '/boards'], ['board-canvas', schoolBase + '/boards/' + uiIds.board],
  ['shared-boards', schoolBase + '/shared-boards'], ['meetings', schoolBase + '/meetings'],
  ['lobby', schoolBase + '/meetings/' + uiIds.activity],
];

for (const language of ['ar', 'en']) {
  for (const width of [360, 1440]) {
    test(`${language} at ${width}px: all page types render without overflow or runtime errors`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(language => localStorage.setItem('learning-language', language), language);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const [name, path] of screens) {
        await page.unroute('**/api/**');
        await installInterfaceFixture(page, ['editor', 'shared-boards', 'meetings'].includes(name) ? 'teacher' : 'student');
        await page.goto(path);
        await expect(page.locator('main h1'), name).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
        // Wait for actual page content, not only the heading shown during loading.
        if (name === 'lesson') await expect(page.locator('#lesson-content')).toBeVisible();
        if (name === 'account') {
          await expect(page.locator('.account-profile')).toBeVisible();
          expect((await page.locator('.account-profile button').boundingBox()).height).toBeGreaterThanOrEqual(44);
        }
        if (name === 'school') await expect(page.locator('.course-card')).toHaveCount(1);
        if (['assignments', 'quizzes'].includes(name)) await expect(page.locator('.activity-list > li')).toHaveCount(1);
        if (name === 'quiz') await expect(page.locator('.empty-state')).toBeVisible();
        if (name === 'editor') await expect(page.locator('.course-editor-status')).toBeVisible();
        if (name === 'submission') await expect(page.locator('main .lesson-body').first()).toBeVisible();
        if (name === 'attempt') await expect(page.locator('[role=timer]')).toBeVisible();
        if (name === 'progress') await expect(page.locator('.progress-metrics')).toBeVisible();
        if (name === 'progress' && width === 360) {
          const active = await page.locator('.workspace-sidebar [aria-current=page]').boundingBox();
          expect(active.x).toBeGreaterThanOrEqual(0);
          expect(active.x + active.width).toBeLessThanOrEqual(width);
        }
        if (name === 'board-canvas') await expect(page.locator('.board-canvas')).toBeVisible();
        if (name === 'boards' || name === 'shared-boards' || name === 'downloads') await expect(page.locator('main .empty-state')).toBeVisible();
        if (name === 'meetings') await expect(page.locator('.meeting-list > li')).toHaveCount(1);
        if (name === 'lobby') await expect(page.locator('.meeting-join-options')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name}: page overflow`).toBeLessThanOrEqual(width);
        await expect(page.locator('main')).not.toContainText('undefined');
        expect(errors, name).toEqual([]);
        if (language === 'ar' && ['lesson', 'progress', 'meetings', 'account', 'editor', 'board-canvas'].includes(name)) {
          await page.screenshot({ path: `output/interface-${name}-${width}.png`, fullPage: true });
        }
      }
    });
  }
}

test('offline notice changes with connectivity and links to saved learning', async ({ page, context }) => {
  await installInterfaceFixture(page);
  await page.goto('/account');
  await expect(page.locator('.account-profile')).toBeVisible();
  await context.setOffline(true);
  await expect(page.locator('.connection-notice')).toContainText('You are offline.');
  await expect(page.locator('.connection-notice a')).toHaveAttribute('href', '/downloads');
  await context.setOffline(false);
  await expect(page.locator('.connection-notice')).toBeEmpty();
});

test('teacher quiz editor and grade views stay usable in Arabic', async ({ page }) => {
  await installInterfaceFixture(page, 'teacher');
  await page.addInitScript(() => localStorage.setItem('learning-language', 'ar'));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(uiCoursePath + '/quizzes/' + uiIds.activity);
  await page.locator('details').first().locator('summary').click();
  await expect(page.locator('.quiz-fields')).toBeVisible();
  await expect(page.locator('.quiz-option')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto(uiCoursePath + '/assignments/' + uiIds.activity);
  await expect(page.locator('main .empty-state')).toBeVisible();
  await page.goto(uiCoursePath + '/progress');
  await expect(page.locator('.progress-metrics')).toBeVisible();
});

test('failed sign in preserves the address and moves keyboard focus to the error', async ({ page }) => {
  await page.route('**/api/auth/login', route => route.fulfill({ status: 401, json: { messageKey: 'unexpectedError' } }));
  await page.goto('/login');
  await page.getByLabel('Email address').fill('learner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('example-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByLabel('Email address')).toHaveValue('learner@example.test');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
});

test('administrator can reach class forms and enrollment empty states on a phone', async ({ page }) => {
  await installInterfaceFixture(page, 'admin');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/schools');
  await page.getByRole('button', { name: 'Enrollment requests', exact: true }).click();
  await expect(page.locator('.empty-state')).toBeVisible();
  await page.getByRole('button', { name: 'Classes', exact: true }).click();
  await page.locator('.admin-action summary').first().click();
  await expect(page.getByLabel('Class name')).toBeVisible();
  await page.locator('.admin-action summary').nth(1).click();
  await expect(page.getByLabel('Teacher email')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
