import { useCallback } from 'react';
import { schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from './SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from './useSchoolData.js';
import { EmptyState } from '../../app/ui.jsx';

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
      <h2>{translate('enrollmentRequests')}</h2>
      <SchoolFeedback error={error ?? action.error} notice={action.notice ?? (!data && !error ? 'sending' : undefined)} />
      {error && <button type="button" onClick={refresh}>{translate('tryAgain')}</button>}
      {data?.requests.length === 0 && <EmptyState icon="schools" title={translate('noRequests')} />}
      <ul className="school-list activity-list">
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
                  <button className="primary" type="submit" value="approved" disabled={action.busy || !data.classes.length}>{translate('approve')}</button>
                  <button className="button-danger" type="submit" value="rejected" disabled={action.busy}>{translate('reject')}</button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
