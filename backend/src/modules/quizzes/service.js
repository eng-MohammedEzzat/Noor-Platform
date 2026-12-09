import { withTransaction } from '../../db/transaction.js';
import { AccountError } from '../auth/service.js';
import { lookupSchool, requireCourse } from '../schools/authorization.js';
import { attemptDto, finalizeExpired, quizDto, quizScope } from './repository.js';
import { checkedAnswer } from './scoring.js';

const missing = () => new AccountError(404, 'quizMissing');
const available = (quiz, now) => (!quiz.opens_at || quiz.opens_at <= now) && (!quiz.closes_at || now < quiz.closes_at);
const studentDetails = { membership: { select: { accounts: { select: { display_name: true } } } } };

export function createQuizService(prisma, clock) {
  function inCourse(scope, target, permission, work) {
    return withTransaction(async (db) => {
      const member = await lookupSchool(db, scope, scope.schoolId);
      if (member.role === 'admin' || (permission && member.role !== permission)) {
        throw new AccountError(403, 'schoolAccessDenied');
      }
      const access = await requireCourse(db, member, target.courseId, member.role === 'teacher' ? 'teach' : 'read');
      const where = quizScope(access);
      const course = await db.courses.findUniqueOrThrow({
        where: { id: access.courseId }, select: { archived_at: true, schools: { select: { timezone: true } } },
      });
      if (permission && course.archived_at) throw new AccountError(409, 'courseArchived');
      const quiz = target.quizId && await db.quizzes.findUnique({ where: { ...where, id: target.quizId } });
      if (target.quizId && !quiz) throw missing();
      return work(db, { access, where, quiz, timezone: course.schools.timezone });
    }, prisma);
  }

  async function detail(db, { access, quiz, timezone }) {
    const teacher = access.role === 'teacher';
    const userId = teacher ? undefined : access.userId;
    const now = clock();
    await finalizeExpired(db, quiz.id, now, userId);
    const rows = await db.quiz_attempts.findMany({
      where: { quiz_id: quiz.id, user_id: userId },
      include: teacher ? studentDetails : undefined,
      orderBy: [{ started_at: 'desc' }, { number: 'desc' }],
    });
    const attempts = rows.map((row) => attemptDto(quiz, row, now, false));
    return {
      role: access.role, timezone, quiz: quizDto(quiz, teacher), attempts, serverNow: now,
      editable: teacher && rows.length === 0,
      canStart: !teacher && available(quiz, now) && rows.length < quiz.attempt_limit
        && rows.every(({ finished_at }) => finished_at),
    };
  }

  function startAttempt(scope, target, requestKey) {
    return inCourse(scope, target, 'student', async (db, { access, quiz }) => {
      const now = clock();
      const owner = { quiz_id: quiz.id, school_id: access.schoolId, user_id: access.userId };
      await finalizeExpired(db, quiz.id, now, access.userId);
      const rows = await db.quiz_attempts.findMany({ where: owner, orderBy: { number: 'desc' } });
      const existing = rows.find(({ request_key }) => request_key === requestKey) ?? rows.find(({ finished_at }) => !finished_at);
      if (existing) return attemptDto(quiz, existing, now);
      if (!available(quiz, now)) throw new AccountError(409, 'quizUnavailable');
      if (rows.length >= quiz.attempt_limit) throw new AccountError(409, 'quizAttemptLimit');
      const timeLimit = quiz.time_limit_minutes && new Date(now.getTime() + quiz.time_limit_minutes * 60_000);
      const deadline = quiz.closes_at && timeLimit ? new Date(Math.min(+quiz.closes_at, +timeLimit)) : quiz.closes_at ?? timeLimit;
      const [attempt] = await db.quiz_attempts.createManyAndReturn({
        data: { ...owner, request_key: requestKey, number: (rows[0]?.number ?? 0) + 1, started_at: now, deadline },
        skipDuplicates: true,
      });
      if (!attempt) throw Object.assign(new Error('Quiz attempt changed concurrently.'), { code: 'P2034' });
      return attemptDto(quiz, attempt, now);
    });
  }

  function inAttempt(scope, target, permission, work) {
    return inCourse(scope, target, permission, async (db, { access, quiz }) => {
      const now = clock();
      const teacher = access.role === 'teacher';
      const row = await db.quiz_attempts.findUnique({
        where: { id: target.attemptId, quiz_id: quiz.id, school_id: access.schoolId,
          user_id: teacher ? undefined : access.userId },
        include: teacher ? studentDetails : undefined,
      });
      if (!row) throw missing();
      if (!row.finished_at && row.deadline && now >= row.deadline) {
        row.finished_at = now;
        await db.quiz_attempts.update({ where: { id: row.id }, data: { finished_at: now } });
      }
      return work(db, quiz, row, now);
    });
  }

  async function saveAnswer(scope, target, input) {
    const result = await inAttempt(scope, target, 'student', async (db, quiz, row, now) => {
      if (row.finished_at) return null;
      const question = quiz.questions.find(({ id }) => id === input.questionId);
      if (!question) throw missing();
      const answers = { ...row.answers, [question.id]: checkedAnswer(question, input.answer) };
      await db.quiz_attempts.update({ where: { id: row.id }, data: { answers } });
      return attemptDto(quiz, { ...row, answers }, now);
    });
    if (!result) throw new AccountError(409, 'quizAttemptClosed');
    return result;
  }

  function finishAttempt(scope, target) {
    return inAttempt(scope, target, 'student', async (db, quiz, row, now) => {
      if (!row.finished_at) {
        row.finished_at = now;
        await db.quiz_attempts.update({ where: { id: row.id }, data: { finished_at: now } });
      }
      return attemptDto(quiz, row, now);
    });
  }

  function grade(scope, target, { questionId, points }) {
    return inAttempt(scope, target, 'teacher', async (db, quiz, row, now) => {
      if (!row.finished_at) throw new AccountError(409, 'quizInvalidGrade');
      const question = quiz.questions.find(({ id }) => id === questionId);
      if (question?.type !== 'written' || !row.answers[questionId]?.trim()
        || !Number.isInteger(points) || points < 0 || points > question.points) {
        throw new AccountError(400, 'quizInvalidGrade');
      }
      const marks = { ...row.marks, [questionId]: points };
      await db.quiz_attempts.update({ where: { id: row.id }, data: { marks } });
      return attemptDto(quiz, { ...row, marks }, now);
    });
  }

  return {
    list: (scope, target) => inCourse(scope, target, null, async (db, { where, access, timezone }) => ({
      role: access.role, timezone,
      quizzes: (await db.quizzes.findMany({ where, orderBy: [{ created_at: 'asc' }, { id: 'asc' }] })).map((row) => quizDto(row)),
    })),
    detail: (scope, target) => inCourse(scope, target, null, detail),
    create: (scope, target, fields) => inCourse(scope, target, 'teacher', async (db, { where }) =>
      quizDto(await db.quizzes.create({ data: { ...where, ...fields } }), true)),
    edit: (scope, target, fields) => inCourse(scope, target, 'teacher', async (db, { quiz }) => {
      if (await db.quiz_attempts.count({ where: { quiz_id: quiz.id } })) throw new AccountError(409, 'quizLocked');
      return quizDto(await db.quizzes.update({ where: { id: quiz.id }, data: fields }), true);
    }),
    startAttempt, saveAnswer, finishAttempt, grade,
    attempt: (scope, target) => inAttempt(scope, target, null, (_db, quiz, row, now) => attemptDto(quiz, row, now)),
  };
}
