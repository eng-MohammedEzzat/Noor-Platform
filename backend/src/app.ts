import express from 'express';
import type { Pool } from 'pg';
import type { createLocalStorage } from './storage/local.ts';

export interface AppDeps {
  pool: Pool;
  clock: () => Date;
  storage: ReturnType<typeof createLocalStorage>;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.deps = deps;
  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });
  return app;
}
