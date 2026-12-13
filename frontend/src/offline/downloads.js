import { clearBoardAccount } from './board-store.js';
import { readAll, readCourse, transaction, purgePartition } from './database.js';
import { requireOfflineUser, requireOnlineUser, rememberAccount } from './session-partition.js';
import { offlineMediaUrl, selectFile } from './media.js';

export async function fetchManifest(schoolId, courseId) {
  const response = await fetch('/api/courses/' + encodeURIComponent(schoolId) + '/' + encodeURIComponent(courseId), { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw Object.assign(new Error(payload?.messageKey || 'unexpectedError'), { status: response.status });
  }
  return response.json();
}
function complete(row) {
  return row && Array.isArray(row.files) && Array.isArray(row.resourceIds)
    && row.files.every((file) => file.blob instanceof Blob && file.blob.size === file.bytes)
    && row.resourceIds.every((id) => row.files.some((file) => file.resourceId === id));
}
export async function getOfflineManifest(userId, schoolId, courseId) {
  requireOfflineUser(userId);
  const row = await readCourse(userId, schoolId, courseId);
  requireOfflineUser(userId);
  if (!row) return null;
  if (!complete(row)) throw new Error('offlineMissingFile');
  return {
    ...row.manifest, completedLessonIds: row.completedLessonIds || [], offline: true, downloadedAt: row.downloadedAt,
    resources: row.manifest.resources.filter(({ id }) => row.resourceIds.includes(id)).map((resource) => {
      const file = row.files.find(({ resourceId }) => resourceId === resource.id);
      return { ...resource, bytes: file.bytes, mime: file.mime, renditions: [], offlineUrl: offlineMediaUrl(userId, schoolId, courseId, resource.id) };
    }),
  };
}
/**
 * @param {{userId: string, schoolId: string, courseId: string, resourceIds?: string[],
 *   onProgress?: (progress: {received: number, total: number, count: number, completed?: number}) => void}} options
 */
export async function downloadCourse({ userId, schoolId, courseId, resourceIds = [], onProgress = () => {} }) {
  await requireOnlineUser(userId);
  const manifest = await fetchManifest(schoolId, courseId);
  const ids = [...new Set(resourceIds)];
  const files = ids.map((id) => {
    const resource = manifest.resources.find((item) => item.id === id);
    if (!resource) throw new Error('resourceMissing');
    return selectFile(resource, schoolId);
  });
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  let received = 0;
  onProgress({ received, total, completed: 0, count: files.length });
  for (const file of files) {
    requireOfflineUser(userId);
    const response = await fetch(file.url, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok || response.status !== 200) throw Object.assign(new Error('offlineDownloadFailed'), { status: response.status });
    if (response.headers.get('X-Resource-Version') !== String(file.version)) throw new Error('offlineVersionChanged');
    const chunks = [];
    let length = 0;
    const reader = response.body?.getReader();
    if (reader) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > file.bytes) throw new Error('offlineDownloadFailed');
          chunks.push(value);
          onProgress({ received: received + length, total, count: files.length });
        }
      } catch (error) { await reader.cancel().catch(() => {}); throw error; }
      file.blob = new Blob(chunks, { type: file.mime });
    } else file.blob = await response.blob();
    if (file.blob.size !== file.bytes) throw new Error('offlineDownloadFailed');
    received += file.bytes;
  }
  // Recheck both identity and authorization after the last byte, before replacement.
  await requireOnlineUser(userId);
  const current = await fetchManifest(schoolId, courseId);
  if (current.version !== manifest.version) throw new Error('offlineVersionChanged');
  for (const file of files) {
    const resource = current.resources.find(({ id }) => id === file.resourceId);
    const { blob: _blob, ...metadata } = file;
    if (!resource || JSON.stringify(selectFile(resource, schoolId)) !== JSON.stringify(metadata)) throw new Error('offlineVersionChanged');
  }
  requireOfflineUser(userId);
  await navigator.storage?.persist?.().catch(() => false);
  let writeError;
  try {
    await transaction(['courses'], 'readwrite', (tx) => {
      requireOfflineUser(userId);
      const store = tx.objectStore('courses');
      const key = [userId, schoolId, courseId];
      store.get(key).onsuccess = (event) => {
        try {
          requireOfflineUser(userId);
          if (event.target.result?.manifest.version > manifest.version) throw new Error('offlineVersionChanged');
          store.put({ key, userId, schoolId, courseId, manifest, files, resourceIds: ids, bytes: total, completedLessonIds: event.target.result?.completedLessonIds || [], downloadedAt: new Date().toISOString() });
        } catch (error) { writeError = error; tx.abort(); }
      };
    });
  } catch (error) {
    const failure = writeError || error;
    if (failure.name === 'QuotaExceededError') throw new Error('offlineQuotaExceeded');
    if (failure.name === 'UnknownError' || failure.name === 'InvalidStateError') throw new Error('offlineStorageError');
    throw failure;
  }
  onProgress({ received: total, total, completed: files.length, count: files.length });
  return getOfflineManifest(userId, schoolId, courseId);
}
export async function listDownloads(userId) {
  requireOfflineUser(userId);
  const rows = await readAll('courses');
  requireOfflineUser(userId);
  return rows.filter((row) => row.userId === userId).map((item) => {
    const { files: _files, ...row } = item;
    return { ...row.manifest, ...row, missing: !complete(item) };
  });
}
export async function removeCourse(userId, schoolId, courseId) {
  requireOfflineUser(userId);
  await transaction(['courses'], 'readwrite', (tx) => {
    requireOfflineUser(userId);
    tx.objectStore('courses').delete([userId, schoolId, courseId]);
  });
}
export async function clearAccountData(userId) {
  requireOfflineUser(userId);
  // Invalidate in-flight downloads before waiting for the deletion transaction.
  rememberAccount(null);
  await purgePartition(userId);
  await clearBoardAccount(userId);
}
