import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { EmailPurpose } from './repository.ts';

export type AccountEmail = { to: string; purpose: EmailPurpose; token: string };
export type SendAccountEmail = (message: AccountEmail) => Promise<void>;

export function createDevelopmentMailbox(directory: string, webOrigin: string): SendAccountEmail {
  return async ({ to, purpose, token }) => {
    const link = new URL(purpose === 'verify' ? '/verify' : '/reset-password', webOrigin);
    link.hash = new URLSearchParams({ token }).toString();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(
      join(directory, Date.now() + '-' + randomUUID() + '.json'),
      JSON.stringify({ to, purpose, link: link.href }, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 },
    );
  };
}
