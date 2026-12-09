import { PrismaClient } from '@prisma/client';

export function createPrisma(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('Set DATABASE_URL before connecting to PostgreSQL.');
  return new PrismaClient({ datasourceUrl: url });
}
