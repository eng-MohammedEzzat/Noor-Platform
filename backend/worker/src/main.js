import { setTimeout as wait } from 'node:timers/promises';
import { createPrisma } from '../../src/db/prisma.js';
import { resourceStorage } from '../../src/modules/resources/config.js';
import { processVideoJob } from './resource-jobs.js';
import { createVideoConverter } from './video-converter.js';
import { validateRuntime } from '../../src/modules/operations/config.js';

validateRuntime(process.env, 'worker');
const prisma = createPrisma();
const storage = resourceStorage();
const convert = createVideoConverter(process.env.FFMPEG_PATH || 'ffmpeg', process.env.FFPROBE_PATH || 'ffprobe');
const shutdown = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => shutdown.abort());
console.log('Lesson video worker started.');

try {
  while (!shutdown.signal.aborted) {
    let processed = false;
    try {
      processed = await processVideoJob({ prisma, storage, convert });
      if (processed) console.log(JSON.stringify({ event: 'video_job_processed' }));
    } catch {
      console.error('Could not process a lesson video job. Will reconnect.');
    }
    if (!processed && !shutdown.signal.aborted) {
      await wait(2_000, undefined, { signal: shutdown.signal }).catch((error) => {
        if (!shutdown.signal.aborted) throw error;
      });
    }
  }
} finally {
  await prisma.$disconnect();
}
