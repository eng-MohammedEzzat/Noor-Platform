import { useCallback, useEffect, useState } from 'react';
import { courseLimits } from '@learning/contracts/courses';
import { courseRequest, schoolRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { ResourceUpload } from './ResourceUpload.jsx';
import { PageHeader } from '../../app/ui.jsx';

function move(items, index, offset) {
  const target = index + offset;
  if (target < 0 || target >= items.length) return items;
  const reordered = [...items];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}

function OrderButtons({ index, length, onMove }) {
  const { translate } = useLocale();
  return (
    <>
      <button type="button" className="order-button" disabled={index === 0} onClick={() => onMove(-1)} aria-label={translate('moveUp')}>↑</button>
      <button type="button" className="order-button" disabled={index === length - 1} onClick={() => onMove(1)} aria-label={translate('moveDown')}>↓</button>
    </>
  );
}

function SectionEditor({ section, index, length, addAllowed, onChange, onMove, onRemove, resourceControls }) {
  const { translate, language } = useLocale();
  const format = new Intl.NumberFormat(language);
  const setLessons = (lessons) => onChange({ ...section, lessons });

  return (
    <fieldset className="course-section-editor">
      <legend>{translate('courseSection')} {format.format(index + 1)}</legend>
      <label className="field">{translate('sectionTitle')}
        <input dir="auto" value={section.title} onChange={(event) => onChange({ ...section, title: event.target.value })}
          maxLength={courseLimits.title} required />
      </label>
      <div className="school-actions">
        <OrderButtons index={index} length={length} onMove={onMove} />
        <button type="button" onClick={onRemove}>{translate('removeSection')}</button>
      </div>
      {section.lessons.map((lesson, lessonIndex) => (
        <fieldset key={lesson.id}>
          <legend>{translate('lesson')} {format.format(lessonIndex + 1)}</legend>
          <label className="field">{translate('lessonTitle')}
            <input value={lesson.title} dir="auto" required maxLength={courseLimits.title} onChange={(event) => {
              setLessons(section.lessons.map((item) => item.id === lesson.id ? { ...item, title: event.target.value } : item));
            }} />
          </label>
          <div className="field">
            <label htmlFor={'text-' + lesson.id}>{translate('lessonText')}</label>
            <textarea id={'text-' + lesson.id} value={lesson.body} dir="auto" rows={5} maxLength={courseLimits.lessonBody} onChange={(event) => {
              setLessons(section.lessons.map((item) => item.id === lesson.id ? { ...item, body: event.target.value } : item));
            }} />
          </div>
          <div className="school-actions">
            <OrderButtons index={lessonIndex} length={section.lessons.length} onMove={(offset) => setLessons(move(section.lessons, lessonIndex, offset))} />
            <button type="button" onClick={() => setLessons(section.lessons.filter(({ id }) => id !== lesson.id))}>{translate('removeLesson')}</button>
          </div>
          {resourceControls(lesson.id)}
        </fieldset>
      ))}
      <button type="button" disabled={!addAllowed} onClick={() => setLessons([
        ...section.lessons, { id: crypto.randomUUID(), title: '', body: '', resourceIds: [] },
      ])}>{translate('addLesson')}</button>
    </fieldset>
  );
}

function DraftPreview({ draft }) {
  const { translate } = useLocale();
  return (
    <section className="school-section" aria-labelledby="draft-preview-heading">
      <h2 id="draft-preview-heading">{translate('previewDraft')}</h2>
      <h3 dir="auto">{draft.title}</h3>
      {!draft.sections.length && <p>{translate('noLessons')}</p>}
      {draft.sections.map(({ id, title, lessons }) => (
        <div key={id}>
          <h4 dir="auto">{title}</h4>
          {lessons.map((lesson) => (
            <details key={lesson.id}>
              <summary><bdi>{lesson.title}</bdi></summary>
              <p className="lesson-body" dir="auto">{lesson.body}</p>
            </details>
          ))}
        </div>
      ))}
    </section>
  );
}

function EditorForm({ initialDraft, classes, path }) {
  const { translate, language } = useLocale();
  const [draft, setDraft] = useState(initialDraft);
  const [savedLessons, setSavedLessons] = useState(() =>
    new Set(initialDraft.sections.flatMap(({ lessons }) => lessons.map(({ id }) => id))));
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const action = useSchoolAction();
  const archived = draft.status === 'archived';

  useEffect(() => {
    if (!dirty) return;
    function warn(event) { event.preventDefault(); event.returnValue = ''; }
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  function change(changes) {
    setDraft((current) => ({ ...current, ...changes }));
    setDirty(true);
  }

  async function saveDraft() {
    const { title, sections, classIds, revision } = draft;
    const saved = await courseRequest(path + '/draft', { title, sections, classIds, revision });
    setDraft(saved);
    setSavedLessons(new Set(saved.sections.flatMap(({ lessons }) => lessons.map(({ id }) => id))));
    setDirty(false);
    return saved;
  }

  const lessonCount = draft.sections.reduce((count, { lessons }) => count + lessons.length, 0);
  return (
    <>
      <p className="course-editor-status">{translate(draft.status)}{draft.version > 0 && ' · ' + translate('courseVersion') + ' ' + new Intl.NumberFormat(language).format(draft.version)}{dirty && ' · ' + translate('unsavedChanges')}</p>
      <SchoolFeedback error={action.error} notice={action.notice} />
      {!archived && (
        <form onSubmit={(event) => {
          event.preventDefault();
          const publish = event.nativeEvent.submitter?.getAttribute('value') === 'publish';
          void action.run(async () => {
            const saved = dirty ? await saveDraft() : draft;
            if (!publish) return;
            const released = await courseRequest(path + '/publish', { revision: saved.revision });
            setDraft({ ...saved, ...released, status: 'published' });
          }, publish ? 'coursePublished' : 'draftSaved');
        }}>
          <fieldset className="course-edit-fields" disabled={action.busy}>
            <label className="field">{translate('courseTitle')}
              <input value={draft.title} dir="auto" maxLength={courseLimits.title} required onChange={(event) => change({ title: event.target.value })} />
            </label>
            <fieldset>
              <legend>{translate('courseClasses')}</legend>
              {!classes.length && <p>{translate('noCourseClasses')}</p>}
              {classes.map(({ id, name }) => (
                <label key={id} className="school-check">
                  <input type="checkbox" checked={draft.classIds.includes(id)} onChange={(event) => change({
                    classIds: event.target.checked ? [...draft.classIds, id] : draft.classIds.filter((classId) => classId !== id),
                  })} /><bdi>{name}</bdi>
                </label>
              ))}
            </fieldset>
            {draft.sections.map((section, index) => (
              <SectionEditor key={section.id} section={section} index={index} length={draft.sections.length}
                addAllowed={lessonCount < courseLimits.lessons}
                resourceControls={(lessonId) => savedLessons.has(lessonId) ? (
                  <ResourceDetails schoolId={draft.schoolId} courseId={draft.id} lessonId={lessonId} />
                ) : <small>{translate('saveLessonBeforeUpload')}</small>}
                onMove={(offset) => change({ sections: move(draft.sections, index, offset) })}
                onRemove={() => change({ sections: draft.sections.filter(({ id }) => id !== section.id) })}
                onChange={(updated) => change({ sections: draft.sections.map((item) => item.id === updated.id ? updated : item) })} />
            ))}
            <div className="school-actions">
              <button type="button" disabled={draft.sections.length >= courseLimits.sections} onClick={() => change({
                sections: [...draft.sections, { id: crypto.randomUUID(), title: '', lessons: [] }],
              })}>{translate('addSection')}</button>
              <button type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{translate('previewDraft')}</button>
            </div>
            <div className="school-actions course-save-actions">
              <button type="submit">{translate('saveDraft')}</button>
              <button className="primary" type="submit" value="publish">{translate(draft.version ? 'publishUpdate' : 'publishCourse')}</button>
            </div>
            <div className="school-actions course-danger-actions">
              <button className="button-danger" type="button" onClick={() => {
                if (!window.confirm(translate('confirmArchive'))) return;
                void action.run(async () => {
                  const saved = dirty ? await saveDraft() : draft;
                  await courseRequest(path + '/archive', { revision: saved.revision });
                  setDraft({ ...saved, status: 'archived' });
                }, 'courseArchived');
              }}>{translate('archiveCourse')}</button>
            </div>
          </fieldset>
        </form>
      )}
      {(preview || archived) && <DraftPreview draft={draft} />}
    </>
  );
}

function ResourceDetails(props) {
  const { translate } = useLocale();
  const [opened, setOpened] = useState(false);
  return (
    <details onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
      <summary>{translate('manageLessonResources')}</summary>
      {opened && <ResourceUpload {...props} />}
    </details>
  );
}

export function CourseEditor({ schoolId, courseId }) {
  const { translate } = useLocale();
  const path = schoolId + '/' + courseId;
  const load = useCallback(async (signal) => {
    const [draft, classes] = await Promise.all([
      courseRequest(path + '/draft', undefined, signal),
      schoolRequest(schoolId + '/classes', undefined, signal),
    ]);
    return { draft, classes };
  }, [path, schoolId]);
  const { data, error } = useSchoolData(load);
  return (
    <>
      <PageHeader title={translate('courseEditor')} description={translate('editorWorkspaceIntro')} backHref="/schools" backLabel={translate('returnToSchools')} />
      <SchoolFeedback error={error} notice={!data && !error ? 'sending' : undefined} />
      {data && <div className="resource-links">
        <a href={'/schools/' + schoolId + '/courses/' + courseId + '/assignments'}>{translate('assignments')}</a>
        <a href={'/schools/' + schoolId + '/courses/' + courseId + '/quizzes'}>{translate('quizzes')}</a>
        <a href={'/schools/' + schoolId + '/courses/' + courseId + '/progress'}>{translate('progressTitle')}</a>
      </div>}
      {data && <EditorForm key={path} initialDraft={data.draft} classes={data.classes} path={path} />}
    </>
  );
}
