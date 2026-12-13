import { useCallback, useEffect, useState } from 'react';
import { accountRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useFileSize } from '../courses/VideoPlayer.jsx';
import { downloadCourse, getOfflineManifest, listDownloads, removeCourse } from '../../offline/downloads.js';
import { getOfflineUser } from '../../offline/session-partition.js';
import { syncCompletions } from '../../offline/completion-queue.js';
import { EmptyState, PageHeader } from '../../app/ui.jsx';

export function DownloadCoursePanel({ course }) {
  const { translate } = useLocale();
  const size = useFileSize();
  const action = useSchoolAction();
  const [selected, setSelected] = useState([]);
  const [progress, setProgress] = useState();
  const [saved, setSaved] = useState();
  const user = getOfflineUser();
  async function check() {
    if (user) setSaved(await getOfflineManifest(user.userId, course.schoolId, course.id).catch(() => null));
  }
  useEffect(() => { void check(); }, [course.id]);
  return (
    <details className="school-section">
      <summary>{translate('offlineDownloadCourse')}</summary>
      <p>{translate('offlineDownloadHelp')}</p>
      <SchoolFeedback error={action.error} notice={action.notice} />
      {saved && <p>{translate('offlineReady')} · {translate('courseVersion')} {saved.version}</p>}
      <fieldset disabled={action.busy || Boolean(course.offline)}>
        <legend>{translate('offlineSelectFiles')}</legend>
        {course.resources.map((file) => {
          const bytes = file.renditions.length ? Math.min(...file.renditions.map(({ bytes }) => bytes)) : file.bytes;
          return <label key={file.id} className="school-check">
            <input type="checkbox" checked={selected.includes(file.id)} onChange={(event) => setSelected((previous) =>
              event.target.checked ? [...previous, file.id] : previous.filter((id) => id !== file.id))} />
            <bdi>{file.name}</bdi> · <bdi>{size(bytes)}</bdi>
          </label>;
        })}
      </fieldset>
      {progress && <p role="status">{translate('offlineDownloading')} {progress.total > 0
        ? Math.round(progress.received / progress.total * 100) + '%' : ''}</p>}
      <button disabled={action.busy || Boolean(course.offline)} onClick={() => void action.run(async () => {
        setProgress(1);
        try {
          const profile = await accountRequest('me');
          await downloadCourse({ userId: profile.userId, schoolId: course.schoolId, courseId: course.id,
            resourceIds: selected, onProgress: setProgress });
          await check();
        } finally { setProgress(undefined); }
      }, 'offlineDownloadDone')}>{translate(action.busy ? 'offlineDownloading' : 'offlineSaveSelection')}</button>
      <p><a href="/downloads">{translate('offlineDownloads')}</a></p>
    </details>
  );
}

export function DownloadsPage() {
  const { translate } = useLocale();
  const action = useSchoolAction();
  const load = useCallback(async () => {
    const user = getOfflineUser();
    if (!user) return { user: null, courses: [] };
    return { user, courses: await listDownloads(user.userId) };
  }, []);
  const { data, error, refresh } = useSchoolData(load);
  return (
    <>
      <PageHeader title={translate('offlineDownloads')} description={translate('offlineStorageHelp')} />
      <SchoolFeedback error={error ?? action.error} notice={action.notice} />
      {!data && !error && <p role="status">{translate('sending')}</p>}
      {error && <button type="button" onClick={refresh}>{translate('tryAgain')}</button>}
      {data && !data.user && <EmptyState icon="offlineDownloads" title={translate('downloadsSignIn')} description={translate('downloadsSignInHelp')}><a className="primary" href="/login">{translate('login')}</a></EmptyState>}
      {data?.user && <>
        <p dir="auto">{data.user.displayName}</p>
        <button disabled={action.busy} onClick={() => void action.run(async () => {
          await syncCompletions(data.user.userId);
          refresh();
        }, 'offlineSyncDone')}>{translate('offlineSync')}</button>
        {!data.courses.length && <EmptyState icon="offlineDownloads" title={translate('offlineEmpty')} description={translate('downloadsEmptyHelp')}><a href="/schools">{translate('returnToSchools')}</a></EmptyState>}
        <ul className="school-list downloads-list">
          {data.courses.map((course) => <li key={course.schoolId + course.id} className="school-section">
            <h2 dir="auto">{course.title}</h2>
            <p>{translate('courseVersion')} {course.version}</p>
            {course.missing && <p role="alert">{translate('offlineMissingFile')}</p>}
            <div className="school-actions">
              <a href={'/schools/' + course.schoolId + '/courses/' + course.id}>{translate('offlineOpen')}</a>
              <button className="button-danger" disabled={action.busy} onClick={() => {
                if (!window.confirm(translate('offlineConfirmRemove'))) return;
                void action.run(async () => { await removeCourse(data.user.userId, course.schoolId, course.id); refresh(); });
              }}>{translate('offlineRemove')}</button>
            </div>
          </li>)}
        </ul>
      </>}
    </>
  );
}
