import { randomUUID } from 'node:crypto';
import { quizLimits } from '@learning/contracts/quizzes';
import { getField } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { id } from '../schools/routes.js';

const invalid = () => new AccountError(400, 'invalidInput');
const types = new Set(['single', 'multiple', 'boolean', 'written']);

function text(value, field, limit) {
  const checked = getField(value, field, 1, limit);
  if (/[\u0000\uD800-\uDFFF]/u.test(checked)) throw invalid();
  return checked;
}

function integer(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw invalid();
  return value;
}

function date(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw invalid();
  const parsed = new Date(value);
  if (!Number.isFinite(+parsed)) throw invalid();
  return parsed;
}

function choiceIds(value, question) {
  if (!Array.isArray(value) || value.length > question.options.length || (question.type === 'single' && value.length > 1)) {
    throw new AccountError(400, 'quizInvalidAnswer');
  }
  const allowed = new Set(question.options.map((option) => option.id));
  if (!value.every((choice) => allowed.has(choice)) || new Set(value).size !== value.length) {
    throw new AccountError(400, 'quizInvalidAnswer');
  }
  return value.toSorted();
}

export function checkedAnswer(question, value) {
  if (value === null) return null;
  if (question.type === 'single' || question.type === 'multiple') return choiceIds(value, question);
  if (question.type === 'boolean' && typeof value === 'boolean') return value;
  if (question.type === 'written' && typeof value === 'string' && value.length <= quizLimits.answer
    && !/[\u0000\uD800-\uDFFF]/u.test(value)) return value;
  throw new AccountError(400, 'quizInvalidAnswer');
}

function questionFields(body) {
  const type = body?.type;
  if (!types.has(type)) throw invalid();
  const question = { id: randomUUID(), type, prompt: text(body, 'prompt', quizLimits.prompt),
    points: integer(body.points, 1, quizLimits.points), options: [], correct: null };
  if (type === 'written') return question;
  if (type === 'boolean') {
    if (typeof body.correct !== 'boolean') throw invalid();
    return { ...question, correct: body.correct };
  }
  if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > quizLimits.options) throw invalid();
  question.options = body.options.map((option) => ({ id: id(option?.id), text: text(option, 'text', quizLimits.option) }));
  if (new Set(question.options.map(({ id }) => id)).size !== question.options.length) throw invalid();
  question.correct = choiceIds(body.correct, question);
  if (!question.correct.length) throw invalid();
  return question;
}

export function quizFields(body) {
  if (!Array.isArray(body?.questions) || body.questions.length < 1 || body.questions.length > quizLimits.questions) throw invalid();
  const opens_at = date(body.opensAt);
  const closes_at = date(body.closesAt);
  if (opens_at && closes_at && opens_at >= closes_at) throw invalid();
  return {
    title: text(body, 'title', quizLimits.title), opens_at, closes_at,
    time_limit_minutes: body.timeLimitMinutes == null ? null : integer(body.timeLimitMinutes, 1, quizLimits.minutes),
    attempt_limit: body.attemptLimit === undefined ? 1 : integer(body.attemptLimit, 1, quizLimits.attempts),
    questions: body.questions.map(questionFields),
  };
}

export function scoreQuestion(question, answer, mark) {
  if (question.type === 'written') return answer?.trim() ? mark ?? null : 0;
  if (question.type === 'boolean') return answer === question.correct ? question.points : 0;
  return Array.isArray(answer) && answer.length === question.correct.length
    && answer.every((choice, index) => choice === question.correct[index]) ? question.points : 0;
}
