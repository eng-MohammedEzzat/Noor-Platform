import type { Pool, PoolClient } from 'pg';

export type EmailPurpose = 'verify' | 'reset';
type Account = {
  id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
  email_verified_at: Date | null;
};

export async function findAccount(pool: Pool, email: string) {
  const accounts = await pool.query<Account>(
    'SELECT id, email, display_name, password_hash, email_verified_at FROM accounts WHERE lower(email) = $1', [email],
  );
  return accounts.rows[0];
}

export async function lockAccount(client: PoolClient, userId: string) {
  const accounts = await client.query<Account>(
    'SELECT id, email, display_name, password_hash, email_verified_at FROM accounts WHERE id = $1 FOR UPDATE',
    [userId],
  );
  return accounts.rows[0];
}

export async function addEmailToken(
  client: PoolClient, token: { userId: string; hash: string; purpose: EmailPurpose; expires: Date },
) {
  await client.query(
    'INSERT INTO account_email_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1, $2, $3, $4)',
    [token.hash, token.userId, token.purpose, token.expires],
  );
}

export async function consumeEmailToken(
  client: PoolClient, hash: string, purpose: EmailPurpose, now: Date,
) {
  const tokens = await client.query<{ user_id: string }>(
    'SELECT user_id FROM account_email_tokens WHERE token_hash = $1 AND purpose = $2 AND expires_at > $3',
    [hash, purpose, now],
  );
  const userId = tokens.rows[0]?.user_id;
  if (!userId || !(await lockAccount(client, userId))) return;
  const consumed = await client.query(
    'DELETE FROM account_email_tokens WHERE token_hash = $1 AND purpose = $2 AND expires_at > $3',
    [hash, purpose, now],
  );
  if (consumed.rowCount === 1) return userId;
}

export async function findSession(pool: Pool, hash: string, now: Date) {
  const sessions = await pool.query<Pick<Account, 'id' | 'email' | 'display_name'>>(
    `SELECT accounts.id, accounts.email, accounts.display_name
     FROM account_sessions JOIN accounts ON accounts.id = account_sessions.user_id
     WHERE token_hash = $1 AND expires_at > $2`, [hash, now],
  );
  const account = sessions.rows[0];
  return account && { userId: account.id, email: account.email, displayName: account.display_name };
}
