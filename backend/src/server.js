import { createApp } from './app.js';
import { createPrisma } from './db/prisma.js';
import { fileURLToPath } from 'node:url';
import { resourceLimits, resourceStorage } from './modules/resources/config.js';
import { createDevelopmentMailbox, createSmtpSender } from './modules/auth/email.js';
import { createMeetingProvider } from './modules/meetings/provider.js';
import { validateRuntime } from './modules/operations/config.js';
import { cleanupFailedOutputs } from './modules/operations/service.js';

validateRuntime(process.env, 'api');
const port = Number(process.env.API_PORT ?? 3001);
const host = process.env.API_HOST ?? '127.0.0.1';
const prisma = createPrisma();
const storage = resourceStorage();
const production = process.env.NODE_ENV === 'production';
const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
const accountOrigin = process.env.WEB_ORIGIN || (production ? undefined : 'http://127.0.0.1:5173');
const sendAccountEmail = production ? createSmtpSender() : !loopback || !accountOrigin ? undefined : createDevelopmentMailbox(
  fileURLToPath(new URL('../../.local/mail/', import.meta.url)),
  accountOrigin,
);
const meetingProvider = createMeetingProvider();
const app = createApp({ prisma, storage, resourceLimits: resourceLimits(), meetingProvider, meetingCapacity: Number(process.env.MEETING_CAPACITY ?? 30), sendAccountEmail, accountOrigin, clock: () => new Date() });
let cleaning = false;
let cleanupWork = Promise.resolve();
const cleanupSweep = setInterval(() => {
  if (cleaning) return;
  cleaning = true;
  cleanupWork = cleanupFailedOutputs({ prisma, storage })
    .then(result => {
      if (result.scanned || result.failed) console.log(JSON.stringify({ event: 'resource_cleanup', ...result }));
    })
    .catch(() => console.error('Resource cleanup failed; will retry.'))
    .finally(() => { cleaning = false; });
}, 60 * 60_000);
cleanupSweep.unref();
let reconciling = false;
let reconciliationWork = Promise.resolve();
const meetingSweep = meetingProvider && setInterval(() => {
  if (reconciling) return;
  reconciling = true;
  reconciliationWork = app.locals.meetingService.reconcile()
    .then(result => {
      if (result.failures) console.error('Meeting access reconciliation has pending revocations; they will be retried.');
    })
    .catch(() => console.error('Meeting access reconciliation failed; pending revocations will be retried.'))
    .finally(() => { reconciling = false; });
}, 2000);
meetingSweep?.unref();
const server = app.listen(port, host, () => {
  console.log(`Learning API listening at http://${host}:${port}`);
});

server.once('error', (error) => {
  console.error('Could not start the API:', error.code ?? error.name);
  process.exitCode = 1;
  void prisma.$disconnect();
});

async function stop() {
  clearInterval(cleanupSweep);
  clearInterval(meetingSweep);
  const serverClosed = new Promise(resolve => server.close(resolve));
  try {
    await app.locals.boardStreams.close();
    await serverClosed;
    await reconciliationWork;
    await cleanupWork;
    await prisma.$disconnect();
  } catch {
    console.error('Could not shut down the API cleanly.');
    process.exitCode = 1;
  }
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
