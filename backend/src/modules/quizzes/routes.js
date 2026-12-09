import express from 'express';
import { accountErrorHandler, protectRequests, requireActor } from '../auth/routes.js';
import { id } from '../schools/routes.js';
import { quizFields } from './scoring.js';
import { createQuizService } from './service.js';

const coursePath = '/:schoolId/:courseId';
const quizPath = coursePath + '/:quizId';
const attemptPath = quizPath + '/attempts/:attemptId';

export function quizRoutes({ prisma, clock, accountOrigin }) {
  const router = express.Router();
  const quizzes = createQuizService(prisma, clock);
  router.use(protectRequests(accountOrigin), express.json({ limit: '1mb' }));

  function route(path, method, status, operation) {
    router[method](path, async (request, response) => {
      const scope = { ...await requireActor(request), schoolId: id(request.params.schoolId) };
      const { courseId, quizId, attemptId } = request.params;
      const target = { courseId: id(courseId), quizId: quizId && id(quizId), attemptId: attemptId && id(attemptId) };
      response.status(status).json(await operation(scope, target, request.body));
    });
  }

  route(coursePath, 'get', 200, quizzes.list);
  route(coursePath, 'post', 201, (scope, target, body) => quizzes.create(scope, target, quizFields(body)));
  route(quizPath, 'get', 200, quizzes.detail);
  route(quizPath + '/edit', 'post', 200, (scope, target, body) => quizzes.edit(scope, target, quizFields(body)));
  route(quizPath + '/start', 'post', 200, (scope, target, body) => quizzes.startAttempt(scope, target, id(body?.requestKey)));
  route(attemptPath, 'get', 200, quizzes.attempt);
  route(attemptPath + '/answer', 'post', 200, (scope, target, body) => quizzes.saveAnswer(scope, target, {
    questionId: id(body?.questionId), answer: body.answer,
  }));
  route(attemptPath + '/finish', 'post', 200, quizzes.finishAttempt);
  route(attemptPath + '/grade', 'post', 200, (scope, target, body) => quizzes.grade(scope, target, {
    questionId: id(body?.questionId), points: body.points,
  }));
  router.use(accountErrorHandler);
  return router;
}
