import { Pool } from 'pg';

export function createPool(connectionString = process.env.DATABASE_URL) {
  return new Pool({ connectionString, connectionTimeoutMillis: 5000 });
}
