export async function checkReadiness({ prisma, storage }) {
  const results = await Promise.allSettled([
    prisma.$queryRaw`SELECT 1`,
    storage.check(),
  ]);
  return results.every(result => result.status === 'fulfilled');
}

export async function cleanupFailedOutputs({ prisma, storage, before = new Date(Date.now() - 24 * 60 * 60_000), limit = 25 }) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Cleanup limit must be between 1 and 100.');
  const jobs = await prisma.resource_video_jobs.findMany({
    where: { status: 'failed', output_key: { not: null }, available_at: { lt: before } },
    orderBy: [{ available_at: 'asc' }, { resource_id: 'asc' }, { version: 'asc' }],
    take: limit,
    select: { resource_id: true, version: true, output_key: true },
  });
  let cleaned = 0;
  let protectedCount = 0;
  let failed = 0;
  for (const job of jobs) {
    const key = job.output_key;
    const referenced = await Promise.all([
      prisma.resource_versions.count({ where: { storage_key: key } }),
      prisma.video_renditions.count({ where: { storage_key: key } }),
      prisma.assignment_attachments.count({ where: { id: key } }),
    ]);
    if (referenced.some(Boolean)) {
      await prisma.resource_video_jobs.updateMany({
        where: { resource_id: job.resource_id, version: job.version, status: 'failed', output_key: key },
        data: { output_key: null },
      });
      protectedCount++;
      continue;
    }
    try {
      await storage.delete(key);
      await prisma.resource_video_jobs.updateMany({
        where: { resource_id: job.resource_id, version: job.version, status: 'failed', output_key: key },
        data: { output_key: null },
      });
      cleaned++;
    } catch { failed++; }
  }
  return { scanned: jobs.length, cleaned, protected: protectedCount, failed };
}
