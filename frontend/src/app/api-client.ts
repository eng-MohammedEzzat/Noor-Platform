export class ApiRequestError extends Error {
  readonly status: number;

  constructor(messageKey: string, status: number) {
    super(messageKey);
    this.status = status;
  }
}

export function accountRequest<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const headers = body ? { 'X-Learning-Request': '1', 'Content-Type': 'application/json' } : undefined;
  return fetch('/api/auth/' + path, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    signal: signal ?? AbortSignal.timeout(10_000),
  }).then(async (response) => {
    if (response.status === 204) return undefined as T;
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const key = payload && typeof payload === 'object' && 'messageKey' in payload
        && typeof payload.messageKey === 'string' ? payload.messageKey : 'unexpectedError';
      throw new ApiRequestError(key, response.status);
    }
    return payload as T;
  });
}
