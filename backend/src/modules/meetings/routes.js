import express from 'express';
import { accountErrorHandler, getField, protectRequests, requireActor } from '../auth/routes.js';
import { tokenHash } from '../auth/credentials.js';
import { id } from '../schools/routes.js';
import { createMeetingService } from './service.js';

export function meetingRoutes(deps) {
  const router = express.Router();
  const service = createMeetingService(deps.prisma, { provider: deps.meetingProvider, clock: deps.clock, capacity: deps.meetingCapacity });
  deps.meetingService = service;
  router.use(protectRequests(deps.accountOrigin), express.json({ limit: '16kb' }));
  const scope = async request => {
    const actor = await requireActor(request);
    const name = request.app.locals.secureAccountCookies ? '__Host-learning-session' : 'learning-session';
    const token = request.headers.cookie?.split(';').map(p => p.trim()).find(p => p.startsWith(name + '='))?.slice(name.length + 1);
    return { ...actor, schoolId: id(request.params.schoolId), sessionHash: token ? tokenHash(token) : undefined };
  };
  router.get('/:schoolId', async (r, s) => s.json(await service.list(await scope(r), r.query.courseId ? id(r.query.courseId) : undefined)));
  router.post('/:schoolId', async (r, s) => s.status(201).json(await service.create(await scope(r), id(r.body?.courseId), getField(r.body, 'title', 1, 120), r.body?.startsAt)));
  router.get('/:schoolId/:meetingId', async (r, s) => s.json(await service.get(await scope(r), id(r.params.meetingId))));
  router.post('/:schoolId/:meetingId/start', async (r, s) => s.json(await service.start(await scope(r), id(r.params.meetingId))));
  router.post('/:schoolId/:meetingId/admission', async (r, s) => s.json(await service.requestAdmission(await scope(r), id(r.params.meetingId))));
  router.post('/:schoolId/:meetingId/join', async (r, s) => s.json(await service.joinMeeting(await scope(r), id(r.params.meetingId))));
  router.post('/:schoolId/:meetingId/participants/:userId/:action', async (r, s) => s.json(await service.moderate(await scope(r), id(r.params.meetingId), id(r.params.userId), r.params.action)));
  router.use(accountErrorHandler);
  return { router, service };
}
