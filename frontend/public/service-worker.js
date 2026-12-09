/* Shell files are injected from the production build. API responses are never cached. */
const SHELL_FILES = self.__LEARNING_SHELL__ || ['/'];
const SHELL_CACHE = self.__LEARNING_CACHE__ || 'learning-shell-dev';
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('learning-shell-') && key !== SHELL_CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
function offlineError(status, key) {
  return new Response(JSON.stringify({ messageKey: key }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
async function identity(clientId) {
  const client = await self.clients.get(clientId);
  if (!client) return null;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); resolve(null); }, 3000);
    channel.port1.onmessage = (event) => { clearTimeout(timer); channel.port1.close(); resolve(event.data?.userId); };
    client.postMessage({ type: 'offline-identity' }, [channel.port2]);
  });
}
async function requestIdentity(event) {
  if (event.clientId) return identity(event.clientId);
  // A new PDF/download tab has no executing client yet; its opener's account is
  // read live from an existing app window, never inferred from the media URL.
  if (event.request.mode !== 'navigate') return null;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: false });
  for (const window of windows) {
    const userId = await identity(window.id);
    if (userId) return userId;
  }
  return null;
}
function courseRow(key) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('learning-offline', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('courses', { keyPath: 'key' });
      request.result.createObjectStore('completions', { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['courses'], 'readonly');
      const get = tx.objectStore('courses').get(key);
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    };
  });
}
async function media(event, url) {
  if (!['GET', 'HEAD'].includes(event.request.method)) return offlineError(405, 'invalidInput');
  const parts = url.pathname.slice('/offline-media/'.length).split('/').map(decodeURIComponent);
  if (parts.length !== 4) return offlineError(404, 'offlineMissingFile');
  const [userId, schoolId, courseId, resourceId] = parts;
  if (await requestIdentity(event) !== userId) return offlineError(403, 'offlineAccountMismatch');
  const row = await courseRow([userId, schoolId, courseId]);
  const file = row?.files.find((item) => item.resourceId === resourceId);
  if (!file || !row.resourceIds.includes(resourceId) || !(file.blob instanceof Blob) || file.blob.size !== file.bytes) return offlineError(404, 'offlineMissingFile');
  // Recheck after disk access: switching accounts in the tab invalidates the read.
  if (await requestIdentity(event) !== userId) return offlineError(403, 'offlineAccountMismatch');
  const size = file.blob.size;
  const headers = { 'Content-Type': file.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': String(size), 'X-Content-Type-Options': 'nosniff' };
  const range = event.request.headers.get('Range');
  let start = 0;
  let end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416, headers: { ...headers, 'Content-Length': '0', 'Content-Range': 'bytes */' + size } });
    if (!match[1]) start = Math.max(0, size - Number(match[2]));
    else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return new Response(null, { status: 416, headers: { ...headers, 'Content-Length': '0', 'Content-Range': 'bytes */' + size } });
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    headers['Content-Length'] = String(end - start + 1);
  }
  return new Response(event.request.method === 'HEAD' ? null : file.blob.slice(start, end + 1, file.mime), { status: range ? 206 : 200, headers });
}
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/offline-media/')) {
    event.respondWith(media(event, url).catch(() => offlineError(404, 'offlineMissingFile')));
    return;
  }
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(SHELL_CACHE)).match('/index.html')));
  } else if (SHELL_FILES.includes(url.pathname)) {
    event.respondWith(caches.open(SHELL_CACHE).then(async (cache) => (await cache.match(url.pathname)) || fetch(event.request)));
  }
});
