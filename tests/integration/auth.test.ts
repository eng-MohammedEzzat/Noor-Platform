import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../backend/src/app.ts';
import { migrate } from '../../backend/src/db/migrate.ts';
import { createLocalStorage } from '../../backend/src/storage/local.ts';
import { createTestDatabase } from '../helpers/database.ts';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let origin: string;
const mailbox = new Map<string, string>();
const password = 'learning-example-123';

beforeAll(async () => {
  database = await createTestDatabase();
  await migrate(database.pool);
  server = createApp({
    pool: database.pool, clock: () => new Date(), storage: createLocalStorage(tmpdir()),
    sendAccountEmail: async (message: { to: string; purpose: string; token: string }) => {
      mailbox.set(message.to + ':' + message.purpose, message.token);
    },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing HTTP address');
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await database?.close();
});

function request(path: string, body?: object, cookie?: string, csrf = true, from?: string) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (from) headers.set('Origin', from);
  if (body) {
    headers.set('Content-Type', 'application/json');
    if (csrf) headers.set('X-Learning-Request', '1');
  }
  return fetch(origin + '/api/auth/' + path, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
  });
}

function token(email: string, purpose: string) {
  const sent = mailbox.get(email + ':' + purpose);
  if (!sent) throw new Error('Expected an account email');
  return sent;
}

async function resetToken(email: string) {
  await expect.poll(() => mailbox.has(email + ':reset')).toBe(true);
  return token(email, 'reset');
}

async function verifyAccount(email: string) {
  const registered = await request('register', { email, displayName: 'Sara', password });
  expect(registered.status).toBe(201);
  expect((await request('login', { email, password })).status).toBe(403);
  expect((await request('verify', { token: token(email, 'verify') })).status).toBe(204);
}

async function login(email: string, secret = password) {
  const response = await request('login', { email, password: secret });
  expect(response.status).toBe(200);
  const cookie = response.headers.get('set-cookie');
  expect(cookie).toMatch(/; HttpOnly/i);
  expect(cookie).toMatch(/; SameSite=Lax/i);
  return cookie!.split(';', 1)[0];
}

test('registers, verifies, logs in and revokes the session on logout', async () => {
  const email = 'sara@example.test';
  await verifyAccount(email);
  const cookie = await login(email);
  const me = await request('me', undefined, cookie);
  expect(me.status).toBe(200);
  expect(await me.json()).toMatchObject({ email, displayName: 'Sara' });
  expect((await request('logout', {}, cookie, false)).status).toBe(403);
  expect((await request('logout', {}, cookie, true, 'http://unrelated.example.test')).status).toBe(403);
  expect((await request('logout', {}, cookie)).status).toBe(204);
  expect((await request('me', undefined, cookie)).status).toBe(401);
});

test('enforces the same email request limit across route spellings', async () => {
  const email = 'unregistered@example.test';
  for (let attempt = 0; attempt < 8; attempt++) {
    expect((await request('resend-verification', { email })).status).toBe(202);
  }
  expect((await request('Resend-Verification/', { email })).status).toBe(429);
});

test('returns a neutral recovery response and consumes a reset token once', async () => {
  const email = 'noor@example.test';
  await verifyAccount(email);
  const known = await request('forgot-password', { email });
  const unknown = await request('forgot-password', { email: 'missing@example.test' });
  expect(known.status).toBe(202);
  expect(unknown.status).toBe(202);
  expect(await known.text()).toBe(await unknown.text());
  const body = { token: await resetToken(email), password: 'replacement-example-456' };
  expect((await request('reset-password', body)).status).toBe(204);
  expect((await request('reset-password', body)).status).toBe(400);
});

test('password reset revokes all previous browser sessions', async () => {
  const email = 'lina@example.test';
  await verifyAccount(email);
  const [first, second] = await Promise.all([login(email), login(email)]);
  await request('forgot-password', { email });
  const newPassword = 'another-example-789';
  expect((await request('reset-password', { token: await resetToken(email), password: newPassword })).status).toBe(204);
  expect((await request('me', undefined, first)).status).toBe(401);
  expect((await request('me', undefined, second)).status).toBe(401);
  expect((await request('login', { email, password })).status).toBe(401);
  await login(email, newPassword);
});
