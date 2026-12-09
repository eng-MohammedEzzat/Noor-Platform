import { useCallback } from 'react';
import { courseLimits } from '@learning/contracts/courses';
import { courseRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';

export function CourseList({ schoolId, teaching }) {
  const { language, translate } = useLocale();
  const load = useCallback((signal) => courseRequest(schoolId, undefined, signal), [schoolId]);
  const { data: courses, error } = useSchoolData(load);
  const action = useSchoolAction();

  return (
    <section className="school-section dashboard-courses" aria-labelledby="courses-heading">
      <div className="dashboard-section-heading">
        <div>
          <span className="dashboard-kicker">{translate(teaching ? 'teacherWorkspace' : 'studentWorkspace')}</span>
          <h2 id="courses-heading">{translate(teaching ? 'yourCourses' : 'courses')}</h2>
        </div>
        {courses && <span className="dashboard-count">{new Intl.NumberFormat(language).format(courses.length)}</span>}
      </div>
      <SchoolFeedback error={error ?? action.error} notice={!error && !courses ? 'sending' : undefined} />
      {courses?.length === 0 && <p>{translate(teaching ? 'noTeacherCourses' : 'noStudentCourses')}</p>}
      <ul className="school-list course-cards">
        {courses?.map(({ id, title, status }) => (
          <li key={id} className="course-card">
            <div className="course-card-top">
              <a href={'/schools/' + schoolId + '/courses/' + id + (teaching ? '/edit' : '')}><bdi>{title}</bdi></a>
              {teaching && <span className={'course-status status-' + status}>{translate(status)}</span>}
            </div>
            <a className="course-card-action" href={'/schools/' + schoolId + '/courses/' + id + (teaching ? '/edit' : '')}>{translate(teaching ? 'manageCourse' : 'openCourse')}</a>
          </li>
        ))}
      </ul>
      {teaching && (
        <form className="create-course-form" onSubmit={(event) => {
          event.preventDefault();
          const title = new FormData(event.currentTarget).get('title');
          void action.run(async () => {
            const { id } = await courseRequest(schoolId, { title });
            location.assign('/schools/' + schoolId + '/courses/' + id + '/edit');
          });
        }}>
          <h3>{translate('createCourse')}</h3>
          <p>{translate('createCourseHint')}</p>
          <div className="create-course-controls">
            <label className="field">{translate('courseTitle')}<input name="title" maxLength={courseLimits.title} required dir="auto" /></label>
            <button type="submit" className="primary" disabled={action.busy}>{translate('createCourse')}</button>
          </div>
        </form>
      )}
    </section>
  );
}
