import { expect, test } from '@playwright/test';
import { installInterfaceFixture, uiCoursePath, uiIds } from '../helpers/interface-fixture.js';

test('teacher can filter a bilingual roster and refresh without losing the filter', async ({ page }) => {
  await installInterfaceFixture(page, 'teacher');
  await page.addInitScript(() => localStorage.setItem('learning-language', 'ar'));
  const summary = {
    completedLessons: 1, availableLessons: 2, earnedPoints: 8, possiblePoints: 10,
    gradePercentage: 80, completionPercentage: 50, pendingActivities: 0, activities: [],
  };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let requests = 0;
  await page.route('**/api/progress/**', async route => {
    if (++requests === 2) await gate;
    await route.fulfill({ json: {
      role: 'teacher', title: 'الرياضيات', version: 1, asOf: '2026-12-12T10:00:00Z',
      students: ['ليان Smith', 'أحمد علي'].map((studentName, studentId) => ({ ...summary, studentId, studentName })),
    } });
  });
  await page.goto(uiCoursePath + '/progress');
  const search = page.getByRole('searchbox', { name: 'البحث باسم الطالب' });
  await expect(search).toBeVisible();
  const help = page.getByText('كيف تُحسب النتائج؟');
  await help.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.progress-explanation').first()).toBeVisible();
  await page.keyboard.press('Enter');
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await search.fill('SMITH');
    await expect(page.locator('.progress-metrics')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'ليان Smith' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.locator('output bdi[dir=ltr]')).toHaveText('1 / 2');
    await page.screenshot({ path: test.info().outputPath('roster-' + width + '.png') });
  }
  const refresh = page.getByRole('button', { name: 'تحديث التقدم', exact: true });
  await refresh.click();
  await expect(refresh).toBeDisabled();
  await expect(page.getByText('جارٍ تحديث التقدّم…')).toBeVisible();
  release();
  await expect(refresh).toBeEnabled();
  await expect(search).toHaveValue('SMITH');
  await search.fill('غائب');
  await expect(page.getByText('لا يوجد طالب بهذا الاسم')).toBeVisible();
  await search.press('Tab');
  await page.keyboard.press('Enter');
  await expect(search).toBeFocused();
  await expect(page.locator('.progress-metrics')).toHaveCount(2);
});

test('a failed page module offers reload and recovers after the connection returns', async ({ page }) => {
  await installInterfaceFixture(page);
  await page.route('**/StudentProgress.jsx*', route => route.abort(), { times: 1 });
  await page.goto(uiCoursePath + '/progress');
  await page.getByRole('button', { name: 'Reload page' }).click({ timeout: 6000 });
  await expect(page.locator('.progress-metrics')).toBeVisible();
});

test('the lobby defers room code until joining and reports a failed download', async ({ page }) => {
  await installInterfaceFixture(page);
  let requests = 0;
  await page.route('**/MeetingRoom.jsx*', route => {
    requests++;
    return route.abort();
  });
  await page.goto('/schools/' + uiIds.school + '/meetings/' + uiIds.activity);
  const join = page.getByRole('button', { name: 'Join audio only' });
  await expect(join).toBeVisible();
  expect(requests).toBe(0);
  await join.click();
  await expect(page.getByRole('alert')).toContainText('Could not connect to meeting');
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  expect(requests).toBe(1);
  await expect(join).toBeEnabled();
});

test('account lookup failure still lets a local user sign out without exposing cached profile details', async ({ page }) => {
  await page.addInitScript(() => {
    if (location.pathname === '/account') {
      localStorage.setItem('learning-offline-user', JSON.stringify({ userId: 'fixture', displayName: 'Cached Name' }));
    }
  });
  await page.route('**/api/auth/me', route => route.abort());
  await page.route('**/api/auth/logout', route => route.abort());
  await page.goto('/account');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Cached Name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('learning-offline-user'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('learning-pending-logout'))).toBe('1');
});
