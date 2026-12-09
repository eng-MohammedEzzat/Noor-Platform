import express from 'express';
import { accountErrorHandler, protectRequests, requireActor } from '../auth/routes.js';
import { id } from '../schools/routes.js';
import { createProgressService } from './service.js';

export function progressRoutes({ prisma, clock, accountOrigin }) {
  const router = express.Router();
  const service = createProgressService(prisma, clock);
  router.use(protectRequests(accountOrigin), express.json({ limit: '2kb' }));
  async function scope(request) {
    return { ...await requireActor(request), schoolId: id(request.params.schoolId) };
  }
  router.get(['/:schoolId/:courseId', '/:schoolId/:courseId/students/:studentId'], async (request, response) => {
    response.json(await service.getCourseProgress(await scope(request), id(request.params.courseId),
      request.params.studentId && id(request.params.studentId)));
  });
  router.post('/:schoolId/:courseId/lessons/:lessonId/complete', async (request, response) => {
    await service.markLessonComplete(await scope(request), id(request.params.courseId), id(request.params.lessonId), id(request.body?.eventId));
    response.status(204).end();
  });
  router.use(accountErrorHandler);
  return router;
}
