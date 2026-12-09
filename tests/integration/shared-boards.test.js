import { afterAll, beforeAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../../backend/src/app.js';
import { resourceFixture, pdf } from '../helpers/resources.js';

let fixture, base, board;
const element = () => ({ id: randomUUID(), kind: 'rectangle', x: 1, y: 1, width: 30, height: 20, color: '#123456', strokeWidth: 3 });
async function request(path = '', body, cookie = fixture.teacherCookie, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, { method, headers: { Cookie: cookie, 'X-Learning-Request': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) };
}
const operation = (op, epoch = 0, operationId = randomUUID(), cookie = fixture.teacherCookie) => request('/' + board.id + '/operations', { operationId, expectedEpoch: epoch, operation: op }, cookie);
beforeAll(async () => {
  fixture = await resourceFixture();
  base = fixture.origin + '/api/shared-boards/' + fixture.school.id;
});
afterAll(async () => fixture?.close());

test('teacher creates a course board while viewers cannot send operations', async () => {
  const created = await request('', { title: 'Classroom', courseId: fixture.courseId });
  expect(created.status).toBe(201);
  board = created.body;
  expect((await request('/' + board.id, undefined, fixture.studentCookie)).body).toMatchObject({ canEdit: false, sequence: 0, epoch: 0 });
  expect((await operation({ type: 'put', element: element() }, 0, randomUUID(), fixture.studentCookie)).status).toBe(403);
  expect((await request('/' + board.id, undefined, fixture.otherCookie)).status).toBe(404);
});

test('teacher grant enables editor and concurrent duplicate operation is not replayed', async () => {
  expect((await request('/' + board.id + '/editors/' + fixture.student.id, { canEdit: true }, fixture.teacherCookie, 'PUT')).status).toBe(204);
  const operationId = randomUUID(), item = element();
  const accepted = await Promise.all([1, 2].map(() => operation({ type: 'put', element: item }, 0, operationId, fixture.studentCookie)));
  expect(accepted.map(r => r.status)).toEqual([200, 200]);
  expect(accepted.map(r => r.body.sequence)).toEqual([1, 1]);
  expect((await request('/' + board.id)).body.document.elements).toEqual([item]);
});

test('per-user undo preserves another editor work and teacher clear rejects old epoch', async () => {
  const item = element();
  await operation({ type: 'put', element: item });
  await operation({ type: 'undo' }, 0, randomUUID(), fixture.studentCookie);
  expect((await request('/' + board.id)).body.document.elements).toEqual([item]);
  expect((await operation({ type: 'clear' }, 0, randomUUID(), fixture.studentCookie)).status).toBe(403);
  expect((await operation({ type: 'clear' })).body).toMatchObject({ epoch: 1, sequence: 4, document: { elements: [] } });
  expect((await operation({ type: 'put', element: element() })).status).toBe(409);
});

async function live(cookie, path = '/' + board.id + '/events') {
  const abort = new AbortController();
  const response = await fetch(base + path, { headers: { Cookie: cookie }, signal: abort.signal });
  const reader = response.body.getReader();
  let buffer = '';
  return { response, close: () => abort.abort(), async next() {
    while (!buffer.includes('\n\n')) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error('Live board closed');
      buffer += new TextDecoder().decode(chunk.value);
    }
    const boundary = buffer.indexOf('\n\n'), value = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
    return value;
  } };
}

test('two authenticated live clients receive canonical state and reconnect loads durable state', async () => {
  const teacher = await live(fixture.teacherCookie), student = await live(fixture.studentCookie);
  try {
    expect(await teacher.next()).toContain('board:state');
    expect(await student.next()).toContain('board:state');
    const item = element();
    const result = await operation({ type: 'put', element: item }, 1);
    expect(result.status).toBe(200);
    expect(await teacher.next()).toContain(item.id);
    expect(await student.next()).toContain(item.id);
    const reconnected = await live(fixture.studentCookie);
    try { expect(await reconnected.next()).toContain(item.id); } finally { reconnected.close(); }
    expect((await request('/' + board.id)).body.document.elements).toEqual([item]);
  } finally { teacher.close(); student.close(); }
});

