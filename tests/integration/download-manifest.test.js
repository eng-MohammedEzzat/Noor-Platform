import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { mp4Header, pdf, resourceFixture } from '../helpers/resources.js';

let fixture;
beforeEach(async () => { fixture = await resourceFixture(); });
afterEach(async () => fixture?.close());

test('download metadata identifies complete ready files and replacement versions', async () => {
  const uploaded = await fixture.upload(pdf);
  expect(uploaded.status).toBe(201);
  const { id } = await uploaded.json();
  const first = await (await fixture.manifest()).json();
  expect(first.resources).toContainEqual(expect.objectContaining({ id, bytes: pdf.length, version: 1, status: 'ready' }));
  const full = await fixture.open(id, fixture.studentCookie);
  expect(full.status).toBe(200);
  expect(full.headers.get('x-resource-version')).toBe('1');
  expect(Number(full.headers.get('content-length'))).toBe(pdf.length);
  expect(Buffer.from(await full.arrayBuffer())).toEqual(pdf);

  const replacement = Buffer.concat([pdf, Buffer.from('\nSecond edition')]);
  expect((await fixture.upload(replacement, 'application/pdf', 'Replacement.pdf', id)).status).toBe(201);
  const second = await (await fixture.manifest()).json();
  expect(second.version).toBeGreaterThan(first.version);
  expect(second.resources).toContainEqual(expect.objectContaining({ id, bytes: replacement.length, version: 2 }));
  const changed = await fixture.open(id, fixture.studentCookie);
  expect(changed.headers.get('x-resource-version')).toBe('2');
  expect(Buffer.from(await changed.arrayBuffer())).toEqual(replacement);
});

test('unprepared video and another class are excluded from downloadable content', async () => {
  expect((await fixture.upload(mp4Header, 'video/mp4', 'Pending.mp4')).status).toBe(201);
  expect((await (await fixture.manifest()).json()).resources).toEqual([]);
  const path = fixture.origin + '/api/courses/' + fixture.school.id + '/' + fixture.courseId;
  expect((await fetch(path, { headers: { Cookie: fixture.otherCookie } })).status).toBe(404);
  expect((await fetch(path)).status).toBe(401);
});

test('revoked membership blocks manifest refresh, resource reads and queued completion sync', async () => {
  const uploaded = await fixture.upload(pdf);
  const { id } = await uploaded.json();
  const manifest = await (await fixture.manifest()).json();
  const lessonId = manifest.sections[0].lessons[0].id;
  await fixture.database.pool.query(
    "UPDATE school_memberships SET status = 'suspended' WHERE school_id = $1 AND user_id = $2",
    [fixture.school.id, fixture.student.id],
  );
  expect((await fixture.manifest()).status).toBe(403);
  expect((await fixture.open(id, fixture.studentCookie)).status).toBe(403);
  const response = await fetch(fixture.origin + '/api/progress/' + fixture.school.id + '/' + fixture.courseId
    + '/lessons/' + lessonId + '/complete', {
    method: 'POST', headers: { Cookie: fixture.studentCookie, 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
    body: JSON.stringify({ eventId: randomUUID() }),
  });
  expect(response.status).toBe(403);
  expect(await fixture.database.prisma.lesson_completions.count()).toBe(0);
});
