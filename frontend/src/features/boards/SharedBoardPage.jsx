import { useEffect, useRef, useState } from 'react';
import { courseRequest, schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { EmptyState, PageHeader } from '../../app/ui.jsx';
import { BoardCanvas } from './BoardCanvas.jsx';
import { boardRequest } from './board-model.js';
import { connectSharedBoard } from './shared-connection.js';
export function SharedBoardPage({ schoolId, boardId }) {
  const { translate } = useLocale();
  const [snapshot, setSnapshot] = useState(null);
  const [notice, setNotice] = useState(null);
  const [teaching, setTeaching] = useState(false);
  const [boards, setBoards] = useState([]);
  const [courses, setCourses] = useState([]);
  const [state, setState] = useState(null);
  const [status, setStatus] = useState('sending');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const connection = useRef(null);
  function fail(failure) {
    setError(failure.message || 'unexpectedError');
  }
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    if (boardId) {
      connection.current = connectSharedBoard({
        schoolId,
        boardId,
        onState: (value) => {
          if (active) {
            setState(value);
            setError(null);
          }
        },
        onStatus: (value) => {
          if (active) setStatus(value);
        },
        onError: (failure) => {
          if (active) fail(failure);
        },
      });
    } else {
      Promise.all([
        boardRequest(
          'shared-boards/' + schoolId,
          undefined,
          'GET',
          controller.signal,
        ),
        courseRequest(schoolId, undefined, controller.signal),
        schoolRequest('me', undefined, controller.signal),
      ])
        .then(([items, available, access]) => {
          if (active) {
            setTeaching(
              access.memberships.some(
                (item) =>
                  item.id === schoolId &&
                  item.role === 'teacher' &&
                  item.status === 'active',
              ),
            );
            setBoards(items);
            setCourses(
              available.filter(
                (course) =>
                  course.status === 'draft' || course.status === 'published',
              ),
            );
            setStatus(null);
          }
        })
        .catch((failure) => {
          if (active) fail(failure);
        });
    }
    return () => {
      active = false;
      controller.abort();
      connection.current?.close();
    };
  }, [schoolId, boardId]);
  async function operation(op) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await connection.current.operation(state.epoch, op);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }
  async function grant(studentId, canEdit) {
    const previous = state;
    setState((current) => ({
      ...current,
      editors: current.editors.map((student) =>
        student.studentId === studentId ? { ...student, canEdit } : student,
      ),
    }));
    setBusy(true);
    try {
      await boardRequest(
        'shared-boards/' + schoolId + '/' + boardId + '/editors/' + studentId,
        { canEdit },
        'PUT',
      );
    } catch (failure) {
      setState(previous);
      fail(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="school-section board-page">
      <PageHeader title={state?.title || translate('sharedBoards')} description={translate('boardSharedHint')} backHref={boardId ? '/schools/' + schoolId + '/shared-boards' : '/schools'} backLabel={translate(boardId ? 'sharedBoards' : 'returnToSchools')} />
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
      {notice && <p>{translate(notice)}</p>}
      {snapshot && (
        <p>
          <a
            href={'/api/resources/' + schoolId + '/' + snapshot.resourceId}
            target="_blank"
            rel="noreferrer"
          >
            {translate('boardOpenSnapshot')}
          </a>{' '}
          ·{' '}
          <a
            href={
              '/schools/' +
              schoolId +
              '/courses/' +
              snapshot.courseId +
              '?lesson=' +
              snapshot.lessonId
            }
          >
            {translate('boardOpenLesson')}
          </a>
        </p>
      )}
      {!boardId && (
        <>
          {!status && !error && !boards.length && <EmptyState icon="sharedBoards" title={translate('boardSharedEmpty')} description={translate('boardSharedEmptyHelp')} />}
          <ul className="school-list">
            {boards.map((board) => (
              <li key={board.id}>
                <a href={'/schools/' + schoolId + '/shared-boards/' + board.id}>
                  <bdi>{board.title}</bdi>
                </a>
              </li>
            ))}
          </ul>
          {teaching && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                setBusy(true);
                void boardRequest('shared-boards/' + schoolId, {
                  courseId: form.get('courseId'),
                  title: form.get('title'),
                })
                  .then((board) =>
                    location.assign(
                      '/schools/' + schoolId + '/shared-boards/' + board.id,
                    ),
                  )
                  .catch(fail)
                  .finally(() => setBusy(false));
              }}
            >
              <label className="field">
                {translate('course')}
                <select name="courseId" required>
                  {courses.map((course) => (
                    <option value={course.id} key={course.id}>
                      {course.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {translate('boardTitle')}
                <input name="title" required maxLength={120} dir="auto" />
              </label>
              <button className="primary" disabled={busy || !courses.length}>
                {translate('boardCreateShared')}
              </button>
            </form>
          )}
        </>
      )}
      {state && (
        <>
          <p>{translate(state.canEdit ? 'boardEditor' : 'boardViewer')}</p>
          <BoardCanvas
            document={state.document}
            disabled={busy || !state.canEdit || status !== 'boardConnected'}
            onOperation={operation}
            onUndo={() => void operation({ type: 'undo' })}
          />
          {state.isTeacher && (
            <>
              <div className="board-toolbar">
                <button
                  disabled={busy || status !== 'boardConnected'}
                  onClick={() => {
                    if (confirm(translate('boardClearConfirm')))
                      void operation({ type: 'clear' });
                  }}
                >
                  {translate('boardClear')}
                </button>
                <button
                  disabled={busy || status !== 'boardConnected'}
                  onClick={() => {
                    setBusy(true);
                    void boardRequest(
                      'shared-boards/' +
                        schoolId +
                        '/' +
                        boardId +
                        '/snapshots',
                      {},
                    )
                      .then((result) => {
                        setSnapshot(result);
                        setNotice('boardSnapshotSaved');
                      })
                      .catch(fail)
                      .finally(() => setBusy(false));
                  }}
                >
                  {translate('boardSaveSnapshot')}
                </button>
              </div>
              <h2>{translate('boardEditors')}</h2>
              <ul className="school-list">
                {state.editors?.map((student) => (
                  <li key={student.studentId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={student.canEdit}
                        disabled={busy || status !== 'boardConnected'}
                        onChange={(event) =>
                          void grant(student.studentId, event.target.checked)
                        }
                      />
                      <bdi>{student.displayName}</bdi> ·{' '}
                      {translate('boardAllowEdit')}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
