import { getOfflineUser } from './session-partition.js';

export function registerOfflineWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'offline-identity') event.ports[0]?.postMessage({ userId: getOfflineUser()?.userId ?? null });
  });
  if (import.meta.env.PROD) return navigator.serviceWorker.register('/service-worker.js', { scope: '/' });
}
