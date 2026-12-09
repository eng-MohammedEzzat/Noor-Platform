import express from 'express';
import { accountErrorHandler, protectRequests, requireActor } from '../auth/routes.js';
import { id } from '../schools/routes.js';
import { createBoardService } from './service.js';
export function sendBoardImage(response, image) {
  response.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Cross-Origin-Resource-Policy': 'same-origin' }).send(image);
}
export function boardRoutes({ prisma, clock, accountOrigin }) {
  const router = express.Router(); const boards = createBoardService(prisma, clock);
  router.use(protectRequests(accountOrigin), express.json({ limit: '4mb' }));
  const scope = async (r) => ({ ...await requireActor(r), schoolId: id(r.params.schoolId) });
  router.get('/:schoolId', async (r, s) => s.json(await boards.list(await scope(r))));
  router.get('/:schoolId/snapshots/:snapshotId/image', async (r, s) => sendBoardImage(s, await boards.image(await scope(r), id(r.params.snapshotId))));
  router.get('/:schoolId/:boardId', async (r, s) => s.json(await boards.get(await scope(r), id(r.params.boardId))));
  router.put('/:schoolId/:boardId', async (r, s) => s.json(await boards.savePersonalBoard(await scope(r), id(r.params.boardId), r.body?.baseRevision, r.body?.document)));
  router.post('/:schoolId/:boardId/snapshots', async (r, s) => s.status(201).json(await boards.snapshotBoard(await scope(r), id(r.params.boardId))));
  router.use(accountErrorHandler); return router;
}
