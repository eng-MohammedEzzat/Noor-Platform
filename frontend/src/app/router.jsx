import { lazy, Suspense } from 'react';
import {
  AccountForm,
  AccountPage,
  isAccountPath,
} from '../features/auth/AccountPages.jsx';
import { useLocale } from '../i18n/provider.jsx';

const page = (load, name) => lazy(() => load().then(module => ({ default: module[name] })));
const SchoolChooser = page(() => import('../features/schools/SchoolChooser.jsx'), 'SchoolChooser');
const AcceptInvitationPage = page(() => import('../features/schools/SchoolChooser.jsx'), 'AcceptInvitationPage');
const CourseEditor = page(() => import('../features/courses/CourseEditor.jsx'), 'CourseEditor');
const LessonPage = page(() => import('../features/courses/LessonPage.jsx'), 'LessonPage');
const AssignmentList = page(() => import('../features/assignments/AssignmentEditor.jsx'), 'AssignmentList');
const AssignmentPage = page(() => import('../features/assignments/SubmissionPage.jsx'), 'AssignmentPage');
const QuizList = page(() => import('../features/quizzes/QuizEditor.jsx'), 'QuizList');
const QuizPage = page(() => import('../features/quizzes/QuizEditor.jsx'), 'QuizPage');
const AttemptPage = page(() => import('../features/quizzes/AttemptPage.jsx'), 'AttemptPage');
const StudentProgress = page(() => import('../features/progress/StudentProgress.jsx'), 'StudentProgress');
const DownloadsPage = page(() => import('../features/downloads/DownloadsPage.jsx'), 'DownloadsPage');
const SchedulePage = page(() => import('../features/meetings/SchedulePage.jsx'), 'SchedulePage');
const LobbyPage = page(() => import('../features/meetings/LobbyPage.jsx'), 'LobbyPage');
const PersonalBoardPage = page(() => import('../features/boards/PersonalBoardPage.jsx'), 'PersonalBoardPage');
const SharedBoardPage = page(() => import('../features/boards/SharedBoardPage.jsx'), 'SharedBoardPage');
function Home() {
  const { translate } = useLocale();
  return (
    <div className="entry-home">
      <span className="entry-eyebrow">{translate('entryEyebrow')}</span>
      <h1>{translate('entryHeadline')}</h1>
      <p className="entry-lead">{translate('entryLead')}</p>
      <div className="entry-actions">
        <a href="/register" className="primary">{translate('entryCreateAccount')}</a>
        <a href="/login" className="entry-secondary">{translate('login')}</a>
      </div>
      <div className="entry-features" aria-label={translate('entryFeatures')}>
        <div><strong>{translate('entryOfflineTitle')}</strong><p>{translate('entryOfflineText')}</p></div>
        <div><strong>{translate('entryLiveTitle')}</strong><p>{translate('entryLiveText')}</p></div>
      </div>
    </div>
  );
}
function EntryPanel() {
  const { translate } = useLocale();
  return <aside className="brand-panel entry-panel" aria-label={translate('entryPreviewTitle')}>
    <div className="entry-panel-top">{translate('entryPreviewLabel')}</div>
    <div className="entry-panel-content">
      <div className="entry-panel-copy"><h2>{translate('entryPreviewTitle')}</h2><p>{translate('entryPreviewText')}</p></div>
      <div className="entry-preview-steps">
        <div><span>01</span><strong>{translate('entryOfflineTitle')}</strong><small>{translate('entryPreviewOffline')}</small></div>
        <div><span>02</span><strong>{translate('entryLiveTitle')}</strong><small>{translate('entryPreviewLive')}</small></div>
      </div>
    </div>
  </aside>;
}
export function AppRouter() {
  const { language, selectLanguage, translate } = useLocale();
  const path = location.pathname.replace(/\/$/, '') || '/';
  const courseRoute =
    /^\/schools\/([\da-f-]{36})\/courses\/([\da-f-]{36})(\/edit)?$/i.exec(path);
  const assignmentRoute =
    /^\/schools\/([\da-f-]{36})\/courses\/([\da-f-]{36})\/assignments(?:\/([\da-f-]{36}))?$/i.exec(
      path,
    );
  const quizRoute =
    /^\/schools\/([\da-f-]{36})\/courses\/([\da-f-]{36})\/quizzes(?:\/([\da-f-]{36})(?:\/attempts\/([\da-f-]{36}))?)?$/i.exec(
      path,
    );
  const quizCourse = quizRoute && quizRoute[1] + '/' + quizRoute[2];
  const progressRoute =
    /^\/schools\/([\da-f-]{36})\/courses\/([\da-f-]{36})\/progress$/i.exec(
      path,
    );
  const boardRoute =
    /^\/schools\/([\da-f-]{36})\/(boards|shared-boards)(?:\/([\da-f-]{36}))?$/i.exec(
      path,
    );
  const meetingRoute = /^\/schools\/([\da-f-]{36})\/meetings(?:\/([\da-f-]{36}))?$/i.exec(path);
  const schoolLayout =
    path === '/schools' ||
    path === '/downloads' ||
    Boolean(
      courseRoute ||
      assignmentRoute ||
      quizRoute ||
      progressRoute ||
      boardRoute || meetingRoute,
    );
  const workspace = schoolLayout || path === '/account';
  const activeCourse =
    courseRoute || assignmentRoute || quizRoute || progressRoute;
  const courseBase =
    activeCourse &&
    '/schools/' + activeCourse[1] + '/courses/' + activeCourse[2];
  const schoolId = activeCourse?.[1] || boardRoute?.[1] || meetingRoute?.[1];
  const navigation = [
    {
      href: '/schools',
      label: 'schools',
      active: path === '/schools',
    },
    {
      href: '/downloads',
      label: 'offlineDownloads',
      active: path === '/downloads',
    },
    ...(schoolId
      ? [
          {
            href: '/schools/' + schoolId + '/boards',
            label: 'personalBoards',
            active: boardRoute?.[2] === 'boards',
          },
          {
            href: '/schools/' + schoolId + '/shared-boards',
            label: 'sharedBoards',
            active: boardRoute?.[2] === 'shared-boards',
          },
        ]
      : []),
    ...(courseBase
      ? [
          {
            href: courseBase + (courseRoute?.[3] ? '/edit' : ''),
            label: 'courses',
            active: Boolean(courseRoute),
          },
          {
            href: courseBase + '/assignments',
            label: 'assignments',
            active: Boolean(assignmentRoute),
          },
          {
            href: courseBase + '/quizzes',
            label: 'quizzes',
            active: Boolean(quizRoute),
          },
          {
            href: courseBase + '/progress',
            label: 'progressTitle',
            active: Boolean(progressRoute),
          },
        ]
      : []),
    ...(schoolId ? [{ href: '/schools/' + schoolId + '/meetings', label: 'meetings', active: Boolean(meetingRoute) }] : []),
    {
      href: '/account',
      label: 'account',
      active: path === '/account',
    },
  ];
  return (
    <div
      className={workspace ? 'account-shell workspace-shell' : 'account-shell entry-shell'}
    >
      {workspace && (
        <aside className="workspace-sidebar">
          <a href="/schools" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
            </span>
            <span>{translate('brand')}</span>
          </a>
          <nav aria-label={translate('workspaceNavigation')}>
            {navigation.map(({ href, label, active }) => (
              <a
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
              >
                {translate(label)}
              </a>
            ))}
          </nav>
        </aside>
      )}
      <div className="workspace-main">
        <header className="account-header">
          <a href="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
            </span>
            <span>{translate('brand')}</span>
          </a>
          <div className="languages">
            <button
              lang="en"
              aria-pressed={language === 'en'}
              onClick={() => selectLanguage('en')}
            >
              English
            </button>
            <button
              lang="ar"
              aria-pressed={language === 'ar'}
              onClick={() => selectLanguage('ar')}
            >
              العربية
            </button>
          </div>
        </header>
        <div className={schoolLayout ? 'school-layout' : 'account-layout'}>
          <main className="welcome">
            <div className="account-content">
              <Suspense fallback={<p role="status">{translate('loadingPage')}</p>}>
              {isAccountPath(path) ? (
                <AccountForm path={path} />
              ) : path === '/account' ? (
                <AccountPage />
              ) : path === '/schools' ? (
                <SchoolChooser />
              ) : path === '/downloads' ? (
                <DownloadsPage />
              ) : meetingRoute ? (
                meetingRoute[2] ? <LobbyPage schoolId={meetingRoute[1]} meetingId={meetingRoute[2]} /> : <SchedulePage schoolId={meetingRoute[1]} />
              ) : boardRoute ? (
                boardRoute[2] === 'boards' ? (
                  <PersonalBoardPage
                    schoolId={boardRoute[1]}
                    boardId={boardRoute[3]}
                  />
                ) : (
                  <SharedBoardPage
                    schoolId={boardRoute[1]}
                    boardId={boardRoute[3]}
                  />
                )
              ) : progressRoute ? (
                <StudentProgress
                  schoolId={progressRoute[1]}
                  courseId={progressRoute[2]}
                />
              ) : quizRoute?.[4] ? (
                <AttemptPage
                  coursePath={quizCourse}
                  quizId={quizRoute[3]}
                  attemptId={quizRoute[4]}
                />
              ) : quizRoute?.[3] ? (
                <QuizPage coursePath={quizCourse} quizId={quizRoute[3]} />
              ) : quizRoute ? (
                <QuizList coursePath={quizCourse} />
              ) : assignmentRoute ? (
                assignmentRoute[3] ? (
                  <AssignmentPage
                    coursePath={assignmentRoute[1] + '/' + assignmentRoute[2]}
                    assignmentId={assignmentRoute[3]}
                  />
                ) : (
                  <AssignmentList
                    coursePath={assignmentRoute[1] + '/' + assignmentRoute[2]}
                  />
                )
              ) : courseRoute ? (
                courseRoute[3] ? (
                  <CourseEditor
                    schoolId={courseRoute[1]}
                    courseId={courseRoute[2]}
                  />
                ) : (
                  <LessonPage
                    schoolId={courseRoute[1]}
                    courseId={courseRoute[2]}
                  />
                )
              ) : path === '/accept-invitation' ? (
                <AcceptInvitationPage />
              ) : (
                <Home />
              )}
              </Suspense>
            </div>
          </main>
          {!schoolLayout && <EntryPanel />}
        </div>
      </div>
    </div>
  );
}
