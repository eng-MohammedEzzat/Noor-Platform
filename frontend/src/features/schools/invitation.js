export const invitationPreference = 'learning-teacher-invitation';

export function pendingTeacherInvitation() {
  return Boolean(sessionStorage.getItem(invitationPreference));
}
