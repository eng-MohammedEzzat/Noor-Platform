import { useCallback, useEffect, useState } from 'react';
import { progressRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { ClassProgress } from './ClassProgress.jsx';
import { getOfflineUser } from '../../offline/session-partition.js';
import { queueCompletion, queuedLessonIds } from '../../offline/completion-queue.js';

export function ProgressSummary({ summary, coursePath }) {
  const { translate, language } = useLocale();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const percent = (value) => value === null ? translate('progressNoPercentage') : number.format(value) + '%';
  const url = '/schools/' + coursePath.split('/')[0] + '/courses/' + coursePath.split('/')[1];
  return (
    <>
      <p>{translate('progressLessons')} <bdi>{number.format(summary.completedLessons)} / {number.format(summary.availableLessons)}</bdi> · {percent(summary.completionPercentage)}</p>
      {summary.availableLessons > 0 && <progress aria-label={translate('progressLessons')} value={summary.completedLessons} max={summary.availableLessons} />}
      <p>{translate('progressGrade')} <bdi>{number.format(summary.earnedPoints)} / {number.format(summary.possiblePoints)}</bdi> · {percent(summary.gradePercentage)}</p>
      <p>{translate('progressPending')} {number.format(summary.pendingActivities)}</p>
      <p>{translate('progressVersion')} {number.format(summary.version)} · <time dateTime={summary.asOf}>{new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(summary.asOf))}</time></p>
      <p>{translate('progressLessonHelp')}</p>
      <p>{translate('progressScoreHelp')}</p>
      <ul className="school-list">
        {summary.activities.map((activity) => <li key={activity.type + activity.id}>
          <a href={url + '/' + (activity.type === 'quiz' ? 'quizzes' : 'assignments') + '/' + activity.id}><bdi>{activity.title}</bdi></a>
          {' · '}{translate('progress_' + activity.state)}
          {activity.state === 'graded' && <> · <bdi>{number.format(activity.points)} / {number.format(activity.maxPoints)}</bdi></>}
          {activity.attemptNumber && <> · {translate('quizAttempt')} {number.format(activity.attemptNumber)}</>}
          {activity.hasPendingAttempt && <> · {translate('progressPendingAttempt')}</>}
        </li>)}
      </ul>
    </>
  );
}

export function LessonCompletion({ schoolId, courseId, lessonId }) {
  const { translate } = useLocale();
  const path = schoolId + '/' + courseId;
  const load = useCallback((signal) => progressRequest(path, undefined, signal), [path]);
  const { data, error, refresh } = useSchoolData(load);
  const action = useSchoolAction();
  const [localCompleted, setLocalCompleted] = useState(false);
  const user = getOfflineUser();
  useEffect(() => {
    setLocalCompleted(false);
    let active = true;
    if (user) queuedLessonIds(user.userId, schoolId, courseId).then((ids) => {
      if (active) setLocalCompleted(ids.includes(lessonId));
    }).catch(() => {});
    return () => { active = false; };
  }, [lessonId, courseId, schoolId]);
  if (data?.role === 'teacher') return null;
  const completed = localCompleted || data?.completedLessonIds?.includes(lessonId);
  return (
    <div className="school-section">
      <SchoolFeedback error={action.error ?? (navigator.onLine ? error : undefined)} notice={action.notice} />
      {(data || user) && <button disabled={completed || action.busy} onClick={() => void action.run(async () => {
        const id = crypto.randomUUID();
        try {
          await progressRequest(path + '/lessons/' + lessonId + '/complete', { eventId: id });
          setLocalCompleted(true);
          refresh();
        } catch (failure) {
          if (!user || failure.status) throw failure;
          await queueCompletion({ id, userId: user.userId, schoolId, courseId, lessonId });
          setLocalCompleted(true);
        }
      })}>{translate(completed ? 'progressLessonCompleted' : 'progressMarkComplete')}</button>}
    </div>
  );
}

export function StudentProgress({ schoolId, courseId }) {
  const { translate } = useLocale();
  const coursePath = schoolId + '/' + courseId;
  const load = useCallback((signal) => progressRequest(coursePath, undefined, signal), [coursePath]);
  const { data, error, refresh } = useSchoolData(load);
  return (
    <>
      <p><a href={'/schools/' + schoolId + '/courses/' + courseId + (data?.role === 'teacher' ? '/edit' : '')}>{translate('assignmentBackToCourse')}</a></p>
      <h1>{translate('progressTitle')}</h1>
      <SchoolFeedback error={error} notice={!error && !data ? 'sending' : undefined} />
      <button onClick={refresh}>{translate('progressRefresh')}</button>
      {data && <><h2 dir="auto">{data.title}</h2>{data.role === 'teacher'
        ? <ClassProgress students={data.students} coursePath={coursePath} />
        : <ProgressSummary summary={data} coursePath={coursePath} />}</>}
    </>
  );
}
