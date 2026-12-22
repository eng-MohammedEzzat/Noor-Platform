import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createPrisma } from '../../backend/src/db/prisma.js';

export async function createTestDatabase() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('Set TEST_DATABASE_URL to a local test PostgreSQL server.');
  const connection = new URL(url);
  if (
    !['postgres:', 'postgresql:'].includes(connection.protocol)
    || !['127.0.0.1', 'localhost', '[::1]'].includes(connection.hostname)
    || connection.search
  ) {
    throw new Error('Integration tests require a local PostgreSQL URL without query parameters.');
  }

  const name = 'learning_test_' + randomUUID().replaceAll('-', '');
  const admin = new Pool({ connectionString: url, connectionTimeoutMillis: 3000 });
  try {
    await admin.query(`CREATE DATABASE ${name}`);
  } catch (error) {
    await admin.end();
    throw error;
  }
  connection.pathname = '/' + name;
  const pool = new Pool({ connectionString: connection.toString(), connectionTimeoutMillis: 3000 });
  const prisma = createPrisma(connection.toString());
  // Prisma loads the root .env when the client is constructed; disposable fixtures use their own school IDs.
  delete process.env.PLATFORM_SCHOOL_ID;
  return {
    pool,
    prisma,
    async close() {
      try {
        await Promise.all([pool.end(), prisma.$disconnect()]);
        // Terminate residual sessions in this randomly named, disposable test database.
        await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      } finally {
        await admin.end();
      }
    },
  };
}
