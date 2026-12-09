import { attemptDto, finalizeExpired } from '../quizzes/repository.js';
import { progressPercentage } from '@learning/contracts/progress';

export async function studentSummary(db, course, studentId, now) {
  const lessons = [...new Set((course.published_sections ?? []).flatMap(({ lessons }) => lessons.map(({ id }) => id)))];
  const completions = await db.lesson_completions.findMany({
    where: { school_id: course.school_id, course_id: course.id, user_id: studentId, lesson_id: { in: lessons } },
    select: { lesson_id: true },
  });
  const where = { school_id: course.school_id, course_id: course.id };
  const assignments = await db.assignments.findMany({
    where, orderBy: { created_at: 'asc' },
    include: { submissions: { where: { user_id: studentId }, orderBy: { revision: 'desc' }, take: 1 } },
  });
  const activities = assignments.map(({ id, title, max_points, submissions: [latest] }) => ({
    id, title, type: 'assignment', points: latest?.points ?? null, maxPoints: max_points,
    state: latest ? latest.points === null ? 'pending' : 'graded' : 'notSubmitted',
  }));
  const quizzes = await db.quizzes.findMany({ where, orderBy: { created_at: 'asc' } });
  for (const quiz of quizzes) {
    await finalizeExpired(db, quiz.id, now, studentId);
    const attempts = await db.quiz_attempts.findMany({
      where: { quiz_id: quiz.id, user_id: studentId }, orderBy: { number: 'desc' },
    });
    const outcomes = attempts.map((attempt) => attemptDto(quiz, attempt, now, false));
    const latestFinal = outcomes.find(({ status }) => status === 'final');
    activities.push({
      id: quiz.id, title: quiz.title, type: 'quiz', points: latestFinal?.points ?? null,
      maxPoints: quiz.questions.reduce((sum, question) => sum + question.points, 0),
      state: latestFinal ? 'graded' : outcomes.length ? 'pending' : 'notSubmitted',
      attemptNumber: latestFinal?.number ?? null,
      hasPendingAttempt: outcomes.some(({ status }) => status !== 'final'),
    });
  }
  const graded = activities.filter(({ state }) => state === 'graded');
  const earnedPoints = graded.reduce((sum, { points }) => sum + points, 0);
  const possiblePoints = graded.reduce((sum, { maxPoints }) => sum + maxPoints, 0);
  return {
    studentId, courseId: course.id, title: course.published_title ?? course.draft_title,
    version: course.version, asOf: now, completedLessonIds: completions.map(({ lesson_id }) => lesson_id),
    completedLessons: completions.length, availableLessons: lessons.length,
    completionPercentage: progressPercentage(completions.length, lessons.length),
    earnedPoints, possiblePoints, gradePercentage: progressPercentage(earnedPoints, possiblePoints),
    pendingActivities: activities.filter(({ state, hasPendingAttempt }) => state === 'pending' || hasPendingAttempt).length,
    activities,
  };
}
