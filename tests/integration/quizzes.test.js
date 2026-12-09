import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { resourceFixture } from '../helpers/resources.js';

let fixture, path;
let now = new Date();
const options = ['A', 'B', 'C'].map((text) => ({ id: randomUUID(), text }));
const questions = [
  { type: 'multiple', prompt: 'Select A and B', points: 4, options, correct: options.slice(0, 2).map(({ id }) => id) },
  { type: 'single', prompt: 'Select A', points: 2, options, correct: [options[0].id] },
  { type: 'boolean', prompt: 'True?', points: 1, options: [], correct: true },
  { type: 'written', prompt: 'Explain', points: 3, options: [], correct: null },
];

beforeAll(async () => {
  fixture = await resourceFixture(undefined, undefined, () => now);
  path = fixture.origin + '/api/quizzes/' + fixture.school.id + '/' + fixture.courseId;
});
afterAll(async () => fixture?.close());

async function request(url, body, cookie = fixture.studentCookie) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie, ...(body && { 'Content-Type': 'application/json', 'X-Learning-Request': '1' }) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function create(fields = {}) {
  const quiz = await request(path, { title: 'Algebra quiz', questions, ...fields }, fixture.teacherCookie);
  expect(quiz.status).toBe(201);
  return path + '/' + quiz.body.id;
}
const start = (url, requestKey = randomUUID()) => request(url + '/start', { requestKey });
const attemptPath = (url, attempt) => url + '/attempts/' + attempt.id;
const answer = (url, question, value) => request(url + '/answer', { questionId: question.id, answer: value });

test('concurrent_start_obeys_attempt_limit', async () => {
  const url = await create();
  const key = randomUUID();
  const results = await Promise.all([start(url, key), start(url, key)]);
  expect(results.map(({ status }) => status)).toEqual([200, 200]);
  expect(results[0].body.id).toBe(results[1].body.id);
  const running = results[0].body;
  expect(running.questions.every((question) => !Object.hasOwn(question, 'correct'))).toBe(true);
  expect((await request(url)).body.quiz).not.toHaveProperty('questions');
  expect((await start(url)).body.id).toBe(running.id);
  expect((await request(url + '/edit', { title: 'Changed', questions }, fixture.teacherCookie)).status).toBe(409);
  expect((await request(attemptPath(url, running) + '/finish', {})).status).toBe(200);
  expect((await start(url)).status).toBe(409);
});

test('reconnect_keeps_original_deadline and saved answers', async () => {
  const url = await create({ timeLimitMinutes: 2, closesAt: new Date(now.getTime() + 60_000).toISOString() });
  const { body: attempt } = await start(url);
  const target = attemptPath(url, attempt);
  expect(Date.parse(attempt.deadline)).toBe(now.getTime() + 60_000);
  expect((await answer(target, attempt.questions[2], true)).status).toBe(200);
  now = new Date(now.getTime() + 10_000);
  const recovered = (await request(target)).body;
  expect(recovered.deadline).toBe(attempt.deadline);
  expect(recovered.questions[2].answer).toBe(true);
  expect((await start(url)).body.id).toBe(attempt.id);
  expect((await request(target, undefined, fixture.otherCookie)).status).toBe(404);
});

test('expired_attempt_rejects_late_answer exactly at deadline', async () => {
  const url = await create({ opensAt: new Date(now.getTime() + 5_000).toISOString(), timeLimitMinutes: 1 });
  expect((await start(url)).status).toBe(409);
  now = new Date(now.getTime() + 5_000);
  const { body: attempt } = await start(url);
  const target = attemptPath(url, attempt);
  expect((await answer(target, attempt.questions[2], true)).status).toBe(200);
  now = new Date(attempt.deadline);
  expect((await answer(target, attempt.questions[1], [options[0].id])).status).toBe(409);
  expect((await request(target)).body).toMatchObject({ status: 'final', points: 1 });
  expect((await start(url)).status).toBe(409);
});

test('multiple_choice_requires_exact_set', async () => {
  const url = await create({ attemptLimit: 2, questions: questions.slice(0, 1) });
  for (const [ids, points] of [[[options[0].id, options[2].id], 0], [[options[1].id, options[0].id], 4]]) {
    const { body } = await start(url);
    const target = attemptPath(url, body);
    expect((await answer(target, body.questions[0], [options[0].id, options[0].id])).status).toBe(400);
    expect((await answer(target, body.questions[0], ids)).status).toBe(200);
    expect((await request(target + '/finish', {})).body).toMatchObject({ points, status: 'final' });
  }
});

test('written_answer_waits_for_grading', async () => {
  const url = await create();
  const { body } = await start(url);
  const target = attemptPath(url, body);
  expect((await answer(target, body.questions[3], 'My reasoning')).status).toBe(200);
  expect((await request(target + '/finish', {})).body).toMatchObject({ points: null, status: 'pending' });
  const grade = { questionId: body.questions[3].id, points: 2 };
  expect((await request(target + '/grade', grade)).status).toBe(403);
  expect((await request(target + '/grade', { ...grade, points: 4 }, fixture.teacherCookie)).status).toBe(400);
  expect((await request(target + '/grade', grade, fixture.teacherCookie)).body).toMatchObject({ points: 2, status: 'final' });
  expect((await request(target)).body).toMatchObject({ points: 2, status: 'final' });
});
