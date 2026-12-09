import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const videoTimeout = 120_000;
const resourceFlags = ['-max_alloc', '67108864', '-protocol_whitelist', 'file,pipe'];

export function createVideoConverter(ffmpeg, ffprobe) {
  async function inspect(file, format) {
    const { stdout } = await execute(ffprobe, [
      '-v', 'error', ...resourceFlags, '-f', format, '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,codec_name:format=duration', '-of', 'json', file,
    ], { timeout: 15_000, maxBuffer: 64 * 1024, windowsHide: true, killSignal: 'SIGKILL' });
    const result = JSON.parse(stdout);
    const stream = result.streams?.[0];
    const duration = Number(result.format?.duration);
    if (!stream || !Number.isFinite(duration) || duration <= 0 || duration > 7200
      || stream.width < 2 || stream.height < 2 || stream.width * stream.height > 4096 * 2160) {
      throw new Error('Video duration or resolution is unsupported.');
    }
    return { ...stream, duration };
  }

  return async (input, output, mime) => {
    const format = mime === 'video/mp4' ? 'mov' : 'matroska';
    const original = await inspect(input, format);
    await execute(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', ...resourceFlags,
      '-threads', '2', '-f', format, '-i', input, '-map', '0:v:0', '-map', '0:a:0?',
      '-map_metadata', '-1', '-map_chapters', '-1', '-filter_threads', '1',
      '-vf', "scale=w='max(2,trunc(iw*min(1,min(640/iw,360/ih))/2)*2)':h='max(2,trunc(ih*min(1,min(640/iw,360/ih))/2)*2)'",
      '-r', '24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-threads', '2', '-preset', 'veryfast',
      '-crf', '26', '-maxrate', '450k', '-bufsize', '900k', '-c:a', 'aac', '-ac', '1', '-b:a', '48k',
      '-movflags', '+faststart', '-f', 'mp4', output,
    ], { timeout: videoTimeout, maxBuffer: 128 * 1024, windowsHide: true, killSignal: 'SIGKILL' });
    const prepared = await inspect(output, 'mov');
    if (prepared.codec_name !== 'h264' || prepared.width > 640 || prepared.height > 360
      || Math.abs(prepared.duration - original.duration) > 2) throw new Error('Invalid converted lesson video.');
    return { width: prepared.width, height: prepared.height };
  };
}
