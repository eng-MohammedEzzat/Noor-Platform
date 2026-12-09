import { randomUUID } from 'node:crypto';
import { withTransaction } from '../../db/transaction.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool, requireCourse } from '../schools/authorization.js';
import { storeUpload } from '../resources/validation.js';
import { checkAnswer, checkOpen, isLate } from './policy.js';
import { assignmentDto, attachmentFields, ownedAttachments, submissionDetails, submissionDto } from './repository.js';

const missing = () => new AccountError(404, 'assignmentMissing');
const denied = () => new AccountError(403, 'schoolAccessDenied');

export function createAssignmentService(prisma, clock, storage, limits) {
  function inCourse(scope, target, permission, work, write = false) {
    return withTransaction(async (db) => {
      const member = await lookupSchool(db, scope, scope.schoolId);
      if (member.role === 'admin' || (permission && member.role !== permission)) throw denied();
      const access = await requireCourse(db, member, target.courseId, member.role === 'teacher' ? 'teach' : 'read');
      const course = await db.courses.findUniqueOrThrow({
        where: { id: access.courseId }, select: { archived_at: true, schools: { select: { timezone: true } } },
      });
      if (write && course.archived_at) throw new AccountError(409, 'courseArchived');
      const where = { school_id: access.schoolId, course_id: access.courseId };
      const assignment = target.assignmentId && await db.assignments.findUnique({ where: { ...where, id: target.assignmentId } });
      if (target.assignmentId && !assignment) throw missing();
      return work(db, { access, assignment, where, timezone: course.schools.timezone });
    }, prisma, { isolationLevel: write ? 'Serializable' : 'RepeatableRead' });
  }

  function ownerFor({ access, assignment }) {
    return { assignment_id: assignment.id, school_id: access.schoolId, user_id: access.userId };
  }

  async function verifyFiles(db, owner, ids) {
    if (!ids.length) return [];
    const attachments = await ownedAttachments(db, owner, ids);
    if (attachments.length !== ids.length) throw missing();
    return attachments;
  }

  async function verifyBoards(db, owner, ids = []) {
    const rows = await db.board_snapshots.findMany({ where: { school_id: owner.school_id, user_id: owner.user_id, id: { in: ids } }, select: { id: true } });
    if (rows.length !== ids.length) throw missing();
  }
  async function evidence(db, row, teacher = false) {
    const boards = await db.assignment_submission_boards.findMany({ where: { submission_id: row.id }, orderBy: { snapshot_id: 'asc' } });
    return submissionDto({ ...row, boardSnapshotIds: boards.map((b) => b.snapshot_id) }, teacher);
  }

  async function detail(db, context) {
    const { access, assignment, timezone } = context;
    const teacher = access.role === 'teacher';
    const owner = ownerFor(context);
    const submissions = await db.assignment_submissions.findMany({
      where: teacher ? { assignment_id: assignment.id } : owner, include: submissionDetails,
      orderBy: [{ user_id: 'asc' }, { revision: 'desc' }],
    });
    const saved = teacher ? null : await db.assignment_drafts.findUnique({
      where: { assignment_id_user_id: { assignment_id: assignment.id, user_id: access.userId } },
    });
    const draft = saved && {
      text: saved.text, attachmentIds: saved.attachment_ids, boardSnapshotIds: saved.board_snapshot_ids,
      attachments: await ownedAttachments(db, owner, saved.attachment_ids),
    };
    return {
      assignment: assignmentDto(assignment), role: access.role, timezone, draft,
      submissions: await Promise.all(submissions.map((row) => evidence(db, row, teacher))),
      canSubmit: !teacher && !assignment.closed && (!submissions.length || !isLate(assignment, clock())),
    };
  }

  function submitAssignment(scope, target, answer, requestKey) {
    return inCourse(scope, target, 'student', async (db, context) => {
      const { assignment, access } = context;
      const owner = ownerFor(context);
      const existing = await db.assignment_submissions.findFirst({
        where: { ...owner, request_key: requestKey }, include: submissionDetails,
      });
      if (existing) {
        const prior = await evidence(db, existing);
        if (prior.text !== answer.text || JSON.stringify(prior.attachmentIds) !== JSON.stringify(answer.attachmentIds) || JSON.stringify(prior.boardSnapshotIds) !== JSON.stringify(answer.boardSnapshotIds ?? [])) {
          throw new AccountError(409, 'assignmentRequestConflict');
        }
        return prior;
      }
      checkOpen(assignment);
      checkAnswer(assignment, answer, true);
      await verifyFiles(db, owner, answer.attachmentIds);
      await verifyBoards(db, owner, answer.boardSnapshotIds);
      const now = clock();
      const latest = await db.assignment_submissions.findFirst({
        where: owner, orderBy: { revision: 'desc' }, select: { revision: true },
      });
      const late = isLate(assignment, now);
      if (late && latest) throw new AccountError(409, 'assignmentReplacementClosed');
      const [created] = await db.assignment_submissions.createManyAndReturn({
        data: { ...owner, text: answer.text, request_key: requestKey, revision: (latest?.revision ?? 0) + 1, late, submitted_at: now },
        skipDuplicates: true, select: { id: true },
      });
      if (!created) throw Object.assign(new Error('Assignment submission changed concurrently.'), { code: 'P2034' });
      if (answer.attachmentIds.length) {
        await db.assignment_submission_files.createMany({ data: answer.attachmentIds.map((attachment_id) => ({
          submission_id: created.id, attachment_id, assignment_id: assignment.id, user_id: access.userId,
        })) });
      }
      if (answer.boardSnapshotIds?.length) await db.assignment_submission_boards.createMany({ data: answer.boardSnapshotIds.map((snapshot_id) => ({ submission_id: created.id, snapshot_id })) });
      await db.assignment_drafts.deleteMany({ where: owner });
      return evidence(db, await db.assignment_submissions.findUniqueOrThrow({
        where: { id: created.id }, include: submissionDetails,
      }));
    }, true);
  }

  function gradeSubmission(scope, target, submissionId, grade) {
    return inCourse(scope, target, 'teacher', async (db, { access, assignment }) => {
      if (grade.points > assignment.max_points) throw new AccountError(400, 'assignmentPointsConflict');
      const row = await db.assignment_submissions.findUnique({
        where: { id: submissionId, assignment_id: assignment.id }, select: { id: true, points: true, feedback: true },
      });
      if (!row) throw missing();
      if (row.points === grade.points && row.feedback === grade.feedback) return;
      await db.assignment_submissions.update({ where: { id: row.id }, data: grade });
      await db.assignment_grade_events.create({ data: {
        submission_id: row.id, teacher_id: access.userId, previous_points: row.points, previous_feedback: row.feedback, ...grade,
      } });
    }, true);
  }

  async function upload(scope, target, details, stream, length) {
    const authorize = (db, context) => {
      checkOpen(context.assignment);
      if (!context.assignment.allow_files) throw new AccountError(400, 'assignmentFormat');
      return ownerFor(context);
    };
    await inCourse(scope, target, 'student', authorize);
    const id = randomUUID();
    let writing = false;
    try {
      const bytes = await storeUpload(storage, id, stream, { ...details, length, limit: limits?.maxDocumentBytes ?? 20 * 1024 ** 2 });
      writing = true;
      return await inCourse(scope, target, 'student', async (db, context) => {
        const owner = authorize(db, context);
        if (await db.assignment_attachments.count({ where: owner }) >= 50) throw new AccountError(409, 'assignmentAttachmentLimit');
        return db.assignment_attachments.create({
          data: { ...owner, id, bytes, name: details.name, mime: details.mime }, select: attachmentFields,
        });
      }, true);
    } catch (error) {
      if (!writing || error instanceof AccountError) await storage.delete(id).catch(() => console.error('Could not clean up assignment upload.'));
      throw error;
    }
  }

  return {
    list: (scope, target) => inCourse(scope, target, null, async (db, { where, access, timezone }) => ({
      assignments: (await db.assignments.findMany({ where, orderBy: [{ created_at: 'asc' }, { id: 'asc' }] })).map(assignmentDto),
      role: access.role, timezone,
    })),
    detail: (scope, target) => inCourse(scope, target, null, detail),
    create: (scope, target, fields) => inCourse(scope, target, 'teacher', async (db, { where }) =>
      assignmentDto(await db.assignments.create({ data: { ...fields, ...where } })), true),
    edit: (scope, target, fields) => inCourse(scope, target, 'teacher', async (db, { assignment }) => {
      const gradedAbove = await db.assignment_submissions.count({
        where: { assignment_id: assignment.id, points: { gt: fields.max_points } },
      });
      if (gradedAbove) throw new AccountError(409, 'assignmentPointsConflict');
      return assignmentDto(await db.assignments.update({ where: { id: assignment.id }, data: fields }));
    }, true),
    state: (scope, target, closed) => inCourse(scope, target, 'teacher', (db, { assignment }) =>
      db.assignments.update({ where: { id: assignment.id }, data: { closed } }), true),
    draft: (scope, target, answer) => inCourse(scope, target, 'student', async (db, context) => {
      checkOpen(context.assignment);
      checkAnswer(context.assignment, answer, false);
      const owner = ownerFor(context);
      const attachments = await verifyFiles(db, owner, answer.attachmentIds);
      await verifyBoards(db, owner, answer.boardSnapshotIds);
      const fields = { text: answer.text, attachment_ids: answer.attachmentIds, board_snapshot_ids: answer.boardSnapshotIds ?? [] };
      await db.assignment_drafts.upsert({
        where: { assignment_id_user_id: { assignment_id: owner.assignment_id, user_id: owner.user_id } },
        create: { ...owner, ...fields }, update: fields,
      });
      return { ...answer, attachments };
    }, true),
    submitAssignment,
    gradeSubmission,
    upload,
    boardImage: (scope, target, id) => inCourse(scope, target, null, async (db, { access, assignment }) => {
      const snapshot = await db.board_snapshots.findUnique({ where: { id, school_id: access.schoolId } });
      if (!snapshot) throw missing();
      if (access.role === 'teacher') {
        const submitted = await db.assignment_submission_boards.findMany({ where: { snapshot_id: id }, select: { submission_id: true } });
        if (!await db.assignment_submissions.count({ where: { assignment_id: assignment.id, id: { in: submitted.map((b) => b.submission_id) } } })) throw missing();
      } else if (snapshot.user_id !== access.userId) throw missing();
      return snapshot.image;
    }),
    file: (scope, target, id) => inCourse(scope, target, null, async (db, { access, assignment }) => {
      const file = await db.assignment_attachments.findUnique({
        where: { id, assignment_id: assignment.id, school_id: access.schoolId,
          ...(access.role === 'teacher' ? { submissions: { some: {} } } : { user_id: access.userId }) },
      });
      if (!file) throw missing();
      return file;
    }),
  };
}
