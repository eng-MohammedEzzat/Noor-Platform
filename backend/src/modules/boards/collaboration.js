import { AccountError } from '../auth/service.js';
import { requireCourse, lookupSchool, studentCourseWhere } from '../schools/authorization.js';
import { withTransaction } from '../../db/transaction.js';
import { validateBoardDocument } from '@learning/contracts/boards';
import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { renderBoard } from './repository.js';
import { containsLesson, refreshCourseVersion } from '../resources/repository.js';

const denied = () => new AccountError(403, 'schoolAccessDenied');

export function createCollaborationService(prisma) {
  async function access(db, scope, boardId, teach = false) {
    const board = await db.shared_boards.findFirst({ where: { id: boardId, school_id: scope.schoolId } });
    if (!board) throw new AccountError(404, 'boardMissing');
    const current = await requireCourse(db, scope, board.course_id, teach ? 'teach' : 'read');
    const grant = current.role === 'teacher' || Boolean((await db.shared_board_editors.findUnique({
      where: { board_id_user_id: { board_id: boardId, user_id: current.userId } },
    }))?.can_edit);
    return { board, current, grant };
  }
  async function state(db, { board, current, grant }) {
    const result = { id: board.id, title: board.title, courseId: board.course_id,
      epoch: board.epoch, sequence: board.sequence, canEdit: grant, isTeacher: current.role === 'teacher',
      document: { id: board.id, revision: board.sequence, elements: board.elements } };
    if (result.isTeacher) {
      const students = await db.school_memberships.findMany({ where: {
        school_id: current.schoolId, status: 'active', role: 'student',
        class_students: { some: { classes: { course_classes: { some: { course_id: board.course_id, stage: 'published' } } } } },
      }, select: { user_id: true, accounts: { select: { display_name: true } } } });
      const grants = await db.shared_board_editors.findMany({ where: { board_id: board.id, school_id: current.schoolId, can_edit: true } });
      result.editors = students.map(s => ({ studentId: s.user_id, displayName: s.accounts.display_name, canEdit: grants.some(g => g.user_id === s.user_id) }));
    }
    return result;
  }
  function normalizeOperation(boardId, operation) {
    if (!operation || !['put', 'remove', 'clear', 'undo'].includes(operation.type)) throw new AccountError(400, 'invalidInput');
    if (operation.type === 'put') {
      try { return { type: 'put', element: validateBoardDocument({ id: boardId, revision: 0, elements: [operation.element] }).elements[0] }; }
      catch { throw new AccountError(400, 'invalidInput'); }
    }
    if (operation.type === 'remove') {
      if (typeof operation.elementId !== 'string' || !/^[0-9a-f-]{36}$/i.test(operation.elementId)) throw new AccountError(400, 'invalidInput');
      return { type: 'remove', elementId: operation.elementId };
    }
    return { type: operation.type };
  }
  function replay(events) {
    const elements = new Map();
    for (const { operation, undone } of events) {
      if (undone) continue;
      if (operation.type === 'put') elements.set(operation.element.id, operation.element);
      if (operation.type === 'remove') elements.delete(operation.elementId);
    }
    return [...elements.values()];
  }
  return {
    list(scope) {
      return withTransaction(async db => {
        const current = await lookupSchool(db, scope, scope.schoolId);
        const visibility = current.role === 'teacher' ? { teacher_id: current.userId, version: { gt: 0 }, archived_at: null }
          : current.role === 'student' ? await studentCourseWhere(db, current) : { id: { in: [] } };
        const courses = await db.courses.findMany({ where: { school_id: scope.schoolId, ...visibility }, select: { id: true } });
        const rows = await db.shared_boards.findMany({ where: { school_id: scope.schoolId, course_id: { in: courses.map(c => c.id) } }, orderBy: { title: 'asc' } });
        return rows.map(b => ({ id: b.id, title: b.title, courseId: b.course_id }));
      }, prisma);
    },
    create(scope, courseId, title) {
      return withTransaction(async db => {
        await requireCourse(db, scope, courseId, 'teach');
        const board = await db.shared_boards.create({ data: { school_id: scope.schoolId, course_id: courseId, title } });
        return state(db, await access(db, scope, board.id));
      }, prisma);
    },
    joinBoard(actor, schoolId, boardId) {
      return withTransaction(async db => state(db, await access(db, { ...actor, schoolId }, boardId)), prisma);
    },
    setBoardEditor(scope, boardId, studentId, canEdit) {
      return withTransaction(async db => {
        const { board } = await access(db, scope, boardId, true);
        const student = await lookupSchool(db, { userId: studentId }, scope.schoolId);
        if (student.role !== 'student') throw denied();
        await requireCourse(db, student, board.course_id, 'read');
        await db.shared_board_editors.upsert({ where: { board_id_user_id: { board_id: boardId, user_id: studentId } },
          create: { board_id: boardId, school_id: scope.schoolId, user_id: studentId, can_edit: canEdit }, update: { can_edit: canEdit } });
      }, prisma);
    },
    applyBoardOperation(scope, boardId, input) {
      return withTransaction(async db => {
        const authorized = await access(db, scope, boardId);
        const { board, current, grant } = authorized;
        if (!grant) throw denied();
        const operation = normalizeOperation(boardId, input.operation);
        if (operation.type === 'clear' && current.role !== 'teacher') throw denied();
        const previous = await db.shared_board_events.findUnique({ where: { board_id_operation_id: { board_id: boardId, operation_id: input.operationId } } });
        if (previous) {
          if (previous.user_id !== current.userId || !isDeepStrictEqual(previous.operation, operation)) throw new AccountError(409, 'boardOperationConflict');
          return { ...await state(db, authorized), sequence: previous.sequence, currentSequence: board.sequence };
        }
        if (input.expectedEpoch !== board.epoch) throw new AccountError(409, 'boardEpochConflict');
        const events = await db.shared_board_events.findMany({ where: { board_id: boardId, epoch: board.epoch }, orderBy: { sequence: 'asc' } });
        if (operation.type === 'undo') {
          const own = events.findLast(e => e.user_id === current.userId && !e.undone && ['put', 'remove'].includes(e.operation.type));
          if (!own) throw new AccountError(409, 'boardNothingToUndo');
          await db.shared_board_events.update({ where: { board_id_operation_id: { board_id: boardId, operation_id: own.operation_id } }, data: { undone: true } });
          own.undone = true;
        }
        const sequence = board.sequence + 1, epoch = board.epoch + Number(operation.type === 'clear');
        await db.shared_board_events.create({ data: { board_id: boardId, operation_id: input.operationId, user_id: current.userId, sequence, epoch, operation } });
        const elements = operation.type === 'clear' ? [] : replay([...events, { operation, undone: false }]);
        if (elements.length > 2000) throw new AccountError(413, 'boardTooLarge');
        const updated = await db.shared_boards.update({ where: { id: boardId, school_id: scope.schoolId }, data: { sequence, epoch, elements } });
        return state(db, { ...authorized, board: updated });
      }, prisma);
    },
    async snapshotBoard(scope, boardId, { storage, clock = () => new Date(), lessonId }) {
      const captured = await withTransaction(async db => state(db, await access(db, scope, boardId, true)), prisma);
      const image = renderBoard(captured.document), bytes = Buffer.from(image);
      const snapshotId = randomUUID(), resourceId = randomUUID(), storageKey = randomUUID();
      try {
        await storage.put(storageKey, Readable.from([bytes]));
        return await withTransaction(async db => {
          const { board } = await access(db, scope, boardId, true);
          if (board.sequence !== captured.sequence) throw new AccountError(409, 'boardOperationConflict');
          const course = await db.courses.findFirst({ where: { id: board.course_id, school_id: scope.schoolId, archived_at: null },
            select: { draft_sections: true, published_sections: true } });
          if (!course) throw new AccountError(404, 'courseMissing');
          const targetLessonId = lessonId ?? (course.published_sections ?? course.draft_sections).flatMap(section => section.lessons)[0]?.id;
          if (!targetLessonId || ![course.draft_sections, course.published_sections ?? []].some(sections => containsLesson(sections, targetLessonId))) {
            throw new AccountError(404, 'resourceMissing');
          }
          await db.board_snapshots.create({ data: { id: snapshotId, resource_id: resourceId,
            school_id: scope.schoolId, user_id: scope.userId, document: captured.document, image, created_at: clock() } });
          await db.lesson_resources.create({ data: { id: resourceId, school_id: scope.schoolId,
            course_id: board.course_id, lesson_id: targetLessonId, kind: 'document' } });
          await db.resource_versions.create({ data: { resource_id: resourceId, version: 1,
            name: board.title + '.svg', mime: 'image/svg+xml', bytes: bytes.length, storage_key: storageKey, status: 'ready' } });
          await refreshCourseVersion(db, scope.schoolId, board.course_id, targetLessonId);
          return { snapshotId, resourceId, courseId: board.course_id, lessonId: targetLessonId };
        }, prisma);
      } catch (error) {
        // Check metadata before deletion: a dropped connection during commit
        // must not remove a successfully committed lesson's image.
        try {
          const attached = await prisma.resource_versions.findUnique({ where: { resource_id_version: { resource_id: resourceId, version: 1 } } });
          if (!attached) await storage.delete(storageKey);
        } catch { console.error('Could not reconcile an incomplete shared board snapshot.'); }
        throw error;
      }
    },
  };
}
