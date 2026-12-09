import express from 'express';
import { createBoardStreamLifecycle } from './modules/boards/gateway.js';
import { boardRoutes } from './modules/boards/routes.js';
import { sharedBoardRoutes } from './modules/boards/shared-routes.js';
import { resourceRoutes } from './modules/resources/routes.js';
import { accountRoutes } from './modules/auth/routes.js';
import { createAccountService } from './modules/auth/service.js';
import { schoolRoutes } from './modules/schools/routes.js';
import { courseRoutes } from './modules/courses/routes.js';
import { assignmentRoutes } from './modules/assignments/routes.js';
import { quizRoutes } from './modules/quizzes/routes.js';
import { progressRoutes } from './modules/progress/routes.js';
import { meetingRoutes } from './modules/meetings/routes.js';
import { operationsRoutes } from './modules/operations/routes.js';

export function createApp(deps) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.deps = deps;
  app.locals.boardStreams = createBoardStreamLifecycle();
  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });
  app.use('/api', operationsRoutes(deps));
  const secure = process.env.NODE_ENV === 'production' || Boolean(deps.secureAccountCookies);
  const service = createAccountService(deps.prisma, deps.clock, deps.sendAccountEmail);
  app.locals.accountService = service;
  app.locals.secureAccountCookies = secure;
  app.use('/api/auth', accountRoutes(service, deps.clock, { secure, origin: deps.accountOrigin }));
  app.use('/api/schools', schoolRoutes(deps.prisma, deps.clock, deps.accountOrigin, deps.sendAccountEmail));
  app.use('/api/courses', courseRoutes(deps.prisma, deps.clock, deps.accountOrigin));
  app.use('/api/resources', resourceRoutes(deps.prisma, deps.storage, { origin: deps.accountOrigin, limits: deps.resourceLimits }));
  app.use('/api/assignments', assignmentRoutes(deps));
  app.use('/api/quizzes', quizRoutes(deps));
  app.use('/api/progress', progressRoutes(deps));
  app.use('/api/boards', boardRoutes(deps));
  app.use('/api/shared-boards', sharedBoardRoutes(deps));
  const meetings = meetingRoutes(deps);
  app.locals.meetingService = meetings.service;
  app.use('/api/meetings', meetings.router);
  return app;
}
