import { expect, test } from '@playwright/test';

test('the React shell displays the API status', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Learn Together' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('API connected');
});
