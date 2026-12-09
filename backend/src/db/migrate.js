import { readdir, readFile } from 'node:fs/promises';
import { createPool } from './pool.js';

const migrationsDirectory = new URL('../../db/migrations/', import.meta.url);
const migrationLock = 761008218;

export async function migrate(pool) {
  const filenames = (await readdir(migrationsDirectory))
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  if (filenames.length === 0) throw new Error('No SQL migrations found.');

  const client = await pool.connect();
  let discardClient = false;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [migrationLock]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const applied = await client.query('SELECT filename FROM schema_migrations');
    const appliedNames = new Set(applied.rows.map(({ filename }) => filename));

    for (const filename of filenames) {
      if (appliedNames.has(filename)) continue;
      await client.query(await readFile(new URL(filename, migrationsDirectory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
    }
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}

if (import.meta.main) {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before running migrations.');
  const pool = createPool();
  try {
    await migrate(pool);
    console.log('Database migrations are up to date.');
  } finally {
    await pool.end();
  }
}
