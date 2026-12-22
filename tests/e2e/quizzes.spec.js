import { expect, test } from '@playwright/test';
import { createServer as createViteServer } from 'vite';
import { courseTestPassword } from '../helpers/courses.js';
import { resourceFixture } from '../helpers/resources.js';

async function signIn(page, origin, email) {
  await page.goto(origin + '/login');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
}

test('a timed quiz saves answers across reconnects and allows teachers to finish grading', async ({ page, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to run the quiz database fixture.');
  const vite = await createViteServer({ root: 'frontend', server: { middlewareMode: true, hmr: false } });
  let fixture;
  let student;
  try {
    fixture = await resourceFixture(undefined, vite.middlewares);
    const courseUrl = fixture.origin + '/schools/' + fixture.school.id + '/courses/' + fixture.courseId;
    await signIn(page, fixture.origin, fixture.teacher.email);
    await page.goto(courseUrl + '/edit');
    await page.getByRole('link', { name: 'Quizzes', exact: true }).click();
    await page.getByText('New quiz', { exact: true }).click();
    await page.getByLabel('Quiz title').fill('Variables check');
    await page.getByLabel('Time limit in minutes').fill('5');
    await page.getByLabel('Question prompt').fill('Which is a variable?');
    await page.getByLabel('Option 1', { exact: true }).fill('x');
    await page.getByLabel('Option 2', { exact: true }).fill('2');
    await page.getByLabel('Correct option 1').check();
    await page.getByRole('button', { name: 'Add question' }).click();
    const written = page.getByRole('group', { name: 'Question 2' });
    await written.getByLabel('Question type').selectOption('written');
    await written.getByLabel('Question prompt').fill('How did you decide?');
    await page.getByRole('button', { name: 'Create quiz' }).click();
    await expect(page.getByRole('heading', { name: 'Variables check' })).toBeVisible();
    await expect(page).toHaveURL(/\/quizzes\/[\da-f-]{36}$/);
    const teacherQuizUrl = page.url();

    student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await signIn(student, fixture.origin, fixture.student.email);
    await student.goto(courseUrl);
    await student.getByRole('link', { name: 'Quizzes', exact: true }).click();
    await student.getByRole('link', { name: 'Variables check' }).click();
    await student.getByRole('button', { name: 'Start quiz' }).click();
    await expect(student.getByRole('timer')).toBeVisible();
    await student.getByRole('radio', { name: 'x', exact: true }).check();
    await expect(student.getByRole('status').filter({ hasText: 'Answers saved' })).toBeVisible();
    await student.context().setOffline(true);
    await student.getByLabel('Your written answer').fill('A letter can stand for a number.');
    await expect(student.getByRole('alert')).toContainText('The timer keeps running');
    await student.context().setOffline(false);
    await expect(student.getByRole('status').filter({ hasText: 'Answers saved' })).toBeVisible();
    await student.reload();
    await expect(student.getByRole('radio', { name: 'x', exact: true })).toBeChecked();
    await expect(student.getByLabel('Your written answer')).toHaveValue('A letter can stand for a number.');
    expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    student.once('dialog', (dialog) => dialog.accept());
    await student.getByRole('button', { name: 'Submit quiz' }).click();
    await expect(student.getByText('Awaiting written grading', { exact: true })).toBeVisible();

    await page.goto(teacherQuizUrl);
    await page.getByRole('link', { name: /Attempt 1/ }).click();
    await page.getByLabel('Awarded points').fill('1');
    await page.getByRole('button', { name: 'Save score' }).click();
    await expect(page.getByText('Final score', { exact: true })).toBeVisible();
    await student.reload();
    await expect(student.getByText(/2\s*\/\s*2/).first()).toBeVisible();
  } finally {
    await student?.close();
    await vite.close();
    await fixture?.close();
  }
});
