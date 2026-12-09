import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { createLocalStorage } from '../../backend/src/storage/local.js';
import { createTestDatabase } from '../helpers/database.js';
import { courseTestPassword, createCourseFixtures } from '../helpers/courses.js';

let database;
let server;
let fixture;
let origin;
let schoolPath;
let teacher;
let colleague;
let student;
let classmate;

function request(path, cookie, body) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (body) {
    headers.set('Content-Type', 'application/json');
    headers.set('X-Learning-Request', '1');
  }
  return fetch(origin + '/api/' + path, {
    headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
  });
}

async function login(email) {
  const response = await request('auth/login', undefined, { email, password: courseTestPassword });
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie').split(';')[0];
}

beforeAll(async () => {
  database = await createTestDatabase();
  await migrate(database.pool);
  fixture = await createCourseFixtures(database.pool);
  server = createApp({ prisma: database.prisma, clock: () => new Date(), storage: createLocalStorage(tmpdir()) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing HTTP address');
  origin = 'http://127.0.0.1:' + address.port;
  schoolPath = 'courses/' + fixture.school.id;
  [teacher, colleague, student, classmate] = await Promise.all([
    login(fixture.teacher.email), login(fixture.otherTeacher.email),
    login(fixture.student.email), login(fixture.otherStudent.email),
  ]);
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(() => resolve()));
  await database?.close();
});

async function draft() {
  const response = await request(schoolPath, teacher, { title: 'Algebra' });
  expect(response.status).toBe(201);
  const { id, revision } = await response.json();
  return {
    id, path: schoolPath + '/' + id, revision, title: 'Algebra', classIds: [fixture.classroom.id],
    sections: [{
      id: randomUUID(), title: 'Variables',
      lessons: [
        { id: randomUUID(), title: 'Introduction', body: '<script>example</script>' },
        { id: randomUUID(), title: 'Practice', body: 'Solve for x.' },
      ],
    }],
  };
}

async function save(course) {
  const response = await request(course.path + '/draft', teacher, course);
  expect(response.status).toBe(200);
  return (await response.json()).revision;
}

async function publish(path, revision, version = 1) {
  const response = await request(path + '/publish', teacher, { revision });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ version });
  return revision + 1;
}

test('draft_hidden_from_student', async () => {
  const course = await draft();
  await save(course);
  expect(await (await request(schoolPath, student)).json()).toEqual([]);
  expect((await request(course.path, student)).status).toBe(404);
  expect((await request(course.path + '/draft', student)).status).toBe(403);
});

test('teacher_publishes_to_assigned_classes', async () => {
  const course = await draft();
  await publish(course.path, await save(course));
  expect(await (await request(schoolPath, student)).json()).toContainEqual(expect.objectContaining({ id: course.id }));
  const manifest = await request(course.path, student);
  expect(manifest.status).toBe(200);
  const { sections, resources } = await manifest.json();
  expect(sections[0].lessons.map(({ id }) => id)).toEqual(course.sections[0].lessons.map(({ id }) => id));
  expect(resources).toEqual([]);
  expect((await request(course.path, classmate)).status).toBe(404);
  expect((await request('courses/' + fixture.otherSchool.id + '/' + course.id, student)).status).toBe(403);
});

test('other_teacher_cannot_edit or assign classes from another school', async () => {
  const course = await draft();
  expect((await request(course.path + '/draft', colleague, course)).status).toBe(404);
  expect((await request(course.path + '/draft', teacher, { ...course, classIds: [fixture.unassignedClass.id] })).status).toBe(404);
  expect((await request(course.path + '/draft', teacher, { ...course, classIds: [fixture.otherClass.id] })).status).toBe(404);
  await expect(database.pool.query(
    "INSERT INTO course_classes (school_id, course_id, class_id, stage) VALUES ($1, $2, $3, 'draft')",
    [fixture.school.id, course.id, fixture.otherClass.id],
  )).rejects.toMatchObject({ code: '23503' });
});

test('publish_update_increments_version and keeps the previous edition visible until release', async () => {
  const course = await draft();
  const publishedRevision = await publish(course.path, await save(course));
  const revision = await save({ ...course, revision: publishedRevision, title: 'Algebra II' });
  expect((await request(course.path + '/draft', teacher, { ...course, revision: publishedRevision })).status).toBe(409);
  expect(await (await request(course.path, student)).json()).toMatchObject({ title: 'Algebra', version: 1 });
  await publish(course.path, revision, 2);
  expect(await (await request(course.path, student)).json()).toMatchObject({ title: 'Algebra II', version: 2 });
});

test('archive_preserves_existing_submissions and retired lesson references', async () => {
  const course = await draft();
  const revision = await publish(course.path, await save(course));
  const lesson = course.sections[0].lessons[0];
  // An assessment module can retain these foreign keys after a lesson is removed or a course archived.
  await database.pool.query(`CREATE TABLE course_test_submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid REFERENCES courses(id), lesson_id uuid REFERENCES lessons(id)
  )`);
  await database.pool.query('INSERT INTO course_test_submissions (course_id, lesson_id) VALUES ($1, $2)', [course.id, lesson.id]);
  const updated = await save({
    ...course, revision, sections: [{ ...course.sections[0], lessons: course.sections[0].lessons.slice(1) }],
  });
  const archivedRevision = await publish(course.path, updated, 2);
  expect((await (await request(course.path, student)).json()).sections[0].lessons).toHaveLength(1);
  expect((await request(course.path + '/archive', teacher, { revision: archivedRevision })).status).toBe(204);
  expect((await request(course.path, student)).status).toBe(404);
  expect(await (await request(course.path + '/draft', teacher)).json()).toMatchObject({ status: 'archived' });
  expect((await database.pool.query('SELECT course_id, lesson_id FROM course_test_submissions')).rows)
    .toEqual([{ course_id: course.id, lesson_id: lesson.id }]);
});
