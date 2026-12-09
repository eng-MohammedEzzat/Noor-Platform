export const participantKey = (meetingId, userId) => ({ meeting_id_user_id: { meeting_id: meetingId, user_id: userId } });
export const meetingDto = row => ({ id: row.id, courseId: row.course_id, title: row.title, startsAt: row.starts_at.toISOString(), status: row.status, capacity: row.capacity });
export const admissionStatus = row => row?.status ?? null;
