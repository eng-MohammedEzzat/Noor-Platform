import express from 'express';
import { sendBoardImage } from '../boards/routes.js';
import { pipeline } from 'node:stream/promises';
import { accountErrorHandler, protectRequests, requireActor } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { id } from '../schools/routes.js';
import { uploadDetails } from '../resources/validation.js';
import { answerFields, assignmentFields, gradeFields } from './policy.js';
import { createAssignmentService } from './service.js';

const coursePath = '/:schoolId/:courseId';
const assignmentPath = coursePath + '/:assignmentId';

export function assignmentRoutes({ prisma, clock, storage, accountOrigin, resourceLimits }) {
  const router = express.Router();
  const assignments = createAssignmentService(prisma, clock, storage, resourceLimits);
  router.use(protectRequests(accountOrigin), express.json({ limit: '128kb' }));

  function route(path, method, status, operation) {
    router[method](path, async (request, response) => {
      const scope = { ...await requireActor(request), schoolId: id(request.params.schoolId) };
      const target = { courseId: id(request.params.courseId), assignmentId: request.params.assignmentId && id(request.params.assignmentId) };
      const result = await operation(scope, target, request, response);
      if (status === 204) response.status(status).end();
      else if (status) response.status(status).json(result);
    });
  }

  route(coursePath, 'get', 200, assignments.list);
  route(coursePath, 'post', 201, (scope, target, { body }) => assignments.create(scope, target, assignmentFields(body)));
  route(assignmentPath, 'get', 200, assignments.detail);
  route(assignmentPath + '/edit', 'post', 200, (scope, target, { body }) => assignments.edit(scope, target, assignmentFields(body)));
  route(assignmentPath + '/state', 'post', 204, (scope, target, { body }) => {
    if (typeof body?.closed !== 'boolean') throw new AccountError(400, 'invalidInput');
    return assignments.state(scope, target, body.closed);
  });
  route(assignmentPath + '/draft', 'post', 200, (scope, target, { body }) => assignments.draft(scope, target, answerFields(body)));
  route(assignmentPath + '/submit', 'post', 200, (scope, target, { body }) =>
    assignments.submitAssignment(scope, target, answerFields(body), id(body?.requestKey)));
  route(assignmentPath + '/submissions/:submissionId/grade', 'post', 204, (scope, target, { body, params }) =>
    assignments.gradeSubmission(scope, target, id(params.submissionId), gradeFields(body)));
  route(assignmentPath + '/attachments', 'post', 201, async (scope, target, request, response) => {
    try {
      const encoding = request.get('Content-Encoding');
      const details = uploadDetails(request.get('Content-Type'), request.get('X-Learning-Filename'));
      if (details.mime.startsWith('video/') || (encoding && encoding !== 'identity')) throw new AccountError(415, 'resourceTypeUnsupported');
      const size = request.get('Content-Length');
      return await assignments.upload(scope, target, details, request, size === undefined ? undefined : Number(size));
    } catch (error) {
      if (!request.readableEnded) response.set('Connection', 'close');
      throw error;
    }
  });
  route(assignmentPath + '/board-snapshots/:snapshotId', 'get', null, async (scope, target, request, response) => sendBoardImage(response, await assignments.boardImage(scope, target, id(request.params.snapshotId))));
  route(assignmentPath + '/attachments/:attachmentId', 'get', null, async (scope, target, request, response) => {
    const file = await assignments.file(scope, target, id(request.params.attachmentId));
    response.attachment(file.name).set({
      'Content-Type': file.mime, 'Content-Length': String(file.bytes), 'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'",
    });
    if (request.method === 'HEAD') return response.end();
    return pipeline(await storage.open(file.id), response);
  });
  router.use(accountErrorHandler);
  return router;
}
