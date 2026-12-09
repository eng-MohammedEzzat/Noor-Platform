import { randomUUID } from 'node:crypto';
import { withTransaction } from '../../db/transaction.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool, requireCourse } from '../schools/authorization.js';
import { containsLesson, listManagedResources, readyFile, refreshCourseVersion } from './repository.js';
import { storeUpload } from './validation.js';

const missing = () => new AccountError(404, 'resourceMissing');

export function createResourceService(prisma, storage, limits = {}) {
  async function requireDraftLesson(client, scope, target, editing = false) {
    const access = await requireCourse(client, scope, target.courseId, 'teach');
    const course = await client.courses.findFirst({
      where: { school_id: scope.schoolId, id: target.courseId },
      select: { draft_sections: true, archived_at: true },
    });
    if (!course || !containsLesson(course.draft_sections, target.lessonId)) throw missing();
    if (editing && course.archived_at) throw new AccountError(409, 'courseArchived');
    return access;
  }

  async function attach(client, scope, target, upload, storageKey, bytes) {
    await requireDraftLesson(client, scope, target, true);
    const kind = upload.mime.startsWith('video/') ? 'video' : 'document';
    const id = target.resourceId ?? randomUUID();
    let version = 1;
    let readyVersion = null;
    if (target.resourceId) {
      const snapshot = await client.board_snapshots.findUnique({ where: { resource_id: id }, select: { id: true } });
      if (snapshot) throw new AccountError(409, 'resourceImmutable');
      const existing = await client.lesson_resources.findFirst({
        where: { id, school_id: scope.schoolId, course_id: target.courseId, lesson_id: target.lessonId, kind },
        select: { resource_versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, status: true } } },
      });
      if (!existing) throw missing();
      const [previous] = existing.resource_versions;
      if (previous.status === 'processing') throw new AccountError(409, 'resourceProcessing');
      version = previous.version + 1;
      readyVersion = (await readyFile(client, id))?.version ?? null;
    } else {
      await client.lesson_resources.create({
        data: { id, school_id: scope.schoolId, course_id: target.courseId, lesson_id: target.lessonId, kind },
      });
    }
    const status = kind === 'video' ? 'processing' : 'ready';
    const inserted = await client.resource_versions.createMany({
      data: { resource_id: id, version, name: upload.name, mime: upload.mime, bytes, storage_key: storageKey, status },
      skipDuplicates: true,
    });
    if (!inserted.count) throw new AccountError(409, 'resourceProcessing');
    if (kind === 'video') {
      await client.resource_video_jobs.create({ data: { resource_id: id, version } });
    } else {
      await refreshCourseVersion(client, scope.schoolId, target.courseId, target.lessonId);
    }
    const resource = { id, version, status, name: upload.name, mime: upload.mime, bytes, renditions: [], readyVersion: status === 'ready' ? version : readyVersion };
    return resource;
  }

  return {
    list(scope, target) {
      return withTransaction(async (client) => {
        const access = await requireDraftLesson(client, scope, target, false);
        return listManagedResources(client, access, target.lessonId);
      }, prisma, { isolationLevel: 'RepeatableRead' });
    },
    async upload(scope, target, upload) {
      await withTransaction((client) => requireDraftLesson(client, scope, target), prisma, { isolationLevel: 'RepeatableRead' });
      const storageKey = randomUUID();
      const limit = upload.mime.startsWith('video/') ? limits.maxVideoBytes ?? 250 * 1024 ** 2 : limits.maxDocumentBytes ?? 20 * 1024 ** 2;
      let attaching = false;
      try {
        const bytes = await storeUpload(storage, storageKey, upload.stream, { ...upload, limit });
        attaching = true;
        return await withTransaction((client) => attach(client, scope, target, upload, storageKey, bytes), prisma);
      } catch (error) {
        // Keep the object if the database failed while committing the attachment.
        if (!attaching || error instanceof AccountError) {
          await storage.delete(storageKey).catch(() => console.error('Could not clean up an incomplete resource upload.'));
        }
        throw error;
      }
    },
    openResource(scope, resourceId, renditionId) {
      return withTransaction(async (client) => {
        const asset = await client.lesson_resources.findFirst({
          where: { school_id: scope.schoolId, id: resourceId }, select: { course_id: true, lesson_id: true },
        });
        if (!asset) throw missing();
        const current = await lookupSchool(client, scope, scope.schoolId);
        const teacher = current.role === 'teacher';
        const access = await requireCourse(client, current, asset.course_id, teacher ? 'teach' : 'read');
        const field = teacher ? 'draft_sections' : 'published_sections';
        const course = await client.courses.findFirst({
          where: { school_id: access.schoolId, id: access.courseId, archived_at: null }, select: { [field]: true },
        });
        if (!course || !containsLesson(course[field], asset.lesson_id)) throw missing();
        const file = await readyFile(client, resourceId, renditionId);
        if (!file) throw missing();
        const open = (range) => storage.open(file.storage_key, range);
        return { name: file.name, mime: file.mime, bytes: file.bytes, version: file.version, open };
      }, prisma, { isolationLevel: 'RepeatableRead' });
    },
  };
}
