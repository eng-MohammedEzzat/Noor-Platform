export function assignmentDto(row) {
  return {
    id: row.id, title: row.title, instructions: row.instructions, maxPoints: row.max_points,
    dueAt: row.due_at, allowText: row.allow_text, allowFiles: row.allow_files, allowBoard: row.allow_board, closed: row.closed,
  };
}

export const attachmentFields = { id: true, name: true };
export const submissionDetails = {
  attachments: { orderBy: { attachment_id: 'asc' }, select: { attachment: { select: attachmentFields } } },
  membership: { select: { accounts: { select: { display_name: true } } } },
};

export function submissionDto(row, teacher = false) {
  const attachments = row.attachments.map(({ attachment }) => attachment);
  return {
    id: row.id, text: row.text, attachmentIds: attachments.map(({ id }) => id), attachments,
    boardSnapshotIds: row.boardSnapshotIds ?? [], revision: row.revision, late: row.late, submittedAt: row.submitted_at, points: row.points, feedback: row.feedback,
    ...(teacher && { studentName: row.membership.accounts.display_name, studentId: row.user_id }),
  };
}

export async function ownedAttachments(db, owner, ids) {
  return db.assignment_attachments.findMany({
    where: { ...owner, id: { in: ids } }, select: attachmentFields, orderBy: { id: 'asc' },
  });
}
