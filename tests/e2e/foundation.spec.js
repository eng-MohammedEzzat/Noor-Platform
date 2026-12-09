import { expect, test } from '@playwright/test';

test('the public home shows clear entry actions without technical status', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your classroom, wherever you are.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/register');
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  await expect(page.getByText('API connected')).toHaveCount(0);
});
