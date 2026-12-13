import { useCallback, useRef, useState } from 'react';
import { quizLimits } from '@learning/contracts/quizzes';
import { ApiRequestError, quizRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { deadlineInput, deadlineInstant, formatAssignmentDate } from '../assignments/assignment-date.js';
import { SchoolFeedback } from '../schools/SchoolFeedback.jsx';
import { useSchoolAction, useSchoolData } from '../schools/useSchoolData.js';
import { AttemptHistory, attemptUrl } from './QuizGradingPage.jsx';
import { EmptyState, PageHeader } from '../../app/ui.jsx';

const types = { single: 'quizSingle', multiple: 'quizMultiple', boolean: 'quizBoolean', written: 'quizWritten' };
const choiceType = (type) => type === 'single' || type === 'multiple';
const newOption = () => ({ id: crypto.randomUUID(), text: '' });

function emptyQuestion(type = 'single', key = crypto.randomUUID()) {
  return { key, type, prompt: '', points: 1, options: choiceType(type) ? [newOption(), newOption()] : [],
    correct: choiceType(type) ? [] : null };
}

function QuestionEditor({ question, index, update, remove, readOnly }) {
  const { language, translate } = useLocale();
  const number = new Intl.NumberFormat(language);
  const { key, type, prompt, points, options, correct } = question;
  return (
    <fieldset className="course-section-editor">
      <legend>{translate('quizQuestion')} {number.format(index + 1)}</legend>
      <label className="field">
        {translate('quizQuestionType')}
        <select value={type} onChange={(event) => update({ ...emptyQuestion(event.target.value, key), prompt, points })}>
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{translate(label)}</option>)}
        </select>
      </label>
      <label className="field">
        {translate('quizPrompt')}
        <textarea dir="auto" required maxLength={quizLimits.prompt} value={prompt}
          onChange={(event) => update({ ...question, prompt: event.target.value })} />
      </label>
      <label className="field">
        {translate('quizPoints')}
        <input type="number" min="1" max={quizLimits.points} required value={points}
          onChange={(event) => update({ ...question, points: event.target.value })} />
      </label>
      {choiceType(type) && (
        <fieldset>
          <legend>{translate('quizOptions')}</legend>
          {options.map((option, optionIndex) => {
            const selected = correct.includes(option.id);
            const labelNumber = number.format(optionIndex + 1);
            return (
              <div className="quiz-option" key={option.id}>
                <label className="field">
                  {translate('quizOption')} {labelNumber}
                  <input dir="auto" required maxLength={quizLimits.option} value={option.text}
                    onChange={(event) => update({ ...question, options: options.map((item) => item.id === option.id
                      ? { ...item, text: event.target.value } : item) })} />
                </label>
                <label className="school-check">
                  <input type={type === 'single' ? 'radio' : 'checkbox'} name={'correct-' + key} checked={selected}
                    onChange={() => update({ ...question, correct: type === 'single' ? [option.id]
                      : selected ? correct.filter((id) => id !== option.id) : [...correct, option.id] })} />
                  {translate('quizCorrectOption')} {labelNumber}
                </label>
                {!readOnly && options.length > 2 && <button type="button" onClick={() => update({
                  ...question, options: options.filter(({ id }) => id !== option.id), correct: correct.filter((id) => id !== option.id),
                })}>{translate('quizRemoveOption')} {labelNumber}</button>}
              </div>
            );
          })}
          {!readOnly && <button type="button" disabled={options.length >= quizLimits.options}
            onClick={() => update({ ...question, options: [...options, newOption()] })}>{translate('quizAddOption')}</button>}
        </fieldset>
      )}
      {type === 'boolean' && (
        <fieldset>
          <legend>{translate('quizCorrectAnswer')}</legend>
          {[true, false].map((value) => <label className="school-check" key={String(value)}>
            <input type="radio" name={'correct-' + key} checked={correct === value}
              onChange={() => update({ ...question, correct: value })} />
            {translate(value ? 'quizTrue' : 'quizFalse')}
          </label>)}
        </fieldset>
      )}
      {!readOnly && <button type="button" disabled={!remove} onClick={remove}>{translate('quizRemoveQuestion')}</button>}
    </fieldset>
  );
}