test('suspension closes open board access and prevents later operations', async () => {
  const client = await live(fixture.studentCookie);
  try {
    await client.next();
    await fixture.database.prisma.school_memberships.update({ where: { school_id_user_id: { school_id: fixture.school.id, user_id: fixture.student.id } }, data: { status: 'suspended' } });
    expect(await client.next()).toContain('board:revoked');
    expect((await operation({ type: 'put', element: element() }, 1, randomUUID(), fixture.studentCookie)).status).toBe(403);
  } finally { client.close(); }
});

test('another API process recovers the same durable state after restart', async () => {
  const server = createApp({ prisma: fixture.database.prisma, clock: () => new Date(), storage: fixture.storage }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/shared-boards/' + fixture.school.id + '/' + board.id, { headers: { Cookie: fixture.teacherCookie } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual((await request('/' + board.id)).body);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('teacher-only snapshots preserve submitted board evidence after clear', async () => {
  await fixture.database.prisma.school_memberships.update({ where: { school_id_user_id: { school_id: fixture.school.id, user_id: fixture.student.id } }, data: { status: 'active' } });
  expect((await request('/' + board.id + '/snapshots', {}, fixture.otherCookie)).status).toBe(403);
  expect((await request('/' + board.id + '/snapshots', {}, fixture.studentCookie)).status).toBe(403);
  const before = await (await fixture.manifest()).json();
  const saved = await request('/' + board.id + '/snapshots', {});
  expect(saved.status).toBe(201);
  const manifest = await (await fixture.manifest()).json();
  expect(manifest.version).toBe(before.version + 1);
  expect(saved.body).toMatchObject({ courseId: fixture.courseId, lessonId: manifest.sections[0].lessons[0].id });
  expect(manifest.sections[0].lessons[0].resourceIds).toContain(saved.body.resourceId);
  expect(manifest.resources).toContainEqual(expect.objectContaining({ id: saved.body.resourceId, mime: 'image/svg+xml', status: 'ready' }));
  const image = await fixture.open(saved.body.resourceId, fixture.studentCookie);
  expect(image.status).toBe(200);
  expect(image.headers.get('content-type')).toContain('image/svg+xml');
  const rendered = await image.text();
  expect(rendered).toContain('<rect');
  expect((await fixture.upload(pdf, 'application/pdf', 'Replacement.pdf', saved.body.resourceId)).status).toBe(409);
  const snapshot = await fixture.database.prisma.board_snapshots.findUnique({ where: { id: saved.body.snapshotId } });
  expect(snapshot.document.elements).toHaveLength(1);
  await operation({ type: 'clear' }, 1);
  expect((await fixture.database.prisma.board_snapshots.findUnique({ where: { id: saved.body.snapshotId } })).document).toEqual(snapshot.document);
  expect(await (await fixture.open(saved.body.resourceId, fixture.studentCookie)).text()).toBe(rendered);
});

test('unauthorized live room joins do not receive any state', async () => {
  for (const url of [base + '/' + board.id + '/events', fixture.origin + '/api/shared-boards/' + fixture.otherSchool.id + '/' + board.id + '/events']) {
    const response = await fetch(url, { headers: { Cookie: fixture.otherCookie } });
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).not.toContain('text/event-stream');
    expect(await response.text()).not.toContain('elements');
  }
});

test('expired cookie sessions revoke already connected subscriptions', async () => {
  const client = await live(fixture.teacherCookie);
  try {
    await client.next();
    await fixture.database.prisma.account_sessions.updateMany({ where: { user_id: fixture.teacher.id }, data: { expires_at: new Date(0) } });
    expect(await client.next()).toContain('board:revoked');
    expect((await request('/' + board.id)).status).toBe(401);
  } finally { client.close(); }
});
