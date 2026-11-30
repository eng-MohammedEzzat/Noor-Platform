import express from 'express';
import type { Pool } from 'pg';
import type { createLocalStorage } from './storage/local.ts';
import type { SendAccountEmail } from './modules/auth/email.ts';
import { accountRoutes } from './modules/auth/routes.ts';
import { createAccountService } from './modules/auth/service.ts';

export interface AppDeps {
  pool: Pool;
  clock: () => Date;
  storage: ReturnType<typeof createLocalStorage>;
  sendAccountEmail?: SendAccountEmail;
  secureAccountCookies?: boolean;
  accountOrigin?: string;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.deps = deps;
  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });
  const secure = process.env.NODE_ENV === 'production' || Boolean(deps.secureAccountCookies);
  const service = createAccountService(deps.pool, deps.clock, deps.sendAccountEmail);
  app.locals.accountService = service;
  app.locals.secureAccountCookies = secure;
  app.use('/api/auth', accountRoutes(service, deps.clock, { secure, origin: deps.accountOrigin }));
  return app;
}
