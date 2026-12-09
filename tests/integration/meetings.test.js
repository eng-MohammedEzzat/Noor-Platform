import { afterAll, beforeAll, expect, test } from 'vitest';
import { once } from 'node:events';
import { createApp } from '../../backend/src/app.js';
import { resourceFixture } from '../helpers/resources.js';

let fixture, server, base, meeting, app;
let now = new Date(), removeFails = false;
const issued = [], revoked = new Set(), muted = [];
const failedIdentities = new Set();
const provider = {
  url: 'wss://policy.livekit.cloud',
  async createRoom(room, limit) { this.limit = limit; },
  async issueToken(input) { issued.push(input); return JSON.stringify(input); },
  async removeParticipant(room, identity) { if (removeFails || failedIdentities.has(identity)) throw new Error('Provider outage'); revoked.add(identity); },
  async muteParticipant(room, identity) { muted.push(identity); },
};
async function request(path = '', body, cookie = fixture.teacherCookie, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, { method, headers: { Cookie: cookie, 'X-Learning-Request': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) };
}
beforeAll(async () => {
  fixture = await resourceFixture();
  app = createApp({ prisma: fixture.database.prisma, clock: () => now, storage: fixture.storage, meetingProvider: provider, meetingCapacity: 2 });
  server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api/meetings/' + fixture.school.id;
});
afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); await fixture?.close(); });
test('teacher schedules while students cannot schedule or start meetings', async () => {
  const input = { courseId: fixture.courseId, title: 'Live algebra', startsAt: new Date().toISOString() };
  expect((await request('', input, fixture.studentCookie)).status).toBe(403);
  const result = await request('', input); expect(result.status).toBe(201); meeting = result.body;
  expect(meeting).toMatchObject({ title: input.title, status: 'scheduled', canHost: true });
  expect((await request('/' + meeting.id + '/start', {}, fixture.studentCookie)).status).toBe(403);
});
test('waiting_student_has_no_room_token and host must start', async () => {
  expect((await request('/' + meeting.id + '/admission', {}, fixture.studentCookie)).body).toEqual({ status: 'waiting' });
  expect((await request('/' + meeting.id + '/join', {}, fixture.studentCookie)).status).toBe(409);
  expect(issued).toHaveLength(0);
  expect((await request('/' + meeting.id + '/start', {})).status).toBe(200);
  expect((await request('/' + meeting.id + '/join', {}, fixture.studentCookie)).status).toBe(403);
  expect(issued).toHaveLength(0);
});
test('teacher_admission_enables_join and student_cannot_request_host_grants', async () => {
  expect((await request('/' + meeting.id + '/participants/' + fixture.student.id + '/admit', {})).status).toBe(200);
  const joined = await request('/' + meeting.id + '/join', { role: 'host', roomAdmin: true }, fixture.studentCookie);
  expect(joined.status).toBe(200); expect(Object.keys(joined.body).sort()).toEqual(['token', 'url']);
  expect(issued.at(-1)).toMatchObject({ role: 'student', ttlSeconds: 300 });
  expect((await request('/' + meeting.id)).body.participants).toContainEqual(expect.objectContaining({ userId: fixture.student.id, status: 'admitted', displayName: 'Student' }));
  expect((await request('/' + meeting.id, undefined, fixture.studentCookie)).body.participants).toBeUndefined();
});
test('cross_class_token_is_denied and student moderation is denied', async () => {
  expect((await request('/' + meeting.id + '/join', {}, fixture.otherCookie)).status).toBe(404);
  expect((await request('/' + meeting.id + '/participants/' + fixture.student.id + '/remove', {}, fixture.studentCookie)).status).toBe(403);
});
test('teacher mute only mutes and removed_student_cannot_rejoin with issued credential', async () => {
  const old = issued.at(-1);
  expect((await request('/' + meeting.id + '/participants/' + fixture.student.id + '/mute', { muted: false })).status).toBe(200);
  expect(muted).toContain(old.identity);
  expect((await request('/' + meeting.id + '/participants/' + fixture.student.id + '/remove', {})).status).toBe(200);
  expect(revoked.has(old.identity)).toBe(true);
  expect((await request('/' + meeting.id + '/join', {}, fixture.studentCookie)).status).toBe(403);
  expect((await request('/' + meeting.id + '/admission', {}, fixture.studentCookie)).body.status).toBe('removed');
});
test('suspension_removes_active_participant without client polling', async () => {
  const next = await request('', { courseId: fixture.courseId, title: 'Second lesson', startsAt: new Date().toISOString() });
  meeting = next.body;
  await request('/' + meeting.id + '/start', {});
  await request('/' + meeting.id + '/admission', {}, fixture.studentCookie);
  await request('/' + meeting.id + '/participants/' + fixture.student.id + '/admit', {});
  await request('/' + meeting.id + '/join', {}, fixture.studentCookie);
  const identity = issued.at(-1).identity;
  await fixture.database.prisma.school_memberships.update({ where: { school_id_user_id: { school_id: fixture.school.id, user_id: fixture.student.id } }, data: { status: 'suspended' } });
  await app.locals.meetingService.reconcile();
  expect(revoked.has(identity)).toBe(true);
  expect((await request('/' + meeting.id + '/join', {}, fixture.studentCookie)).status).toBe(403);
});
test('revocation retries after a provider outage longer than token refresh lifetime', async () => {
  await fixture.database.prisma.school_memberships.update({ where: { school_id_user_id: { school_id: fixture.school.id, user_id: fixture.student.id } }, data: { status: 'active' } });
  meeting = (await request('', { courseId: fixture.courseId, title: 'Outage lesson', startsAt: now.toISOString() })).body;
  await request('/' + meeting.id + '/start', {});
  await request('/' + meeting.id + '/admission', {}, fixture.studentCookie);
  await request('/' + meeting.id + '/participants/' + fixture.student.id + '/admit', {});
  await request('/' + meeting.id + '/join', {}, fixture.studentCookie);
  const identity = issued.at(-1).identity;
  removeFails = true;
  expect((await request('/' + meeting.id + '/participants/' + fixture.student.id + '/remove', {})).status).toBe(503);
  expect((await request('/' + meeting.id + '/join', {}, fixture.studentCookie)).status).toBe(403);
  now = new Date(now.getTime() + 12 * 60_000); removeFails = false;
  await app.locals.meetingService.reconcile();
  expect(revoked.has(identity)).toBe(true);
});
test('concurrent admissions enforce capacity with the teacher place reserved', async () => {
  await fixture.database.prisma.class_students.create({ data: { school_id: fixture.school.id, class_id: fixture.classroom.id, user_id: fixture.otherStudent.id } });
  meeting = (await request('', { courseId: fixture.courseId, title: 'Capacity lesson', startsAt: now.toISOString() })).body;
  await request('/' + meeting.id + '/start', {});
  await request('/' + meeting.id + '/admission', {}, fixture.studentCookie);
  await request('/' + meeting.id + '/admission', {}, fixture.otherCookie);
  const responses = await Promise.all([fixture.student, fixture.otherStudent].map(user => request('/' + meeting.id + '/participants/' + user.id + '/admit', {})));
  expect(responses.map(result => result.status).sort()).toEqual([200, 409]);
  expect(responses.find(result => result.status === 409).body.code).toBe('meetingCapacity');
  expect(provider.limit).toBe(2);
});
test('session expiry removes media access and one failed removal does not starve other identities', async () => {
  const fresh = (await request('', { courseId: fixture.courseId, title: 'Session lesson', startsAt: now.toISOString() })).body;
  await request('/' + fresh.id + '/start', {});
  for (const [user, cookie] of [[fixture.teacher, fixture.teacherCookie], [fixture.student, fixture.studentCookie]]) {
    if (user.id === fixture.student.id) {
      await request('/' + fresh.id + '/admission', {}, cookie);
      await request('/' + fresh.id + '/participants/' + user.id + '/admit', {});
    }
    expect((await request('/' + fresh.id + '/join', {}, cookie)).status).toBe(200);
  }
  const participant = await fixture.database.prisma.meeting_participants.findUnique({ where: { meeting_id_user_id: { meeting_id: fresh.id, user_id: fixture.student.id } } });
  await fixture.database.prisma.account_sessions.update({ where: { token_hash: participant.session_hash }, data: { expires_at: new Date(now.getTime() - 1) } });
  await app.locals.meetingService.reconcile();
  expect(revoked.has(participant.identity)).toBe(true);
  const host = issued.at(-2).identity;
  failedIdentities.add(participant.identity);
  await fixture.database.prisma.courses.update({ where: { id: fixture.courseId }, data: { archived_at: now } });
  const sweep = await app.locals.meetingService.reconcile();
  expect(sweep.failures).toBeGreaterThan(0);
  expect(revoked.has(host)).toBe(true);
  failedIdentities.clear();
});
