import { withTransaction } from '../../db/transaction.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool, requireCourse } from '../schools/authorization.js';
import {
  assignClasses, listCourses, readDraft, readEditableCourse, readManifest, registerContentIds, updateCourse, validateClasses,
} from './repository.js';

export function createCourseService(db, clock) {
  function editCourse(scope, courseId, revision, edit) {
    return withTransaction(async (client) => {
      const access = await requireCourse(client, scope, courseId, 'teach');
      const course = await readEditableCourse(client, access, revision);
      return edit(client, access, course);
    }, db);
  }

  return {
    list: (scope) => withTransaction((client) => listCourses(client, scope), db),
    async create(scope, title) {
      return withTransaction(async (client) => {
        const current = await lookupSchool(client, scope, scope.schoolId);
        if (current.role !== 'teacher') throw new AccountError(403, 'schoolAccessDenied');
        return client.courses.create({
          data: { school_id: scope.schoolId, teacher_id: scope.userId, draft_title: title },
          select: { id: true, revision: true },
        });
      }, db);
    },
    async draft(scope, courseId) {
      return withTransaction(async (client) => {
        return readDraft(client, await requireCourse(client, scope, courseId, 'teach'));
      }, db);
    },
    async getCourseManifest(scope, courseId) {
      return withTransaction(async (client) => {
        return readManifest(client, await requireCourse(client, scope, courseId, 'read'));
      }, db, { isolationLevel: 'RepeatableRead' });
    },
    saveDraft(scope, courseId, input) {
      return editCourse(scope, courseId, input.revision, async (client, access, course) => {
        await validateClasses(client, access, input.classIds);
        await updateCourse(client, course, { draft_title: input.title, draft_sections: input.sections });
        await registerContentIds(client, access, input.sections);
        await assignClasses(client, access, 'draft', input.classIds);
        return readDraft(client, access);
      });
    },
    publishCourse(scope, courseId, revision) {
      return editCourse(scope, courseId, revision, async (client, access, course) => {
        const { classIds, sections, title } = await readDraft(client, access);
        if (!classIds.length || !sections.some(({ lessons }) => lessons.length)) {
          throw new AccountError(400, 'courseIncomplete');
        }
        await validateClasses(client, access, classIds);
        const published = await updateCourse(client, course, {
          published_title: title, published_sections: sections, version: { increment: 1 },
        });
        await assignClasses(client, access, 'published', classIds);
        return published;
      });
    },
    archive(scope, courseId, revision) {
      return editCourse(scope, courseId, revision, async (client, _access, course) => {
        await updateCourse(client, course, { archived_at: clock() });
      });
    },
  };
}
