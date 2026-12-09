import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { hashPassword } from '../../backend/src/modules/auth/credentials.js';
import { createLocalStorage } from '../../backend/src/storage/local.js';
import { createTestDatabase } from '../helpers/database.js';

test('a verified student requests access and sees only the assigned class', async ({ page, browser, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to run the enrollment database fixture.');
  const database = await createTestDatabase();
  const mailbox = new Map();
  const server = createApp({
    prisma: database.prisma, clock: () => new Date(), storage: createLocalStorage(tmpdir()), accountOrigin: baseURL,
    sendAccountEmail: async ({ to, token }) => { mailbox.set(to, token); },
  }).listen(0, '127.0.0.1');
  const listening = once(server, 'listening');
  let admin;
  try {
    await listening;
    admin = await browser.newPage({ baseURL });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture API address');
    for (const client of [page, admin]) {
      await client.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const response = await route.fetch({ url: 'http://127.0.0.1:' + address.port + path });
        await route.fulfill({ response });
      });
    }
    await migrate(database.pool);
    const password = 'enroll-example-123';
    const { rows: [administrator] } = await database.pool.query(
      `INSERT INTO accounts (email, display_name, password_hash, email_verified_at)
       VALUES ('admin@example.test', 'East Admin', $1, now()) RETURNING id`, [await hashPassword(password)],
    );
    const { rows: [east] } = await database.pool.query(
      "INSERT INTO schools (name) VALUES ('East School'), ('West School') RETURNING id",
    );
    await database.pool.query(
      "INSERT INTO school_memberships (school_id, user_id, role) VALUES ($1, $2, 'admin')", [east.id, administrator.id],
    );
    await database.pool.query("INSERT INTO classes (school_id, name) VALUES ($1, 'Math'), ($1, 'Science')", [east.id]);

    const email = 'student@example.test';
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/register');
    await page.getByRole('button', { name: 'العربية' }).click();
    await page.getByLabel('الاسم', { exact: true }).fill('طالب تجريبي');
    await page.getByLabel('البريد الإلكتروني').fill(email);
    await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'إنشاء حساب' }).click();
    await expect(page.getByRole('status')).toContainText('بريدك الإلكتروني');
    const token = mailbox.get(email);
    expect(token).toBeTruthy();
    await page.goto('/verify#token=' + token);
    await page.getByRole('button', { name: 'تحقّق من بريدك الإلكتروني', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('يمكنك');
    await page.goto('/login');
    await page.getByLabel('البريد الإلكتروني').fill(email);
    await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await page.getByRole('link', { name: 'مدرستي', exact: true }).click();
    const schoolSection = page.locator('section.school-section').filter({ hasText: 'East School' });
    await schoolSection.getByRole('button', { name: 'طلب الانضمام' }).click();
    await expect(schoolSection).toContainText('قيد المراجعة');
    await expect(page.getByText('Math', { exact: true })).toHaveCount(0);

    await admin.goto('/login');
    await admin.getByLabel('Email address').fill('admin@example.test');
    await admin.getByLabel('Password', { exact: true }).fill(password);
    await admin.getByRole('button', { name: 'Sign in' }).click();
    await admin.getByRole('link', { name: 'My school', exact: true }).click();
    await admin.getByRole('button', { name: 'Enrollment requests' }).click();
    await admin.getByRole('checkbox', { name: 'Math' }).check();
    await admin.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(admin.getByRole('status')).toContainText('Approved');

    await page.reload();
    await expect(page.getByRole('heading', { name: 'East School' })).toBeVisible();
    await expect(page.getByText('Math', { exact: true })).toBeVisible();
    await expect(page.getByText('Science', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'قائمة الصف' })).toHaveCount(0);
    await expect(page.getByText('West School')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await admin?.close();
    await new Promise((resolve) => server.close(() => resolve()));
    await database.close();
  }
});
