import { setTimeout as wait } from 'node:timers/promises';

export async function withTransaction(work, prisma, options = {}) {
  const { isolationLevel = 'Serializable' } = options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work, { isolationLevel, maxWait: 5000, timeout: 10000 });
    } catch (error) {
      if (error.code !== 'P2034' || attempt >= 5) throw error;
      await wait(attempt * 15 + Math.random() * 20);
    }
  }
}
