import { useCallback, useEffect, useState } from 'react';
import { accountRequest, meetingRequest, schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { InterfaceIcon } from '../../app/ui.jsx';
import { CourseList } from '../courses/CourseList.jsx';
import { ClassesPage } from './ClassesPage.jsx';
import { RequestsPage } from './RequestsPage.jsx';
import { SchoolFeedback } from './SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from './useSchoolData.js';
import { invitationPreference } from './invitation.js';

async function loadWorkspace(signal) {
  const [directory, access] = await Promise.all([
    schoolRequest('directory', undefined, signal),
    schoolRequest('me', undefined, signal),
  ]);
  return { directory, access };
}

export function SchoolChooser({ onSchoolChange }) {
  const { translate } = useLocale();
  const { data, error, refresh } = useSchoolData(loadWorkspace);
  const action = useSchoolAction();
  const school = data?.directory[0];
  const membership = data?.access.memberships.find(({ id }) => id === school?.id);
  const activeSchool = membership?.status === 'active' ? membership : null;
  const requestStatus = data?.access.requests.find(({ schoolId }) => schoolId === school?.id)?.status;
  const [section, setSection] = useState('classes');
  useEffect(() => {
    onSchoolChange?.(activeSchool?.id);
  }, [activeSchool?.id, onSchoolChange]);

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
                {activeSchool.role === 'teacher' && (
                  <a className="primary" href="#new-course-title">{translate('createCourse')}</a>
                )}
                {activeSchool.role === 'student' && (
                  <a className="primary" href="#courses-heading">{translate('courses')}</a>
                )}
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

function UpcomingMeetings({ schoolId }) {
  const { translate, language } = useLocale();
  const load = useCallback(signal => meetingRequest(schoolId, undefined, signal), [schoolId]);
  const { data } = useSchoolData(load);
  const meetings = data?.filter(meeting =>
    meeting.status === 'started' ||
    (meeting.status === 'scheduled' && Date.parse(meeting.startsAt) >= Date.now())
  ).slice(0, 3);
  if (!meetings?.length) return null;

  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section className="upcoming-meetings">
      <h2>{translate('upcomingMeetings')}</h2>
      {meetings.map(meeting => (
        <a key={meeting.id} href={'/schools/' + schoolId + '/meetings/' + meeting.id}>
          <bdi>{meeting.title}</bdi>
          {meeting.status === 'started'
            ? <strong>{translate('meetingState_started')}</strong>
            : <time dateTime={meeting.startsAt}>{date.format(new Date(meeting.startsAt))}</time>}
        </a>
      ))}
    </section>
  );
}

function SchoolWorkspace({ school, section }) {
  const { translate } = useLocale();
  if (school.role === 'admin' && section === 'requests') return <RequestsPage schoolId={school.id} />;
  return (
    <div className={'dashboard-grid' + (school.role === 'admin' ? ' dashboard-grid-admin' : '')}>
      {school.role !== 'admin' && <CourseList schoolId={school.id} teaching={school.role === 'teacher'} />}
      <aside className="dashboard-tools" aria-labelledby="dashboard-tools-heading">
        {school.role !== 'admin' && <UpcomingMeetings schoolId={school.id} />}
        <h2 id="dashboard-tools-heading">{translate('quickAccess')}</h2>
        <nav className="school-tool-links" aria-label={translate('workspaceNavigation')}>
          <a href={'/schools/'+school.id+'/meetings'}><InterfaceIcon name="meetings" /><strong>{translate('meetings')}</strong><span>{translate('meetingsHint')}</span></a>
          <a href={'/schools/'+school.id+'/shared-boards'}><InterfaceIcon name="sharedBoards" /><strong>{translate('sharedBoards')}</strong><span>{translate('sharedBoardsHint')}</span></a>
          <a href={'/schools/'+school.id+'/boards'}><InterfaceIcon name="personalBoards" /><strong>{translate('personalBoards')}</strong><span>{translate('personalBoardsHint')}</span></a>
          <a href="/downloads"><InterfaceIcon name="offlineDownloads" /><strong>{translate('offlineDownloads')}</strong><span>{translate('downloadsHint')}</span></a>
        </nav>
      </aside>
      <section className="dashboard-classes" aria-labelledby="classes-heading">
        <ClassesPage schoolId={school.id} role={school.role} />
      </section>
    </div>
  );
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
