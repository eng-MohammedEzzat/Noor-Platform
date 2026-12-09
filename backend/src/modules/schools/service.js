import { withTransaction } from '../../db/transaction.js';
import { issueTeacherInvitation } from '../auth/invitations.js';
import { AccountError } from '../auth/service.js';
import { isOperator, lookupSchool, requireAdmin } from './authorization.js';
import { addMembership, audit, findVerifiedAccountId, schoolRepository } from './repository.js';

export function createSchoolService(db, clock, sendEmail) {
  const repository = schoolRepository(db);
  const requireSchool = (actor, schoolId) => lookupSchool(db, actor, schoolId);

  function adminWrite(scope, work) {
    return withTransaction(async (client) => {
      requireAdmin(await lookupSchool(client, scope, scope.schoolId));
      return work(client);
    }, db);
  }

  async function classDetail(scope, classId) {
    const [item] = await repository.classes(scope, classId);
    if (!item) throw new AccountError(404, 'schoolRecordMissing');
    return item;
  }

  function decideRequest(scope, requestId, decision, classIds) {
    return adminWrite(scope, async (client) => {
      const [request] = await client.school_access_requests.updateManyAndReturn({
        where: { school_id: scope.schoolId, id: requestId, status: 'pending' },
        data: { status: decision },
        select: { user_id: true },
      });
      if (!request) throw new AccountError(404, 'schoolRecordMissing');
      const userId = request.user_id;
      if (decision === 'approved') {
        const classCount = await client.classes.count({ where: { school_id: scope.schoolId, id: { in: classIds } } });
        if (classCount !== classIds.length) throw new AccountError(404, 'schoolRecordMissing');
        await addMembership(client, scope.schoolId, userId, 'student');
        await client.class_students.createMany({
          data: classIds.map((classId) => ({ school_id: scope.schoolId, class_id: classId, user_id: userId })),
        });
      }
      await audit(client, scope, 'request.' + decision, userId);
    });
  }

  return {
    directory: repository.directory,
    access: repository.access,
    requireSchool,
    classDetail,
    classes: repository.classes,
    requests: (scope) => repository.requests(requireAdmin(scope)),
    members: (scope) => repository.members(requireAdmin(scope)),
    async roster(scope, classId) {
      if (scope.role === 'student') throw new AccountError(403, 'schoolAccessDenied');
      await classDetail(scope, classId);
      return repository.roster(scope, classId);
    },
    provision(actor, input) {
      return withTransaction(async (client) => {
        if (process.env.PLATFORM_SCHOOL_ID) throw new AccountError(403, 'schoolAccessDenied');
        if (!await isOperator(client, actor)) throw new AccountError(403, 'schoolAccessDenied');
        const adminId = await findVerifiedAccountId(client, input.adminEmail);
        if (!adminId) throw new AccountError(404, 'verifiedAdminRequired');
        const school = await client.schools.create({
          data: { name: input.name, timezone: input.timezone },
          select: { id: true, name: true },
        });
        await addMembership(client, school.id, adminId, 'admin');
        await audit(client, { ...actor, schoolId: school.id }, 'school.provisioned', adminId);
        return school;
      }, db);
    },
    apply(actor, schoolId) {
      return withTransaction(async (client) => {
        if (process.env.PLATFORM_SCHOOL_ID && schoolId !== process.env.PLATFORM_SCHOOL_ID.toLowerCase()) {
          throw new AccountError(404, 'schoolRecordMissing');
        }
        const school = await client.schools.findUnique({ where: { id: schoolId }, select: { id: true } });
        if (!school) throw new AccountError(404, 'schoolRecordMissing');
        const membership = await client.school_memberships.findUnique({
          where: { school_id_user_id: { school_id: schoolId, user_id: actor.userId } },
          select: { user_id: true },
        });
        if (membership) throw new AccountError(409, 'requestExists');
        const { count } = await client.school_access_requests.createMany({
          data: { school_id: schoolId, user_id: actor.userId },
          skipDuplicates: true,
        });
        if (!count) throw new AccountError(409, 'requestExists');
        await audit(client, { ...actor, schoolId }, 'request.submitted', actor.userId);
      }, db);
    },
    approveRequest(scope, requestId, classIds) {
      if (!classIds.length) throw new AccountError(400, 'selectClass');
      return decideRequest(scope, requestId, 'approved', classIds);
    },
    rejectRequest: (scope, requestId) => decideRequest(scope, requestId, 'rejected', []),
    createClass(scope, name) {
      return adminWrite(scope, async (client) => {
        const item = await client.classes.create({
          data: { school_id: scope.schoolId, name },
          select: { id: true, name: true },
        });
        await audit(client, scope, 'class.created', item.id);
        return item;
      });
    },
    assignTeacher(scope, classId, userId) {
      return adminWrite(scope, async (client) => {
        const item = await client.classes.findUnique({
          where: { id: classId, school_id: scope.schoolId },
          select: { id: true },
        });
        if (!item) throw new AccountError(404, 'schoolRecordMissing');
        const teacher = await lookupSchool(client, { userId }, scope.schoolId);
        if (teacher.role !== 'teacher') throw new AccountError(404, 'schoolRecordMissing');
        const { count } = await client.class_teachers.createMany({
          data: { school_id: scope.schoolId, class_id: classId, user_id: userId },
          skipDuplicates: true,
        });
        if (count) await audit(client, scope, 'teacher.assigned', userId);
      });
    },
    suspendMembership(scope, userId) {
      return adminWrite(scope, async (client) => {
        const where = { school_id_user_id: { school_id: scope.schoolId, user_id: userId }, role: { not: 'admin' } };
        const membership = await client.school_memberships.findUnique({ where, select: { status: true } });
        if (!membership) throw new AccountError(404, 'schoolRecordMissing');
        if (membership.status === 'suspended') return;
        await client.school_memberships.update({ where, data: { status: 'suspended' }, select: { user_id: true } });
        await audit(client, scope, 'membership.suspended', userId);
      });
    },
    async inviteTeacher(scope, email) {
      const deliver = await adminWrite(scope, (client) => issueTeacherInvitation(client, scope, email, clock(), sendEmail));
      await deliver();
    },
  };
}
