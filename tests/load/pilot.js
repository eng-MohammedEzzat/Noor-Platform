import { performance } from 'node:perf_hooks';

const base = new URL(process.env.PILOT_BASE_URL || 'http://127.0.0.1:5173');
if (base.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) throw new Error('Pilot target must use HTTPS.');
const users = Number(process.env.PILOT_USERS ?? 2);
const seconds = Number(process.env.PILOT_DURATION_SECONDS ?? 10);
if (!Number.isInteger(users) || users < 1 || users > 1000 || !Number.isInteger(seconds) || seconds < 1 || seconds > 900) throw new Error('Pilot users and duration are out of bounds.');

const samples = [];
let requests = 0;
let failures = 0;
const deadline = performance.now() + seconds * 1000;
const paths = ['/', '/api/health', '/api/ready'];
await Promise.all(Array.from({ length: users }, async (_, user) => {
  let index = user;
  while (performance.now() < deadline) {
    const started = performance.now();
    try {
      const response = await fetch(new URL(paths[index++ % paths.length], base), { signal: AbortSignal.timeout(10_000) });
      await response.arrayBuffer();
      if (!response.ok) failures++;
    } catch { failures++; }
    samples.push(performance.now() - started);
    requests++;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}));
samples.sort((a, b) => a - b);
const percentile = n => Math.round(samples[Math.min(samples.length - 1, Math.ceil(samples.length * n) - 1)] ?? 0);
console.log(JSON.stringify({ target: base.origin, users, durationSeconds: seconds, requests, failures,
  p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99) }, null, 2));
if (failures) process.exitCode = 1;
