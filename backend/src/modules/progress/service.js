import { withTransaction } from '../../db/transaction.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool, requireCourse } from '../schools/authorization.js';
import { studentSummary, studentSummaries } from './repository.js';

export function createProgressService(prisma, clock) {
  function authorized(scope, courseId, work) {
    return withTransaction(async (db) => {
      const member = await lookupSchool(db, scope, scope.schoolId);
      const access = await requireCourse(db, member, courseId, member.role === 'teacher' ? 'teach' : 'read');
      const course = await db.courses.findUniqueOrThrow({ where: { id: courseId } });
      return work(db, access, course);
    }, prisma);
  }

  async function roster(db, access) {
    const assigned = await db.course_classes.findMany({
      where: { school_id: access.schoolId, course_id: access.courseId, stage: 'published',
        classes: { class_teachers: { some: { school_id: access.schoolId, user_id: access.userId } } } },
      select: { class_id: true },
    });
    return db.school_memberships.findMany({
      where: { school_id: access.schoolId, role: 'student', status: 'active',
        class_students: { some: { class_id: { in: assigned.map(({ class_id }) => class_id) } } } },
      select: { user_id: true, accounts: { select: { display_name: true } } }, orderBy: { user_id: 'asc' },
    });
  }
  return {
    markLessonComplete(scope, courseId, lessonId, eventId) {
      return authorized(scope, courseId, async (db, access, course) => {
        if (access.role !== 'student') throw new AccountError(403, 'schoolAccessDenied');
        if (!course.published_sections.some(({ lessons }) => lessons.some(({ id }) => id === lessonId))) {
          throw new AccountError(404, 'lessonMissing');
        }
        const prior = await db.lesson_completions.findUnique({ where: { user_id_event_id: { user_id: access.userId, event_id: eventId } } });
        if (prior && (prior.course_id !== courseId || prior.lesson_id !== lessonId)) {
          throw new AccountError(409, 'progressEventConflict');
        }
        await db.lesson_completions.createMany({
          data: { school_id: access.schoolId, course_id: courseId, user_id: access.userId, lesson_id: lessonId,
            event_id: eventId, version: course.version, completed_at: clock() }, skipDuplicates: true,
        });
      });
    },
    getCourseProgress(scope, courseId, studentId) {
      return authorized(scope, courseId, async (db, access, course) => {
        const now = clock();
        if (access.role === 'student') {
          if (studentId && studentId !== access.userId) throw new AccountError(403, 'schoolAccessDenied');
          return { ...await studentSummary(db, course, access.userId, now), role: 'student' };
        }
        const students = await roster(db, access);
        if (studentId) {
          if (!students.some(({ user_id }) => user_id === studentId)) throw new AccountError(404, 'schoolRecordMissing');
          return { ...await studentSummary(db, course, studentId, now), role: 'teacher' };
        }
        const summaries = await studentSummaries(db, course, students.map(student => student.user_id), now);
        summaries.forEach((summary, index) => { summary.studentName = students[index].accounts.display_name; });
        return { role: 'teacher', title: course.draft_title, version: course.version, asOf: now, students: summaries };
      });
    },
  };
}
