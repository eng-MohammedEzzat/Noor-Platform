import { getOfflineUser, rememberAccount } from '../offline/session-partition.js';

export class ApiRequestError extends Error {
  status;

  constructor(messageKey, status) {
    super(messageKey);
    this.status = status;
  }
}

let logoutRetry;
export function reconcileLogout() {
  if (!localStorage.getItem('learning-pending-logout')) return Promise.resolve();
  if (!logoutRetry) logoutRetry = apiRequest('auth/logout', {}).then(() => {
    localStorage.removeItem('learning-pending-logout');
  }).finally(() => { logoutRetry = undefined; });
  return logoutRetry;
}

export async function accountRequest(path, body, signal) {
  if (path === 'me' && !navigator.onLine) {
    const profile = getOfflineUser();
    if (!profile) throw new ApiRequestError('sessionRequired', 401);
    return profile;
  }
  const profile = await apiRequest('auth/' + path, body, signal);
  if (path === 'login' || path === 'me') rememberAccount(profile);
  return profile;
}

export function schoolRequest(path, body, signal) {
  return apiRequest('schools/' + path, body, signal);
}

export async function courseRequest(path, body, signal) {
  try {
    return await apiRequest('courses/' + path, body, signal);
  } catch (error) {
    if (signal?.aborted || body || error instanceof ApiRequestError || !/^[\da-f-]{36}\/[\da-f-]{36}$/i.test(path)) throw error;
    const { getOfflineManifest } = await import('../offline/downloads.js');
    const user = getOfflineUser();
    const [schoolId, courseId] = path.split('/');
    const saved = user && await getOfflineManifest(user.userId, schoolId, courseId);
    if (!saved) throw new ApiRequestError('offlineCourseMissing', 404);
    return { ...saved, offline: true };
  }
}

export function assignmentRequest(path, body, signal) {
  return apiRequest('assignments/' + path, body, signal);
}

export function quizRequest(path, body, signal) {
  return apiRequest('quizzes/' + path, body, signal);
}

export function meetingRequest(path, body, signal) {
  return apiRequest('meetings/' + path, body, signal);
}

export function progressRequest(path, body, signal) {
  return apiRequest('progress/' + path, body, signal);
}

async function apiRequest(path, body, signal) {
  if (path !== 'auth/logout') await reconcileLogout();
  const headers = body ? { 'X-Learning-Request': '1', 'Content-Type': 'application/json' } : undefined;
  return fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  }).then(async (response) => {
    if (response.status === 204) return undefined;
    const payload = await response.json().catch((error) => {
      if (response.ok && !(error instanceof SyntaxError)) throw error;
      throw new ApiRequestError('unexpectedError', response.status);
    });
    if (!response.ok) {
      const key = payload && typeof payload === 'object' && 'messageKey' in payload
        && typeof payload.messageKey === 'string' ? payload.messageKey : 'unexpectedError';
      throw new ApiRequestError(key, response.status);
    }
    return payload;
  });
}
