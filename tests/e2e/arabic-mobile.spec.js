import { expect, test } from '@playwright/test';
import { createServer as createViteServer } from 'vite';
import { resourceFixture } from '../helpers/resources.js';
import { courseTestPassword } from '../helpers/courses.js';

test.use({ actionTimeout: 10_000 });

test('Arabic phone and laptop keep mixed names, school-local deadline, and keyboard board text usable', async ({ page, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL for disposable PostgreSQL.');
  test.setTimeout(90_000);
  const vite = await createViteServer({ root: 'frontend', server: { middlewareMode: true, hmr: false } });
  let fixture, laptop;
  try {
    fixture = await resourceFixture(undefined, vite.middlewares);
    await fixture.database.prisma.schools.update({ where: { id: fixture.school.id }, data: { timezone: 'Asia/Hebron' } });
    await fixture.database.prisma.accounts.update({ where: { id: fixture.student.id }, data: { display_name: 'ليان Smith' } });
    const course = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(fixture.origin + '/login');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.getByLabel('Email address').fill(fixture.teacher.email);
    await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('heading', { name: 'Your account' }).waitFor();
    await page.getByRole('button', { name: 'العربية' }).click();
    await page.goto(course + '/assignments');
    await page.getByText('واجب جديد', { exact: true }).click();
    await page.getByLabel('عنوان الواجب').fill('واجب Math');
    await page.getByLabel('التعليمات').fill('اقرأ النص ثم أجب كتابةً.');
    await page.locator('input[name=dueAt]').fill('2026-12-05T00:30');
    await page.getByRole('button', { name: 'إنشاء الواجب' }).click();
    await expect(page).toHaveURL(/\/assignments\/[\da-f-]{36}$/);
    await expect(page.getByText('Asia/Hebron').first()).toBeVisible();
    const assignmentId = page.url().split('/').at(-1);
    const saved = await fixture.database.prisma.assignments.findUnique({ where: { id: assignmentId } });
    expect(saved.due_at.toISOString()).toBe('2026-12-04T22:30:00.000Z');
    await expect(page.locator('main')).not.toContainText('Â');
    for (const button of await page.locator('.languages button').all()) {
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
    await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/boards');
    await page.getByRole('button', { name: 'سبورة شخصية جديدة' }).click();
    await page.getByRole('button', { name: 'نص', exact: true }).click();
    expect(await page.locator('.board-workspace label:has(button)').count()).toBe(0);
    await page.getByLabel('النص المراد إضافته للسبورة').fill('تعليمات Math');
    await page.getByRole('button', { name: 'إضافة النص للسبورة' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-board-element]')).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'مساحة رسم السبورة' }).getByText('تعليمات Math', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.goto(fixture.origin + '/schools/' + fixture.school.id + '/meetings');
    await expect(page.getByLabel('عنوان الاجتماع', { exact: true })).toBeVisible();
    expect((await page.getByRole('button', { name: 'جدولة اجتماع' }).boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    laptop = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await laptop.goto(fixture.origin + '/login');
    await laptop.getByRole('button', { name: 'English', exact: true }).click();
    await laptop.getByLabel('Email address').fill(fixture.teacher.email);
    await laptop.getByLabel('Password', { exact: true }).fill(courseTestPassword);
    await laptop.getByRole('button', { name: 'Sign in', exact: true }).click();
    await laptop.getByRole('heading', { name: 'Your account' }).waitFor();
    await laptop.getByRole('button', { name: 'العربية' }).click();
    await laptop.goto(course + '/progress');
    await expect(laptop.getByText('ليان Smith')).toBeVisible();
    expect(await laptop.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1366);
  } finally {
    await laptop?.close();
    await vite.close();
    await fixture?.close();
  }
});
