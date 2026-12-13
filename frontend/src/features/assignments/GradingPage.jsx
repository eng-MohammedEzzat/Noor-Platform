import { assignmentLimits } from '@learning/contracts/assignments';
import { assignmentRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction } from '../schools/useSchoolData.js';
import { SubmissionEvidence } from './SubmissionEvidence.jsx';
import { EmptyState } from '../../app/ui.jsx';

function GradeForm({ submission, path, maxPoints, refresh }) {
  const { translate } = useLocale();
  const action = useSchoolAction();

  function grade(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void action.run(async () => {
      await assignmentRequest(path + '/submissions/' + submission.id + '/grade', {
        points: Number(fields.get('points')), feedback: fields.get('feedback'),
      });
      refresh();
    }, 'assignmentGradeSaved');
  }

  return (
    <form onSubmit={grade}>
      <SchoolFeedback error={action.error} notice={action.notice} />
      <fieldset className="course-edit-fields assignment-fields" disabled={action.busy}>
        <label className="field">
          {translate('assignmentAwardedPoints')}
          <input name="points" type="number" min="0" max={maxPoints} step="1" required defaultValue={submission.points ?? ''} />
        </label>
        <label className="field">
          {translate('assignmentFeedback')}
          <textarea name="feedback" dir="auto" maxLength={assignmentLimits.feedback} defaultValue={submission.feedback ?? ''} />
        </label>
        <div className="school-actions"><button type="submit" className="primary">{translate('assignmentSaveGrade')}</button></div>
      </fieldset>
    </form>
  );
}

export function GradingPage({ submissions, path, timezone, maxPoints, refresh }) {
  const { translate } = useLocale();
  const byStudent = new Map();
  for (const submission of submissions) {
    if (!byStudent.has(submission.studentId)) byStudent.set(submission.studentId, []);
    byStudent.get(submission.studentId).push(submission);
  }
  const gradingProps = { path, timezone, maxPoints, refresh };
  return (
    <section className="school-section">
      <h2>{translate('assignmentSubmissions')}</h2>
      {submissions.length === 0 && <EmptyState icon="assignments" title={translate('assignmentNoSubmissions')} />}
      {[...byStudent].map(([studentId, [latest, ...history]]) => (
        <article className="school-section" key={studentId}>
          <h3 dir="auto">{latest.studentName}</h3>
          <GradeableSubmission key={latest.id} submission={latest} {...gradingProps} />
          {history.length > 0 && (
            <details className="school-section">
              <summary>{translate('assignmentSubmissionHistory')}</summary>
              {history.map((submission) => (
                <div className="school-section" key={submission.id}>
                  <GradeableSubmission submission={submission} {...gradingProps} />
                </div>
              ))}
            </details>
          )}
        </article>
      ))}
    </section>
  );
}

function GradeableSubmission({ submission, path, timezone, maxPoints, refresh }) {
  const { translate } = useLocale();
  return (
    <>
      <SubmissionEvidence submission={submission} path={path} timezone={timezone} maxPoints={maxPoints} />
      <details>
        <summary>{translate('assignmentGrade')}</summary>
        <GradeForm submission={submission} path={path} maxPoints={maxPoints} refresh={refresh} />
      </details>
    </>
  );
}
