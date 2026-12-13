import { useCallback, useEffect, useState } from 'react';
import { progressRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { ClassProgress } from './ClassProgress.jsx';
import { getOfflineUser } from '../../offline/session-partition.js';
import { queueCompletion, queuedLessonIds } from '../../offline/completion-queue.js';
import { ProgressContext, ProgressSummary } from './ProgressSummary.jsx';
import { PageHeader } from '../../app/ui.jsx';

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
  const { data, error, refresh, loading } = useSchoolData(load);
  return (
    <>
      <PageHeader title={translate('progressTitle')} description={translate('progressWorkspaceIntro')} backHref={'/schools/' + schoolId + '/courses/' + courseId + (data?.role === 'teacher' ? '/edit' : '')} backLabel={translate('assignmentBackToCourse')}><button type="button" disabled={loading} onClick={refresh}>{translate('progressRefresh')}</button></PageHeader>
      <SchoolFeedback error={error} notice={loading ? 'refreshingProgress' : undefined} />
      {data && <><h2 dir="auto">{data.title}</h2><ProgressContext summary={data} />{data.role === 'teacher'
        ? <ClassProgress students={data.students} coursePath={coursePath} />
        : <ProgressSummary summary={data} coursePath={coursePath} />}</>}
    </>
  );
}
