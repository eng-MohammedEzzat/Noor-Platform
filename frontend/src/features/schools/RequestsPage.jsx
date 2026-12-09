import { useCallback } from 'react';
import { schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from './SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from './useSchoolData.js';

export function RequestsPage({ schoolId }) {
  const { translate } = useLocale();
  const load = useCallback(async (signal) => {
    const [requests, classes] = await Promise.all([
      schoolRequest(schoolId + '/requests', undefined, signal),
      schoolRequest(schoolId + '/classes', undefined, signal),
    ]);
    return { requests, classes };
  }, [schoolId]);
  const { data, error, refresh } = useSchoolData(load);
  const action = useSchoolAction();

  return (
    <>
      <h3>{translate('enrollmentRequests')}</h3>
      <SchoolFeedback error={error ?? action.error} notice={action.notice ?? (!data && !error ? 'sending' : undefined)} />
      {data?.requests.length === 0 && <p>{translate('noRequests')}</p>}
      <ul className="school-list">
        {data?.requests.map((request) => (
          <li key={request.id} className="school-item">
            <div className="school-row"><bdi>{request.displayName}</bdi><span>{translate(request.status)}</span></div>
            {request.status === 'pending' && (
              <form onSubmit={(event) => {
                event.preventDefault();
                const submitter = event.nativeEvent.submitter;
                const decision = submitter instanceof HTMLButtonElement && submitter.value === 'rejected' ? 'rejected' : 'approved';
                const classIds = new FormData(event.currentTarget).getAll('classId');
                void action.run(async () => {
                  await schoolRequest(schoolId + '/requests/' + request.id + '/decision', { decision, classIds });
                  refresh();
                }, decision);
              }}>
                {data.classes.length ? (
                  <fieldset>
                    <legend>{translate('assignClasses')}</legend>
                    {data.classes.map(({ id, name }) => (
                      <label key={id} className="school-check">
                        <input type="checkbox" name="classId" value={id} /><bdi>{name}</bdi>
                      </label>
                    ))}
                  </fieldset>
                ) : <p>{translate('createClassFirst')}</p>}
                <div className="school-actions">
                  <button type="submit" value="approved" disabled={action.busy || !data.classes.length}>{translate('approve')}</button>
                  <button type="submit" value="rejected" disabled={action.busy}>{translate('reject')}</button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
