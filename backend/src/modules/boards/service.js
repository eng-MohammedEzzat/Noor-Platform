import { randomUUID } from 'node:crypto';
import { validateBoardDocument } from '@learning/contracts/boards';
import { withTransaction } from '../../db/transaction.js';
import { lookupSchool } from '../schools/authorization.js';
import { AccountError } from '../auth/service.js';
import { boardDto, renderBoard } from './repository.js';

export function checkedDocument(document) {
  try { return validateBoardDocument(document); } catch { throw new AccountError(400, 'invalidInput'); }
}
export function createBoardService(prisma, clock = () => new Date()) {
  const owner = (scope) => ({ school_id: scope.schoolId, user_id: scope.userId });
  const missing = () => new AccountError(404, 'boardMissing');
  function authorized(scope, work) {
    return withTransaction(async (db) => { await lookupSchool(db, scope, scope.schoolId); return work(db); }, prisma);
  }
  async function get(db, scope, id) {
    const row = await db.personal_boards.findUnique({ where: { id, ...owner(scope) } });
    if (!row) throw missing(); return row;
  }
  async function snapshot(db, scope, document) {
    const id = randomUUID(); const resourceId = randomUUID();
    await db.board_snapshots.create({ data: { id, resource_id: resourceId, ...owner(scope), document, image: renderBoard(document), created_at: clock() } });
    return { snapshotId: id, resourceId };
  }
  return {
    list: (scope) => authorized(scope, async (db) => ({ boards: (await db.personal_boards.findMany({ where: owner(scope), orderBy: { updated_at: 'desc' } })).map(boardDto) })),
    get: (scope, id) => authorized(scope, async (db) => boardDto(await get(db, scope, id))),
    savePersonalBoard: (scope, id, baseRevision, input) => {
      const document = checkedDocument(input);
      if (document.id !== id || !Number.isInteger(baseRevision) || baseRevision < 0) throw new AccountError(400, 'invalidInput');
      return authorized(scope, async (db) => {
        const row = await db.personal_boards.findUnique({ where: { id } });
        if (row && (row.school_id !== scope.schoolId || row.user_id !== scope.userId)) throw missing();
        const conflict = (row?.revision ?? 0) !== baseRevision;
        const boardId = conflict ? randomUUID() : id;
        const revision = conflict ? 1 : (row?.revision ?? 0) + 1;
        const data = { ...owner(scope), revision, elements: document.elements, updated_at: clock() };
        if (row && !conflict) await db.personal_boards.update({ where: { id }, data });
        else await db.personal_boards.create({ data: { id: boardId, ...data } });
        return { boardId, revision, ...(conflict && { conflictCopyId: boardId }) };
      });
    },
    snapshotBoard: (scope, id) => authorized(scope, async (db) => snapshot(db, scope, boardDto(await get(db, scope, id)))),
    createSnapshot: (scope, input) => authorized(scope, (db) => snapshot(db, scope, checkedDocument(input))),
    image: (scope, id) => authorized(scope, async (db) => {
      const row = await db.board_snapshots.findUnique({ where: { id, ...owner(scope) } });
      if (!row) throw missing(); return row.image;
    }),
  };
}
