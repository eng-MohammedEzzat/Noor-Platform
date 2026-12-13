import { useEffect, useRef, useState } from 'react';
import { quizRequest } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { QuizGradingPage } from './QuizGradingPage.jsx';
import { PageHeader } from '../../app/ui.jsx';

export function AttemptPage({ coursePath, quizId, attemptId }) {
  const { translate } = useLocale();
  const path = coursePath + '/' + quizId + '/attempts/' + attemptId;
  const [attempt, setAttempt] = useState();
  const [teacher, setTeacher] = useState(false);
  const [error, setError] = useState();
  const [saved, setSaved] = useState(false);
  const [remaining, setRemaining] = useState();
  const [busy, setBusy] = useState(false);
  const pending = useRef(new Map());
  const running = useRef(false);
  const current = useRef();
  const offset = useRef(0);

  function accept(dto) {
    offset.current = Date.parse(dto.serverNow) - Date.now();
    current.current = dto;
    setAttempt(dto);
  }
  async function recover() {
    try {
      accept(await quizRequest(path));
      setError(undefined);
    } catch (failure) { setError(failure.message); }
  }
  async function flush() {
    if (running.current) return false;
    running.current = true;
    try {
      while (pending.current.size) {
        const [questionId, answer] = pending.current.entries().next().value;
        const result = await quizRequest(path + '/answer', { questionId, answer });
        if (pending.current.get(questionId) === answer) pending.current.delete(questionId);
        current.current = result;
        if (result.status !== 'active') accept(result);
      }
      setSaved(true);
      setError(undefined);
      return true;
    } catch (failure) {
      setError(failure.message);
      return false;
    } finally { running.current = false; }
  }
  useEffect(() => {
    let active = true;
    Promise.all([quizRequest(path), quizRequest(coursePath + '/' + quizId)]).then(([dto, detail]) => {
      if (active) { accept(dto); setTeacher(detail.role === 'teacher'); }
    }).catch((failure) => { if (active) setError(failure.message); });
    function online() { if (pending.current.size) void flush(); else void recover(); }
    addEventListener('online', online);
    return () => { active = false; removeEventListener('online', online); };
  }, [path]);
  useEffect(() => {
    const interval = setInterval(() => {
      const dto = current.current;
      if (dto?.status === 'active' && navigator.onLine && pending.current.size && !running.current) {
        void flush();
      }
      if (dto?.deadline && dto.status === 'active') {
        const seconds = Math.max(0, Math.ceil((Date.parse(dto.deadline) - Date.now() - offset.current) / 1000));
        setRemaining(seconds);
        if (!seconds && !running.current) void recover();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [path]);

  function change(questionId, answer) {
    pending.current.set(questionId, answer);
    setSaved(false);
    setAttempt((value) => ({ ...value, questions: value.questions.map((question) => question.id === questionId ? { ...question, answer } : question) }));
    void flush();
  }
  async function finish() {
    if (!window.confirm(translate('quizConfirmSubmit'))) return;
    setBusy(true);
    try {
      if (!await flush()) return;
      accept(await quizRequest(path + '/finish', {}));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return (
    <>
      <PageHeader title={translate('quizAttempt')} backHref={'/schools/' + coursePath.split('/')[0] + '/courses/' + coursePath.split('/')[1] + '/quizzes/' + quizId} backLabel={translate('quizBackToList')} />
      {error && <p role="alert" className="form-error">{translate(error)} {translate('quizConnectionHelp')} <button onClick={() => pending.current.size ? void flush() : void recover()}>{translate('quizRetry')}</button></p>}
      {!attempt && !error && <p role="status">{translate('sending')}</p>}
      {attempt && (attempt.status !== 'active' || teacher ? <QuizGradingPage attempt={attempt} path={path} teacher={teacher && attempt.status !== 'active'} onGrade={accept} /> : <>
        <p>{translate('quizConnectionHelp')}</p>
        {attempt.deadline && <p role="timer">{translate('quizTimeRemaining')} {remaining === undefined ? '…' : Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')}</p>}
        {saved && <p role="status">{translate('quizAnswersSaved')}</p>}
        <fieldset disabled={busy || remaining === 0} className="course-edit-fields">
          {attempt.questions.map((question) => (
            <fieldset key={question.id}>
              <legend dir="auto">{question.prompt}</legend>
              {question.type === 'written' ? <label className="field">{translate('quizWrittenAnswer')}<textarea maxLength={4000} value={question.answer ?? ''} onChange={(event) => change(question.id, event.target.value)} /></label>
                : question.type === 'boolean' ? [true, false].map((value) => <label className="school-check" key={String(value)}><input type="radio" name={question.id} checked={question.answer === value} onChange={() => change(question.id, value)} />{translate(value ? 'quizTrue' : 'quizFalse')}</label>)
                : question.options.map((option) => <label className="school-check" key={option.id}><input type={question.type === 'single' ? 'radio' : 'checkbox'} name={question.id} checked={question.answer?.includes(option.id) ?? false} onChange={(event) => change(question.id, question.type === 'single' ? [option.id] : event.target.checked ? [...(question.answer ?? []), option.id] : question.answer.filter((id) => id !== option.id))} /><bdi>{option.text}</bdi></label>)}
            </fieldset>
          ))}
          <button className="primary" onClick={() => void finish()}>{translate('quizSubmit')}</button>
        </fieldset>
      </>)}
    </>
  );
}
