import {
  getOfflineUser,
  requireOfflineUser,
  requireOnlineUser,
} from './session-partition.js';
import { boardRequest } from '../features/boards/board-model.js';
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('learning-boards', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('boards', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run(mode, work) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', mode);
      let value;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || new Error('offlineStorageError'));
      tx.onerror = () => {};
      try {
        work(tx.objectStore('boards'), (result) => {
          value = result;
        });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}
export async function listLocalBoards(userId, schoolId) {
  requireOfflineUser(userId);
  const rows = await run('readonly', (store, done) => {
    store.getAll().onsuccess = (e) => done(e.target.result);
  });
  requireOfflineUser(userId);
  return rows.filter(
    (row) => row.userId === userId && (!schoolId || row.schoolId === schoolId),
  );
}
export async function readLocalBoard(userId, schoolId, boardId) {
  requireOfflineUser(userId);
  const row = await run('readonly', (store, done) => {
    store.get([userId, schoolId, boardId]).onsuccess = (e) =>
      done(e.target.result);
  });
  requireOfflineUser(userId);
  return row;
}
export async function saveLocalBoard(userId, schoolId, document) {
  requireOfflineUser(userId);
  let writeFailure;
  return run('readwrite', (store, done) => {
    store.get([userId, schoolId, document.id]).onsuccess = (e) => {
      try {
        requireOfflineUser(userId);
        const previous = e.target.result;
        const row = {
          key: [userId, schoolId, document.id],
          userId,
          schoolId,
          document,
          dirty: true,
          baseRevision: previous?.baseRevision ?? document.revision,
          version: (previous?.version || 0) + 1,
        };
        store.put(row);
        done(row);
      } catch (error) {
        writeFailure = error;
        store.transaction.abort();
      }
    };
  }).catch((error) => {
    throw writeFailure || error;
  });
}
export async function cacheRemoteBoard(userId, schoolId, document) {
  requireOfflineUser(userId);
  return run('readwrite', (store) => {
    store.get([userId, schoolId, document.id]).onsuccess = (e) => {
      if (getOfflineUser()?.userId !== userId) {
        store.transaction.abort();
        return;
      }
      if (!e.target.result?.dirty)
        store.put({
          key: [userId, schoolId, document.id],
          userId,
          schoolId,
          document,
          dirty: false,
          baseRevision: document.revision,
          version: 0,
        });
    };
  });
}
const syncing = new Map();
export function syncPersonalBoard(userId, schoolId, boardId) {
  const key = [userId, schoolId, boardId].join('/');
  if (syncing.has(key)) return syncing.get(key);
  const promise = (async () => {
    await requireOnlineUser(userId);
    let currentId = boardId;
    let lastResult = null;
    let conflictCopyId;
    // Drain newer local versions even if their debounce expired during this PUT.
    while (true) {
      const row = await readLocalBoard(userId, schoolId, currentId);
      if (!row?.dirty)
        return lastResult
          ? { ...lastResult, ...(conflictCopyId ? { conflictCopyId } : {}) }
          : null;
      const result = await boardRequest(
        'boards/' + schoolId + '/' + currentId,
        { baseRevision: row.baseRevision, document: row.document },
        'PUT',
      );
      requireOfflineUser(userId);
      const nextId = result.conflictCopyId || currentId;
      if (result.conflictCopyId) conflictCopyId = result.conflictCopyId;
      await run('readwrite', (store) => {
        store.get(row.key).onsuccess = (e) => {
          if (getOfflineUser()?.userId !== userId) {
            store.transaction.abort();
            return;
          }
          const current = e.target.result;
          if (!current) return;
          const updated = {
            ...current,
            key: [userId, schoolId, nextId],
            baseRevision: result.revision,
            dirty: current.version !== row.version,
            document: {
              ...current.document,
              id: nextId,
              revision: result.revision,
            },
          };
          if (nextId !== currentId) store.delete(row.key);
          store.put(updated);
        };
      });
      currentId = nextId;
      lastResult = result;
    }
  })();
  syncing.set(key, promise);
  promise.finally(() => syncing.delete(key)).catch(() => {});
  return promise;
}
export async function pendingBoards(userId) {
  return (await listLocalBoards(userId)).some((row) => row.dirty);
}
export async function clearBoardAccount(userId) {
  await run('readwrite', (store) => {
    store.openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      if (cursor.value.userId === userId) cursor.delete();
      cursor.continue();
    };
  });
}
