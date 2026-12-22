import { afterAll, beforeAll, expect, test } from 'vitest';
import { Client } from 'pg';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { createTestDatabase } from '../helpers/database.js';
import { createSchoolFixtures } from '../helpers/fixtures.js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { createLocalStorage } from '../../backend/src/storage/local.js';

let database;

beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(async () => database?.close());

test('starts the API and applies migrations only once on repeated runs', async () => {
  await Promise.all([migrate(database.pool), migrate(database.pool)]);
  await migrate(database.pool);
  const applied = await database.pool.query('SELECT filename FROM schema_migrations WHERE filename = $1', [
    '001_accounts_schools.sql',
  ]);
  expect(applied.rows).toEqual([{ filename: '001_accounts_schools.sql' }]);

  const server = createApp({
    prisma: database.prisma,
    clock: () => new Date(),
    storage: createLocalStorage(tmpdir()),
  }).listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
  }
});

test('rejects a class membership that links two schools', async () => {
  await migrate(database.pool);
  const { schoolA, schoolB, studentB, classA } = await createSchoolFixtures(database.pool);
  const insert = 'INSERT INTO class_students (school_id, class_id, user_id) VALUES ($1, $2, $3)';
  await expect(database.pool.query(insert, [schoolA, classA, studentB])).rejects.toMatchObject({ code: '23503' });
  await expect(database.pool.query(insert, [schoolB, classA, studentB])).rejects.toMatchObject({ code: '23503' });
});

test('local storage preserves an existing resource when a write retries', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'learning-storage-'));
  try {
    const storage = createLocalStorage(directory);
    const key = randomUUID();
    await storage.put(key, Readable.from(['original']));
    await expect(storage.put(key, Readable.from(['new data']))).rejects.toMatchObject({ code: 'EEXIST' });
    await expect(text(storage.open(key))).resolves.toBe('original');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('disposable database cleanup terminates residual sessions', async () => {
  const fixture = await createTestDatabase();
  const { rows: [{ name }] } = await fixture.pool.query('SELECT current_database() AS name');
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = '/' + name;
  const extra = new Client({ connectionString: url.toString() });
  extra.on('error', () => {}); // The server terminates this session during cleanup.
  try {
    await extra.connect();
    await fixture.close();
    const { rows } = await database.pool.query('SELECT datname FROM pg_database WHERE datname = $1', [name]);
    expect(rows).toEqual([]);
  } finally {
    await extra.end();
    await database.pool.query(`DROP DATABASE IF EXISTS ${name}`);
  }
});
