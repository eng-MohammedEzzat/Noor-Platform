import { readdir, readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { createPool } from './pool.ts';
import { withTransaction } from './transaction.ts';

const migrationsDirectory = new URL('../../db/migrations/', import.meta.url);
const migrationLock = 761008218;

export async function migrate(pool: Pool): Promise<void> {
  const filenames = (await readdir(migrationsDirectory))
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  if (filenames.length === 0) throw new Error('No SQL migrations found.');

  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [migrationLock]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const applied = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations');
    const appliedNames = new Set(applied.rows.map(({ filename }) => filename));

    for (const filename of filenames) {
      if (appliedNames.has(filename)) continue;
      await client.query(await readFile(new URL(filename, migrationsDirectory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
    }
  }, pool);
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
