import express from 'express';
import { acceptTeacherInvitation } from '../auth/invitations.js';
import { accountErrorHandler, emailField, getField, protectRequests, requireActor, tokenField } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { createSchoolService } from './service.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function id(value) {
  if (typeof value !== 'string' || !uuid.test(value)) throw new AccountError(400, 'invalidInput');
  return value.toLowerCase();
}

export function schoolRoutes(db, clock, origin, sendEmail) {
  const router = express.Router();
  const schools = createSchoolService(db, clock, sendEmail);
  async function scope(request) {
    return schools.requireSchool(await requireActor(request), id(request.params.schoolId));
  }

  router.use(protectRequests(origin), express.json({ limit: '8kb' }));
  router.get('/directory', async (_request, response) => { response.json(await schools.directory()); });
  router.get('/me', async (request, response) => { response.json(await schools.access(await requireActor(request))); });
  router.post('/provision', async (request, response) => {
    const actor = await requireActor(request);
    const timezone = getField(request.body, 'timezone', 1, 100);
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }); }
    catch { throw new AccountError(400, 'invalidInput'); }
    response.status(201).json(await schools.provision(actor, {
      name: getField(request.body, 'name', 1, 100), adminEmail: emailField(request.body, 'adminEmail'), timezone,
    }));
  });
  router.post('/accept-invitation', async (request, response) => {
    response.json(await acceptTeacherInvitation(db, await requireActor(request), tokenField(request.body), clock()));
  });
  router.post('/:schoolId/requests', async (request, response) => {
    await schools.apply(await requireActor(request), id(request.params.schoolId));
    response.status(201).json({ status: 'pending' });
  });
  router.get('/:schoolId/requests', async (request, response) => { response.json(await schools.requests(await scope(request))); });
  router.post('/:schoolId/requests/:requestId/decision', async (request, response) => {
    const current = await scope(request);
    const requestId = id(request.params.requestId);
    const decision = request.body?.decision;
    if (decision === 'approved') {
      const classIds = request.body?.classIds;
      if (!Array.isArray(classIds) || classIds.length > 100) throw new AccountError(400, 'invalidInput');
      await schools.approveRequest(current, requestId, [...new Set(classIds.map(id))]);
    } else if (decision === 'rejected') {
      await schools.rejectRequest(current, requestId);
    } else {
      throw new AccountError(400, 'invalidInput');
    }
    response.status(204).end();
  });
  router.get('/:schoolId/classes', async (request, response) => { response.json(await schools.classes(await scope(request))); });
  router.post('/:schoolId/classes', async (request, response) => {
    const current = await scope(request);
    response.status(201).json(await schools.createClass(current, getField(request.body, 'name', 1, 100)));
  });
  router.get('/:schoolId/classes/:classId', async (request, response) => {
    response.json(await schools.classDetail(await scope(request), id(request.params.classId)));
  });
  router.get('/:schoolId/classes/:classId/roster', async (request, response) => {
    response.json(await schools.roster(await scope(request), id(request.params.classId)));
  });
  router.post('/:schoolId/classes/:classId/teachers', async (request, response) => {
    await schools.assignTeacher(await scope(request), id(request.params.classId), id(request.body?.userId));
    response.status(204).end();
  });
  router.get('/:schoolId/members', async (request, response) => { response.json(await schools.members(await scope(request))); });
  router.post('/:schoolId/members/:userId/suspend', async (request, response) => {
    await schools.suspendMembership(await scope(request), id(request.params.userId));
    response.status(204).end();
  });
  router.post('/:schoolId/invitations', async (request, response) => {
    await schools.inviteTeacher(await scope(request), emailField(request.body));
    response.status(201).json({ accepted: true });
  });
  router.use(accountErrorHandler);
  return router;
}
