import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { withTransaction } from '../../src/db/transaction.js';
import { refreshCourseVersion } from '../../src/modules/resources/repository.js';

const maxAttempts = 3;

function jobKey(job) {
  return { resource_id: job.resource_id, version: job.version };
}

async function expireJobs(prisma) {
  return withTransaction(async (db) => {
    const where = { status: 'running', lease_until: { lte: new Date() }, attempts: { gte: maxAttempts } };
    const expired = await db.resource_video_jobs.updateManyAndReturn({
      where,
      data: { status: 'failed', lease_until: null, claim_id: null },
      select: { resource_id: true, version: true, output_key: true },
    });
    if (expired.length) {
      await db.resource_versions.updateMany({
        where: { OR: expired.map(jobKey) }, data: { status: 'failed' },
      });
    }
    return expired;
  }, prisma);
}

async function claimJob(prisma, claim, outputKey) {
  return withTransaction(async (db) => {
    const now = new Date();
    const where = {
      attempts: { lt: maxAttempts },
      OR: [{ status: 'queued', available_at: { lte: now } }, { status: 'running', lease_until: { lte: now } }],
    };
    const candidate = await db.resource_video_jobs.findFirst({
      where, orderBy: [{ available_at: 'asc' }, { resource_id: 'asc' }, { version: 'asc' }],
    });
    if (!candidate) return null;
    const [job] = await db.resource_video_jobs.updateManyAndReturn({
      where: { ...where, ...jobKey(candidate) },
      data: { status: 'running', attempts: { increment: 1 }, claim_id: claim, output_key: outputKey,
        lease_until: new Date(now.getTime() + 5 * 60_000) },
    });
    if (!job) return null;
    const file = await db.resource_versions.findUniqueOrThrow({
      where: { resource_id_version: jobKey(job) },
      select: { storage_key: true, mime: true, lesson_resources: { select: { school_id: true, course_id: true, lesson_id: true } } },
    });
    const { lesson_resources: lesson, ...source } = file;
    return { ...job, ...source, ...lesson, previous_output: candidate.output_key };
  }, prisma);
}

function releaseClaim(db, job, claim, status) {
  return db.resource_video_jobs.updateMany({
    where: { ...jobKey(job), claim_id: claim, status: 'running' },
    data: { status, claim_id: null, lease_until: null, output_key: null,
      available_at: new Date(Date.now() + job.attempts * 5000) },
  });
}

async function failJob(prisma, job, claim) {
  const failed = job.attempts >= maxAttempts;
  await withTransaction(async (db) => {
    const released = await releaseClaim(db, job, claim, failed ? 'failed' : 'queued');
    if (released.count && failed) {
      await db.resource_versions.update({ where: { resource_id_version: jobKey(job) }, data: { status: 'failed' } });
    }
  }, prisma);
}

async function finishJob(prisma, job, claim, output) {
  return withTransaction(async (db) => {
    const released = await releaseClaim(db, job, claim, 'done');
    if (!released.count) return false;
    await db.video_renditions.create({
      data: { ...jobKey(job), id: randomUUID(), storage_key: output.key, bytes: output.bytes,
        width: output.width, height: output.height },
    });
    await db.resource_versions.update({ where: { resource_id_version: jobKey(job) }, data: { status: 'ready' } });
    await refreshCourseVersion(db, job.school_id, job.course_id, job.lesson_id);
    return true;
  }, prisma);
}
async function discard(storage, key) {
  if (key) await storage.delete(key).catch(() => console.error('Could not clean up a video attempt.'));
}

export async function processVideoJob({ prisma, storage, convert }) {
  for (const expired of await expireJobs(prisma)) await discard(storage, expired.output_key);
  const claim = randomUUID();
  const key = randomUUID();
  const job = await claimJob(prisma, claim, key);
  if (!job) return false;
  await discard(storage, job.previous_output);
  let directory;
  let finishing = false;
  try {
    directory = await mkdtemp(join(tmpdir(), 'learning-video-'));
    const input = join(directory, 'source');
    const output = join(directory, 'lesson.mp4');
    await pipeline(await storage.open(job.storage_key), createWriteStream(input), { signal: AbortSignal.timeout(60_000) });
    const dimensions = await convert(input, output, job.mime);
    const { size: bytes } = await stat(output);
    if (bytes < 1 || bytes > 500 * 1024 ** 2) throw new Error('Invalid converted video size.');
    await storage.put(key, createReadStream(output, { signal: AbortSignal.timeout(60_000) }));
    finishing = true;
    if (!await finishJob(prisma, job, claim, { key, bytes, ...dimensions })) await discard(storage, key);
  } catch {
    // If the commit outcome is unknown, the lease recovery owns cleanup.
    if (finishing) throw new Error('Could not finalize the video job.');
    await discard(storage, key);
    await failJob(prisma, job, claim);
    console.error('Video conversion failed on attempt ' + job.attempts + '.');
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => console.error('Could not remove video scratch files.'));
  }
  return true;
}
