import { reconcileLogout } from '../../app/api-client.js';
import { boardRequest } from './board-model.js';

export function connectSharedBoard({
  schoolId,
  boardId,
  onState,
  onStatus,
  onError,
}) {
  let closed = false;
  let revoked = false;
  let generation = 0;
  let ready = false;
  let events;
  let latest = null;
  const path = 'shared-boards/' + schoolId + '/' + boardId;

  function accept(state) {
    if (
      latest &&
      (state.epoch < latest.epoch ||
        (state.epoch === latest.epoch && state.sequence < latest.sequence))
    )
      return;
    latest = state;
    onState(state);
  }
  function disconnected() {
    if (closed || revoked) return;
    generation++;
    ready = false;
    onStatus('boardDisconnected');
  }
  async function open() {
    try {
      await reconcileLogout();
      if (closed || revoked || !navigator.onLine) return;
      events?.close();
      const source = new EventSource('/api/' + path + '/events');
      events = source;
      function receive(event) {
        if (closed || revoked || events !== source || !navigator.onLine) return;
        try {
          const state = JSON.parse(event.data);
          generation++;
          ready = true;
          accept(state);
          onStatus('boardConnected');
        } catch {
          onError(new Error('unexpectedError'));
        }
      }
      source.addEventListener('board:state', receive);
      source.addEventListener('board:permission', receive);
      source.addEventListener('board:revoked', () => {
        if (closed || events !== source) return;
        generation++;
        ready = false;
        revoked = true;
        source.close();
        onStatus('boardAccessRevoked');
        onError(new Error('boardAccessRevoked'));
      });
      source.onerror = () => {
        if (events === source) disconnected();
      };
    } catch (error) {
      if (!closed) onError(error);
    }
  }
  function offline() {
    events?.close();
    disconnected();
  }
  function online() {
    if (!closed && !revoked) void open();
  }
  addEventListener('offline', offline);
  addEventListener('online', online);
  if (navigator.onLine) void open();
  else disconnected();

  return {
    async operation(epoch, operation) {
      if (!ready || revoked || !navigator.onLine)
        throw new Error('boardDisconnected');
      const started = generation;
      try {
        const state = await boardRequest(path + '/operations', {
          operationId: crypto.randomUUID(),
          expectedEpoch: epoch,
          operation,
        });
        // A newer stream frame is authoritative, including same-sequence permissions.
        if (!closed && !revoked && ready && started === generation)
          accept(state);
      } catch (error) {
        if (closed || revoked) return;
        if (started === generation) {
          onError(error);
          disconnected();
        }
        if (!navigator.onLine) throw error;
        const recovering = generation;
        try {
          const state = await boardRequest(path);
          if (!closed && !revoked && recovering === generation) {
            accept(state);
            ready = true;
            onStatus('boardConnected');
          }
        } catch (failure) {
          if (!closed && !revoked && recovering === generation)
            onError(failure);
        }
        throw error;
      }
    },
    close() {
      closed = true;
      ready = false;
      events?.close();
      removeEventListener('offline', offline);
      removeEventListener('online', online);
    },
  };
}