function QuizEditor({ quiz, timezone, path, readOnly, onSaved }) {
  const { translate } = useLocale();
  const action = useSchoolAction();
  const [questions, setQuestions] = useState(() => quiz ? quiz.questions.map((question) => ({
    ...question, key: question.id, options: question.options ?? [],
  })) : [emptyQuestion()]);
  const initialOpens = deadlineInput(quiz?.opensAt, timezone);
  const initialCloses = deadlineInput(quiz?.closesAt, timezone);

  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    function instant(key, initial) {
      const localTime = fields.get(key);
      if (!localTime) return null;
      const value = localTime === initial ? quiz[key] : deadlineInstant(localTime, timezone);
      if (!value) throw new ApiRequestError('quizInvalidDate', 400);
      return value;
    }
    void action.run(async () => {
      const opensAt = instant('opensAt', initialOpens);
      const closesAt = instant('closesAt', initialCloses);
      if (opensAt && closesAt && Date.parse(opensAt) >= Date.parse(closesAt)) throw new ApiRequestError('quizInvalidDateRange', 400);
      if (questions.some(({ type, correct }) => choiceType(type) ? !correct.length : type === 'boolean' && correct === null)) {
        throw new ApiRequestError('quizCorrectRequired', 400);
      }
      const saved = await quizRequest(quiz ? path + '/edit' : path, {
        title: fields.get('title'), opensAt, closesAt,
        timeLimitMinutes: fields.get('timeLimitMinutes') ? Number(fields.get('timeLimitMinutes')) : null,
        attemptLimit: Number(fields.get('attemptLimit')),
        questions: questions.map(({ type, prompt, points, options, correct }) => ({ type, prompt, points: Number(points), options, correct })),
      });
      onSaved(saved);
    });
  }

  return (
    <form onSubmit={save} aria-busy={action.busy}>
      <SchoolFeedback error={action.error} notice={action.notice} />
      <fieldset className="course-edit-fields quiz-fields" disabled={action.busy || readOnly}>
        <label className="field">{translate('quizTitle')}
          <input name="title" dir="auto" required maxLength={quizLimits.title} defaultValue={quiz?.title} />
        </label>
        <div className="quiz-settings">
          <label className="field"><span>{translate('quizOpens')} (<bdi>{timezone}</bdi>)</span>
            <input name="opensAt" type="datetime-local" dir="ltr" defaultValue={initialOpens} />
          </label>
          <label className="field"><span>{translate('quizCloses')} (<bdi>{timezone}</bdi>)</span>
            <input name="closesAt" type="datetime-local" dir="ltr" defaultValue={initialCloses} />
          </label>
          <label className="field">{translate('quizTimeLimitMinutes')}
            <input name="timeLimitMinutes" type="number" min="1" max={quizLimits.minutes} defaultValue={quiz?.timeLimitMinutes ?? ''} />
          </label>
          <label className="field">{translate('quizAttemptLimitLabel')}
            <input name="attemptLimit" type="number" min="1" max={quizLimits.attempts} required defaultValue={quiz?.attemptLimit ?? 1} />
          </label>
        </div>
        {questions.map((question, index) => (
          <QuestionEditor key={question.key} question={question} index={index} readOnly={readOnly}
            update={(updated) => setQuestions((current) => current.map((item) => item.key === question.key ? updated : item))}
            remove={questions.length > 1 ? () => setQuestions((current) => current.filter((item) => item.key !== question.key)) : undefined} />
        ))}
        {!readOnly && <div className="school-actions">
          <button type="button" disabled={questions.length >= quizLimits.questions}
            onClick={() => setQuestions((current) => [...current, emptyQuestion()])}>{translate('quizAddQuestion')}</button>
          <button type="submit" className="primary">{translate(quiz ? 'quizSave' : 'quizCreate')}</button>
        </div>}
      </fieldset>
    </form>
  );
}

function quizListUrl(coursePath) {
  const [schoolId, courseId] = coursePath.split('/');
  return '/schools/' + schoolId + '/courses/' + courseId + '/quizzes';
}

function Availability({ quiz, timezone }) {
  const { language, translate } = useLocale();
  return (
    <>
      {quiz.opensAt && <p>{translate('quizOpens')} <time dateTime={quiz.opensAt}><bdi>{formatAssignmentDate(quiz.opensAt, timezone, language)}</bdi></time> (<bdi>{timezone}</bdi>)</p>}
      {quiz.closesAt && <p>{translate('quizCloses')} <time dateTime={quiz.closesAt}><bdi>{formatAssignmentDate(quiz.closesAt, timezone, language)}</bdi></time> (<bdi>{timezone}</bdi>)</p>}
    </>
  );
}

