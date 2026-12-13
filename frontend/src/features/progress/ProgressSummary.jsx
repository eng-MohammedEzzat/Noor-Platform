import { useLocale } from '../../i18n/provider.jsx';
import { EmptyState } from '../../app/ui.jsx';

export function ProgressContext({ summary }) {
  const { translate, language } = useLocale();
  const number = new Intl.NumberFormat(language);
  return (
    <>
      <p className="progress-timestamp">
        {translate('progressVersion')} {number.format(summary.version)} ·{' '}
        <time dateTime={summary.asOf}>
          {new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
            new Date(summary.asOf),
          )}
        </time>
      </p>
      <details className="progress-help">
        <summary>{translate('progressHowCalculated')}</summary>
        <p className="progress-explanation">{translate('progressLessonHelp')}</p>
        <p className="progress-explanation">{translate('progressScoreHelp')}</p>
      </details>
    </>
  );
}

export function ProgressSummary({ summary, coursePath }) {
  const { translate, language } = useLocale();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const percentage = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 });
  const percent = (value) =>
    value === null ? translate('progressNoPercentage') : percentage.format(value / 100);
  const url = '/schools/' + coursePath.split('/')[0] + '/courses/' + coursePath.split('/')[1];
  return (
    <>
      <dl className="progress-metrics">
        <div>
          <dt>{translate('progressLessons')}</dt>
          <dd>
            <bdi>
              {number.format(summary.completedLessons)} / {number.format(summary.availableLessons)}
            </bdi>
            <small>{percent(summary.completionPercentage)}</small>
          </dd>
          {summary.availableLessons > 0 && (
            <progress
              aria-label={translate('progressLessons')}
              value={summary.completedLessons}
              max={summary.availableLessons}
            />
          )}
        </div>
        <div>
          <dt>{translate('progressGrade')}</dt>
          <dd>
            <bdi>
              {number.format(summary.earnedPoints)} / {number.format(summary.possiblePoints)}
            </bdi>
            <small>{percent(summary.gradePercentage)}</small>
          </dd>
        </div>
        <div>
          <dt>{translate('progressPending')}</dt>
          <dd>{number.format(summary.pendingActivities)}</dd>
        </div>
      </dl>
      {!summary.activities.length && (
        <EmptyState icon="progressTitle" title={translate('progressNoActivities')} />
      )}
      <ul className="school-list activity-list">
        {summary.activities.map((activity) => (
          <li key={activity.type + activity.id}>
            <a href={url + '/' + (activity.type === 'quiz' ? 'quizzes' : 'assignments') + '/' + activity.id}>
              <bdi>{activity.title}</bdi>
            </a>
            {' · '}
            {translate('progress_' + activity.state)}
            {activity.state === 'graded' && (
              <>
                {' '}
                ·{' '}
                <bdi>
                  {number.format(activity.points)} / {number.format(activity.maxPoints)}
                </bdi>
              </>
            )}
            {activity.attemptNumber && (
              <>
                {' '}
                · {translate('quizAttempt')} {number.format(activity.attemptNumber)}
              </>
            )}
            {activity.hasPendingAttempt && <> · {translate('progressPendingAttempt')}</>}
          </li>
        ))}
      </ul>
    </>
  );
}
