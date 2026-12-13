import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { assignmentLimits } from '@learning/contracts/assignments';
import { resourceFormats } from '@learning/contracts/resources';
import { ApiRequestError, accountRequest, assignmentRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { PageHeader } from '../../app/ui.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { AssignmentDeadline, AssignmentEditor } from './AssignmentEditor.jsx';
import { GradingPage } from './GradingPage.jsx';
import { attachmentUrl, SubmissionEvidence } from './SubmissionEvidence.jsx';

import { listLocalBoards, syncPersonalBoard } from '../../offline/board-store.js';
import { requireOfflineUser } from '../../offline/session-partition.js';
import { boardRequest } from '../boards/board-model.js';

const formats = Object.entries(resourceFormats).filter(([mime]) => !mime.startsWith('video/'));
const acceptedFiles = formats.flatMap(([, extensions]) => extensions).join(',');

async function uploadAttachment(path, file, signal) {
  const filename = file.name.toLowerCase();
  const mime = formats.find(([, extensions]) => extensions.some((extension) => filename.endsWith(extension)))?.[0];
  if (!mime) throw new ApiRequestError('resourceTypeUnsupported', 415);
  const response = await fetch('/api/assignments/' + path + '/attachments', {
    method: 'POST', body: file, credentials: 'same-origin', signal,
    headers: { 'X-Learning-Request': '1', 'Content-Type': mime, 'X-Learning-Filename': encodeURIComponent(file.name) },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new ApiRequestError(result?.messageKey ?? 'unexpectedError', response.status);
  return result;
}

function DraftAttachments({ attachments, path, remove }) {
  const { translate } = useLocale();
  if (!attachments.length) return null;
  return (
    <ul className="school-list">
      {attachments.map(({ id, name }) => (
        <li key={id} className="school-row">
          <a href={attachmentUrl(path, id)} download><bdi>{name}</bdi></a>
          {remove && <button type="button" aria-label={translate('assignmentRemoveFile') + ' ' + name} onClick={() => remove(id)}>
            {translate('assignmentRemoveFile')}
          </button>}
        </li>
      ))}
    </ul>
  );
}

function SubmissionForm({ assignment, draft, latest, path, onSubmitted }) {
  const { translate } = useLocale();
  const action = useSchoolAction();
  const [text, setText] = useState(draft?.text ?? '');
  const [boardSnapshotIds, setBoardSnapshotIds] = useState(draft?.boardSnapshotIds ?? []);
  const [boards, setBoards] = useState([]);
  const [boardUserId, setBoardUserId] = useState();
  const [boardLoadError, setBoardLoadError] = useState();
  const [selectedBoard, setSelectedBoard] = useState('');
  const schoolId = path.split('/')[0];
  useEffect(() => {
    if (!assignment.allowBoard) return;
    const controller = new AbortController();
    async function loadBoards() {
      const profile = await accountRequest('me', undefined, controller.signal);
      const remote = await boardRequest('boards/' + schoolId, undefined, 'GET', controller.signal);
      const local = await listLocalBoards(profile.userId, schoolId);
      const available = new Map(remote.boards.map((board) => [board.id, board]));
      for (const row of local) available.set(row.document.id, row.document);
      if (!controller.signal.aborted) {
        setBoardUserId(profile.userId);
        setBoards([...available.values()]);
      }
    }
    void loadBoards().catch((error) => {
      if (!controller.signal.aborted) setBoardLoadError(error.message || 'unexpectedError');
    });
    return () => controller.abort();
  }, [schoolId, assignment.allowBoard]);
  const [attachments, setAttachments] = useState(draft?.attachments ?? []);
  const fileHelpId = useId();
  const pendingSubmission = useRef();
  const activeUpload = useRef();
  useEffect(() => () => activeUpload.current?.abort(), []);

  function upload(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = '';
    if (!file) return;
    const controller = new AbortController();
    activeUpload.current = controller;
    void action.run(async () => {
      try {
        const attachment = await uploadAttachment(path, file, controller.signal);
        setAttachments((current) => [...current, attachment]);
      } finally {
        activeUpload.current = undefined;
      }
    }, 'assignmentFileAdded');
  }

  function answer() {
    return {
      boardSnapshotIds: assignment.allowBoard ? boardSnapshotIds : [],
      text: assignment.allowText ? text : '',
      attachmentIds: assignment.allowFiles ? attachments.map(({ id }) => id) : [],
    };
  }

  function saveDraft() {
    void action.run(() => assignmentRequest(path + '/draft', answer()), 'draftSaved');
  }

  function submit(event) {
    event.preventDefault();
    const body = answer();
    void action.run(async () => {
      if (!body.text.trim() && !body.attachmentIds.length && !body.boardSnapshotIds.length) throw new ApiRequestError('assignmentAnswerRequired', 400);
      const payload = JSON.stringify(body);
      if (pendingSubmission.current?.payload !== payload) pendingSubmission.current = { payload, key: crypto.randomUUID() };
      await assignmentRequest(path + '/submit', { ...body, requestKey: pendingSubmission.current.key });
      pendingSubmission.current = undefined;
      setText('');
      setAttachments([]);
      setBoardSnapshotIds([]);
      onSubmitted();
    }, 'assignmentSubmitted');
  }

  return (
    <form onSubmit={submit}>
      <SchoolFeedback error={action.error} notice={action.notice} />
      <fieldset className="course-edit-fields assignment-fields" disabled={action.busy}>
        {assignment.allowText && (
          <label className="field">
            {translate('assignmentAnswerText')}
            <textarea dir="auto" value={text} maxLength={assignmentLimits.text} onChange={(event) => setText(event.target.value)} />
          </label>
        )}
        {assignment.allowFiles && (
          <>
            <DraftAttachments attachments={attachments} path={path} remove={(id) => setAttachments((current) => current.filter((file) => file.id !== id))} />
            {attachments.length < assignmentLimits.attachments && (
              <div className="field">
                <label htmlFor={fileHelpId + '-input'}>{translate('assignmentAddFile')}</label>
                <input id={fileHelpId + '-input'} type="file" aria-describedby={fileHelpId} accept={acceptedFiles} onChange={upload} />
                <small id={fileHelpId}>{translate('assignmentFileFormats')}</small>
              </div>
            )}
          </>
        )}
        {assignment.allowBoard && <fieldset>
          <legend>{translate('assignmentBoardOptional')}</legend>
          <SchoolFeedback error={boardLoadError} />
          <p><a href={'/schools/' + schoolId + '/boards'}>{translate('personalBoards')}</a></p>
          <label className="field">{translate('assignmentChooseBoard')}
            <select value={selectedBoard} onChange={(e) => setSelectedBoard(e.target.value)}><option value="">—</option>{boards.map((b) => <option key={b.id} value={b.id}>{b.id.slice(0, 8)}</option>)}</select>
          </label>
          <button type="button" disabled={!selectedBoard || boardSnapshotIds.length + attachments.length >= assignmentLimits.attachments} onClick={() => void action.run(async () => {
            requireOfflineUser(boardUserId);
            const synchronized = await syncPersonalBoard(boardUserId, schoolId, selectedBoard);
            requireOfflineUser(boardUserId);
            const snapshotBoardId = synchronized?.conflictCopyId || synchronized?.boardId || selectedBoard;
            const result = await boardRequest('boards/' + schoolId + '/' + snapshotBoardId + '/snapshots', {});
            requireOfflineUser(boardUserId);
            if (snapshotBoardId !== selectedBoard) {
              setBoards((current) => current.map((board) => board.id === selectedBoard ? { ...board, id: snapshotBoardId } : board));
              setSelectedBoard(snapshotBoardId);
            }
            setBoardSnapshotIds((current) => [...current, result.snapshotId]);
          })}>{translate('assignmentAttachSnapshot')}</button>
          {boardSnapshotIds.map((id) => <p key={id}><a href={'/api/boards/' + schoolId + '/snapshots/' + id + '/image'} target="_blank" rel="noreferrer">{translate('assignmentBoardSnapshot')}</a>{' '}<button type="button" onClick={() => setBoardSnapshotIds((current) => current.filter((x) => x !== id))}>{translate('assignmentRemoveFile')}</button></p>)}
        </fieldset>}
        <div className="school-actions">
          <button type="button" onClick={saveDraft}>{translate('saveDraft')}</button>
          <button type="submit" className="primary">{translate(latest ? 'assignmentReplace' : 'assignmentSubmit')}</button>
        </div>
      </fieldset>
    </form>
  );
}

function StudentAssignment({ data, path, refresh }) {
  const { translate } = useLocale();
  const { assignment, draft, submissions, timezone, canSubmit } = data;
  const [latest, ...history] = submissions;
  return (
    <>
      <section className="school-section">
        <h2>{translate('assignmentYourWork')}</h2>
        {canSubmit ? <SubmissionForm assignment={assignment} draft={draft} latest={latest} path={path} onSubmitted={refresh} /> : (
          <>
            <p>{translate(assignment.closed ? 'assignmentClosed' : 'assignmentReplacementClosed')}</p>
            {(draft?.text || draft?.attachments?.length > 0) && (
              <>
                <h3>{translate('draft')}</h3>
                {draft.text && <p className="lesson-body" dir="auto">{draft.text}</p>}
                <DraftAttachments attachments={draft.attachments ?? []} path={path} />
              </>
            )}
          </>
        )}
      </section>
      {latest && (
        <section className="school-section">
          <h2>{translate('assignmentLatestSubmission')}</h2>
          <SubmissionEvidence submission={latest} path={path} timezone={timezone} maxPoints={assignment.maxPoints} />
          {history.length > 0 && (
            <details className="school-section">
              <summary>{translate('assignmentSubmissionHistory')}</summary>
              {history.map((submission) => (
                <article className="school-section" key={submission.id}>
                  <SubmissionEvidence submission={submission} path={path} timezone={timezone} maxPoints={assignment.maxPoints} />
                </article>
              ))}
            </details>
          )}
        </section>
      )}
    </>
  );
}

function AssignmentManagement({ assignment, path, timezone, refresh }) {
  const { translate } = useLocale();
  const action = useSchoolAction();
  return (
    <section className="school-section">
      <SchoolFeedback error={action.error} notice={action.notice} />
      <button type="button" disabled={action.busy} onClick={() => void action.run(async () => {
        await assignmentRequest(path + '/state', { closed: !assignment.closed });
        refresh();
      }, assignment.closed ? 'assignmentReopenedNotice' : 'assignmentClosedNotice')}>
        {translate(assignment.closed ? 'assignmentReopen' : 'assignmentClose')}
      </button>
      <details className="school-section">
        <summary>{translate('assignmentEdit')}</summary>
        <AssignmentEditor assignment={assignment} path={path} timezone={timezone} onSaved={refresh} />
      </details>
    </section>
  );
}

export function AssignmentPage({ coursePath, assignmentId }) {
  const { language, translate } = useLocale();
  const path = coursePath + '/' + assignmentId;
  const [schoolId, courseId] = coursePath.split('/');
  const load = useCallback((signal) => assignmentRequest(path, undefined, signal), [path]);
  const { data, error, refresh } = useSchoolData(load);
  const { assignment, timezone } = data ?? {};
  return (
    <>
      <PageHeader title={assignment?.title ?? translate('assignments')} description={translate('assignmentDetailIntro')} backHref={'/schools/' + schoolId + '/courses/' + courseId + '/assignments'} backLabel={translate('assignmentBackToList')} />
      <SchoolFeedback error={error} notice={!data && !error ? 'sending' : undefined} />
      {error && <button type="button" onClick={refresh}>{translate('tryAgain')}</button>}
      {assignment && (
        <>
          <p><AssignmentDeadline dueAt={assignment.dueAt} timezone={timezone} />{' · '}
            {translate('assignmentMaxPoints')} <bdi>{new Intl.NumberFormat(language).format(assignment.maxPoints)}</bdi>
            {assignment.closed && ' · ' + translate('assignmentSubmissionsClosed')}
          </p>
          <p className="lesson-body" dir="auto">{assignment.instructions}</p>
          {data.role === 'teacher' ? (
            <>
              <AssignmentManagement assignment={assignment} path={path} timezone={timezone} refresh={refresh} />
              <GradingPage submissions={data.submissions} path={path} timezone={timezone} maxPoints={assignment.maxPoints} refresh={refresh} />
            </>
          ) : <StudentAssignment data={data} path={path} refresh={refresh} />}
        </>
      )}
    </>
  );
}
