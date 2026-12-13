import { quizRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { formatAssignmentDate } from '../assignments/assignment-date.js';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction } from '../schools/useSchoolData.js';
import { EmptyState } from '../../app/ui.jsx';

export function attemptUrl(quizUrl, attemptId) {
  return quizUrl + '/attempts/' + attemptId;
}

export function AttemptOutcome({ attempt }) {
  const { translate, language } = useLocale();
  const number = new Intl.NumberFormat(language);
  if (attempt.status === 'active') return <span>{translate('quizInProgress')}</span>;
  if (attempt.status === 'pending') return <span>{translate('quizPendingGrade')}</span>;
  return <><span>{translate('quizFinalScore')}</span> <bdi>{number.format(attempt.points)} / {number.format(attempt.maxPoints)}</bdi></>;
}

export function AttemptHistory({ attempts, teacher, url, timezone }) {
  const { translate, language } = useLocale();
  const number = new Intl.NumberFormat(language);
  return (
    <section className="school-section">
      <h2>{translate(teacher ? 'quizStudentAttempts' : 'quizYourAttempts')}</h2>
      {!attempts.length && <EmptyState icon="quizzes" title={translate('quizNoAttempts')} />}
      {attempts.length > 0 && <ul className="school-list activity-list">
        {attempts.map((attempt) => <li key={attempt.id} className="school-row">
          <a href={attemptUrl(url, attempt.id)}>
            {attempt.studentName && <><bdi>{attempt.studentName}</bdi>{' · '}</>}
            {translate('quizAttempt')} {number.format(attempt.number)}
          </a>
          <div>
            <time dateTime={attempt.startedAt}><bdi>{formatAssignmentDate(attempt.startedAt, timezone, language)}</bdi></time>
            {' · '}<AttemptOutcome attempt={attempt} />
          </div>
        </li>)}
      </ul>}
    </section>
  );
}

function ScoreForm({ question, path, onGrade }) {
  const { translate } = useLocale();
  const action = useSchoolAction();
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const points = Number(new FormData(event.currentTarget).get('points'));
      void action.run(async () => {
        onGrade(await quizRequest(path + '/grade', { questionId: question.id, points }));
      }, 'quizGradeSaved');
    }}>
      <SchoolFeedback error={action.error} notice={action.notice} />
      <label className="field">
        {translate('assignmentAwardedPoints')}
        <input key={question.awardedPoints ?? 'ungraded'} name="points" type="number" min="0" max={question.points}
          step="1" defaultValue={question.awardedPoints ?? ''} disabled={action.busy} required />
      </label>
      <div className="school-actions">
        <button type="submit" disabled={action.busy}>{translate('quizSaveGrade')}</button>
      </div>
    </form>
  );
}

function SubmittedAnswer({ question }) {
  const { translate } = useLocale();
  const { answer, options, type } = question;
  if (answer === null || answer === '' || (Array.isArray(answer) && answer.length === 0)) return <p>{translate('quizUnanswered')}</p>;
  if (type === 'boolean') return <p>{translate(answer ? 'quizTrue' : 'quizFalse')}</p>;
  if (type === 'written') return <p dir="auto" className="lesson-body">{answer}</p>;
  return <ul>{options.filter(({ id }) => answer.includes(id)).map(({ id, text }) => <li key={id}><bdi>{text}</bdi></li>)}</ul>;
}

export function QuizGradingPage({ attempt, path, teacher, onGrade }) {
  const { translate, language } = useLocale();
  const number = new Intl.NumberFormat(language);
  return (
    <>
      <p><AttemptOutcome attempt={attempt} /></p>
      {attempt.questions.map((question, index) => (
        <section className="school-section" key={question.id}>
          <h2>{translate('quizQuestion')} {number.format(index + 1)}</h2>
          <p dir="auto" className="lesson-body">{question.prompt}</p>
          <SubmittedAnswer question={question} />
          {question.awardedPoints !== null && <p>{translate('assignmentScore')} <bdi>{number.format(question.awardedPoints)} / {number.format(question.points)}</bdi></p>}
          {teacher && question.type === 'written' && question.answer?.trim() && (
            <ScoreForm question={question} path={path} onGrade={onGrade} />
          )}
        </section>
      ))}
    </>
  );
}
