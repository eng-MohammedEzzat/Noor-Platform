import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { createAccountService } from '../../backend/src/modules/auth/service.js';
import { createLocalStorage } from '../../backend/src/storage/local.js';
import { createTestDatabase } from '../helpers/database.js';

let database;
let server;
let origin;
const mailbox = new Map();
const password = 'learning-example-123';

beforeAll(async () => {
  database = await createTestDatabase();
  await migrate(database.pool);
  server = createApp({
    prisma: database.prisma, clock: () => new Date(), storage: createLocalStorage(tmpdir()),
    sendAccountEmail: async (message) => {
      mailbox.set(message.to + ':' + message.purpose, message.token);
    },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing HTTP address');
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(() => resolve()));
  await database?.close();
});

function request(path, body, cookie, csrf = true, from) {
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

function token(email, purpose) {
  const sent = mailbox.get(email + ':' + purpose);
  if (!sent) throw new Error('Expected an account email');
  return sent;
}

async function resetToken(email) {
  await expect.poll(() => mailbox.has(email + ':reset')).toBe(true);
  return token(email, 'reset');
}

async function verifyAccount(email) {
  const registered = await request('register', { email, displayName: 'Sara', password });
  expect(registered.status).toBe(201);
  expect((await request('login', { email, password })).status).toBe(403);
  expect((await request('verify', { token: token(email, 'verify') })).status).toBe(204);
}

async function login(email, secret = password) {
  const response = await request('login', { email, password: secret });
  expect(response.status).toBe(200);
  const cookie = response.headers.get('set-cookie');
  expect(cookie).toMatch(/; HttpOnly/i);
  expect(cookie).toMatch(/; SameSite=Lax/i);
  return cookie.split(';', 1)[0];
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

test('returns a neutral recovery response and consumes a reset token once under concurrent requests', async () => {
  const email = 'noor@example.test';
  await verifyAccount(email);
  const known = await request('forgot-password', { email });
  const unknown = await request('forgot-password', { email: 'missing@example.test' });
  expect(known.status).toBe(202);
  expect(unknown.status).toBe(202);
  expect(await known.text()).toBe(await unknown.text());
  const body = { token: await resetToken(email), password: 'replacement-example-456' };
  const attempts = await Promise.all([request('reset-password', body), request('reset-password', body)]);
  expect(attempts.map(({ status }) => status).sort()).toEqual([204, 400]);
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

test('treats wildcard characters in an email address literally', async () => {
  const plainEmail = 'juliexy@example.test';
  const wildcardEmail = 'julie%_@example.test';
  await verifyAccount(plainEmail);
  expect((await request('login', { email: wildcardEmail, password })).status).toBe(401);
  await verifyAccount(wildcardEmail);
  const storedEmail = wildcardEmail.toUpperCase();
  await database.prisma.accounts.updateMany({ where: { email: wildcardEmail }, data: { email: storedEmail } });
  const duplicate = await request('register', { email: wildcardEmail, displayName: 'Julie', password });
  expect(duplicate.status).toBe(409);
  const cookie = await login(wildcardEmail);
  const me = await request('me', undefined, cookie);
  expect(await me.json()).toMatchObject({ email: storedEmail });
});

test('rejects a login whose password was reset before its session write', async () => {
  const email = 'concurrent-reset@example.test';
  await verifyAccount(email);
  await request('forgot-password', { email });
  const reset = await resetToken(email);
  const beforeSessionWrite = Promise.withResolvers();
  const sessionWrite = Promise.withResolvers();
  const prisma = database.prisma.$extends({
    query: {
      account_sessions: {
        async create({ args, query }) {
          beforeSessionWrite.resolve();
          await sessionWrite.promise;
          return query(args);
        },
      },
    },
  });
  const service = createAccountService(prisma, () => new Date());
  const loginAttempt = service.login({ email, password });
  try {
    await Promise.race([
      beforeSessionWrite.promise,
      loginAttempt.then(() => { throw new Error('Login finished before the session write was paused.'); }),
    ]);
    expect((await request('reset-password', { token: reset, password: 'new-login-password-123' })).status).toBe(204);
  } finally {
    sessionWrite.resolve();
    await Promise.allSettled([loginAttempt]);
  }
  await expect(loginAttempt).rejects.toMatchObject({ code: 'invalidCredentials' });
});
