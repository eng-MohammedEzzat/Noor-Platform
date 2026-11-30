import { createApp } from './app.ts';
import { createPool } from './db/pool.ts';
import { fileURLToPath } from 'node:url';
import { createLocalStorage } from './storage/local.ts';
import { createDevelopmentMailbox } from './modules/auth/email.ts';

const port = Number(process.env.API_PORT ?? 3001);
const host = process.env.API_HOST ?? '127.0.0.1';
const pool = createPool();
const storagePath = fileURLToPath(new URL('../../.local/resources/', import.meta.url));
const storage = createLocalStorage(storagePath);
const production = process.env.NODE_ENV === 'production';
const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
const accountOrigin = process.env.WEB_ORIGIN || (production ? undefined : 'http://127.0.0.1:5173');
const sendAccountEmail = production || !loopback || !accountOrigin ? undefined : createDevelopmentMailbox(
  fileURLToPath(new URL('../../.local/mail/', import.meta.url)),
  accountOrigin,
);
const server = createApp({ pool, storage, sendAccountEmail, accountOrigin, clock: () => new Date() }).listen(port, host, () => {
  console.log(`Learning API listening at http://${host}:${port}`);
});

server.once('error', (error: NodeJS.ErrnoException) => {
  console.error('Could not start the API:', error.code ?? error.name);
  process.exitCode = 1;
  void pool.end();
});

function stop() {
  server.close(() => {
    void pool.end().catch(() => {
      console.error('Could not close the database pool.');
      process.exitCode = 1;
    });
  });
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
