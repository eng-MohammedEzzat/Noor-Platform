import { emailMatch } from '../auth/repository.js';
import { AccountError } from '../auth/service.js';
import { isOperator } from './authorization.js';

export async function findVerifiedAccountId(db, email) {
  const account = await db.accounts.findFirst({
    where: { email: emailMatch(email), email_verified_at: { not: null } },
    select: { id: true },
  });
  return account?.id;
}

export function audit(client, scope, action, subjectId) {
  return client.school_audit_events.create({
    data: { school_id: scope.schoolId, actor_id: scope.userId, action, subject_id: subjectId ?? null },
    select: { id: true },
  });
}

export function schoolRepository(db) {
  const configuredSchool = () => process.env.PLATFORM_SCHOOL_ID?.toLowerCase();
  return {
    directory() {
      return db.schools.findMany({
        where: configuredSchool() ? { id: configuredSchool() } : undefined,
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
    },
    async access(actor) {
      const [memberships, requests, operator] = await Promise.all([
        db.school_memberships.findMany({
          where: { user_id: actor.userId, ...(configuredSchool() && { school_id: configuredSchool() }) },
          select: { schools: { select: { id: true, name: true } }, role: true, status: true },
          orderBy: [{ schools: { name: 'asc' } }, { school_id: 'asc' }],
        }),
        db.school_access_requests.findMany({
          where: { user_id: actor.userId, ...(configuredSchool() && { school_id: configuredSchool() }) },
          select: { school_id: true, status: true },
        }),
        configuredSchool() ? false : isOperator(db, actor),
      ]);
      return {
        memberships: memberships.map(({ schools, role, status }) => ({ ...schools, role, status })),
        requests: requests.map(({ school_id, status }) => ({ schoolId: school_id, status })),
        operator,
      };
    },
    async requests(scope) {
      const requests = await db.school_access_requests.findMany({
        where: { school_id: scope.schoolId },
        select: { id: true, accounts: { select: { display_name: true } }, status: true },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      });
      return requests.map(({ id, accounts, status }) => ({ id, displayName: accounts.display_name, status }));
    },
    async members(scope) {
      const members = await db.school_memberships.findMany({
        where: { school_id: scope.schoolId },
        select: { user_id: true, accounts: { select: { display_name: true } }, role: true, status: true },
        orderBy: [{ accounts: { display_name: 'asc' } }, { user_id: 'asc' }],
      });
      return members.map(({ user_id, accounts, role, status }) => ({
        userId: user_id, displayName: accounts.display_name, role, status,
      }));
    },
    classes(scope, classId) {
      const assignment = scope.role === 'teacher' ? 'class_teachers' : 'class_students';
      return db.classes.findMany({
        where: {
          school_id: scope.schoolId,
          ...(classId != null && { id: classId }),
          ...(scope.role !== 'admin' && { [assignment]: { some: { user_id: scope.userId } } }),
        },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
    },
    async roster(scope, classId) {
      const members = await db.school_memberships.findMany({
        where: {
          school_id: scope.schoolId,
          status: 'active',
          OR: [{ class_students: { some: { class_id: classId } } }, { class_teachers: { some: { class_id: classId } } }],
        },
        select: { user_id: true, accounts: { select: { display_name: true } }, role: true },
        orderBy: [{ role: 'asc' }, { accounts: { display_name: 'asc' } }, { user_id: 'asc' }],
      });
      return members.map(({ user_id, accounts, role }) => ({ userId: user_id, displayName: accounts.display_name, role }));
    },
  };
}

export async function addMembership(client, schoolId, userId, role) {
  const { count } = await client.school_memberships.createMany({
    data: { school_id: schoolId, user_id: userId, role },
    skipDuplicates: true,
  });
  if (!count) throw new AccountError(409, 'membershipExists');
}
