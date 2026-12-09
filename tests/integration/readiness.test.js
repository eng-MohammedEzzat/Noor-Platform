import { afterAll, beforeAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { createApp } from '../../backend/src/app.js';
import { cleanupFailedOutputs } from '../../backend/src/modules/operations/service.js';
import { mp4Header, pdf, resourceFixture } from '../helpers/resources.js';

async function serve(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => new Promise(resolve => server.close(resolve)) };
}

test('readiness_fails_without_database while liveness remains available', async () => {
  const app = createApp({ prisma: { $queryRaw: async () => { throw new Error('database unavailable'); } },
    storage: { check: async () => {} }, clock: () => new Date() });
  const server = await serve(app);
  try {
    expect((await fetch(server.origin + '/api/health')).status).toBe(200);
    const ready = await fetch(server.origin + '/api/ready');
    expect(ready.status).toBe(503);
    expect(await ready.json()).toEqual({ status: 'unavailable' });
  } finally { await server.close(); }
});

test('readiness_omits_credentials and detailed dependency failures', async () => {
  const secret = 'postgres://secret-user:secret-pass@private-host/learning';
  const app = createApp({ prisma: { $queryRaw: async () => { throw new Error(secret); } },
    storage: { check: async () => { throw new Error('private-bucket-name'); } }, clock: () => new Date() });
  const server = await serve(app);
  try {
    const ready = await fetch(server.origin + '/api/ready');
    const body = await ready.text();
    expect(ready.status).toBe(503);
    expect(body).not.toContain('secret');
    expect(body).not.toContain('private-bucket-name');
  } finally { await server.close(); }
});

let fixture;
beforeAll(async () => { fixture = await resourceFixture(); });
afterAll(async () => fixture?.close());

test('readiness succeeds when PostgreSQL and private storage are available', async () => {
  const app = createApp({ prisma: fixture.database.prisma, storage: fixture.storage, clock: () => new Date() });
  const server = await serve(app);
  try {
    const ready = await fetch(server.origin + '/api/ready');
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: 'ready' });
  } finally { await server.close(); }
});

test('bounded failed-output cleanup preserves archived resource and historical submission files', async () => {
  const resource = await fixture.upload(pdf);
  expect(resource.status).toBe(201);
  const readyId = (await resource.json()).id;
  const ready = await fixture.database.prisma.resource_versions.findFirst({ where: { resource_id: readyId } });
  const path = fixture.origin + '/api/assignments/' + fixture.school.id + '/' + fixture.courseId;
  const created = await fetch(path, { method: 'POST', headers: { Cookie: fixture.teacherCookie, 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
    body: JSON.stringify({ title: 'Evidence', instructions: 'Explain.', maxPoints: 10, dueAt: null, allowText: true, allowFiles: true }) });
  expect(created.status).toBe(201);
  const assignment = await created.json();
  const attachment = await fetch(path + '/' + assignment.id + '/attachments', { method: 'POST',
    headers: { Cookie: fixture.studentCookie, 'X-Learning-Request': '1', 'Content-Type': 'application/pdf', 'X-Learning-Filename': 'History.pdf' }, body: pdf });
  expect(attachment.status).toBe(201);
  const attachmentId = (await attachment.json()).id;
  const submitted = await fetch(path + '/' + assignment.id + '/submit', { method: 'POST',
    headers: { Cookie: fixture.studentCookie, 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
    body: JSON.stringify({ text: 'Historical answer', requestKey: randomUUID(), attachmentIds: [attachmentId] }) });
  expect(submitted.status).toBe(200);
  const orphan = randomUUID();
  await fixture.storage.put(orphan, Readable.from(['unused output']));
  const old = new Date(Date.now() - 48 * 60 * 60_000);
  for (const output of [orphan, ready.storage_key, attachmentId]) {
    const response = await fixture.upload(mp4Header, 'video/mp4', 'Processing.mp4');
    expect(response.status).toBe(201);
    const { id } = await response.json();
    await fixture.database.prisma.resource_versions.update({ where: { resource_id_version: { resource_id: id, version: 1 } }, data: { status: 'failed' } });
    await fixture.database.prisma.resource_video_jobs.update({ where: { resource_id_version: { resource_id: id, version: 1 } },
      data: { status: 'failed', output_key: output, available_at: old } });
  }
  await fixture.database.prisma.courses.update({ where: { id: fixture.courseId }, data: { archived_at: new Date() } });
  const result = await cleanupFailedOutputs({ prisma: fixture.database.prisma, storage: fixture.storage, before: new Date(Date.now() - 24 * 60 * 60_000), limit: 3 });
  expect(result.cleaned).toBe(1);
  expect(result.scanned).toBe(3);
  expect(result.protected).toBe(2);
  expect((await cleanupFailedOutputs({ prisma: fixture.database.prisma, storage: fixture.storage, before: new Date(), limit: 3 })).scanned).toBe(0);
  await expect(text(fixture.storage.open(orphan))).rejects.toThrow();
  expect(await text(fixture.storage.open(ready.storage_key))).toBe(pdf.toString());
  expect(await text(fixture.storage.open(attachmentId))).toBe(pdf.toString());
  expect(await fixture.database.prisma.assignment_submissions.count({ where: { assignment_id: assignment.id } })).toBe(1);
  expect(await fixture.database.prisma.resource_versions.findFirst({ where: { resource_id: readyId, status: 'ready' } })).toBeTruthy();
});
