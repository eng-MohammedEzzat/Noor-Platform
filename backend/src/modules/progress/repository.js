import { attemptDto, finalizeExpired } from '../quizzes/repository.js';
import { progressPercentage } from '@learning/contracts/progress';

export async function studentSummary(db, course, studentId, now) {
  const [summary] = await studentSummaries(db, course, [studentId], now);
  return summary;
}

// The caller supplies only authorized students, in roster order.
export async function studentSummaries(db, course, studentIds, now) {
  if (!studentIds.length) return [];
  const where = { school_id: course.school_id, course_id: course.id };
  const users = { in: studentIds };
  const lessons = [...new Set((course.published_sections ?? []).flatMap(({ lessons }) => lessons.map(({ id }) => id)))];
  const completions = await db.lesson_completions.findMany({
    where: { ...where, user_id: users, lesson_id: { in: lessons } },
    select: { user_id: true, lesson_id: true },
  });
  const assignments = await db.assignments.findMany({
    where, orderBy: { created_at: 'asc' }, select: { id: true, title: true, max_points: true },
  });
  const submissions = assignments.length ? await db.assignment_submissions.findMany({
    where: { school_id: course.school_id, assignment_id: { in: assignments.map(a => a.id) }, user_id: users },
    orderBy: { revision: 'desc' }, distinct: ['assignment_id', 'user_id'],
    select: { assignment_id: true, user_id: true, points: true },
  }) : [];
  const quizzes = await db.quizzes.findMany({
    where, orderBy: { created_at: 'asc' }, select: { id: true, title: true, questions: true },
  });
  let attempts = [];
  if (quizzes.length) {
    const quizIds = { in: quizzes.map(q => q.id) };
    await finalizeExpired(db, quizIds, now, users);
    attempts = await db.quiz_attempts.findMany({
      where: { quiz_id: quizIds, user_id: users }, orderBy: { number: 'desc' },
      select: { quiz_id: true, user_id: true, number: true, finished_at: true, answers: true, marks: true },
    });
  }
  const byStudent = rows => Map.groupBy(rows, row => row.user_id);
  const completed = byStudent(completions);
  const submitted = byStudent(submissions);
  const attempted = byStudent(attempts);
  return studentIds.map(studentId => summarize({
    course, lessons, assignments, quizzes, studentId, now,
    completions: completed.get(studentId) ?? [],
    latestByAssignment: new Map(submitted.get(studentId)?.map(row => [row.assignment_id, row])),
    attemptsByQuiz: Map.groupBy(attempted.get(studentId) ?? [], row => row.quiz_id),
  }));
}

function summarize({ course, lessons, assignments, quizzes, studentId, now, completions, latestByAssignment, attemptsByQuiz }) {
  const activities = assignments.map(({ id, title, max_points }) => {
    const latest = latestByAssignment.get(id);
    return {
      id, title, type: 'assignment', points: latest?.points ?? null, maxPoints: max_points,
      state: latest ? latest.points === null ? 'pending' : 'graded' : 'notSubmitted',
    };
  });
  for (const quiz of quizzes) {
    const attempts = attemptsByQuiz.get(quiz.id) ?? [];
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
