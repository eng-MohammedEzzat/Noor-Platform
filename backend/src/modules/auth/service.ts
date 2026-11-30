import type { Pool } from 'pg';
import type { LoginInput, RegisterInput } from '@learning/contracts/auth';
import { withTransaction } from '../../db/transaction.ts';
import { hashPassword, matchesPassword, newToken, tokenHash } from './credentials.ts';
import type { SendAccountEmail } from './email.ts';
import { addEmailToken, consumeEmailToken, findAccount, findSession, lockAccount } from './repository.ts';
import type { EmailPurpose } from './repository.ts';

const minute = 60_000;
export const sessionDuration = 7 * 24 * 60 * minute;
const tokenDuration = { verify: 24 * 60 * minute, reset: 30 * minute };

export class AccountError extends Error {
  constructor(publicStatus: number, publicCode: string) {
    super(publicCode);
    this.status = publicStatus;
    this.code = publicCode;
  }
  readonly status: number;
  readonly code: string;
}

export function createAccountService(pool: Pool, clock: () => Date, sendEmail?: SendAccountEmail) {
  function emailSender() {
    if (!sendEmail) throw new AccountError(503, 'authUnavailable');
    return sendEmail;
  }

  async function deliver(sender: SendAccountEmail, message: Parameters<SendAccountEmail>[0]) {
    try {
      await sender(message);
    } catch {
      console.error('Account email delivery failed.');
    }
  }

  async function register(input: RegisterInput) {
    const sender = emailSender();
    const password = await hashPassword(input.password);
    const token = newToken();
    const userId = await withTransaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO accounts (email, display_name, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (lower(email)) DO NOTHING RETURNING id`, [input.email, input.displayName, password],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new AccountError(409, 'accountExists');
      await addEmailToken(client, {
        userId: id, hash: tokenHash(token), purpose: 'verify',
        expires: new Date(clock().getTime() + tokenDuration.verify),
      });
      return id;
    }, pool);
    await deliver(sender, { to: input.email, purpose: 'verify', token });
    return { userId };
  }

  async function login(input: LoginInput) {
    const account = await findAccount(pool, input.email);
    const matches = await matchesPassword(input.password, account?.password_hash);
    if (!account || !matches) throw new AccountError(401, 'invalidCredentials');
    if (!account.email_verified_at) throw new AccountError(403, 'verifyFirst');
    const token = newToken();
    await withTransaction(async (client) => {
      const current = await lockAccount(client, account.id);
      if (!current || current.password_hash !== account.password_hash) {
        throw new AccountError(401, 'invalidCredentials');
      }
      await client.query('DELETE FROM account_sessions WHERE user_id = $1 AND expires_at <= $2', [account.id, clock()]);
      await client.query(
        'INSERT INTO account_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
        [tokenHash(token), account.id, new Date(clock().getTime() + sessionDuration)],
      );
    }, pool);
    return { token, profile: { userId: account.id, email: account.email, displayName: account.display_name } };
  }

  async function sendToken(email: string, purpose: EmailPurpose, sender: SendAccountEmail) {
    const account = await findAccount(pool, email);
    if (!account?.password_hash) return;
    const token = newToken();
    const queued = await withTransaction(async (client) => {
      const current = await lockAccount(client, account.id);
      if (
        !current?.password_hash || current.password_hash !== account.password_hash
        || Boolean(current.email_verified_at) !== (purpose === 'reset')
      ) return false;
      const now = clock();
      await client.query(
        'DELETE FROM account_email_tokens WHERE user_id = $1 AND purpose = $2 AND expires_at <= $3',
        [account.id, purpose, now],
      );
      await addEmailToken(client, {
        userId: account.id, hash: tokenHash(token), purpose,
        expires: new Date(now.getTime() + tokenDuration[purpose]),
      });
      return true;
    }, pool);
    if (queued) await deliver(sender, { to: account.email, purpose, token });
  }

  function requestEmailLink(email: string, purpose: EmailPurpose) {
    const sender = emailSender();
    setImmediate(() => {
      void sendToken(email, purpose, sender).catch(() => {
        console.error('Account email link request failed.');
      });
    });
  }

  async function verify(token: string) {
    await withTransaction(async (client) => {
      const now = clock();
      const userId = await consumeEmailToken(client, tokenHash(token), 'verify', now);
      if (!userId) throw new AccountError(400, 'invalidToken');
      await client.query('UPDATE accounts SET email_verified_at = $2 WHERE id = $1', [userId, now]);
      await client.query("DELETE FROM account_email_tokens WHERE user_id = $1 AND purpose = 'verify'", [userId]);
    }, pool);
  }

  async function resetPassword(token: string, password: string) {
    const updated = await hashPassword(password);
    await withTransaction(async (client) => {
      const userId = await consumeEmailToken(client, tokenHash(token), 'reset', clock());
      if (!userId) throw new AccountError(400, 'invalidToken');
      await client.query('UPDATE accounts SET password_hash = $2 WHERE id = $1', [userId, updated]);
      await client.query('DELETE FROM account_sessions WHERE user_id = $1', [userId]);
      await client.query("DELETE FROM account_email_tokens WHERE user_id = $1 AND purpose = 'reset'", [userId]);
    }, pool);
  }

  return {
    register, login, verify, requestEmailLink, resetPassword,
    profile: (token: string) => findSession(pool, tokenHash(token), clock()),
    async logout(token: string) {
      await pool.query('DELETE FROM account_sessions WHERE token_hash = $1', [tokenHash(token)]);
    },
  };
}
