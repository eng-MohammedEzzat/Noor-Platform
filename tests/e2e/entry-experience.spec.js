import { expect, test } from '@playwright/test';

test('starting pages explain learning paths and stay usable in Arabic on a phone', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your classroom, wherever you are.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/register');
  await expect(page.getByLabel('Ways to learn').getByText('Save lessons for later')).toBeVisible();
  await expect(page.getByLabel('Ways to learn').getByText('Join a live class')).toBeVisible();
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'صفّك الدراسي معك أينما كنت.' })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole('complementary', { name: 'يومك الدراسي في متناولك.' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('link', { name: 'أنشئ حسابك' }).click();
  await expect(page.getByLabel('الاسم')).toBeVisible();
  await page.goto('/login');
  await expect(page.getByText('دروسك ومهامك في مكان واحد')).toBeVisible();
  await page.getByLabel('البريد الإلكتروني').focus();
  expect(await page.getByLabel('البريد الإلكتروني').evaluate(element => element === document.activeElement)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
