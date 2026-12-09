import { useLocale } from '../../i18n/provider.jsx';
import { formatAssignmentDate } from './assignment-date.js';

export function attachmentUrl(path, id) {
  return '/api/assignments/' + path + '/attachments/' + id;
}

export function SubmissionEvidence({ submission, path, timezone, maxPoints }) {
  const { language, translate } = useLocale();
  const number = new Intl.NumberFormat(language);
  return (
    <>
      <p>{translate('assignmentRevision')} <bdi>{number.format(submission.revision)}</bdi>{' · '}
        <time dateTime={submission.submittedAt}><bdi>{formatAssignmentDate(submission.submittedAt, timezone, language)}</bdi></time>
        {' '}(<bdi>{timezone}</bdi>){submission.late && ' · ' + translate('assignmentLate')}
      </p>
      {submission.text && <p className="lesson-body" dir="auto">{submission.text}</p>}
      {submission.boardSnapshotIds?.map((id) => <p key={id}><a href={'/api/assignments/' + path + '/board-snapshots/' + id} target="_blank" rel="noreferrer">{translate('assignmentBoardSnapshot')}</a></p>)}
      {submission.attachments?.length > 0 && (
        <ul className="school-list">
          {submission.attachments.map(({ id, name }) => (
            <li key={id}><a href={attachmentUrl(path, id)} download><bdi>{name}</bdi></a></li>
          ))}
        </ul>
      )}
      <p>{submission.points == null ? translate('assignmentPendingGrade') : (
        <>{translate('assignmentScore')} <bdi>{number.format(submission.points)} / {number.format(maxPoints)}</bdi></>
      )}</p>
      {submission.feedback && (
        <>
          <h4>{translate('assignmentFeedback')}</h4>
          <p className="lesson-body" dir="auto">{submission.feedback}</p>
        </>
      )}
    </>
  );
}
