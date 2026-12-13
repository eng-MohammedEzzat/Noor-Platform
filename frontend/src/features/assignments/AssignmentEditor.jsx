import { useCallback, useState } from 'react';
import { assignmentLimits } from '@learning/contracts/assignments';
import { ApiRequestError, assignmentRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { deadlineInput, deadlineInstant, formatAssignmentDate } from './assignment-date.js';
import { EmptyState, PageHeader } from '../../app/ui.jsx';

export function AssignmentDeadline({ dueAt, timezone }) {
  const { language, translate } = useLocale();
  if (!dueAt) return translate('assignmentNoDeadline');
  return (
    <>
      {translate('assignmentDeadline')} <time dateTime={dueAt}><bdi>{formatAssignmentDate(dueAt, timezone, language)}</bdi></time>
      {' '}(<bdi>{timezone}</bdi>)
    </>
  );
}

export function AssignmentEditor({ assignment, path, timezone, onSaved }) {
  const { translate } = useLocale();
  const action = useSchoolAction();
  const [allowText, setAllowText] = useState(assignment?.allowText ?? true);
  const [allowBoard, setAllowBoard] = useState(assignment?.allowBoard ?? false);
  const [allowFiles, setAllowFiles] = useState(assignment?.allowFiles ?? false);
  const initialDate = deadlineInput(assignment?.dueAt, timezone);

  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void action.run(async () => {
      if (!allowText && !allowFiles && !allowBoard) throw new ApiRequestError('assignmentChooseFormat', 400);
      const date = fields.get('dueAt');
      const dueAt = date ? (date === initialDate ? assignment.dueAt : deadlineInstant(date, timezone)) : null;
      if (date && !dueAt) throw new ApiRequestError('assignmentInvalidDeadline', 400);
      const saved = await assignmentRequest(assignment ? path + '/edit' : path, {
        title: fields.get('title'), instructions: fields.get('instructions'),
        maxPoints: Number(fields.get('maxPoints')), dueAt, allowText, allowFiles, allowBoard,
      });
      onSaved(saved);
    }, 'assignmentSaved');
  }

  return (
    <form onSubmit={save} aria-busy={action.busy}>
      <SchoolFeedback error={action.error} notice={action.notice} />
      <fieldset className="course-edit-fields assignment-fields" disabled={action.busy}>
        <label className="field">
          {translate('assignmentTitle')}
          <input name="title" dir="auto" required maxLength={assignmentLimits.title} defaultValue={assignment?.title} />
        </label>
        <label className="field">
          {translate('assignmentInstructions')}
          <textarea name="instructions" dir="auto" required maxLength={assignmentLimits.instructions} defaultValue={assignment?.instructions} />
        </label>
        <label className="field">
          {translate('assignmentMaxPoints')}
          <input name="maxPoints" type="number" min="1" max={assignmentLimits.maxPoints} step="1" required defaultValue={assignment?.maxPoints ?? 10} />
        </label>
        <label className="field">
          <span>{translate('assignmentOptionalDeadline')} (<bdi>{timezone}</bdi>)</span>
          <input name="dueAt" type="datetime-local" dir="ltr" defaultValue={initialDate} />
        </label>
        <fieldset>
          <legend>{translate('assignmentFormats')}</legend>
          <label className="school-check">
            <input type="checkbox" checked={allowText} onChange={(event) => setAllowText(event.target.checked)} />
            {translate('assignmentAllowText')}
          </label>
          <label className="school-check">
            <input type="checkbox" checked={allowFiles} onChange={(event) => setAllowFiles(event.target.checked)} />
            {translate('assignmentAllowFiles')}
          </label>
          <label className="school-check"><input type="checkbox" checked={allowBoard} onChange={(event) => setAllowBoard(event.target.checked)} />{translate('assignmentAllowBoard')}</label>
        </fieldset>
        <div className="school-actions">
          <button type="submit" className="primary">{translate(assignment ? 'assignmentSave' : 'assignmentCreate')}</button>
        </div>
      </fieldset>
    </form>
  );
}

export function AssignmentList({ coursePath }) {
  const { translate } = useLocale();
  const [schoolId, courseId] = coursePath.split('/');
  const courseUrl = '/schools/' + schoolId + '/courses/' + courseId;
  const listUrl = courseUrl + '/assignments';
  const load = useCallback((signal) => assignmentRequest(coursePath, undefined, signal), [coursePath]);
  const { data, error, refresh } = useSchoolData(load);
  const teacher = data?.role === 'teacher';
  return (
    <>
      <PageHeader title={translate('assignments')} description={translate('assignmentsWorkspaceIntro')} backHref={courseUrl + (teacher ? '/edit' : '')} backLabel={translate('assignmentBackToCourse')} />
      <SchoolFeedback error={error} notice={!data && !error ? 'sending' : undefined} />
      {error && <button type="button" onClick={refresh}>{translate('tryAgain')}</button>}
      {data?.assignments.length === 0 && <EmptyState icon="assignments" title={translate('assignmentListEmpty')} description={translate(teacher ? 'assignmentEmptyTeacher' : 'activityEmptyStudent')} />}
      {data?.assignments.length > 0 && (
        <ul className="school-list activity-list">
          {data.assignments.map((assignment) => (
            <li key={assignment.id} className="school-row">
              <a href={listUrl + '/' + assignment.id}><bdi>{assignment.title}</bdi></a>
              <span className="activity-meta"><AssignmentDeadline dueAt={assignment.dueAt} timezone={data.timezone} />
                {assignment.closed && ' · ' + translate('assignmentSubmissionsClosed')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {teacher && (
        <details className="school-section">
          <summary>{translate('assignmentNew')}</summary>
          <AssignmentEditor path={coursePath} timezone={data.timezone} onSaved={({ id }) => location.assign(listUrl + '/' + id)} />
        </details>
      )}
    </>
  );
}
