import { useEffect, useRef, useState } from 'react';
import { accountRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import {
  cacheRemoteBoard,
  listLocalBoards,
  readLocalBoard,
  saveLocalBoard,
  syncPersonalBoard,
} from '../../offline/board-store.js';
import { BoardCanvas } from './BoardCanvas.jsx';
import { boardRequest, emptyBoard } from './board-model.js';
export function PersonalBoardPage({ schoolId, boardId }) {
  const { translate } = useLocale();
  const [user, setUser] = useState(null);
  const [boards, setBoards] = useState([]);
  const [document, setDocument] = useState(null);
  const [status, setStatus] = useState('sending');
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);
  const current = useRef(null);
  const writes = useRef(Promise.resolve());
  const syncTimer = useRef(null);
  function showFailure(failure) {
    setError(
      failure.name === 'QuotaExceededError'
        ? 'offlineQuotaExceeded'
        : failure.message || 'unexpectedError',
    );
  }
  async function sync(userId, id) {
    if (!navigator.onLine) {
      setStatus('boardSavedLocal');
      return;
    }
    try {
      const result = await syncPersonalBoard(userId, schoolId, id);
      if (result?.conflictCopyId) {
        setStatus('boardConflictCopy');
        location.replace(
          '/schools/' +
            schoolId +
            '/boards/' +
            result.conflictCopyId +
            '?conflict=1',
        );
        return;
      }
      setStatus('boardSaved');
    } catch (failure) {
      setStatus('boardSavedLocal');
      if (failure.status) showFailure(failure);
    }
  }
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    async function load() {
      try {
        const profile = await accountRequest(
          'me',
          undefined,
          controller.signal,
        );
        if (!live) return;
        setUser(profile);
        if (boardId) {
          let row = await readLocalBoard(profile.userId, schoolId, boardId);
          if (navigator.onLine && !row?.dirty) {
            const remote = await boardRequest(
              'boards/' + schoolId + '/' + boardId,
              undefined,
              'GET',
              controller.signal,
            );
            await cacheRemoteBoard(profile.userId, schoolId, remote);
            row = await readLocalBoard(profile.userId, schoolId, boardId);
          }
          if (!row) throw new Error('boardNotFound');
          if (live) {
            current.current = row.document;
            setDocument(row.document);
            setStatus(row.dirty ? 'boardSavedLocal' : 'boardSaved');
            if (row.dirty) void sync(profile.userId, boardId);
          }
        } else {
          if (navigator.onLine) {
            const response = await boardRequest(
              'boards/' + schoolId,
              undefined,
              'GET',
              controller.signal,
            );
            for (const remote of response.boards)
              await cacheRemoteBoard(profile.userId, schoolId, remote);
          }
          if (live) {
            setBoards(await listLocalBoards(profile.userId, schoolId));
            setStatus(null);
          }
        }
      } catch (failure) {
        if (!controller.signal.aborted) showFailure(failure);
      }
    }
    void load();
    return () => {
      live = false;
      controller.abort();
      clearTimeout(syncTimer.current);
    };
  }, [schoolId, boardId]);
  useEffect(() => {
    if (!user) return;
    function reconnect() {
      if (boardId) {
        void writes.current.then(() => sync(user.userId, boardId));
      } else
        void listLocalBoards(user.userId, schoolId)
          .then((rows) =>
            Promise.all(
              rows
                .filter((row) => row.dirty)
                .map((row) =>
                  syncPersonalBoard(user.userId, schoolId, row.document.id),
                ),
            ),
          )
          .catch(showFailure);
    }
    function offline() {
      setStatus('boardSavedLocal');
    }
    addEventListener('online', reconnect);
    addEventListener('offline', offline);
    return () => {
      removeEventListener('online', reconnect);
      removeEventListener('offline', offline);
    };
  }, [user, schoolId, boardId]);
  function persist(next) {
    current.current = next;
    setDocument(next);
    setError(null);
    setStatus('boardSaving');
    clearTimeout(syncTimer.current);
    writes.current = writes.current
      .catch(() => {})
      .then(() => saveLocalBoard(user.userId, schoolId, next))
      .then(() => {
        setStatus('boardSavedLocal');
        syncTimer.current = setTimeout(
          () => void sync(user.userId, boardId),
          500,
        );
      })
      .catch(showFailure);
  }
  function operation(op) {
    const previous = current.current;
    setHistory((items) => [...items, previous.elements]);
    persist({
      ...previous,
      elements:
        op.type === 'remove'
          ? previous.elements.filter((e) => e.id !== op.elementId)
          : [...previous.elements, op.element],
    });
  }
  async function create() {
    try {
      const doc = emptyBoard();
      await saveLocalBoard(user.userId, schoolId, doc);
      location.assign('/schools/' + schoolId + '/boards/' + doc.id);
    } catch (failure) {
      showFailure(failure);
    }
  }
  return (
    <section className="school-section board-page">
      <h1>{translate('personalBoards')}</h1>
      <nav className="school-nav">
        <a href={'/schools/' + schoolId + '/boards'}>
          {translate('personalBoards')}
        </a>
        <a href={'/schools/' + schoolId + '/shared-boards'}>
          {translate('sharedBoards')}
        </a>
      </nav>
      {error && (
        <p role="alert" className="form-error">
          {translate(error)}
        </p>
      )}
      {status && <p role="status">{translate(status)}</p>}
      {new URLSearchParams(location.search).has('conflict') && (
        <p role="alert">{translate('boardConflictCopy')}</p>
      )}
      {!boardId && user && (
        <>
          <p>{translate('boardPersonalHint')}</p>
          <button type="button" onClick={() => void create()}>
            {translate('boardNew')}
          </button>
          <ul className="school-list">
            {boards.map((row) => (
              <li key={row.document.id}>
                <a href={'/schools/' + schoolId + '/boards/' + row.document.id}>
                  {translate('boardPersonalLabel')}{' '}
                  {row.document.id.slice(0, 8)}
                </a>
                {row.dirty && <span> · {translate('boardSavedLocal')}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {document && (
        <>
          <BoardCanvas
            document={document}
            onOperation={operation}
            canUndo={!!(history.length || document.elements.length)}
            onUndo={() => {
              const previous =
                history.at(-1) ?? current.current.elements.slice(0, -1);
              setHistory((items) => items.slice(0, -1));
              persist({ ...current.current, elements: previous });
            }}
          />
          <button
            type="button"
            disabled={!navigator.onLine}
            onClick={() =>
              void writes.current.then(() => sync(user.userId, boardId))
            }
          >
            {translate('boardSync')}
          </button>
        </>
      )}
    </section>
  );
}
