import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { createLocalStorage } from '../../backend/src/storage/local.js';
import { createTestDatabase } from '../helpers/database.js';

let database;
let server;
let origin;
const mailbox = new Map();

beforeAll(async () => {
  database = await createTestDatabase();
  await migrate(database.pool);
  server = createApp({
    prisma: database.prisma, clock: () => new Date(), storage: createLocalStorage(tmpdir()),
    sendAccountEmail: async ({ purpose, to, token }) => { mailbox.set(purpose + ':' + to, token); },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing HTTP address');
  origin = 'http://127.0.0.1:' + address.port;
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(() => resolve()));
  await database?.close();
});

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

async function account(name) {
  const email = name + '@example.test';
  const password = 'school-example-123';
  const registration = await request('auth/register', undefined, { email, displayName: name, password });
  expect(registration.status).toBe(201);
  const { userId } = await registration.json();
  expect((await request('auth/verify', undefined, { token: mailbox.get('verify:' + email) })).status).toBe(204);
  const login = await request('auth/login', undefined, { email, password });
  expect(login.status).toBe(200);
  return { userId, email, cookie: login.headers.get('set-cookie').split(';', 1)[0] };
}

test('school requests, class scope, invitations and suspension', async () => {
  const operator = await account('operator');
  const admin = await account('admin');
  const student = await account('student');
  const teacher = await account('teacher');
  const applicant = await account('applicant');
  const create = { name: 'East School', adminEmail: admin.email, timezone: 'UTC' };
  expect((await request('schools/provision', student.cookie, create)).status).toBe(403);
  await database.pool.query('INSERT INTO platform_operators (user_id) VALUES ($1)', [operator.userId]);
  const created = await request('schools/provision', operator.cookie, create);
  expect(created.status).toBe(201);
  const { id: schoolId } = await created.json();
  const other = await request('schools/provision', operator.cookie, { ...create, name: 'West School', adminEmail: teacher.email });
  expect(other.status).toBe(201);
  const { id: otherSchoolId } = await other.json();
  const east = 'schools/' + schoolId;
  const west = 'schools/' + otherSchoolId;
  expect(await (await request('schools/directory')).json()).toEqual([
    { id: schoolId, name: 'East School' }, { id: otherSchoolId, name: 'West School' },
  ]);
  expect((await request(west + '/classes', admin.cookie, { name: 'Cross-school' })).status).toBe(403);
  expect((await request(east + '/classes', operator.cookie)).status).toBe(403);

  async function createClass(school, cookie, name) {
    const response = await request(school + '/classes', cookie, { name });
    expect(response.status).toBe(201);
    return (await response.json()).id;
  }
  const classId = await createClass(east, admin.cookie, 'Math');
  const hiddenClassId = await createClass(east, admin.cookie, 'Science');
  const otherClassId = await createClass(west, teacher.cookie, 'West Math');

  // applicant_sees_status_not_roster
  expect((await request(east + '/requests', student.cookie, {})).status).toBe(201);
  expect((await (await request('schools/me', student.cookie)).json()).requests).toEqual([{ schoolId, status: 'pending' }]);
  expect((await request(east + '/requests', student.cookie)).status).toBe(403);
  expect((await request(east + '/classes/' + classId + '/roster', student.cookie)).status).toBe(403);
  expect((await request(west + '/requests', applicant.cookie, {})).status).toBe(201);
  const [rejectedRequest] = await (await request(west + '/requests', teacher.cookie)).json();
  expect((await request(west + '/requests/' + rejectedRequest.id + '/decision', teacher.cookie, { decision: 'rejected' })).status).toBe(204);
  expect((await (await request('schools/me', applicant.cookie)).json()).requests).toEqual([
    { schoolId: otherSchoolId, status: 'rejected' },
  ]);
  expect((await request(west + '/classes', applicant.cookie)).status).toBe(403);

  // admin_approval_enables_only_assigned_class
  const [application] = await (await request(east + '/requests', admin.cookie)).json();
  const decide = east + '/requests/' + application.id + '/decision';
  expect((await request(decide, admin.cookie, { decision: 'approved', classIds: [otherClassId] })).status).toBe(404);
  expect((await request(decide, admin.cookie, { decision: 'approved', classIds: [classId] })).status).toBe(204);
  expect(await (await request(east + '/classes', student.cookie)).json()).toEqual([{ id: classId, name: 'Math' }]);
  expect((await request(east + '/classes/' + hiddenClassId, student.cookie)).status).toBe(404);
  expect((await request(east + '/classes/' + classId + '/roster', student.cookie)).status).toBe(403);

  // teacher_invite_is_single_use
  expect((await request(east + '/invitations', admin.cookie, { email: teacher.email })).status).toBe(201);
  const token = mailbox.get('teacher-invite:' + teacher.email);
  expect(token).toBeTruthy();
  expect((await request('schools/accept-invitation', student.cookie, { token })).status).toBe(400);
  const redemption = await Promise.all([1, 2].map(() => request('schools/accept-invitation', teacher.cookie, { token })));
  expect(redemption.map(({ status }) => status).sort()).toEqual([200, 400]);
  expect((await request(east + '/classes/' + classId + '/teachers', admin.cookie, { userId: teacher.userId })).status).toBe(204);
  expect((await request(east + '/classes/' + classId + '/roster', teacher.cookie)).status).toBe(200);
  expect((await request(east + '/classes/' + hiddenClassId + '/roster', teacher.cookie)).status).toBe(404);

  // suspension_denies_existing_session
  expect((await request(east + '/members/' + student.userId + '/suspend', admin.cookie, {})).status).toBe(204);
  expect((await request(east + '/classes', student.cookie)).status).toBe(403);
  expect((await request('auth/me', student.cookie)).status).toBe(200);
  const audit = await database.pool.query('SELECT action FROM school_audit_events WHERE school_id = $1', [schoolId]);
  expect(audit.rows.map(({ action }) => action)).toEqual(expect.arrayContaining([
    'school.provisioned', 'request.approved', 'teacher.invited', 'teacher.joined', 'membership.suspended',
  ]));

  process.env.PLATFORM_SCHOOL_ID = schoolId;
  try {
    expect(await (await request('schools/directory')).json()).toEqual([{ id: schoolId, name: 'East School' }]);
    expect((await (await request('schools/me', teacher.cookie)).json()).memberships).toEqual([{ id: schoolId, name: 'East School', role: 'teacher', status: 'active' }]);
    expect((await request(west + '/classes', teacher.cookie)).status).toBe(404);
    expect((await request(west + '/requests', applicant.cookie, {})).status).toBe(404);
    expect((await request('schools/provision', operator.cookie, create)).status).toBe(403);
  } finally {
    delete process.env.PLATFORM_SCHOOL_ID;
  }
});
