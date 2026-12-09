import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';

const paths = { verify: '/verify', reset: '/reset-password', 'teacher-invite': '/accept-invitation' };

export function createSmtpSender(env = process.env, suppliedTransport) {
  const port = Number(env.SMTP_PORT);
  const transport = suppliedTransport ?? nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
  });
  return async ({ to, purpose, token }) => {
    if (!Object.hasOwn(paths, purpose)) throw new Error('Unknown account email purpose.');
    const link = new URL(paths[purpose], env.WEB_ORIGIN);
    link.hash = new URLSearchParams({ token }).toString();
    const labels = {
      verify: 'Verify your learning account',
      reset: 'Reset your learning account password',
      'teacher-invite': 'Join your school as a teacher',
    };
    try {
      await transport.sendMail({
        from: env.SMTP_FROM,
        to,
        subject: labels[purpose],
        text: `${labels[purpose]}\n\n${link.href}\n\nIf you did not request this, you can ignore this message.`,
      });
      console.log(JSON.stringify({ event: 'account_email_sent', purpose }));
    } catch {
      console.error(JSON.stringify({ event: 'account_email_failed', purpose }));
      throw new Error('Account email delivery failed.');
    }
  };
}

export function createDevelopmentMailbox(directory, webOrigin) {
  return async ({ to, purpose, token }) => {
    const link = new URL(paths[purpose], webOrigin);
    link.hash = new URLSearchParams({ token }).toString();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(
      join(directory, Date.now() + '-' + randomUUID() + '.json'),
      JSON.stringify({ to, purpose, link: link.href }, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 },
    );
  };
}
