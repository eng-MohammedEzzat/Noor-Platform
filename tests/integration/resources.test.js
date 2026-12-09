import { afterAll, beforeAll, expect, test } from 'vitest';
import { pdf, resourceFixture } from '../helpers/resources.js';

let fixture;
beforeAll(async () => { fixture = await resourceFixture({ maxDocumentBytes: 128 }); });
afterAll(async () => fixture?.close());

test('unauthorized_file_id_is_not_readable', async () => {
  const upload = await fixture.upload(pdf);
  expect(upload.status).toBe(201);
  const { id } = await upload.json();
  expect((await fixture.open(id)).status).toBe(401);
  expect((await fixture.open(id, fixture.otherCookie)).status).toBe(404);
  const head = await fixture.open(id, fixture.studentCookie, 'HEAD');
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe(String(pdf.length));
  expect(await head.text()).toBe('');
  const partial = await fixture.open(id, fixture.studentCookie, 'GET', 'bytes=0-4');
  expect(partial.status).toBe(206);
  expect(partial.headers.get('content-range')).toBe('bytes 0-4/' + pdf.length);
  expect(await partial.text()).toBe('%PDF-');
  expect((await fixture.open(id, fixture.studentCookie, 'GET', 'bytes=999-')).status).toBe(416);
  const manifest = await (await fixture.manifest()).json();
  expect(manifest.sections[0].lessons[0].resourceIds).toContain(id);
  expect(manifest.resources).toContainEqual(expect.objectContaining({ id, status: 'ready', version: 1 }));
});

test('oversize_or_mismatched_file_rejected', async () => {
  expect((await fixture.upload(Buffer.concat([pdf, Buffer.alloc(256)]))).status).toBe(413);
  expect((await fixture.upload(Buffer.from('<html>bad file</html>'))).status).toBe(415);
  const manifest = await (await fixture.manifest()).json();
  expect(manifest.resources.every(({ bytes }) => bytes <= 128)).toBe(true);
});

test('suspension_blocks_resource_delivery', async () => {
  const upload = await fixture.upload(pdf);
  expect(upload.status).toBe(201);
  const { id } = await upload.json();
  expect((await fixture.open(id, fixture.studentCookie)).status).toBe(200);
  await fixture.database.pool.query(
    "UPDATE school_memberships SET status = 'suspended' WHERE school_id = $1 AND user_id = $2",
    [fixture.school.id, fixture.student.id],
  );
  expect((await fixture.open(id, fixture.studentCookie)).status).toBe(403);
});
