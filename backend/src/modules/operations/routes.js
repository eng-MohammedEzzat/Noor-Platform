import express from 'express';
import { checkReadiness } from './service.js';

export function operationsRoutes(deps) {
  const router = express.Router();
  router.get('/ready', async (_request, response) => {
    const ready = await checkReadiness(deps);
    response.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
  });
  return router;
}
