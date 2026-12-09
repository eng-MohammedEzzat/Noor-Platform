export const databaseName = 'learning-offline';
export function openDatabase() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('offlineUnavailable'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('courses', { keyPath: 'key' });
      db.createObjectStore('completions', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// The callback only schedules IDB requests: no network awaits inside a transaction.
export async function transaction(stores, mode, schedule) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error('offlineStorageError'));
      tx.onerror = () => {};
      try { schedule(tx, (value) => { result = value; }); }
      catch (error) { tx.abort(); reject(error); }
    });
  } finally { db.close(); }
}
export function readAll(store) {
  return transaction([store], 'readonly', (tx, done) => {
    tx.objectStore(store).getAll().onsuccess = (event) => done(event.target.result);
  });
}
export function readCourse(userId, schoolId, courseId) {
  return transaction(['courses'], 'readonly', (tx, done) => {
    tx.objectStore('courses').get([userId, schoolId, courseId]).onsuccess = (event) => done(event.target.result);
  });
}
export function purgePartition(userId, schoolId, courseId) {
  return transaction(['courses', 'completions'], 'readwrite', (tx) => {
    for (const name of ['courses', 'completions']) {
      tx.objectStore(name).openCursor().onsuccess = (event) => {
        const cursor = event.target.result;
        if (!cursor) return;
        const row = cursor.value;
        if (row.userId === userId && (!schoolId || row.schoolId === schoolId) && (!courseId || row.courseId === courseId)) cursor.delete();
        cursor.continue();
      };
    }
  });
}
