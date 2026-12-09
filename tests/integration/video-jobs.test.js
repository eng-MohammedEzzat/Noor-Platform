import { afterAll, beforeAll, expect, test } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { mp4Header, resourceFixture } from '../helpers/resources.js';
import { sampleVideo } from '../helpers/video.js';
import { createVideoConverter } from '../../backend/worker/src/video-converter.js';

let fixture;
beforeAll(async () => { fixture = await resourceFixture(); });
afterAll(async () => fixture?.close());

test('video_job_is_retry_safe and retains the ready version during replacement', async () => {
  const upload = await fixture.upload(mp4Header, 'video/mp4', 'Lesson.mp4');
  expect(upload.status).toBe(201);
  const { id, status } = await upload.json();
  expect(status).toBe('processing');
  expect((await fixture.open(id, fixture.studentCookie)).status).toBe(404);
  const { processVideoJob } = await import('../../backend/worker/src/resource-jobs.js');
  const deps = {
    prisma: fixture.database.prisma, storage: fixture.storage,
    convert: async (_input, output) => {
      await writeFile(output, mp4Header);
      return { width: 320, height: 180 };
    },
  };
  expect(await processVideoJob({ ...deps, convert: async () => { throw new Error('Fixture conversion failure'); } })).toBe(true);
  const pool = fixture.database.pool;
  await pool.query("UPDATE resource_video_jobs SET status = 'running', lease_until = now() - interval '1 second' WHERE status = 'queued'");
  expect((await fixture.open(id, fixture.studentCookie)).status).toBe(404);
  const restarted = await Promise.all([processVideoJob(deps), processVideoJob(deps)]);
  expect(restarted.filter(Boolean)).toHaveLength(1);
  expect((await pool.query('SELECT count(*)::integer AS count FROM video_renditions WHERE resource_id = $1', [id])).rows)
    .toEqual([{ count: 1 }]);
  const released = await (await fixture.manifest()).json();
  expect(released.resources).toContainEqual(expect.objectContaining({
    id, status: 'ready', version: 1, renditions: [expect.objectContaining({ width: 320, height: 180 })],
  }));
  expect((await fixture.open(id, fixture.studentCookie)).status).toBe(200);
  expect((await fixture.upload(mp4Header, 'video/mp4', 'Replacement.mp4', id)).status).toBe(201);
  expect((await (await fixture.manifest()).json()).resources[0].version).toBe(1);
  for (let attempt = 0; attempt < 3; attempt++) {
    await fixture.database.prisma.resource_video_jobs.updateMany({
      where: { resource_id: id, status: 'queued' },
      data: { available_at: new Date(Date.now() - 1000) },
    });
    expect(await processVideoJob({ ...deps, convert: async () => { throw new Error('Fixture invalid video'); } })).toBe(true);
  }
  const { rows } = await pool.query('SELECT version, status FROM resource_versions WHERE resource_id = $1 ORDER BY version', [id]);
  expect(rows).toEqual([{ version: 1, status: 'ready' }, { version: 2, status: 'failed' }]);
  expect((await (await fixture.manifest()).json()).resources[0].version).toBe(1);
});

test('real MP4 conversion delivers a smaller, seekable file', async ({ skip }) => {
  const { FFMPEG_PATH, FFPROBE_PATH } = process.env;
  if (!FFMPEG_PATH || !FFPROBE_PATH) return skip();
  const original = await sampleVideo(FFMPEG_PATH);
  const upload = await fixture.upload(original, 'video/mp4', 'Real sample.mp4');
  expect(upload.status).toBe(201);
  const { id } = await upload.json();
  const { processVideoJob } = await import('../../backend/worker/src/resource-jobs.js');
  await expect(processVideoJob({
    prisma: fixture.database.prisma, storage: fixture.storage, convert: createVideoConverter(FFMPEG_PATH, FFPROBE_PATH),
  })).resolves.toBe(true);
  const { resources } = await (await fixture.manifest()).json();
  const prepared = resources.find((resource) => resource.id === id)?.renditions[0];
  expect(prepared).toMatchObject({ width: 640, height: 360 });
  expect(prepared.bytes).toBeLessThan(original.length);
  const partial = await fixture.open(id, fixture.studentCookie, 'GET', 'bytes=0-15', prepared.id);
  expect(partial.status).toBe(206);
  expect(partial.headers.get('content-type')).toBe('video/mp4');
  expect(Buffer.from(await partial.arrayBuffer()).toString('ascii', 4, 8)).toBe('ftyp');
}, 40_000);
