import { expect, test, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { courseTestPassword } from '../helpers/courses.js';
import { pdf, resourceFixture } from '../helpers/resources.js';

let fixture;
let path;

beforeAll(async () => {
  fixture = await resourceFixture();
  path = fixture.origin + '/api/assignments/' + fixture.school.id + '/' + fixture.courseId;
});
afterAll(async () => fixture?.close());

async function request(url, cookie, body) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie, ...(body && { 'Content-Type': 'application/json', 'X-Learning-Request': '1' }) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function create(fields = {}) {
  const result = await request(path, fixture.teacherCookie, {
    title: 'Algebra homework', instructions: 'Find x.', maxPoints: 10,
    dueAt: null, allowText: true, allowFiles: true, ...fields,
  });
  expect(result.status).toBe(201);
  return path + '/' + result.body.id;
}

function answer(url, text, requestKey = randomUUID(), attachmentIds = []) {
  return request(url + '/submit', fixture.studentCookie, { text, requestKey, attachmentIds });
}

test('retry_returns_same_submission even after closing', async () => {
  const url = await create();
  const key = randomUUID();
  expect((await request(url + '/draft', fixture.studentCookie, { text: 'draft', attachmentIds: [] })).status).toBe(200);
  const results = await Promise.all([answer(url, 'x = 2', key), answer(url, 'x = 2', key)]);
  expect(results.map(({ status }) => status)).toEqual([200, 200]);
  expect(results[0].body.id).toBe(results[1].body.id);
  expect((await request(url + '/state', fixture.teacherCookie, { closed: true })).status).toBe(204);
  expect((await answer(url, 'x = 2', key)).body.id).toBe(results[0].body.id);
  expect((await answer(url, 'different', key)).status).toBe(409);
});

test('late_submission_is_flagged', async () => {
  const url = await create({ dueAt: new Date(Date.now() - 3600_000).toISOString() });
  const result = await answer(url, 'late answer');
  expect(result.status).toBe(200);
  expect(result.body.late).toBe(true);
  expect((await answer(url, 'another answer')).status).toBe(409);
});

test('closed_assignment_rejects_submission and reopening restores it', async () => {
  const url = await create();
  expect((await request(url + '/state', fixture.teacherCookie, { closed: true })).status).toBe(204);
  expect((await answer(url, 'blocked')).status).toBe(409);
  expect((await request(url + '/state', fixture.teacherCookie, { closed: false })).status).toBe(204);
  expect((await answer(url, 'now open')).status).toBe(200);
});

test('before_deadline_replacement_preserves_history', async () => {
  const url = await create({ dueAt: new Date(Date.now() + 3600_000).toISOString() });
  const upload = await fetch(url + '/attachments', {
    method: 'POST', headers: { Cookie: fixture.studentCookie, 'Content-Type': 'application/pdf',
      'X-Learning-Request': '1', 'X-Learning-Filename': 'Answer.pdf' }, body: pdf,
  });
  expect(upload.status).toBe(201);
  const attachment = await upload.json();
  expect((await fetch(url + '/attachments/' + attachment.id, { headers: { Cookie: fixture.teacherCookie } })).status).toBe(404);
  expect((await answer(url, 'first', randomUUID(), [attachment.id])).body.revision).toBe(1);
  expect((await answer(url, 'second')).body.revision).toBe(2);
  const { body } = await request(url, fixture.studentCookie);
  expect(body.submissions.map(({ text }) => text)).toEqual(['second', 'first']);
  expect(body.submissions[1].attachments).toEqual([attachment]);
  expect((await fetch(url + '/attachments/' + attachment.id, { headers: { Cookie: fixture.teacherCookie } })).status).toBe(200);
  await fixture.database.prisma.class_students.create({
    data: { school_id: fixture.school.id, class_id: fixture.classroom.id, user_id: fixture.otherStudent.id },
  });
  expect((await request(url + '/submit', fixture.otherCookie, { text: '', requestKey: randomUUID(), attachmentIds: [attachment.id] })).status).toBe(404);
  expect((await fetch(url + '/attachments/' + attachment.id, { headers: { Cookie: fixture.otherCookie } })).status).toBe(404);
});

test('grade_change_is_audited and scoped to the course owner', async () => {
  const url = await create();
  const { body } = await answer(url, 'grade this');
  const gradeUrl = url + '/submissions/' + body.id + '/grade';
  await fixture.database.prisma.school_memberships.create({
    data: { school_id: fixture.otherSchool.id, user_id: fixture.otherTeacher.id, role: 'teacher' },
  });
  const login = await fetch(fixture.origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
    body: JSON.stringify({ email: fixture.otherTeacher.email, password: courseTestPassword }),
  });
  expect(login.status).toBe(200);
  const otherTeacher = login.headers.get('set-cookie').split(';')[0];
  expect((await request(gradeUrl.replace(fixture.school.id, fixture.otherSchool.id), otherTeacher, { points: 8, feedback: '' })).status).toBe(404);
  expect((await request(gradeUrl, otherTeacher, { points: 8, feedback: '' })).status).toBe(404);
  expect((await request(gradeUrl, fixture.studentCookie, { points: 8, feedback: '' })).status).toBe(403);
  expect((await request(gradeUrl, fixture.teacherCookie, { points: 11, feedback: '' })).status).toBe(400);
  expect((await request(gradeUrl, fixture.teacherCookie, { points: 8, feedback: 'Good' })).status).toBe(204);
  expect((await request(gradeUrl, fixture.teacherCookie, { points: 9, feedback: 'Updated' })).status).toBe(204);
  const detail = await request(url, fixture.studentCookie);
  expect(detail.body.submissions[0]).toMatchObject({ points: 9, feedback: 'Updated' });
  const events = await fixture.database.prisma.assignment_grade_events.findMany({
    where: { submission_id: body.id }, orderBy: { id: 'asc' },
  });
  expect(events.map(({ previous_points, points }) => [previous_points, points])).toEqual([[null, 8], [8, 9]]);
});
