import { afterAll, beforeAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resourceFixture } from '../helpers/resources.js';

import { studentSummaries } from '../../backend/src/modules/progress/repository.js';

test('class summary bounds data calls and limits expiration to the authorized roster', async () => {
  const ids = Array.from({ length: 30 }, () => randomUUID());
  const quizzes = Array.from({ length: 5 }, () => ({ id: randomUUID(), questions: [] }));
  const now = new Date();
  let calls = 0;
  const empty = { async findMany() { calls++; return []; } };
  const db = {
    assignments: empty, lesson_completions: empty,
    quizzes: { async findMany() { calls++; return quizzes; } },
    quiz_attempts: {
      ...empty,
      async updateMany({ where }) {
        calls++;
        expect(where).toEqual({
          quiz_id: { in: quizzes.map(quiz => quiz.id) }, user_id: { in: ids },
          finished_at: null, deadline: { lte: now },
        });
      },
    },
  };
  const summaries = await studentSummaries(db, { school_id: randomUUID(), id: randomUUID() }, ids, now);
  expect(summaries.map(row => row.studentId)).toEqual(ids);
  expect(calls).toBe(5);
  expect(await studentSummaries(db, {}, [], now)).toEqual([]);
  expect(calls).toBe(5);
});

let fixture, path, lesson;
beforeAll(async () => {
  fixture = await resourceFixture();
  path = fixture.origin + '/api/progress/' + fixture.school.id + '/' + fixture.courseId;
  const course = await fixture.database.prisma.courses.findUnique({ where: { id: fixture.courseId } });
  lesson = course.published_sections[0].lessons[0].id;
});
afterAll(async () => fixture?.close());
async function request(url = path, body, cookie = fixture.studentCookie) {
  const response = await fetch(url, { method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie, ...(body && { 'Content-Type': 'application/json', 'X-Learning-Request': '1' }) },
    body: body && JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) };
}

test('duplicate_completion_event_counts_once', async () => {
  const eventId = randomUUID();
  const url = path + '/lessons/' + lesson + '/complete';
  const rows = await Promise.all([request(url, { eventId }), request(url, { eventId }), request(url, { eventId: randomUUID() })]);
  expect(rows.map(({ status }) => status)).toEqual([204, 204, 204]);
  expect((await request()).body).toMatchObject({ completedLessons: 1, availableLessons: 1, completionPercentage: 100 });
  expect((await request(path + '/students/' + fixture.otherStudent.id)).status).toBe(403);
  expect((await request(path, undefined, fixture.otherCookie)).status).toBe(404);
  const roster = await request(path, undefined, fixture.teacherCookie);
  expect(roster.body.students.map(({ studentId }) => studentId)).toEqual([fixture.student.id]);
});

test('pending_grade_is_not_zero and revisions do not double count', async () => {
  const db = fixture.database.prisma;
  const assignment = await db.assignments.create({ data: {
    school_id: fixture.school.id, course_id: fixture.courseId, title: 'Work', instructions: 'Answer',
    max_points: 10, allow_text: true, allow_files: false,
  } });
  const data = { assignment_id: assignment.id, school_id: fixture.school.id, user_id: fixture.student.id,
    text: 'answer', late: false, submitted_at: new Date() };
  await db.assignment_submissions.create({ data: { ...data, revision: 1, request_key: randomUUID(), points: 8 } });
  const latest = await db.assignment_submissions.create({ data: { ...data, revision: 2, request_key: randomUUID() } });
  expect((await request()).body).toMatchObject({ earnedPoints: 0, possiblePoints: 0, gradePercentage: null, pendingActivities: 1 });
  await db.assignment_submissions.update({ where: { id: latest.id }, data: { points: 9 } });
  const summary = (await request()).body;
  expect(summary).toMatchObject({ earnedPoints: 9, possiblePoints: 10, gradePercentage: 90, pendingActivities: 0 });
  expect(summary.activities).toHaveLength(1);
});

test('published_lesson_addition_changes_denominator', async () => {
  const db = fixture.database.prisma;
  const row = await db.courses.findUnique({ where: { id: fixture.courseId } });
  const sections = structuredClone(row.published_sections);
  sections[0].lessons.push({ id: randomUUID(), title: 'New lesson', body: '', resourceIds: [] });
  await db.courses.update({ where: { id: fixture.courseId }, data: { published_sections: sections, version: { increment: 1 } } });
  expect((await request()).body).toMatchObject({ completedLessons: 1, availableLessons: 2, completionPercentage: 50, version: row.version + 1 });
});

test('latest_finalized_quiz_attempt_counts_once while newer pending work stays visible', async () => {
  const db = fixture.database.prisma;
  const questionId = randomUUID();
  const quiz = await db.quizzes.create({ data: {
    school_id: fixture.school.id, course_id: fixture.courseId, title: 'Quiz', attempt_limit: 3,
    questions: [{ id: questionId, type: 'written', prompt: 'Explain', points: 5, options: [], correct: null }],
  } });
  for (const [number, points] of [[1, 1], [2, 4], [3, null]]) {
    await db.quiz_attempts.create({ data: {
      quiz_id: quiz.id, school_id: fixture.school.id, user_id: fixture.student.id, number, request_key: randomUUID(),
      started_at: new Date(), finished_at: new Date(), answers: { [questionId]: 'answer' },
      marks: points === null ? {} : { [questionId]: points },
    } });
  }
  const summary = (await request()).body;
  expect(summary).toMatchObject({ earnedPoints: 13, possiblePoints: 15, pendingActivities: 1 });
  expect(summary.activities.find(({ type }) => type === 'quiz')).toMatchObject({ attemptNumber: 2, points: 4, hasPendingAttempt: true });
  await db.class_students.create({ data: {
    school_id: fixture.school.id, class_id: fixture.classroom.id, user_id: fixture.otherStudent.id,
  } });
  const roster = (await request(path, undefined, fixture.teacherCookie)).body.students;
  expect(roster).toHaveLength(2);
  expect(roster.find(row => row.studentId === fixture.student.id)).toMatchObject({
    earnedPoints: 13, possiblePoints: 15, pendingActivities: 1, completedLessons: 1,
  });
  const classmate = roster.find(row => row.studentId === fixture.otherStudent.id);
  expect(classmate).toMatchObject({ earnedPoints: 0, possiblePoints: 0, pendingActivities: 0, completedLessons: 0 });
  expect(classmate.activities.map(activity => activity.state)).toEqual(['notSubmitted', 'notSubmitted']);
  await db.quiz_attempts.deleteMany({ where: { quiz_id: quiz.id } });
  await db.quizzes.delete({ where: { id: quiz.id } });
});

test('zero_lessons_or_graded_points_returns_no_percentage', async () => {
  const db = fixture.database.prisma;
  await db.courses.update({ where: { id: fixture.courseId }, data: { published_sections: [] } });
  await db.assignment_submissions.updateMany({ where: { user_id: fixture.student.id }, data: { points: null } });
  expect((await request()).body).toMatchObject({ completedLessons: 0, availableLessons: 0, completionPercentage: null, gradePercentage: null });
});
