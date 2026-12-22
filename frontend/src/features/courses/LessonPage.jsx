import { useCallback, useEffect, useState } from 'react';
import { courseRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolData } from '../schools/useSchoolData.js';
import { LessonResource } from './VideoPlayer.jsx';
import { LessonCompletion } from '../progress/StudentProgress.jsx';
import { DownloadCoursePanel } from '../downloads/DownloadsPage.jsx';
import { EmptyState, PageHeader } from '../../app/ui.jsx';

function selectedLesson() {
  return new URLSearchParams(location.hash.slice(1)).get('lesson');
}

function LessonSequence({ id: courseId, schoolId, sections, resources }) {
  const { translate, language } = useLocale();
  const [lessonId, setLessonId] = useState(selectedLesson);
  useEffect(() => {
    function updateLesson() {
      setLessonId(selectedLesson());
      document.getElementById('lesson-content')?.focus();
    }
    addEventListener('hashchange', updateLesson);
    return () => removeEventListener('hashchange', updateLesson);
  }, []);
  const lessons = sections.flatMap(({ lessons }) => lessons);
  const lesson = lessonId ? lessons.find(({ id }) => id === lessonId) : lessons[0];
  if (!lessons.length) return <EmptyState title={translate('noLessons')} description={translate('lessonEmptyHelp')} />;
  const next = lesson && lessons[lessons.indexOf(lesson) + 1];
  const link = (id) => '#lesson=' + encodeURIComponent(id);
  return (
    <div className="lesson-layout">

      <article id="lesson-content" tabIndex={-1}>
        {lesson ? (
          <>
            <p className="lesson-position">{translate('lesson')} {new Intl.NumberFormat(language).format(lessons.indexOf(lesson) + 1)} / {new Intl.NumberFormat(language).format(lessons.length)}</p>
            <h2 dir="auto">{lesson.title}</h2>
            <p className="lesson-body" dir="auto">{lesson.body}</p>
            <LessonCompletion key={lesson.id} schoolId={schoolId} courseId={courseId} lessonId={lesson.id} />
            {lesson.resourceIds.length > 0 && (
              <section aria-label={translate('lessonResources')}>
                <h3>{translate('lessonResources')}</h3>
                <ul className="school-list">
                  {resources.filter(({ id }) => lesson.resourceIds.includes(id)).map((resource) =>
                    <LessonResource key={resource.id} resource={resource} schoolId={schoolId} />)}
                </ul>
              </section>
            )}
            {next && <a className="lesson-next-link" href={link(next.id)}><span>{translate('nextLesson')}</span><bdi>{next.title}</bdi></a>}
          </>
        ) : <p role="alert">{translate('lessonMissing')}</p>}
      </article>
      <nav aria-label={translate('lessonSequence')}>
        {sections.map((section) => (
          <div key={section.id}>
            <h2 dir="auto">{section.title}</h2>
            <ol>
              {section.lessons.map(({ id, title }) => (
                <li key={id}><a href={link(id)} aria-current={lesson?.id === id ? 'page' : undefined}><bdi>{title}</bdi></a></li>
              ))}
            </ol>
          </div>
        ))}
      </nav>
    </div>
  );
}

export function LessonPage({ schoolId, courseId }) {
  const { translate } = useLocale();
  const load = useCallback((signal) => courseRequest(schoolId + '/' + courseId, undefined, signal), [schoolId, courseId]);
  const { data: course, error } = useSchoolData(load);
  return (
    <>
      <PageHeader title={course?.title ?? translate('courses')} description={translate('lessonWorkspaceIntro')} backHref="/schools" backLabel={translate('returnToSchools')} />
      <SchoolFeedback error={error} notice={!course && !error ? 'sending' : undefined} />
      {course?.offline && <p role="status">{translate('offlineViewing')}</p>}
      {course && <div className="resource-links">
        <a href={'/schools/' + schoolId + '/courses/' + courseId + '/assignments'}>{translate('assignments')}</a>
        <a href={'/schools/' + schoolId + '/courses/' + courseId + '/quizzes'}>{translate('quizzes')}</a>
        <a href={'/schools/' + schoolId + '/courses/' + courseId + '/progress'}>{translate('progressTitle')}</a>
      </div>}
      {course && <LessonSequence {...course} />}
      {course && <DownloadCoursePanel course={course} />}
    </>
  );
}
