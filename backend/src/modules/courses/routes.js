import express from 'express';
import { courseLimits } from '@learning/contracts/courses';
import { accountErrorHandler, getField, protectRequests, requireActor } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool } from '../schools/authorization.js';
import { id } from '../schools/routes.js';
import { createCourseService } from './service.js';

function revisionOf(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new AccountError(400, 'invalidInput');
  return value;
}

function arrayOf(value, max) {
  if (!Array.isArray(value) || value.length > max) throw new AccountError(400, 'invalidInput');
  return value;
}

function fields(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AccountError(400, 'invalidInput');
  return value;
}

function validCourseText(text) {
  if (/[\u0000\uD800-\uDFFF]/u.test(text)) throw new AccountError(400, 'invalidInput');
  return text;
}

function titleOf(value) {
  return validCourseText(getField(value, 'title', 1, courseLimits.title));
}

function readSaveInput(value) {
  const input = fields(value);
  const sectionIds = new Set();
  const lessonIds = new Set();
  const sections = arrayOf(input.sections, courseLimits.sections).map((value) => {
    const section = fields(value);
    const sectionId = id(section.id);
    if (sectionIds.has(sectionId)) throw new AccountError(400, 'invalidInput');
    sectionIds.add(sectionId);
    const lessons = arrayOf(section.lessons, courseLimits.lessons).map((value) => {
      const lesson = fields(value);
      const lessonId = id(lesson.id);
      if (lessonIds.has(lessonId) || lessonIds.size >= courseLimits.lessons) throw new AccountError(400, 'invalidInput');
      lessonIds.add(lessonId);
      const body = validCourseText(getField(lesson, 'body', 0, courseLimits.lessonBody, false));
      return { id: lessonId, title: titleOf(lesson), body, resourceIds: [] };
    });
    return { id: sectionId, title: titleOf(section), lessons };
  });
  return {
    title: titleOf(input), revision: revisionOf(input.revision), sections,
    classIds: [...new Set(arrayOf(input.classIds, courseLimits.classes).map(id))],
  };
}

export function courseRoutes(db, clock, origin) {
  const router = express.Router();
  const courses = createCourseService(db, clock);
  async function scope(request) {
    return lookupSchool(db, await requireActor(request), id(request.params.schoolId));
  }

  router.use(protectRequests(origin), express.json({ limit: '2mb' }));
  router.get('/:schoolId', async (request, response) => {
    response.json(await courses.list(await scope(request)));
  });
  router.post('/:schoolId', async (request, response) => {
    response.status(201).json(await courses.create(await scope(request), titleOf(request.body)));
  });
  router.get('/:schoolId/:courseId', async (request, response) => {
    response.json(await courses.getCourseManifest(await scope(request), id(request.params.courseId)));
  });
  router.get('/:schoolId/:courseId/draft', async (request, response) => {
    response.json(await courses.draft(await scope(request), id(request.params.courseId)));
  });
  router.post('/:schoolId/:courseId/draft', async (request, response) => {
    response.json(await courses.saveDraft(await scope(request), id(request.params.courseId), readSaveInput(request.body)));
  });
  router.post('/:schoolId/:courseId/publish', async (request, response) => {
    response.json(await courses.publishCourse(await scope(request), id(request.params.courseId), revisionOf(request.body?.revision)));
  });
  router.post('/:schoolId/:courseId/archive', async (request, response) => {
    await courses.archive(await scope(request), id(request.params.courseId), revisionOf(request.body?.revision));
    response.status(204).end();
  });
  router.use(accountErrorHandler);
  return router;
}
