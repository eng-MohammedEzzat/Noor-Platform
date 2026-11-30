import express from 'express';
import type { CookieOptions, ErrorRequestHandler, Request, RequestHandler } from 'express';
import type { Actor } from '@learning/contracts';
import { tokenPattern } from './credentials.ts';
import { AccountError, sessionDuration } from './service.ts';
import type { createAccountService } from './service.ts';

type AccountService = ReturnType<typeof createAccountService>;
const requestWindow = 15 * 60_000;
const cookieName = (secure: boolean) => secure ? '__Host-learning-session' : 'learning-session';

function sessionToken(request: Request, secure: boolean) {
  const prefix = cookieName(secure) + '=';
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  const token = cookie?.slice(prefix.length);
  return token && tokenPattern.test(token) ? token : undefined;
}

function getProfile(request: Request) {
  const secure = Boolean(request.app.locals.secureAccountCookies);
  const token = sessionToken(request, secure);
  return token && (request.app.locals.accountService as AccountService | undefined)?.profile(token);
}

export async function requireActor(request: Request): Promise<Actor> {
  const profile = await getProfile(request);
  if (!profile) throw new AccountError(401, 'sessionRequired');
  return { userId: profile.userId };
}

function getField(body: unknown, name: string, min: number, max: number, trim = true) {
  const value: unknown = body && typeof body === 'object' && Object.hasOwn(body, name)
    ? (body as Record<string, unknown>)[name] : undefined;
  if (typeof value !== 'string') throw new AccountError(400, 'invalidInput');
  const field = trim ? value.trim() : value;
  if (field.length < min || field.length > max) throw new AccountError(400, 'invalidInput');
  return field;
}

function emailField(body: unknown) {
  const email = getField(body, 'email', 3, 254).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AccountError(400, 'invalidInput');
  return email;
}

function tokenField(body: unknown) {
  const token = getField(body, 'token', 64, 64);
  if (!tokenPattern.test(token)) throw new AccountError(400, 'invalidToken');
  return token;
}

function sameOrigin(request: Request, allowedOrigin?: string) {
  const origin = request.get('Origin');
  if (!origin) return true;
  if (allowedOrigin) return origin === allowedOrigin;
  try {
    const parsed = new URL(origin);
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.host === request.get('Host');
  } catch {
    return false;
  }
}

function limitByIp(clock: () => Date): RequestHandler {
  const limits: Record<string, number> = {
    '/register': 10, '/login': 20, '/forgot-password': 8, '/resend-verification': 8,
    '/reset-password': 10, '/verify': 20,
  };
  const attempts = new Map<string, number>();
  let windowStart = clock().getTime();
  return (request, _response, next) => {
    const path = request.path.toLowerCase().replace(/\/$/, '');
    const limit = limits[path];
    if (request.method !== 'POST' || !limit) return next();
    const now = clock().getTime();
    if (now - windowStart >= requestWindow) {
      windowStart = now;
      attempts.clear();
    }
    const key = (request.ip ?? 'unknown') + ':' + path;
    const count = attempts.get(key) ?? 0;
    if (count >= limit || (count === 0 && attempts.size >= 10_000)) {
      return next(new AccountError(429, 'tooManyRequests'));
    }
    attempts.set(key, count + 1);
    next();
  };
}

const accountErrorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof AccountError) {
    response.status(error.status).json({ code: error.code, messageKey: error.code });
    return;
  }
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    response.status(error.type === 'entity.too.large' ? 413 : 400)
      .json({ code: 'invalidInput', messageKey: 'invalidInput' });
    return;
  }
  console.error('Account API request failed.');
  response.status(500).json({ code: 'unexpectedError', messageKey: 'unexpectedError' });
};

export function accountRoutes(
  service: AccountService, clock: () => Date, options: { secure: boolean; origin?: string },
) {
  const router = express.Router();
  const cookieOptions: CookieOptions = { path: '/', httpOnly: true, sameSite: 'lax', secure: options.secure };

  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (request.method === 'POST' && (
      request.get('X-Learning-Request') !== '1'
      || request.get('Sec-Fetch-Site') === 'cross-site'
      || !sameOrigin(request, options.origin)
    )) return next(new AccountError(403, 'requestRejected'));
    next();
  });
  router.use(limitByIp(clock), express.json({ limit: '8kb' }));

  router.get('/me', async (request, response) => {
    const profile = await getProfile(request);
    if (!profile) throw new AccountError(401, 'sessionRequired');
    response.json(profile);
  });
  router.post('/register', async (request, response) => {
    const profile = await service.register({
      email: emailField(request.body),
      displayName: getField(request.body, 'displayName', 1, 100),
      password: getField(request.body, 'password', 12, 128, false),
    });
    response.status(201).json(profile);
  });
  router.post('/login', async (request, response) => {
    const { token, profile } = await service.login({
      email: emailField(request.body), password: getField(request.body, 'password', 1, 128, false),
    });
    response.cookie(cookieName(options.secure), token, { ...cookieOptions, maxAge: sessionDuration });
    response.json(profile);
  });
  router.post('/logout', async (request, response) => {
    const token = sessionToken(request, options.secure);
    if (token) await service.logout(token);
    response.clearCookie(cookieName(options.secure), cookieOptions).status(204).end();
  });
  router.post('/verify', async (request, response) => {
    await service.verify(tokenField(request.body));
    response.status(204).end();
  });
  router.post('/forgot-password', (request, response) => {
    service.requestEmailLink(emailField(request.body), 'reset');
    response.status(202).json({ accepted: true });
  });
  router.post('/resend-verification', (request, response) => {
    service.requestEmailLink(emailField(request.body), 'verify');
    response.status(202).json({ accepted: true });
  });
  router.post('/reset-password', async (request, response) => {
    await service.resetPassword(tokenField(request.body), getField(request.body, 'password', 12, 128, false));
    response.status(204).end();
  });
  router.use(accountErrorHandler);
  return router;
}
