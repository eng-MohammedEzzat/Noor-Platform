import { expect, test } from '@playwright/test';

const schoolId = 'b42d6c4b-6aae-47b6-ad1a-d72ae5819f1d';
const courses = [
  { id: '00000000-0000-4000-8000-000000000001', title: 'Algebra basics', status: 'published' },
  { id: '00000000-0000-4000-8000-000000000002', title: 'اللغة العربية: القراءة والتعبير', status: 'draft' },
  { id: '00000000-0000-4000-8000-000000000003', title: 'Science and discovery', status: 'published' },
];

async function workspace(page, { role = 'teacher', items = courses, courseResponse } = {}) {
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const school = { id: schoolId, name: 'Noor Learning School', role, status: 'active' };
    if (path === '/api/courses/' + schoolId) {
      if (courseResponse) return courseResponse(route);
      return route.fulfill({ json: items });
    }
    const data = path.endsWith('/directory') ? [school]
      : path.endsWith('/schools/me') ? { memberships: [school], requests: [] } : [];
    return route.fulfill({ json: data });
  });
}

test('course search survives reload, clears empty results, and keeps unique course links', async ({ page }) => {
  await workspace(page);
  await page.goto('/schools?keep=value');
  const library = page.getByRole('region', { name: 'Your courses' });
  await expect(library.locator('.course-card')).toHaveCount(3);
  await expect(library.getByRole('link', { name: 'Algebra basics', exact: true })).toHaveCount(1);
  await library.getByRole('searchbox').fill('ALGEBRA');
  await expect(library.locator('.course-card')).toHaveCount(1);
  await expect(page).toHaveURL(/keep=value&courseSearch=ALGEBRA/);
  await page.reload();
  await expect(library.getByRole('searchbox')).toHaveValue('ALGEBRA');
  await expect(library.locator('.course-card')).toHaveCount(1);
  await library.getByRole('searchbox').fill('no matching title');
  await expect(library.getByRole('heading', { name: 'No matching courses' })).toBeVisible();
  await library.getByRole('button', { name: 'Show all courses' }).click();
  await expect(library.locator('.course-card')).toHaveCount(3);
  await expect(page).toHaveURL(/\/schools\?keep=value$/);
  await expect(library.getByLabel('Course title', { exact: true })).toBeVisible();
});

test('student Arabic library works on a narrow phone with long mixed titles and keyboard skip', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem('learning-language', 'ar'));
  await workspace(page, { role: 'student', items: [{ ...courses[0], title: 'مقرر Math ' + 'عنوانطويل'.repeat(20) }] });
  await page.goto('/schools');
  const library = page.locator('.dashboard-courses');
  await expect(library.locator('.course-card')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(library.locator('.course-status')).toHaveCount(0);
  await expect(library.locator('.create-course-form')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'تجاوز إلى المحتوى الرئيسي' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  await library.getByRole('searchbox').fill('Math');
  await expect(library.locator('.course-card')).toHaveCount(1);
  expect((await library.getByRole('searchbox').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: 'output/ui-skills-mobile.png', fullPage: true });
});

test('course loading reserves card space and then displays fetched content', async ({ page }) => {
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  await workspace(page, { courseResponse: async route => { await ready; return route.fulfill({ json: courses }); } });
  await page.goto('/schools');
  const library = page.locator('.dashboard-courses');
  await expect(library.getByRole('status')).toHaveText('Loading your courses…');
  await expect(library.locator('.course-skeleton')).toHaveCount(3);
  release();
  await expect(library.locator('.course-card')).toHaveCount(3);
  await expect(library.locator('.course-skeleton')).toHaveCount(0);
});

test('failed course load offers recovery without hiding the create form', async ({ page }) => {
  let failed = true;
  await workspace(page, { courseResponse: route => route.fulfill(failed
    ? { status: 500, json: { messageKey: 'unexpectedError' } }
    : { json: courses }) });
  await page.goto('/schools');
  const library = page.locator('.dashboard-courses');
  await expect(library.getByRole('alert')).toBeVisible();
  await expect(library.getByLabel('Course title', { exact: true })).toBeVisible();
  failed = false;
  await library.getByRole('button', { name: 'Try loading courses again' }).click();
  await expect(library.locator('.course-card')).toHaveCount(3);
  await expect(library.getByRole('alert')).toHaveCount(0);
});

test('empty student library explains the state without a redundant search field', async ({ page }) => {
  await workspace(page, { role: 'student', items: [] });
  await page.goto('/schools');
  const library = page.locator('.dashboard-courses');
  await expect(library.getByRole('heading', { name: 'Your course library starts here' })).toBeVisible();
  await expect(library.getByRole('searchbox')).toHaveCount(0);
  await expect(library.locator('.create-course-form')).toHaveCount(0);
});
