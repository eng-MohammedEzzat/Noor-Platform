import { withTransaction } from '../../db/transaction.js';
import { hashPassword, matchesPassword, newToken, tokenHash } from './credentials.js';
import { addEmailToken, consumeEmailToken, findAccount, findAccountById, findSession } from './repository.js';

const minute = 60_000;
export const sessionDuration = 7 * 24 * 60 * minute;
const tokenDuration = { verify: 24 * 60 * minute, reset: 30 * minute };

export class AccountError extends Error {
  constructor(publicStatus, publicCode) {
    super(publicCode);
    this.status = publicStatus;
    this.code = publicCode;
  }
  status;
  code;
}

export function createAccountService(db, clock, sendEmail) {
  function emailSender() {
    if (!sendEmail) throw new AccountError(503, 'authUnavailable');
    return sendEmail;
  }

  async function deliver(sender, message) {
    try {
      await sender(message);
    } catch {
      console.error('Account email delivery failed.');
    }
  }

  async function register(input) {
    const sender = emailSender();
    const password = await hashPassword(input.password);
    const token = newToken();
    const userId = await withTransaction(async (tx) => {
      const [account] = await tx.accounts.createManyAndReturn({
        data: [{ email: input.email, display_name: input.displayName, password_hash: password }],
        select: { id: true },
        skipDuplicates: true,
      });
      const id = account?.id;
      if (!id) throw new AccountError(409, 'accountExists');
      await addEmailToken(tx, {
        userId: id, hash: tokenHash(token), purpose: 'verify',
        expires: new Date(clock().getTime() + tokenDuration.verify),
      });
      return id;
    }, db);
    await deliver(sender, { to: input.email, purpose: 'verify', token });
    return { userId };
  }

  async function login(input) {
    const account = await findAccount(db, input.email);
    const matches = await matchesPassword(input.password, account?.password_hash);
    if (!account || !matches) throw new AccountError(401, 'invalidCredentials');
    if (!account.email_verified_at) throw new AccountError(403, 'verifyFirst');
    const token = newToken();
    await withTransaction(async (tx) => {
      // The password check and session write must serialize with password resets.
      const current = await findAccountById(tx, account.id);
      if (!current || current.password_hash !== account.password_hash) {
        throw new AccountError(401, 'invalidCredentials');
      }
      await tx.account_sessions.deleteMany({ where: { user_id: account.id, expires_at: { lte: clock() } } });
      await tx.account_sessions.create({
        data: {
          token_hash: tokenHash(token), user_id: account.id,
          expires_at: new Date(clock().getTime() + sessionDuration),
        },
      });
    }, db);
    return { token, profile: { userId: account.id, email: account.email, displayName: account.display_name } };
  }

  async function sendToken(email, purpose, sender) {
    const account = await findAccount(db, email);
    if (!account?.password_hash) return;
    const token = newToken();
    const queued = await withTransaction(async (tx) => {
      const current = await findAccountById(tx, account.id);
      if (
        !current?.password_hash || current.password_hash !== account.password_hash
        || Boolean(current.email_verified_at) !== (purpose === 'reset')
      ) return false;
      const now = clock();
      await tx.account_email_tokens.deleteMany({
        where: { user_id: account.id, purpose, expires_at: { lte: now } },
      });
      await addEmailToken(tx, {
        userId: account.id, hash: tokenHash(token), purpose,
        expires: new Date(now.getTime() + tokenDuration[purpose]),
      });
      return true;
    }, db);
    if (queued) await deliver(sender, { to: account.email, purpose, token });
  }

  function requestEmailLink(email, purpose) {
    const sender = emailSender();
    setImmediate(() => {
      void sendToken(email, purpose, sender).catch(() => {
        console.error('Account email link request failed.');
      });
    });
  }

  async function verify(token) {
    await withTransaction(async (tx) => {
      const now = clock();
      const userId = await consumeEmailToken(tx, tokenHash(token), 'verify', now);
      if (!userId) throw new AccountError(400, 'invalidToken');
      await tx.accounts.update({ where: { id: userId }, data: { email_verified_at: now } });
      await tx.account_email_tokens.deleteMany({ where: { user_id: userId, purpose: 'verify' } });
    }, db);
  }

  async function resetPassword(token, password) {
    const updated = await hashPassword(password);
    await withTransaction(async (tx) => {
      const userId = await consumeEmailToken(tx, tokenHash(token), 'reset', clock());
      if (!userId) throw new AccountError(400, 'invalidToken');
      await tx.accounts.update({ where: { id: userId }, data: { password_hash: updated } });
      await tx.account_sessions.deleteMany({ where: { user_id: userId } });
      await tx.account_email_tokens.deleteMany({ where: { user_id: userId, purpose: 'reset' } });
    }, db);
  }

  return {
    register, login, verify, requestEmailLink, resetPassword,
    profile: (token) => findSession(db, tokenHash(token), clock()),
    async logout(token) {
      await db.account_sessions.deleteMany({ where: { token_hash: tokenHash(token) } });
    },
  };
}
