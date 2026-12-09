import { scoreQuestion } from './scoring.js';

export const quizScope = ({ schoolId, courseId }) => ({ school_id: schoolId, course_id: courseId });

export function quizDto(row, teacher = false) {
  return {
    id: row.id, title: row.title, opensAt: row.opens_at, closesAt: row.closes_at,
    timeLimitMinutes: row.time_limit_minutes, attemptLimit: row.attempt_limit,
    maxPoints: row.questions.reduce((sum, question) => sum + question.points, 0),
    ...(teacher && { questions: row.questions }),
  };
}

export function attemptDto(quiz, row, now, withQuestions = true) {
  let total = 0;
  let pending = false;
  const questions = quiz.questions.map(({ id, type, prompt, points, options, correct }) => {
    const answer = row.answers[id] ?? null;
    const awardedPoints = row.finished_at ? scoreQuestion({ type, points, correct }, answer, row.marks[id]) : null;
    total += awardedPoints ?? 0;
    pending ||= awardedPoints === null;
    return { id, type, prompt, points, options, answer, awardedPoints };
  });
  return {
    id: row.id, number: row.number, startedAt: row.started_at, deadline: row.deadline, serverNow: now,
    finishedAt: row.finished_at, status: !row.finished_at ? 'active' : pending ? 'pending' : 'final',
    points: pending ? null : total, maxPoints: questions.reduce((sum, question) => sum + question.points, 0),
    ...(withQuestions && { questions }),
    ...(row.membership && { studentName: row.membership.accounts.display_name, studentId: row.user_id }),
  };
}

export async function finalizeExpired(db, quizId, now, userId) {
  await db.quiz_attempts.updateMany({
    where: { quiz_id: quizId, user_id: userId, finished_at: null, deadline: { lte: now } },
    data: { finished_at: now },
  });
}
