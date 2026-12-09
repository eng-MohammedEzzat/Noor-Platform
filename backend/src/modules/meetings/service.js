import { randomUUID } from 'node:crypto';
import { meetingTokenTtlSeconds, defaultMeetingCapacity } from '@learning/contracts/meetings';
import { withTransaction } from '../../db/transaction.js';
import { lookupSchool, requireCourse, studentCourseWhere } from '../schools/authorization.js';
import { AccountError } from '../auth/service.js';
import { admissionStatus, meetingDto, participantKey } from './repository.js';

export function createMeetingService(prisma, { provider, clock = () => new Date(), capacity = defaultMeetingCapacity } = {}) {
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 100) throw new Error('Meeting capacity must be between 2 and 100.');
  const tx = work => withTransaction(work, prisma);
  const available = () => { if (!provider) throw new AccountError(503, 'meetingProviderUnavailable'); return provider; };
  async function remote(work) {
    try { return await work(available()); }
    catch (error) { if (error instanceof AccountError) throw error; throw new AccountError(503, 'meetingProviderUnavailable'); }
  }
  async function access(db, scope, id, host = false) {
    const meeting = await db.meetings.findFirst({ where: { id, school_id: scope.schoolId } });
    if (!meeting) throw new AccountError(404, 'meetingMissing');
    const current = await requireCourse(db, scope, meeting.course_id, host ? 'teach' : 'read');
    // Teachers cannot host archived or unpublished classes either.
    if (host) await requireCourse(db, scope, meeting.course_id, 'read');
    return { meeting, current };
  }
  async function state(db, scope, id) {
    const { meeting, current } = await access(db, scope, id);
    const participant = await db.meeting_participants.findUnique({ where: participantKey(id, current.userId) });
    const dto = { ...meetingDto(meeting), canHost: current.role === 'teacher', admission: current.role === 'teacher' ? 'admitted' : admissionStatus(participant) };
    if (dto.canHost) {
      const rows = await db.meeting_participants.findMany({ where: { meeting_id: id } });
      const users = await db.accounts.findMany({ where: { id: { in: rows.map(row => row.user_id) } }, select: { id: true, display_name: true } });
      dto.participants = rows.filter(row => row.user_id !== current.userId).map(row => ({ userId: row.user_id, displayName: users.find(user => user.id === row.user_id)?.display_name ?? '', status: admissionStatus(row) }));
    }
    return dto;
  }
  const service = {
    async list(scope, courseId) {
      return tx(async db => {
        const current = await lookupSchool(db, scope, scope.schoolId);
        const visibility = current.role === 'teacher' ? { teacher_id: current.userId, version: { gt: 0 }, archived_at: null } : current.role === 'student' ? await studentCourseWhere(db, current) : { id: { in: [] } };
        const courses = await db.courses.findMany({ where: { school_id: scope.schoolId, ...visibility, ...(courseId && { id: courseId }) }, select: { id: true } });
        const rows = await db.meetings.findMany({ where: { school_id: scope.schoolId, course_id: { in: courses.map(c => c.id) } }, orderBy: { starts_at: 'asc' } });
        return rows.map(meetingDto);
      });
    },
    create(scope, courseId, title, startsAt) {
      const date = new Date(startsAt);
      if (typeof startsAt !== 'string' || !Number.isFinite(date.getTime())) throw new AccountError(400, 'invalidInput');
      return tx(async db => {
        await requireCourse(db, scope, courseId, 'teach'); await requireCourse(db, scope, courseId, 'read');
        const id = randomUUID();
        await db.meetings.create({ data: { id, school_id: scope.schoolId, course_id: courseId, title, starts_at: date, room: 'class-' + id, capacity } });
        return state(db, scope, id);
      });
    },
    get: (scope, id) => tx(db => state(db, scope, id)),
    async start(scope, id) {
      return tx(async db => {
        const { meeting } = await access(db, scope, id, true);
        if (meeting.status === 'ended') throw new AccountError(409, 'meetingNotStarted');
        await remote(p => p.createRoom(meeting.room, meeting.capacity));
        await db.meetings.update({ where: { id }, data: { status: 'started' } });
        return state(db, scope, id);
      });
    },
    requestAdmission(scope, id) {
      return tx(async db => {
        const { current } = await access(db, scope, id);
        if (current.role === 'teacher') return { status: 'admitted' };
        const row = await db.meeting_participants.upsert({ where: participantKey(id, current.userId), create: { meeting_id: id, school_id: scope.schoolId, user_id: current.userId, identity: randomUUID() }, update: {} });
        return { status: admissionStatus(row) };
      });
    },
    async joinMeeting(scope, id) {
      return tx(async db => {
        const { meeting, current } = await access(db, scope, id);
        if (meeting.status !== 'started') throw new AccountError(409, 'meetingNotStarted');
        const session = scope.sessionHash && await db.account_sessions.findFirst({ where: { token_hash: scope.sessionHash, user_id: current.userId, expires_at: { gt: clock() } } });
        if (!session) throw new AccountError(401, 'sessionRequired');
        let row = await db.meeting_participants.findUnique({ where: participantKey(id, current.userId) });
        if (current.role === 'teacher' && !row) row = await db.meeting_participants.create({ data: { meeting_id: id, school_id: scope.schoolId, user_id: current.userId, identity: randomUUID(), status: 'admitted' } });
        if (row?.status !== 'admitted') throw new AccountError(403, 'admissionRequired');
        // Bind each credential to the current web session for background logout/expiry checks.
        await db.meeting_participants.update({ where: participantKey(id, current.userId), data: { session_hash: scope.sessionHash, issued_at: clock() } });
        const token = await remote(p => p.issueToken({ room: meeting.room, identity: row.identity, role: current.role === 'teacher' ? 'host' : 'student', ttlSeconds: meetingTokenTtlSeconds }));
        return { url: available().url, token };
      });
    },
    async moderate(scope, id, userId, action) {
      return tx(async db => {
        const { meeting, current } = await access(db, scope, id, true);
        if (userId === current.userId) throw new AccountError(400, 'invalidInput');
        const row = await db.meeting_participants.findUnique({ where: participantKey(id, userId) });
        if (!row) throw new AccountError(404, 'meetingMissing');
        if (action === 'admit') {
          await requireCourse(db, { ...scope, userId }, meeting.course_id, 'read');
          if (row.status !== 'waiting' && row.status !== 'admitted') throw new AccountError(403, 'admissionRequired');
          if (row.status !== 'admitted' && await db.meeting_participants.count({ where: { meeting_id: id, status: 'admitted', user_id: { not: current.userId } } }) >= meeting.capacity - 1) throw new AccountError(409, 'meetingCapacity');
          await db.meeting_participants.update({ where: participantKey(id, userId), data: { status: 'admitted' } });
        } else if (action === 'mute') {
          if (row.status !== 'admitted') throw new AccountError(403, 'admissionRequired');
          await remote(p => p.muteParticipant(meeting.room, row.identity));
        } else if (action === 'deny' || action === 'remove') {
          // Commit the denial first; an outage must not reopen credential issuance.
          await db.meeting_participants.update({ where: participantKey(id, userId), data: { status: action === 'deny' ? 'denied' : 'removed', revoked_at: clock() } });
        } else throw new AccountError(400, 'invalidInput');
        return { status: action === 'deny' || action === 'remove' ? 'denied' : admissionStatus({ ...row, ...(action === 'admit' && { status: 'admitted' }) }), room: meeting.room, identity: row.identity, issued: Boolean(row.issued_at) };
      }).then(async result => {
        if ((action === 'deny' || action === 'remove') && result.issued) {
          await remote(p => p.removeParticipant(result.room, result.identity));
          await prisma.meeting_participants.updateMany({ where: { meeting_id: id, user_id: userId, provider_revoked_at: null }, data: { provider_revoked_at: clock() } });
        }
        return { status: result.status };
      });
    },
    async reconcile() {
      const rows = await prisma.meeting_participants.findMany({ where: { issued_at: { not: null } }, select: { meeting_id: true, user_id: true } });
      let failures = 0;
      for (const key of rows) {
        try {
          // Re-read and authorize inside the same serializable transaction that claims
          // removal, so a concurrent join with a new valid session cannot be removed
          // based on a stale session snapshot.
          const pending = await tx(async db => {
            const row = await db.meeting_participants.findUnique({ where: participantKey(key.meeting_id, key.user_id) });
            const meeting = await db.meetings.findUnique({ where: { id: row.meeting_id } });
            let valid = row.status === 'admitted' && meeting?.status === 'started';
            if (valid) {
              try {
                await requireCourse(db, { schoolId: row.school_id, userId: row.user_id }, meeting.course_id, 'read');
                const session = row.session_hash && await db.account_sessions.findFirst({ where: { token_hash: row.session_hash, user_id: row.user_id, expires_at: { gt: clock() } } });
                valid = Boolean(session);
              } catch (error) { if (!(error instanceof AccountError)) throw error; valid = false; }
            }
            if (valid) return null;
            await db.meeting_participants.update({ where: participantKey(row.meeting_id, row.user_id), data: { status: 'removed', revoked_at: row.revoked_at ?? clock() } });
            // Until a removal is acknowledged, retry indefinitely; a connected user
            // can otherwise keep refreshed tokens throughout a provider outage.
            if (!row.provider_revoked_at || clock().getTime() - row.provider_revoked_at.getTime() <= 11 * 60_000) return { room: meeting.room, identity: row.identity };
            return null;
          });
          if (pending) {
            await remote(p => p.removeParticipant(pending.room, pending.identity));
            await prisma.meeting_participants.updateMany({ where: { ...key, provider_revoked_at: null }, data: { provider_revoked_at: clock() } });
          }
        } catch { failures++; }
      }
      return { failures };
    },
  };
  return service;
}
