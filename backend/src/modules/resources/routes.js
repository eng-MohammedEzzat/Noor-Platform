import express from 'express';
import { pipeline } from 'node:stream/promises';
import { accountErrorHandler, protectRequests, requireActor } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool } from '../schools/authorization.js';
import { id } from '../schools/routes.js';
import { createResourceService } from './service.js';
import { uploadDetails } from './validation.js';

const lessonPath = '/:schoolId/courses/:courseId/lessons/:lessonId';

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return;
  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return;
  const start = match[1] ? first : Math.max(0, size - last);
  const end = match[1] && match[2] ? Math.min(size - 1, last) : size - 1;
  if (start <= end && start < size) return { start, end };
}

function filenameHeader(name, attachment) {
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) =>
    '%' + char.charCodeAt(0).toString(16).toUpperCase());
  return (attachment ? 'attachment' : 'inline') + "; filename*=UTF-8''" + encoded;
}

export function resourceRoutes(prisma, storage, options) {
  const router = express.Router();
  const resources = createResourceService(prisma, storage, options.limits);
  async function scope(request) {
    return lookupSchool(prisma, await requireActor(request), id(request.params.schoolId));
  }
  function target(request) {
    return {
      courseId: id(request.params.courseId), lessonId: id(request.params.lessonId),
      resourceId: request.params.resourceId ? id(request.params.resourceId) : undefined,
    };
  }
  async function upload(request, response) {
    try {
      const current = await scope(request);
      const details = uploadDetails(request.get('Content-Type'), request.get('X-Learning-Filename'));
      const encoding = request.get('Content-Encoding');
      if (encoding && encoding !== 'identity') throw new AccountError(415, 'resourceTypeUnsupported');
      const size = request.get('Content-Length');
      const length = size === undefined ? undefined : Number(size);
      response.status(201).json(await resources.upload(current, target(request), { ...details, length, stream: request }));
    } catch (error) {
      if (!request.readableEnded) response.set('Connection', 'close');
      throw error;
    }
  }

  async function serve(request, response) {
    const renditionId = request.params.renditionId ? id(request.params.renditionId) : undefined;
    const file = await resources.openResource(await scope(request), id(request.params.resourceId), renditionId);
    const name = renditionId ? file.name.replace(/\.[^.]+$/, '') + '.mp4' : file.name;
    response.set({
      'Accept-Ranges': 'bytes', 'Content-Type': file.mime, 'X-Content-Type-Options': 'nosniff',
      'X-Resource-Version': String(file.version),
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'",
      'Content-Disposition': filenameHeader(name, request.query.download === '1' ||
        file.mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    });
    const header = request.get('Range');
    const range = header ? parseRange(header, file.bytes) : undefined;
    if (header && !range) {
      response.set('Content-Range', 'bytes */' + file.bytes).status(416).end();
      return;
    }
    if (range) response.set('Content-Range', `bytes ${range.start}-${range.end}/${file.bytes}`);
    response.set('Content-Length', String(range ? range.end - range.start + 1 : file.bytes)).status(range ? 206 : 200);
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    try {
      await pipeline(await file.open(range), response);
    } catch (error) {
      if (!response.destroyed) throw error;
    }
  }

  router.use(protectRequests(options.origin));
  router.get(lessonPath, async (request, response) => { response.json(await resources.list(await scope(request), target(request))); });
  router.post([lessonPath, lessonPath + '/:resourceId'], upload);
  router.get(['/:schoolId/:resourceId', '/:schoolId/:resourceId/renditions/:renditionId'], serve);
  router.use(accountErrorHandler);
  return router;
}
