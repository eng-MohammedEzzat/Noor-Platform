import { useCallback, useDeferredValue, useEffect, useState } from 'react';
import { courseLimits } from '@learning/contracts/courses';
import { courseRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import './course-library.css';

function BookIcon() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 5.5C9 3.5 5 3.5 3 4.5v15c2-1 6-1 9 1 3-2 7-2 9-1v-15c-2-1-6-1-9 1Z" /><path d="M12 5.5v15" /></svg>;
}

function courseCover(title) {
  if (/رياضيات|جبر|هندسة|math|algebra|geometry/i.test(title)) return 'math';
  if (/علوم|فيزياء|كيمياء|science|physics|chemistry/i.test(title)) return 'science';
  if (/حاسب|برمجة|computer|coding/i.test(title)) return 'computing';
  return 'reading';
}

function CourseIcon({ cover }) {
  if (cover === 'reading') return <BookIcon />;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      {cover === 'math' && <>
        <rect x="4" y="2" width="16" height="20" rx="3" />
        <path d="M8 7h8M8 12h.5m3.5 0h.5m3.5 0h.5M8 17h.5m3.5 0h.5m3.5 0h.5" />
      </>}
      {cover === 'science' && <>
        <circle cx="12" cy="12" r="1" />
        {[0, 60, 120].map(angle => <ellipse key={angle} cx="12" cy="12" rx="11" ry="4" transform={`rotate(${angle} 12 12)`} />)}
      </>}
      {cover === 'computing' && <>
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <path d="M12 17v4M7 21h10" />
      </>}
    </svg>
  );
}

export function CourseList({ schoolId, teaching }) {
  const { language, translate } = useLocale();
  const load = useCallback((signal) => courseRequest(schoolId, undefined, signal), [schoolId]);
  const { data: courses, error, refresh } = useSchoolData(load);
  const action = useSchoolAction();
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('courseSearch') ?? '');
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = deferredQuery.trim().normalize('NFKC').toLocaleLowerCase(language);
  const visibleCourses = courses?.filter(({ title }) => title.normalize('NFKC').toLocaleLowerCase(language).includes(normalizedQuery));
  const loading = !courses && !error;
  const number = new Intl.NumberFormat(language);

  useEffect(() => {
    const restore = () => setQuery(new URLSearchParams(location.search).get('courseSearch') ?? '');
    addEventListener('popstate', restore);
    return () => removeEventListener('popstate', restore);
  }, []);

  function search(value) {
    setQuery(value);
    const url = new URL(location.href);
    if (value) url.searchParams.set('courseSearch', value);
    else url.searchParams.delete('courseSearch');
    history.replaceState(null, '', url);
  }

  return (
    <section className="school-section dashboard-courses" aria-labelledby="courses-heading">
      <div className="dashboard-section-heading">
        <div>
          <span className="dashboard-kicker">{translate(teaching ? 'teacherWorkspace' : 'studentWorkspace')}</span>
          <h2 id="courses-heading" tabIndex={-1}>{translate(teaching ? 'yourCourses' : 'courses')}</h2>
        </div>
        {courses && <span className="dashboard-count" aria-label={translate('courseTotal') + ': ' + number.format(courses.length)}>{number.format(courses.length)}</span>}
      </div>
      <p className="course-library-intro">{translate(teaching ? 'courseLibraryTeacher' : 'courseLibraryStudent')}</p>
      <SchoolFeedback error={error} />
      {error && <button type="button" onClick={refresh}>{translate('retryCourses')}</button>}
      {Boolean(courses?.length) && <div className="course-search-toolbar">
        <label className="course-search">
          <span>{translate('searchCourses')}</span>
          <span className="course-search-input">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
            <input type="search" name="courseSearch" autoComplete="off" value={query} onChange={event => search(event.target.value)} placeholder={translate('searchCoursesPlaceholder')} aria-controls="course-results" />
          </span>
        </label>
        <p className="course-result-count" role="status" aria-atomic="true">{translate('courseResults')}: {number.format(visibleCourses.length)} / {number.format(courses.length)}</p>
      </div>}
      {loading && <>
        <p role="status" className="course-loading-label">{translate('loadingCourses')}</p>
        <div className="course-skeletons" aria-hidden="true">{[0, 1, 2].map(index => <div className="course-skeleton" key={index}><span /><span /><span /></div>)}</div>
      </>}
      {courses?.length === 0 && <div className="course-empty"><BookIcon /><h3>{translate('courseLibraryEmpty')}</h3><p>{translate(teaching ? 'noTeacherCourses' : 'noStudentCourses')}</p></div>}
      {Boolean(courses?.length) && visibleCourses.length === 0 && <div className="course-empty"><BookIcon /><h3>{translate('courseSearchEmpty')}</h3><p>{translate('courseSearchHelp')}</p><button type="button" onClick={() => search('')}>{translate('clearCourseSearch')}</button></div>}
      <ul id="course-results" className="school-list course-cards" aria-busy={loading || query !== deferredQuery}>
        {visibleCourses?.map(({ id, title, status }) => {
          const cover = courseCover(title);
          return (
            <li key={id} className="course-card" data-cover={cover}>
              <a className="course-card-link" aria-labelledby={'course-title-' + id} href={'/schools/' + schoolId + '/courses/' + id + (teaching ? '/edit' : '')}>
                <div className="course-card-top">
                  <span className="course-book-mark"><CourseIcon cover={cover} /></span>
                  {teaching && <span className={'course-status status-' + status}>{translate(status)}</span>}
                </div>
                <h3 id={'course-title-' + id}><bdi>{title}</bdi></h3>
                <span className="course-card-action">{translate(teaching ? 'manageCourse' : 'openCourse')}<svg className="course-open-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></span>
              </a>
            </li>
          );
        })}
      </ul>
      {teaching && (
        <form className="create-course-form" aria-busy={action.busy} onSubmit={(event) => {
          event.preventDefault();
          const title = new FormData(event.currentTarget).get('title');
          void action.run(async () => {
            const { id } = await courseRequest(schoolId, { title });
            location.assign('/schools/' + schoolId + '/courses/' + id + '/edit');
          });
        }}>
          <h3>{translate('createCourse')}</h3>
          <p>{translate('createCourseHint')}</p>
          <SchoolFeedback error={action.error} />
          <div className="create-course-controls">
            <label className="field">{translate('courseTitle')}<input id="new-course-title" name="title" autoComplete="off" maxLength={courseLimits.title} required dir="auto" /></label>
            <button type="submit" className="primary" disabled={action.busy}>{translate(action.busy ? 'sending' : 'createCourse')}</button>
          </div>
        </form>
      )}
    </section>
  );
}
