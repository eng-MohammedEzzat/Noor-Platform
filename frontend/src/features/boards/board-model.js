import { ApiRequestError, reconcileLogout } from '../../app/api-client.js';
export async function boardRequest(
  path,
  body,
  method = body ? 'POST' : 'GET',
  signal,
) {
  await reconcileLogout();
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    signal: signal ?? AbortSignal.timeout(10000),
    headers: body
      ? { 'Content-Type': 'application/json', 'X-Learning-Request': '1' }
      : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data =
    response.status === 204
      ? undefined
      : await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiRequestError(
      data?.messageKey || 'unexpectedError',
      response.status,
    );
  return data;
}
export const emptyBoard = (id = crypto.randomUUID()) => ({
  id,
  revision: 0,
  elements: [],
});
export function elementAt(elements, point) {
  return [...elements]
    .reverse()
    .find((element) =>
      element.kind === 'pen'
        ? element.points.some(
            (p) => Math.hypot(p.x - point.x, p.y - point.y) < 15,
          )
        : point.x >= element.x - 10 &&
          point.x <= element.x + element.width + 10 &&
          point.y >= element.y - 10 &&
          point.y <= element.y + element.height + 10,
    );
}
export function normalizeShape(element, start, end) {
  return {
    ...element,
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.max(1, Math.abs(end.x - start.x)),
    height: Math.max(1, Math.abs(end.y - start.y)),
  };
}
