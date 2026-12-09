import { withTransaction } from '../../db/transaction.js';
import { addMembership, audit } from '../schools/repository.js';
import { newToken, tokenHash } from './credentials.js';
import { emailMatch } from './repository.js';
import { AccountError } from './service.js';

export async function issueTeacherInvitation(
  client, scope, email, now, sendEmail,
) {
  if (!sendEmail) throw new AccountError(503, 'authUnavailable');
  const existing = await client.school_memberships.findFirst({
    where: { school_id: scope.schoolId, accounts: { email: emailMatch(email) } },
    select: { user_id: true },
  });
  if (existing) throw new AccountError(409, 'membershipExists');
  const token = newToken();
  await client.teacher_invitations.create({
    data: {
      token_hash: tokenHash(token), school_id: scope.schoolId, email,
      expires_at: new Date(now.getTime() + 7 * 24 * 60 * 60_000),
    },
  });
  await audit(client, scope, 'teacher.invited');
  return async () => {
    try {
      await sendEmail({ to: email, purpose: 'teacher-invite', token });
    } catch {
      throw new AccountError(503, 'invitationDeliveryFailed');
    }
  };
}

export function acceptTeacherInvitation(db, actor, token, now) {
  return withTransaction(async (tx) => {
    const where = { token_hash: tokenHash(token), consumed_at: null, expires_at: { gt: now } };
    const invitation = await tx.teacher_invitations.findUnique({
      where,
      select: { email: true, schools: { select: { id: true, name: true } } },
    });
    if (!invitation || invitation.email !== invitation.email.toLowerCase()) {
      throw new AccountError(400, 'invalidToken');
    }
    const recipient = await tx.accounts.findUnique({
      where: { id: actor.userId, email: emailMatch(invitation.email), email_verified_at: { not: null } },
      select: { id: true },
    });
    if (!recipient) throw new AccountError(400, 'invalidToken');
    const consumed = await tx.teacher_invitations.updateMany({ where, data: { consumed_at: now } });
    if (consumed.count !== 1) throw new AccountError(400, 'invalidToken');
    const school = invitation.schools;
    if (process.env.PLATFORM_SCHOOL_ID && school.id !== process.env.PLATFORM_SCHOOL_ID.toLowerCase()) {
      throw new AccountError(400, 'invalidToken');
    }
    await addMembership(tx, school.id, actor.userId, 'teacher');
    await audit(tx, { ...actor, schoolId: school.id }, 'teacher.joined', actor.userId);
    return school;
  }, db);
}
