// SSE carries only complete, authorized server state. Durable polling also works
// across API processes without an in-memory room or a separate message broker.
export function createBoardStreamLifecycle() {
  const streams = new Set(), pending = new Set();
  let closing = false;
  return {
    register(stop) {
      if (closing) { stop(); return () => {}; }
      streams.add(stop);
      return () => streams.delete(stop);
    },
    read(readState) {
      const reading = Promise.resolve().then(readState);
      pending.add(reading);
      reading.then(() => pending.delete(reading), () => pending.delete(reading));
      return reading;
    },
    async close() {
      closing = true;
      for (const stop of streams) stop();
      while (pending.size) await Promise.allSettled([...pending]);
    },
  };
}

export async function openBoardStream(request, response, readState, intervalMs = 250) {
  let closed = false, timer, lastSignature;
  const lifecycle = request.app.locals.boardStreams;
  let unregister = () => {};
  function stop() { closed = true; clearTimeout(timer); unregister(); }
  unregister = lifecycle.register(() => { stop(); response.end(); });
  response.once('close', stop);
  if (closed) return;
  let initial;
  try { initial = await lifecycle.read(readState); }
  catch (error) { stop(); throw error; }
  if (closed) return;
  response.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  response.flushHeaders();
  function send(event, data) {
    if (response.writableLength > 1024 * 1024) { response.end(); return; }
    response.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n');
  }
  function publish(state) {
    const signature = JSON.stringify(state);
    if (signature !== lastSignature) {
      send(lastSignature && state.sequence === JSON.parse(lastSignature).sequence ? 'board:permission' : 'board:state', state);
      lastSignature = signature;
    }
  }
  publish(initial);
  async function tick() {
    if (closed) return;
    try {
      // Re-read the cookie session as well as membership/course grants on every
      // poll; an already open stream grants no lasting authorization.
      const current = await lifecycle.read(readState);
      if (!closed) publish(current);
    } catch {
      if (!closed) { send('board:revoked', { code: 'schoolAccessDenied' }); response.end(); }
      stop();
    }
    if (!closed) { timer = setTimeout(tick, intervalMs); timer.unref(); }
  }
  timer = setTimeout(tick, intervalMs); timer.unref();
}