export function QuizList({ coursePath }) {
  const { translate } = useLocale();
  const listUrl = quizListUrl(coursePath);
  const courseUrl = listUrl.slice(0, -'/quizzes'.length);
  const load = useCallback((signal) => quizRequest(coursePath, undefined, signal), [coursePath]);
  const { data, error, refresh } = useSchoolData(load);
  const teacher = data?.role === 'teacher';
  return (
    <>
      <PageHeader title={translate('quizzes')} description={translate('quizzesWorkspaceIntro')} backHref={courseUrl + (teacher ? '/edit' : '')} backLabel={translate('assignmentBackToCourse')} />
      <SchoolFeedback error={error} notice={!data && !error ? 'sending' : undefined} />
      {error && <button type="button" onClick={refresh}>{translate('quizRetry')}</button>}
      {data?.quizzes.length === 0 && <EmptyState icon="quizzes" title={translate('quizListEmpty')} description={translate(teacher ? 'quizEmptyTeacher' : 'activityEmptyStudent')} />}
      {data?.quizzes.length > 0 && (
        <ul className="school-list activity-list">
          {data.quizzes.map((quiz) => <li key={quiz.id}><a href={listUrl + '/' + quiz.id}><bdi>{quiz.title}</bdi></a></li>)}
        </ul>
      )}
      {teacher && <details className="school-section">
        <summary>{translate('quizNew')}</summary>
        <QuizEditor path={coursePath} timezone={data.timezone} onSaved={({ id }) => location.assign(listUrl + '/' + id)} />
      </details>}
    </>
  );
}

function StudentQuiz({ data, path, url, refresh }) {
  const { language, translate } = useLocale();
  const action = useSchoolAction();
  const request = useRef();
  const number = new Intl.NumberFormat(language);
  const { quiz, attempts, canStart } = data;
  const active = attempts.find(({ status }) => status === 'active');
  const attemptsExhausted = attempts.length >= quiz.attemptLimit;
  function start() {
    request.current ??= crypto.randomUUID();
    void action.run(async () => {
      const attempt = await quizRequest(path + '/start', { requestKey: request.current });
      location.assign(attemptUrl(url, attempt.id));
    });
  }
  return (
    <>
      <p>{translate('quizAttemptLimitLabel')} <bdi>{number.format(quiz.attemptLimit)}</bdi></p>
      <p>{quiz.timeLimitMinutes ? <>{translate('quizTimeLimitMinutes')} <bdi>{number.format(quiz.timeLimitMinutes)}</bdi></> : translate('quizUntimed')}</p>
      <p>{translate('quizConnectionHelp')}</p>
      <SchoolFeedback error={action.error} />
      <div className="school-actions">
        {active ? <a className="primary" href={attemptUrl(url, active.id)}>{translate('quizResume')}</a>
          : canStart ? <button className="primary" type="button" disabled={action.busy} onClick={start}>{translate('quizStart')}</button>
          : <p>{translate(attemptsExhausted ? 'quizAttemptLimit' : 'quizUnavailable')}</p>}
        {(action.error || (!active && !canStart && !attemptsExhausted)) &&
          <button type="button" onClick={refresh}>{translate('quizRefresh')}</button>}
      </div>
    </>
  );
}

export function QuizPage({ coursePath, quizId }) {
  const { translate } = useLocale();
  const path = coursePath + '/' + quizId;
  const listUrl = quizListUrl(coursePath);
  const url = listUrl + '/' + quizId;
  const load = useCallback((signal) => quizRequest(path, undefined, signal), [path]);
  const { data, error, refresh } = useSchoolData(load);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState();
  const teacher = data?.role === 'teacher';
  return (
    <>
      <PageHeader title={data?.quiz.title ?? translate('quizzes')} description={translate('quizDetailIntro')} backHref={listUrl} backLabel={translate('quizBackToList')} />
      <SchoolFeedback error={error} notice={!data && !error ? 'sending' : notice} />
      {error && <button type="button" onClick={refresh}>{translate('quizRetry')}</button>}
      {data && <>
        <Availability quiz={data.quiz} timezone={data.timezone} />
        {teacher ? <details className="school-section">
          <summary>{translate(data.editable ? 'quizEdit' : 'quizQuestions')}</summary>
          {!data.editable && <p>{translate('quizLocked')}</p>}
          <QuizEditor key={revision} quiz={data.quiz} timezone={data.timezone} path={path} readOnly={!data.editable}
            onSaved={() => { setNotice('quizSaved'); setRevision((current) => current + 1); refresh(); }} />
        </details> : <StudentQuiz data={data} path={path} url={url} refresh={refresh} />}
        <AttemptHistory attempts={data.attempts} teacher={teacher} url={url} timezone={data.timezone} />
      </>}
    </>
  );
}
