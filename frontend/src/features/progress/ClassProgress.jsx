import { useRef, useState } from 'react';
import { useLocale } from '../../i18n/provider.jsx';
import { ProgressSummary } from './ProgressSummary.jsx';
import { EmptyState } from '../../app/ui.jsx';

export function ClassProgress({ students, coursePath }) {
  const { translate } = useLocale();
  const input = useRef(null);
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const visible = students.filter((student) => student.studentName.toLowerCase().includes(search));
  return (
    <>
      <p>{translate('progressTeacherScope')}</p>
      {!students.length && <EmptyState icon="progressTitle" title={translate('progressNoStudents')} />}
      {(students.length > 1 || query) && (
        <div className="roster-search">
          <label className="field">
            {translate('studentSearch')}
            <input
              ref={input}
              type="search"
              dir="auto"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                input.current.focus();
              }}
            >
              {translate('clearStudentSearch')}
            </button>
          )}
          <output>
            {visible.length ? (
              <bdi dir="ltr">
                {visible.length} / {students.length}
              </bdi>
            ) : (
              translate('studentSearchEmpty')
            )}
          </output>
        </div>
      )}
      {visible.map((student) => (
        <section key={student.studentId} className="school-section">
          <h3 dir="auto">{student.studentName}</h3>
          <ProgressSummary summary={student} coursePath={coursePath} />
        </section>
      ))}
    </>
  );
}
