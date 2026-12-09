import express from 'express';
import { accountErrorHandler, getField, protectRequests, requireActor } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { id } from '../schools/routes.js';
import { createCollaborationService } from './collaboration.js';
import { openBoardStream } from './gateway.js';

export function sharedBoardRoutes(deps) {
  const router = express.Router(), service = createCollaborationService(deps.prisma);
  router.use(protectRequests(deps.accountOrigin), express.json({ limit: '512kb' }));
  const scope = async request => ({ ...await requireActor(request), schoolId: id(request.params.schoolId) });
  router.get('/:schoolId', async (req, res) => res.json(await service.list(await scope(req))));
  router.post('/:schoolId', async (req, res) => res.status(201).json(await service.create(await scope(req), id(req.body?.courseId), getField(req.body, 'title', 1, 120))));
  router.get('/:schoolId/:boardId', async (req, res) => res.json(await service.joinBoard(await requireActor(req), id(req.params.schoolId), id(req.params.boardId))));
  router.get('/:schoolId/:boardId/events', async (req, res) => {
    const schoolId = id(req.params.schoolId), boardId = id(req.params.boardId);
    await openBoardStream(req, res, async () => service.joinBoard(await requireActor(req), schoolId, boardId));
  });
  router.post('/:schoolId/:boardId/operations', async (req, res) => {
    const input = req.body;
    if (!input || !Number.isSafeInteger(input.expectedEpoch) || input.expectedEpoch < 0) throw new AccountError(400, 'invalidInput');
    res.json(await service.applyBoardOperation(await scope(req), id(req.params.boardId), { ...input, operationId: id(input.operationId) }));
  });
  router.put('/:schoolId/:boardId/editors/:studentId', async (req, res) => {
    if (typeof req.body?.canEdit !== 'boolean') throw new AccountError(400, 'invalidInput');
    await service.setBoardEditor(await scope(req), id(req.params.boardId), id(req.params.studentId), req.body.canEdit);
    res.status(204).end();
  });
  router.post('/:schoolId/:boardId/snapshots', async (req, res) => {
    const current = await scope(req);
    res.status(201).json(await service.snapshotBoard(current, id(req.params.boardId), {
      storage: deps.storage, clock: deps.clock, lessonId: req.body?.lessonId === undefined ? undefined : id(req.body.lessonId),
    }));
  });
  router.use(accountErrorHandler);
  return router;
}
