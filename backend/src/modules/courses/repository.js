import { AccountError } from '../auth/service.js';
import { readCourseResources } from '../resources/repository.js';
import { studentCourseWhere } from '../schools/authorization.js';

function courseStatus({ archived_at, version }) {
  if (archived_at !== null) return 'archived';
  return version > 0 ? 'published' : 'draft';
}

export async function listCourses(db, scope) {
  if (scope.role === 'admin') return [];
  const membership = await db.school_memberships.findFirst({
    where: { school_id: scope.schoolId, user_id: scope.userId, status: 'active' },
    select: { user_id: true },
  });
  if (!membership) return [];

  const teacher = scope.role === 'teacher';
  const titleField = teacher ? 'draft_title' : 'published_title';
  const visibility = teacher ? { teacher_id: scope.userId } : await studentCourseWhere(db, scope);
  const courses = await db.courses.findMany({
    where: { school_id: scope.schoolId, ...visibility },
    select: { id: true, version: true, archived_at: true, [titleField]: true },
    orderBy: [{ [titleField]: 'asc' }, { id: 'asc' }],
  });
  return courses.map((course) => ({
    id: course.id, version: course.version, title: course[titleField], status: courseStatus(course),
  }));
}

export async function readDraft(db, access) {
  const course = await db.courses.findUnique({
    where: { id: access.courseId, school_id: access.schoolId },
    select: { id: true, school_id: true, draft_title: true, draft_sections: true, version: true, revision: true, archived_at: true },
  });
  if (!course) throw new AccountError(404, 'courseMissing');
  const assignments = await db.course_classes.findMany({
    where: { school_id: access.schoolId, course_id: access.courseId, stage: 'draft' },
    select: { class_id: true },
    orderBy: { class_id: 'asc' },
  });
  return {
    id: course.id, schoolId: course.school_id, title: course.draft_title, sections: course.draft_sections,
    classIds: assignments.map(({ class_id }) => class_id), version: course.version, revision: course.revision, status: courseStatus(course),
  };
}

export async function readManifest(db, access) {
  const course = await db.courses.findUnique({
    where: { id: access.courseId, school_id: access.schoolId, version: { gt: 0 }, archived_at: null },
    select: { id: true, school_id: true, published_title: true, published_sections: true, version: true },
  });
  if (!course) throw new AccountError(404, 'courseMissing');
  return {
    id: course.id, schoolId: course.school_id, title: course.published_title, version: course.version,
    ...await readCourseResources(db, access, course.published_sections),
  };
}

export async function readEditableCourse(db, access, revision) {
  const course = await db.courses.findUnique({
    where: { id: access.courseId, school_id: access.schoolId },
    select: { id: true, school_id: true, revision: true, archived_at: true },
  });
  if (!course) throw new AccountError(404, 'courseMissing');
  if (course.archived_at !== null) throw new AccountError(409, 'courseArchived');
  if (course.revision !== revision) throw new AccountError(409, 'courseRevisionConflict');
  return course;
}

export function updateCourse(db, course, changes) {
  return db.courses.update({
    where: { id: course.id, school_id: course.school_id, revision: course.revision },
    data: { ...changes, revision: { increment: 1 } },
    select: { version: true, revision: true },
  });
}

export async function validateClasses(db, access, classIds) {
  const count = await db.class_teachers.count({
    where: { school_id: access.schoolId, user_id: access.userId, class_id: { in: classIds } },
  });
  if (count !== classIds.length) throw new AccountError(404, 'schoolRecordMissing');
}

export async function registerContentIds(db, access, sections) {
  const registrations = [
    [db.course_sections, sections.map(({ id }) => id)],
    [db.lessons, sections.flatMap(({ lessons }) => lessons.map(({ id }) => id))],
  ];
  const scope = { school_id: access.schoolId, course_id: access.courseId };
  for (const [model, ids] of registrations) {
    if (ids.length === 0) continue;
    await model.createMany({ data: ids.toSorted().map((id) => ({ ...scope, id })), skipDuplicates: true });
    const count = await model.count({ where: { ...scope, id: { in: ids } } });
    if (count !== ids.length) throw new AccountError(409, 'courseContentConflict');
  }
}

export async function assignClasses(db, access, stage, classIds) {
  const scope = { school_id: access.schoolId, course_id: access.courseId, stage };
  await db.course_classes.deleteMany({ where: scope });
  if (classIds.length > 0) {
    await db.course_classes.createMany({ data: classIds.map((class_id) => ({ ...scope, class_id })) });
  }
}
