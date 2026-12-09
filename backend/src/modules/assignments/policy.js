import { assignmentLimits } from '@learning/contracts/assignments';
import { getField } from '../auth/routes.js';
import { AccountError } from '../auth/service.js';
import { id } from '../schools/routes.js';

const invalid = () => new AccountError(400, 'invalidInput');
function field(body, name, min, max) {
  const value = getField(body, name, min, max);
  if (/[\u0000\uD800-\uDFFF]/u.test(value)) throw invalid();
  return value;
}

export function assignmentFields(body) {
  const { dueAt, maxPoints, allowText, allowFiles, allowBoard = false } = body ?? {};
  if (!Number.isInteger(maxPoints) || maxPoints < 1 || maxPoints > assignmentLimits.maxPoints
    || typeof allowText !== 'boolean' || typeof allowFiles !== 'boolean' || typeof allowBoard !== 'boolean' || !(allowText || allowFiles || allowBoard)) {
    throw invalid();
  }
  let due_at = null;
  if (dueAt != null) {
    if (typeof dueAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(dueAt)) throw invalid();
    due_at = new Date(dueAt);
    if (Number.isNaN(due_at.getTime())) throw invalid();
  }
  return {
    title: field(body, 'title', 1, assignmentLimits.title),
    instructions: field(body, 'instructions', 1, assignmentLimits.instructions),
    max_points: maxPoints, due_at, allow_text: allowText, allow_files: allowFiles, allow_board: allowBoard,
  };
}

export function answerFields(body) {
  const attachmentIds = body?.attachmentIds;
  if (!Array.isArray(attachmentIds) || attachmentIds.length > assignmentLimits.attachments) throw invalid();
  const boardSnapshotIds = body?.boardSnapshotIds ?? [];
  if (!Array.isArray(boardSnapshotIds) || boardSnapshotIds.length + attachmentIds.length > assignmentLimits.attachments) throw invalid();
  return { boardSnapshotIds: [...new Set(boardSnapshotIds.map(id))].sort(), text: field(body, 'text', 0, assignmentLimits.text), attachmentIds: [...new Set(attachmentIds.map(id))].sort() };
}

export function gradeFields(body) {
  if (!Number.isInteger(body?.points) || body.points < 0 || body.points > assignmentLimits.maxPoints) throw invalid();
  return { points: body.points, feedback: field(body, 'feedback', 0, assignmentLimits.feedback) };
}

export function isLate(assignment, now) {
  return assignment.due_at !== null && now > assignment.due_at;
}

export function checkOpen(assignment) {
  if (assignment.closed) throw new AccountError(409, 'assignmentClosed');
}

export function checkAnswer(assignment, answer, submitting) {
  if ((!assignment.allow_text && answer.text) || (!assignment.allow_files && answer.attachmentIds.length) || (!assignment.allow_board && answer.boardSnapshotIds?.length)) {
    throw new AccountError(400, 'assignmentFormat');
  }
  if (submitting && !answer.text && !answer.attachmentIds.length && !answer.boardSnapshotIds?.length) throw new AccountError(400, 'assignmentAnswerRequired');
}
