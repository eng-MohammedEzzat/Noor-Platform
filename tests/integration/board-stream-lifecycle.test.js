import { expect, test } from 'vitest';
import { EventEmitter } from 'node:events';
import * as gateway from '../../backend/src/modules/boards/gateway.js';
import { resourceFixture } from '../helpers/resources.js';

test('shutdown waits for an in-flight board read even after its HTTP connection closes', async () => {
  const lifecycle = gateway.createBoardStreamLifecycle();
  let release, started;
  const readStarted = new Promise(resolve => { started = resolve; });
  const pending = new Promise(resolve => { release = resolve; });
  const response = new EventEmitter();
  response.writableLength = 0;
  response.status = response.set = () => response;
  response.flushHeaders = () => {};
  response.write = () => true;
  response.end = () => response.emit('close');
  let reads = 0;
  await gateway.openBoardStream({ app: { locals: { boardStreams: lifecycle } } }, response, async () => {
    reads++;
    if (reads === 1) return { sequence: 0 };
    started();
    await pending;
    return { sequence: 1 };
  }, 1);
  await readStarted;
  response.emit('close');
  let drained = false;
  const draining = lifecycle.close().then(() => { drained = true; });
  await Promise.resolve();
  expect(drained).toBe(false);
  release();
  await draining;
  expect(drained).toBe(true);
  expect(reads).toBe(2);
});

test('resource fixture shutdown closes unfinished HTTP responses', async () => {
  const fixture = await resourceFixture(undefined, (_request, response) => {
    response.write('started');
  });
  const abort = new AbortController();
  let closing, deadline;
  try {
    const response = await fetch(fixture.origin + '/unfinished', { signal: abort.signal });
    const reader = response.body.getReader();
    expect((await reader.read()).done).toBe(false);
    closing = fixture.close();
    deadline = setTimeout(() => abort.abort(), 5000);
    await expect(reader.read()).rejects.toThrow();
    expect(abort.signal.aborted).toBe(false);
  } finally {
    clearTimeout(deadline);
    abort.abort();
    await (closing ?? fixture.close());
  }
});
