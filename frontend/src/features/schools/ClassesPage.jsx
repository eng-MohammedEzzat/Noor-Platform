import { useCallback, useState } from 'react';
import { schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { EmptyState } from '../../app/ui.jsx';
import { SchoolFeedback } from './SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from './useSchoolData.js';

export function ClassesPage({ schoolId, role }) {
  const { language, translate } = useLocale();
  const load = useCallback(async (signal) => {
    const [classes, members] = await Promise.all([
      schoolRequest(schoolId + '/classes', undefined, signal),
      role === 'admin' ? schoolRequest(schoolId + '/members', undefined, signal) : [],
    ]);
    return { classes, members };
  }, [schoolId, role]);
  const { data, error, refresh } = useSchoolData(load);
  const action = useSchoolAction();
  const [classId, setClassId] = useState('');
  const selected = data?.classes.find(({ id }) => id === classId);

  return (
    <>
      <h2 id="classes-heading">{translate('classes')}</h2>
      <SchoolFeedback error={error ?? action.error} notice={action.notice ?? (!data && !error ? 'sending' : undefined)} />
      {data && (
        <>
          {data.classes.length === 0 && <EmptyState icon="schools" title={translate('noClasses')} />}
          <ul className="school-list">
            {data.classes.map(({ id, name }) => (
              <li key={id} className="school-row">
                <bdi>{name}</bdi>
                {role !== 'student' && <button type="button" aria-expanded={selected?.id === id}
                  onClick={() => setClassId(selected?.id === id ? '' : id)}>{translate('classRoster')}</button>}
              </li>
            ))}
          </ul>
          {selected && <ClassRoster key={selected.id} path={schoolId + '/classes/' + selected.id} name={selected.name}
            members={data.members} canAssign={role === 'admin'} />}
          {role === 'admin' && (
            <>
              <div className="admin-actions">
                <details className="school-section admin-action">
                  <summary>{translate('createClass')}</summary>
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const body = Object.fromEntries(new FormData(form));
                    void action.run(async () => {
                      await schoolRequest(schoolId + '/classes', body);
                      form.reset();
                      refresh();
                    }, 'classCreated');
                  }}>
                    <label className="field">{translate('className')}<input name="name" maxLength={100} required /></label>
                    <button type="submit" disabled={action.busy}>{translate('createClass')}</button>
                  </form>
                </details>
                <details className="school-section admin-action">
                  <summary>{translate('inviteTeacher')}</summary>
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const body = Object.fromEntries(new FormData(form));
                    void action.run(async () => {
                      await schoolRequest(schoolId + '/invitations', body);
                      form.reset();
                    }, 'invitationSent');
                  }}>
                    <label className="field">{translate('teacherEmail')}<input name="email" type="email" dir="ltr" maxLength={254} required /></label>
                    <button type="submit" disabled={action.busy}>{translate('inviteTeacher')}</button>
                  </form>
                </details>
              </div>
              <details className="school-section admin-members">
                <summary>{translate('schoolMembers')} <span className="dashboard-count">{new Intl.NumberFormat(language).format(data.members.length)}</span></summary>
                <ul className="school-list">
                  {data.members.map((member) => (
                    <li key={member.userId} className="school-row">
                      <span><bdi>{member.displayName}</bdi> · {translate(member.role)} · {translate(member.status)}</span>
                      {member.role !== 'admin' && member.status === 'active' && (
                        <button type="button" disabled={action.busy} onClick={() => {
                          if (!window.confirm(translate('confirmSuspension'))) return;
                          setClassId('');
                          void action.run(async () => {
                            await schoolRequest(schoolId + '/members/' + member.userId + '/suspend', {});
                            refresh();
                          }, 'suspended');
                        }}>{translate('suspend')}</button>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </>
      )}
    </>
  );
}

function ClassRoster({ path, name, members, canAssign }) {
  const { translate } = useLocale();
  const load = useCallback((signal) => schoolRequest(path + '/roster', undefined, signal), [path]);
  const { data, error, refresh } = useSchoolData(load);
  const action = useSchoolAction();
  const availableTeachers = members.filter((member) =>
    member.role === 'teacher' && member.status === 'active' && !data?.some(({ userId }) => userId === member.userId));

  return (
    <section className="school-section">
      <h4>{translate('classRoster')} · <bdi>{name}</bdi></h4>
      <SchoolFeedback error={error ?? action.error} notice={action.notice ?? (!data && !error ? 'sending' : undefined)} />
      {data?.length === 0 && <p>{translate('emptyRoster')}</p>}
      <ul className="school-list">
        {data?.map(({ userId, displayName, role }) => <li key={userId}><bdi>{displayName}</bdi> · {translate(role)}</li>)}
      </ul>
      {canAssign && data && availableTeachers.length > 0 && (
        <form onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const body = Object.fromEntries(new FormData(form));
          void action.run(async () => {
            await schoolRequest(path + '/teachers', body);
            form.reset();
            refresh();
          }, 'teacherAssigned');
        }}>
          <label className="field">{translate('teacher')}
            <select name="userId" required defaultValue="">
              <option value="" disabled>{translate('selectTeacher')}</option>
              {availableTeachers.map(({ userId, displayName }) => <option key={userId} value={userId}>{displayName}</option>)}
            </select>
          </label>
          <button type="submit" disabled={action.busy}>{translate('assignTeacher')}</button>
        </form>
      )}
    </section>
  );
}
