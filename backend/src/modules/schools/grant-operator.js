import { createPrisma } from '../../db/prisma.js';
import { withTransaction } from '../../db/transaction.js';
import { findVerifiedAccountId } from './repository.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!process.env.DATABASE_URL || !email || process.argv.length !== 3) {
  console.error('Set DATABASE_URL and provide the email address of a verified account.');
  process.exitCode = 1;
} else {
  const db = createPrisma();
  try {
    const granted = await withTransaction(async (client) => {
      const userId = await findVerifiedAccountId(client, email);
      if (!userId) return false;
      await client.platform_operators.createMany({ data: { user_id: userId }, skipDuplicates: true });
      return true;
    }, db);
    if (granted) {
      console.log('Platform operator access is active.');
    } else {
      console.error('No verified account uses that email address.');
      process.exitCode = 1;
    }
  } catch {
    console.error('Could not grant operator access. Check the database connection and migrations.');
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
