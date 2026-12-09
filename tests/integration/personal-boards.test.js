import { beforeAll, afterAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resourceFixture } from '../helpers/resources.js';

let f;
beforeAll(async () => { f = await resourceFixture(); });
afterAll(async () => f?.close());
async function request(path, method = 'GET', body, cookie = f.studentCookie) {
  const r = await fetch(f.origin + path, { method, headers: { Cookie: cookie, 'X-Learning-Request': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
function doc(id, text = 'Original') { return { id, revision: 0, elements: [{ id: randomUUID(), kind: 'text', x: 20, y: 30, width: 200, height: 60, text, color: '#112233', strokeWidth: 3 }] }; }
test('stale_revision_creates_conflict_copy and private ownership', async () => {
  const id = randomUUID(); const path = '/api/boards/' + f.school.id + '/' + id; const document = doc(id);
  expect((await request(path, 'PUT', { baseRevision: 0, document })).status).toBe(200);
  const conflict = await request(path, 'PUT', { baseRevision: 0, document: doc(id, 'Device two') });
  expect(conflict.body.conflictCopyId).toBeTruthy();
  expect((await request(path)).body.elements[0].text).toBe('Original');
  expect((await request('/api/boards/' + f.school.id + '/' + conflict.body.conflictCopyId)).body.elements[0].text).toBe('Device two');
  expect((await request(path, 'GET', undefined, f.otherCookie)).status).toBe(404);
});
test('concurrent_initial_save_preserves_both_devices and rejects unsafe documents', async () => {
  const id = randomUUID(); const path = '/api/boards/' + f.school.id + '/' + id;
  const results = await Promise.all(['One', 'Two'].map((text) => request(path, 'PUT', { baseRevision: 0, document: doc(id, text) })));
  expect(results.map((r) => r.status)).toEqual([200, 200]);
  expect(results.filter((r) => r.body.conflictCopyId)).toHaveLength(1);
  const unsafe = doc(id); unsafe.elements[0].color = 'url(https://example.com)';
  expect((await request(path, 'PUT', { baseRevision: 1, document: unsafe })).status).toBe(400);
  const csrf = await fetch(f.origin + path, { method: 'PUT', headers: { Cookie: f.studentCookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRevision: 1, document: doc(id) }) });
  expect(csrf.status).toBe(403);
});
test('submitted_snapshot_survives_later_edits and format policy', async () => {
  const id = randomUUID(); const path = '/api/boards/' + f.school.id + '/' + id;
  await request(path, 'PUT', { baseRevision: 0, document: doc(id) });
  const snapshot = await request(path + '/snapshots', 'POST', {});
  expect(snapshot.status).toBe(201);
  const assignmentPath = '/api/assignments/' + f.school.id + '/' + f.courseId;
  const create = async (allowBoard) => request(assignmentPath, 'POST', { title: 'Board optional', instructions: 'Explain.', maxPoints: 10, dueAt: null, allowText: true, allowFiles: true, allowBoard }, f.teacherCookie);
  const denied = await create(false);
  const answer = { text: '', attachmentIds: [], boardSnapshotIds: [snapshot.body.snapshotId], requestKey: randomUUID() };
  expect((await request(assignmentPath + '/' + denied.body.id + '/submit', 'POST', answer)).status).toBe(400);
  expect((await request(assignmentPath + '/' + denied.body.id + '/submit', 'POST', { ...answer, text: 'Text still works', boardSnapshotIds: [] })).status).toBe(200);
  const allowed = await create(true); const target = assignmentPath + '/' + allowed.body.id;
  await f.database.prisma.class_students.create({ data: { school_id: f.school.id, class_id: f.classroom.id, user_id: f.otherStudent.id } });
  expect((await request(target + '/submit', 'POST', { ...answer, requestKey: randomUUID() }, f.otherCookie)).status).toBe(404);
  expect((await request(target + '/submit', 'POST', answer)).status).toBe(200);
  await request(path, 'PUT', { baseRevision: 1, document: doc(id, 'Changed') });
  const image = await fetch(f.origin + target + '/board-snapshots/' + snapshot.body.snapshotId, { headers: { Cookie: f.teacherCookie } });
  expect(image.status).toBe(200); expect(image.headers.get('content-type')).toContain('image/svg+xml');
  const svg = await image.text(); expect(svg).toContain('Original'); expect(svg).not.toContain('Changed');
  expect((await request(target + '/submit', 'POST', { ...answer, requestKey: randomUUID() }, f.otherCookie)).status).not.toBe(200);
});
