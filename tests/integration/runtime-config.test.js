import { expect, test } from 'vitest';
import { validateRuntime } from '../../backend/src/modules/operations/config.js';
import { createSmtpSender } from '../../backend/src/modules/auth/email.js';

const production = {
  NODE_ENV: 'production', DATABASE_URL: 'postgres://host/database', RESOURCE_S3_BUCKET: 'private-bucket', AWS_REGION: 'us-east-1',
  PLATFORM_SCHOOL_ID: 'b42d6c4b-6aae-47b6-ad1a-d72ae5819f1d',
  WEB_ORIGIN: 'https://school.example', SMTP_HOST: 'mail.example', SMTP_PORT: '587', SMTP_USER: 'sender', SMTP_PASSWORD: 'secret',
  SMTP_FROM: 'School <sender@example.com>', LIVEKIT_URL: 'wss://school.livekit.cloud', LIVEKIT_API_KEY: 'key', LIVEKIT_API_SECRET: 'secret',
};

test('production API requires HTTPS, private storage, email, and meeting configuration', () => {
  expect(() => validateRuntime({ ...production, WEB_ORIGIN: 'https://user@school.example' })).toThrow(/WEB_ORIGIN/);
  expect(() => validateRuntime(production)).not.toThrow();
  expect(() => validateRuntime({ ...production, WEB_ORIGIN: 'http://school.example' })).toThrow(/WEB_ORIGIN/);
  expect(() => validateRuntime({ ...production, SMTP_PASSWORD: '' })).toThrow(/SMTP_PASSWORD/);
  expect(() => validateRuntime({ ...production, RESOURCE_S3_BUCKET: '' })).toThrow(/RESOURCE_S3_BUCKET/);
  expect(() => validateRuntime({ ...production, RESOURCE_S3_ENDPOINT: 'http://storage.internal' })).toThrow(/RESOURCE_S3_ENDPOINT/);
  expect(() => validateRuntime({ ...production, MEETING_CAPACITY: '0' })).toThrow(/MEETING_CAPACITY/);
  expect(() => validateRuntime({ ...production, PLATFORM_SCHOOL_ID: '' })).toThrow(/PLATFORM_SCHOOL_ID/);
  expect(() => validateRuntime({ ...production, PLATFORM_SCHOOL_ID: 'wrong' })).toThrow(/PLATFORM_SCHOOL_ID/);
});

test('worker requires database and shared storage but not SMTP credentials', () => {
  expect(() => validateRuntime({ NODE_ENV: 'production', DATABASE_URL: production.DATABASE_URL, RESOURCE_S3_BUCKET: 'private-bucket', AWS_REGION: 'us-east-1' }, 'worker')).not.toThrow();
  expect(() => validateRuntime({ NODE_ENV: 'development' }, 'worker')).toThrow(/DATABASE_URL/);
});

test('SMTP sender builds a verification link and does not expose the token in logs', async () => {
  let message;
  const original = console.log;
  const events = [];
  console.log = value => events.push(value);
  try {
    const send = createSmtpSender(production, { sendMail: async input => { message = input; } });
    await send({ to: 'student@example.test', purpose: 'verify', token: 'private-token' });
    expect(message.to).toBe('student@example.test');
    expect(message.text).toContain('https://school.example/verify#token=private-token');
    expect(events.join(' ')).not.toContain('private-token');
  } finally { console.log = original; }
});
