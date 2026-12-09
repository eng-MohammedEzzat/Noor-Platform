const profileFields = { id: true, email: true, display_name: true };
const accountFields = { ...profileFields, password_hash: true, email_verified_at: true };

export function emailMatch(email) {
  // PostgreSQL implements Prisma's insensitive equality with ILIKE.
  return { equals: email.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
}

export function findAccount(db, email) {
  return db.accounts.findFirst({
    where: { email: emailMatch(email) },
    select: accountFields,
  });
}

export function findAccountById(db, userId) {
  return db.accounts.findUnique({ where: { id: userId }, select: accountFields });
}

export function addEmailToken(db, token) {
  return db.account_email_tokens.create({
    data: {
      token_hash: token.hash, user_id: token.userId, purpose: token.purpose, expires_at: token.expires,
    },
  });
}

export async function consumeEmailToken(db, hash, purpose, now) {
  const where = { token_hash: hash, purpose, expires_at: { gt: now } };
  const token = await db.account_email_tokens.findUnique({ where, select: { user_id: true } });
  if (!token) return;
  const consumed = await db.account_email_tokens.deleteMany({ where });
  if (consumed.count === 1) return token.user_id;
}

export async function findSession(db, hash, now) {
  const account = await db.accounts.findFirst({
    where: { account_sessions: { some: { token_hash: hash, expires_at: { gt: now } } } },
    select: profileFields,
  });
  if (account) return { userId: account.id, email: account.email, displayName: account.display_name };
}
