import { AccountError } from '../auth/service.js';

export async function accessibleCourseClasses(db, scope) {
  const assignments = await db.class_students.findMany({
    where: { school_id: scope.schoolId, user_id: scope.userId },
    select: { class_id: true },
  });
  return assignments.map(({ class_id }) => class_id);
}

// Shared by the course list and direct reads so a guessed ID has the same visibility rules.
export async function studentCourseWhere(db, scope) {
  return {
    version: { gt: 0 },
    archived_at: null,
    course_classes: {
      some: { stage: 'published', class_id: { in: await accessibleCourseClasses(db, scope) } },
    },
  };
}

export async function requireCourse(db, scope, courseId, action) {
  const current = await lookupSchool(db, scope, scope.schoolId);
  if (action === 'teach' && current.role !== 'teacher') throw new AccountError(403, 'schoolAccessDenied');
  if (current.role === 'admin' || courseId == null) throw new AccountError(404, 'courseMissing');
  const visibility = current.role === 'teacher'
    ? {
      teacher_id: current.userId,
      ...(action === 'read' && { version: { gt: 0 }, archived_at: null }),
    }
    : await studentCourseWhere(db, current);
  const course = await db.courses.findUnique({
    where: { id: courseId, school_id: current.schoolId, ...visibility },
    select: { id: true },
  });
  if (!course) throw new AccountError(404, 'courseMissing');
  return { ...current, courseId };
}

export async function lookupSchool(db, actor, schoolId) {
  if (process.env.PLATFORM_SCHOOL_ID && schoolId !== process.env.PLATFORM_SCHOOL_ID.toLowerCase()) {
    throw new AccountError(404, 'schoolRecordMissing');
  }
  const membership = await db.school_memberships.findUnique({
    where: { school_id_user_id: { school_id: schoolId, user_id: actor.userId }, status: 'active' },
    select: { role: true },
  });
  if (!membership) throw new AccountError(403, 'schoolAccessDenied');
  return { ...actor, schoolId, role: membership.role };
}

export function requireAdmin(scope) {
  if (scope.role !== 'admin') throw new AccountError(403, 'schoolAccessDenied');
  return scope;
}

export async function isOperator(db, actor) {
  return Boolean(await db.platform_operators.findUnique({
    where: { user_id: actor.userId },
    select: { user_id: true },
  }));
}
