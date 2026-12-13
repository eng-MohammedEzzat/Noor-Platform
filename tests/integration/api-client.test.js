import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { progressRequest, courseRequest } from '../../frontend/src/app/api-client.js';

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

test('malformed success cannot confirm a write, but 204 can', async () => {
  fetch.mockResolvedValueOnce(new Response('<html>Proxy</html>'))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  await expect(progressRequest('lesson', {})).rejects.toMatchObject({ message: 'unexpectedError', status: 200 });
  await expect(progressRequest('lesson', {})).resolves.toBeUndefined();
});

test('error keys and HTTP status survive JSON and non-JSON failures', async () => {
  fetch.mockResolvedValueOnce(Response.json({ messageKey: 'sessionRequired' }, { status: 401 }))
    .mockResolvedValueOnce(new Response('Unavailable', { status: 503 }));
  await expect(progressRequest('course')).rejects.toMatchObject({ message: 'sessionRequired', status: 401 });
  await expect(progressRequest('course')).rejects.toMatchObject({ message: 'unexpectedError', status: 503 });
});

test('cancelled course reads do not fall back to saved lessons', async () => {
  const signal = AbortSignal.abort();
  fetch.mockImplementationOnce((_, options) => options.signal.throwIfAborted());
  await expect(courseRequest(crypto.randomUUID() + '/' + crypto.randomUUID(), undefined, signal))
    .rejects.toBe(signal.reason);
});
