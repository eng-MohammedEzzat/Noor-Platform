import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

export async function sampleVideo(ffmpeg) {
  const directory = await mkdtemp(join(tmpdir(), 'learning-video-fixture-'));
  try {
    const output = join(directory, 'Sample.mp4');
    await promisify(execFile)(ffmpeg, [
      '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=960x540:rate=24', '-t', '1.5',
      '-c:v', 'libx264', '-threads', '2', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', output,
    ], { timeout: 30_000, windowsHide: true });
    return await readFile(output);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
