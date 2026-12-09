const key = 'learning-offline-user';
export function getOfflineUser() {
  try {
    const profile = JSON.parse(localStorage.getItem(key));
    return typeof profile?.userId === 'string' ? profile : null;
  } catch { return null; }
}
export function rememberAccount(profile) {
  if (profile) localStorage.setItem(key, JSON.stringify(profile));
  else localStorage.removeItem(key);
}
export function requireOfflineUser(userId) {
  if (!userId || getOfflineUser()?.userId !== userId) throw new Error('offlineAccountMismatch');
}
export async function requireOnlineUser(userId) {
  requireOfflineUser(userId);
  const response = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw Object.assign(new Error('sessionRequired'), { status: response.status });
  if ((await response.json()).userId !== userId) throw new Error('offlineAccountMismatch');
  requireOfflineUser(userId);
}
