import { useLocale } from '../../i18n/provider.jsx';
import { ProgressSummary } from './StudentProgress.jsx';

export function ClassProgress({ students, coursePath }) {
  const { translate } = useLocale();
  return (
    <>
      <p>{translate('progressTeacherScope')}</p>
      {!students.length && <p>{translate('progressNoStudents')}</p>}
      {students.map((student) => (
        <section key={student.studentId} className="school-section">
          <h3 dir="auto">{student.studentName}</h3>
          <ProgressSummary summary={student} coursePath={coursePath} />
        </section>
      ))}
    </>
  );
}
