import { useEffect, useState } from 'react';
import { accountRequest, schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { CourseList } from '../courses/CourseList.jsx';
import { ClassesPage } from './ClassesPage.jsx';
import { RequestsPage } from './RequestsPage.jsx';
import { SchoolFeedback } from './SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from './useSchoolData.js';

const invitationPreference = 'learning-teacher-invitation';

async function loadWorkspace(signal) {
  const [directory, access] = await Promise.all([
    schoolRequest('directory', undefined, signal),
    schoolRequest('me', undefined, signal),
  ]);
  return { directory, access };
}

export function SchoolChooser() {
  const { translate } = useLocale();
  const { data, error, refresh } = useSchoolData(loadWorkspace);
  const action = useSchoolAction();
  const school = data?.directory[0];
  const membership = data?.access.memberships.find(({ id }) => id === school?.id);
  const activeSchool = membership?.status === 'active' ? membership : null;
  const requestStatus = data?.access.requests.find(({ schoolId }) => schoolId === school?.id)?.status;
  const [section, setSection] = useState('classes');

  return (
    <div className="school-dashboard">
      <SchoolFeedback error={error ?? action.error} notice={action.notice ?? (!data && !error ? 'sending' : undefined)} />
      {data && (
        <>
          {activeSchool && (
            <>
              <header className="dashboard-heading">
                <span className="dashboard-kicker">{translate('schools')}</span>
                <h1 id="workspace-heading"><bdi>{activeSchool.name}</bdi></h1>
                <p>{translate(activeSchool.role === 'admin' ? 'dashboardIntroAdmin' : activeSchool.role === 'teacher' ? 'dashboardIntroTeacher' : 'dashboardIntroStudent')}</p>
              </header>
              {activeSchool.role === 'admin' && (
                <div className="school-tabs" role="group" aria-label={translate('schoolWorkspace')}>
                  <button type="button" aria-pressed={section === 'classes'} onClick={() => setSection('classes')}>{translate('classes')}</button>
                  <button type="button" aria-pressed={section === 'requests'} onClick={() => setSection('requests')}>{translate('enrollmentRequests')}</button>
                </div>
              )}
              <SchoolWorkspace school={activeSchool} section={section} />
            </>
          )}
          {!activeSchool && (
            <section className="school-section enrollment-card">
              <span className="dashboard-kicker">{translate('schools')}</span>
              <h1>{school?.name ?? translate('noSchools')}</h1>
              <p>{translate('requestAccessHelp')}</p>
              {requestStatus ? <p role="status">{translate(requestStatus)}</p> : school && (
                <button type="button" className="primary" disabled={action.busy} onClick={() => void action.run(async () => {
                  await schoolRequest(school.id + '/requests', {});
                  refresh();
                }, 'requestSent')}>{translate('requestAccess')}</button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function SchoolWorkspace({ school, section }) {
  const { translate } = useLocale();
  if (school.role === 'admin' && section === 'requests') return <RequestsPage schoolId={school.id} />;
  return (
    <div className={'dashboard-grid' + (school.role === 'admin' ? ' dashboard-grid-admin' : '')}>
      {school.role !== 'admin' && <CourseList schoolId={school.id} teaching={school.role === 'teacher'} />}
      <aside className="dashboard-tools" aria-labelledby="dashboard-tools-heading">
        <h2 id="dashboard-tools-heading">{translate('quickAccess')}</h2>
        <nav className="school-tool-links" aria-label={translate('workspaceNavigation')}>
          <a href={'/schools/'+school.id+'/meetings'}><strong>{translate('meetings')}</strong><span>{translate('meetingsHint')}</span></a>
          <a href={'/schools/'+school.id+'/shared-boards'}><strong>{translate('sharedBoards')}</strong><span>{translate('sharedBoardsHint')}</span></a>
          <a href={'/schools/'+school.id+'/boards'}><strong>{translate('personalBoards')}</strong><span>{translate('personalBoardsHint')}</span></a>
          <a href="/downloads"><strong>{translate('offlineDownloads')}</strong><span>{translate('downloadsHint')}</span></a>
        </nav>
      </aside>
      <section className="dashboard-classes" aria-labelledby="classes-heading">
        <ClassesPage schoolId={school.id} role={school.role} />
      </section>
    </div>
  );
}

export function pendingTeacherInvitation() {
  return Boolean(sessionStorage.getItem(invitationPreference));
}

function checkSession(signal) {
  return accountRequest('me', undefined, signal);
}

export function AcceptInvitationPage() {
  const { translate } = useLocale();
  const action = useSchoolAction();
  const { data: profile, error } = useSchoolData(checkSession);
  const [token] = useState(() =>
    new URLSearchParams(location.hash.slice(1)).get('token') ?? sessionStorage.getItem(invitationPreference));
  useEffect(() => {
    if (token && /^[0-9a-f]{64}$/.test(token)) sessionStorage.setItem(invitationPreference, token);
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }, [token]);
  return (
    <>
      <h1>{translate('acceptInvitation')}</h1>
      <SchoolFeedback error={!token ? 'invalidToken' : action.error ?? error} />
      {token && error === 'sessionRequired' && <p><a href="/register">{translate('register')}</a></p>}
      {token && Boolean(profile) && (
        <button className="primary" type="button" disabled={action.busy} onClick={() => void action.run(async () => {
          try {
            const school = await schoolRequest('accept-invitation', { token });
            sessionStorage.removeItem(invitationPreference);
            location.assign('/schools');
          } catch (failure) {
            sessionStorage.removeItem(invitationPreference);
            throw failure;
          }
        })}>{translate('acceptInvitation')}</button>
      )}
    </>
  );
}
