import { readAll, readCourse, transaction, purgePartition } from './database.js';
import { requireOfflineUser, requireOnlineUser } from './session-partition.js';
import { fetchManifest } from './downloads.js';

export async function queueCompletion({ id = crypto.randomUUID(), userId, schoolId, courseId, lessonId }) {
  requireOfflineUser(userId);
  if (![id, schoolId, courseId, lessonId].every((value) => typeof value === 'string' && value.length)) throw new Error('invalidInput');
  await transaction(['completions', 'courses'], 'readwrite', (tx) => {
    requireOfflineUser(userId);
    const store = tx.objectStore('completions');
    store.get(id).onsuccess = (event) => {
      if (event.target.result) return;
      store.add({ id, userId, schoolId, courseId, lessonId, createdAt: new Date().toISOString() });
    };
    const courses = tx.objectStore('courses');
    courses.get([userId, schoolId, courseId]).onsuccess = (event) => {
      const row = event.target.result;
      if (!row) return;
      row.completedLessonIds = [...new Set([...(row.completedLessonIds || []), lessonId])];
      courses.put(row);
    };
  });
  return id;
}
export async function queuedLessonIds(userId, schoolId, courseId) {
  requireOfflineUser(userId);
  const [rows, course] = await Promise.all([readAll('completions'), readCourse(userId, schoolId, courseId)]);
  requireOfflineUser(userId);
  return [...new Set([...(course?.completedLessonIds || []), ...rows.filter((row) => row.userId === userId && row.schoolId === schoolId && row.courseId === courseId).map((row) => row.lessonId)])];
}
export async function pendingCompletions(userId) {
  requireOfflineUser(userId);
  const rows = await readAll('completions');
  requireOfflineUser(userId);
  return rows.filter((row) => row.userId === userId).length;
}
const running = new Map();
export function syncCompletions(userId) {
  if (running.has(userId)) return running.get(userId);
  const work = sync(userId).finally(() => running.delete(userId));
  running.set(userId, work);
  return work;
}
async function sync(userId) {
  await requireOnlineUser(userId);
  let synced = 0;
  let revoked = 0;
  // Check all downloaded courses, including ones without pending events.
  const courses = (await readAll('courses')).filter((row) => row.userId === userId);
  for (const course of courses) {
    requireOfflineUser(userId);
    try { await fetchManifest(course.schoolId, course.courseId); }
    catch (error) {
      if (![403, 404].includes(error.status)) throw error;
      await purgePartition(userId, course.schoolId, course.courseId);
      revoked++;
    }
  }
  const queue = (await readAll('completions')).filter((row) => row.userId === userId);
  for (const event of queue) {
    await requireOnlineUser(userId);
    const path = [event.schoolId, event.courseId, 'lessons', event.lessonId, 'complete'].map(encodeURIComponent).join('/');
    const response = await fetch('/api/progress/' + path, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
      body: JSON.stringify({ eventId: event.id }),
    });
    requireOfflineUser(userId);
    if ([403, 404].includes(response.status)) {
      await purgePartition(userId, event.schoolId, event.courseId);
      revoked++;
      continue;
    }
    if (!response.ok) throw Object.assign(new Error(response.status === 401 ? 'sessionRequired' : 'offlineSyncFailed'), { status: response.status });
    await transaction(['completions'], 'readwrite', (tx) => tx.objectStore('completions').delete(event.id));
    synced++;
  }
  return { synced, revoked, pending: await pendingCompletions(userId) };
}
