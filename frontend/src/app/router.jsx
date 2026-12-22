import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  AccountForm,
  AccountPage,
  isAccountPath,
} from '../features/auth/AccountPages.jsx';
import { useLocale } from '../i18n/provider.jsx';
import { PlatformPreview } from '../features/home/PlatformPreview.jsx';
import { ConnectionNotice, InterfaceIcon } from './ui.jsx';
import { Brand } from './Brand.jsx';

class PageBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { translate } = this.props;
    return (
      <section role="alert">
        <h1>{translate('pageUnavailable')}</h1>
        <button type="button" className="primary" onClick={() => location.reload()}>
          {translate('reloadPage')}
        </button>
      </section>
    );
  }
}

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
  return (
    <aside className="brand-panel learning-panel" aria-label={translate('entryPreviewTitle')}>
      <span>{translate('brand')}</span>
      <h2>{translate('learningSpace')}</h2>
      <p>{translate('learningSpaceIntro')}</p>
    </aside>
  );
}
export function AppRouter() {
  const { language, selectLanguage, translate } = useLocale();
  const path = location.pathname.replace(/\/$/, '') || '/';
  const [workspaceSchool, setWorkspaceSchool] = useState();
  const navigationRef = useRef(null);
  useEffect(() => {
    const nav = navigationRef.current;
    const active = nav?.querySelector('[aria-current="page"]');
    if (!active) return;
    function revealCurrentPage() {
      if (nav.scrollWidth > nav.clientWidth) {
        active.scrollIntoView({ block: 'nearest', inline: 'center' });
      }
    }
    const observer = new ResizeObserver(revealCurrentPage);
    observer.observe(nav);
    observer.observe(active);
    revealCurrentPage();
    return () => observer.disconnect();
  }, [path, language]);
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
  const schoolId = activeCourse?.[1] || boardRoute?.[1] || meetingRoute?.[1] || workspaceSchool;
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
  const currentPage = navigation.find(item => item.active);
  const view = path === '/schools' ? 'schools' : path === '/downloads' ? 'downloads' : path === '/account' ? 'account'
    : meetingRoute ? 'meetings' : boardRoute ? 'boards' : progressRoute ? 'progress'
    : quizRoute?.[4] ? 'attempt' : quizRoute ? 'quizzes' : assignmentRoute ? 'assignment' : courseRoute?.[3] ? 'editor' : courseRoute ? 'lesson' : 'entry';
  return (
    <div
      className={workspace ? 'account-shell workspace-shell' : path === '/' ? 'account-shell entry-shell home-shell' : 'account-shell entry-shell auth-shell'}
    >
      <a className="skip-to-content" href="#main-content">{translate('skipToContent')}</a>
      {workspace && (
        <aside className="workspace-sidebar">
          <Brand href="/schools" />
          <nav ref={navigationRef} aria-label={translate('workspaceNavigation')}>
            {navigation.map(({ href, label, active }) => (
              <a
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
              >
                <InterfaceIcon name={label} /><span>{translate(label)}</span>
              </a>
            ))}
          </nav>
        </aside>
      )}
      <div className="workspace-main">
        <header className="account-header">
          {workspace && currentPage && <div className="workspace-context"><InterfaceIcon name={currentPage.label} /><span>{translate(currentPage.label)}</span></div>}
          {!workspace && path === '/' && <Brand />}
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
        {workspace && <ConnectionNotice />}
        <div className={schoolLayout ? 'school-layout' : 'account-layout'}>
          <main className="welcome" id="main-content" tabIndex={-1}>
            <div className={'account-content' + (workspace ? ' page-view page-view-' + view : '')}>
              {!workspace && path !== '/' && <Brand />}
              <PageBoundary key={path} translate={translate}>
              <Suspense fallback={<p role="status">{translate('loadingPage')}</p>}>
              {isAccountPath(path) ? (
                <AccountForm path={path} />
              ) : path === '/account' ? (
                <AccountPage />
              ) : path === '/schools' ? (
                <SchoolChooser onSchoolChange={setWorkspaceSchool} />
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
              </PageBoundary>
            </div>
          </main>
          {!workspace && (path === '/' ? <PlatformPreview /> : <EntryPanel />)}
        </div>
      </div>
    </div>
  );
}
