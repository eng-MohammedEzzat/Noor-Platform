import { pendingBoards } from '../../offline/board-store.js';
import { useEffect, useRef, useState } from 'react';
import { accountRequest, ApiRequestError } from '../../app/api-client.js';
import { useLocale } from '../../i18n/provider.jsx';
import { pendingTeacherInvitation } from '../schools/SchoolChooser.jsx';
import { clearAccountData } from '../../offline/downloads.js';
import { getOfflineUser } from '../../offline/session-partition.js';
import { pendingCompletions } from '../../offline/completion-queue.js';

const forms = {
  '/login': { title: 'login', submit: 'login', endpoint: 'login', fields: ['email', 'password'] },
  '/register': { title: 'register', submit: 'register', endpoint: 'register', fields: ['displayName', 'email', 'newPassword'], success: 'checkEmail' },
  '/forgot-password': { title: 'forgot', submit: 'sendLink', endpoint: 'forgot-password', fields: ['email'], success: 'linkRequested' },
  '/resend-verification': { title: 'resend', submit: 'sendLink', endpoint: 'resend-verification', fields: ['email'], success: 'linkRequested' },
  '/verify': { title: 'verify', submit: 'verify', endpoint: 'verify', fields: [], success: 'verified', token: true, hint: 'verifyHint' },
  '/reset-password': { title: 'reset', submit: 'savePassword', endpoint: 'reset-password', fields: ['newPassword'], success: 'passwordChanged', token: true, hint: 'resetHint' },
};

export const isAccountPath = (path) => Object.hasOwn(forms, path);

function Input({ field, label = field }) {
  const { translate } = useLocale();
  const secret = field === 'password' || field === 'newPassword';
  const newSecret = field === 'newPassword';
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={field}>{translate(label)}</label>
      <div className="input-wrap">
        <input
          id={field}
          type={secret && !visible ? 'password' : field === 'email' ? 'email' : 'text'}
          name={newSecret ? 'password' : field}
          autoComplete={newSecret ? 'new-password' : secret ? 'current-password' : field === 'email' ? 'email' : 'name'}
          dir={secret || field === 'email' ? 'ltr' : 'auto'}
          minLength={newSecret ? 12 : undefined}
          maxLength={secret ? 128 : field === 'email' ? 254 : 100}
          aria-describedby={newSecret ? 'password-hint' : undefined}
          required
        />
        {secret && (
          <button className="password-toggle" type="button" aria-controls={field} onClick={() => setVisible(!visible)}>
            {translate(visible ? 'hidePassword' : 'showPassword')}
          </button>
        )}
      </div>
      {newSecret && <small id="password-hint">{translate('passwordHint')}</small>}
    </div>
  );
}

function accountError(error) {
  return error instanceof ApiRequestError ? error.message : 'unexpectedError';
}

export function AccountForm({ path }) {
  const form = forms[path];
  const { translate } = useLocale();
  const [token] = useState(() => form.token ? new URLSearchParams(location.hash.slice(1)).get('token') : null);
  const [notice, setNotice] = useState();
  const [error, setError] = useState();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (form.token && location.hash) history.replaceState(null, '', location.pathname + location.search);
  }, [form.token]);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (token) body.token = token;
    setPending(true);
    setError(undefined);
    try {
      await accountRequest(form.endpoint, body);
      if (path === '/login') location.assign(pendingTeacherInvitation() ? '/accept-invitation' : '/account');
      else setNotice(form.success);
    } catch (failure) {
      setError(accountError(failure));
    } finally {
      setPending(false);
    }
  }

  const missingToken = form.token && !token;
  return (
    <>
      {(path === '/login' || path === '/register') && <span className="entry-eyebrow">{translate('entryAccountEyebrow')}</span>}
      <h1>{translate(form.title)}</h1>
      {path === '/login' && <p className="form-intro">{translate('loginIntro')}</p>}
      {path === '/register' && <p className="form-intro">{translate('entryRegisterIntro')}</p>}
      {missingToken && <p role="status">{translate(form.hint ?? 'invalidToken')}</p>}
      {notice && <p role="status" className="form-notice">{translate(notice)}</p>}
      {error && <p role="alert" className="form-error">{translate(error)}</p>}
      {!notice && !missingToken && (
        <form onSubmit={submit} aria-busy={pending}>
          {form.fields.map((field) => (
            <Input key={field} field={field} label={path === '/register' && field === 'newPassword' ? 'password' : field} />
          ))}
          <button className="primary" disabled={pending}>{translate(pending ? 'sending' : form.submit)}</button>
        </form>
      )}
      <nav className="account-links" aria-label={translate('account')}>
        {path === '/login' ? (
          <div className="account-alternative"><span>{translate('newHere')}</span> <a href="/register">{translate('register')}</a></div>
        ) : <a href="/login">{translate('login')}</a>}
        {(path === '/login' || path === '/reset-password') && <a href="/forgot-password">{translate('forgot')}</a>}
        {(path === '/login' || path === '/register' || path === '/verify') && <a href="/resend-verification">{translate('resend')}</a>}
      </nav>
      {(path === '/login' || path === '/register') && <p className="entry-mobile-promise">{translate('entryMobilePromise')}</p>}
    </>
  );
}

export function AccountPage() {
  const { translate } = useLocale();
  const [profile, setProfile] = useState();
  const [error, setError] = useState();
  const [pending, setPending] = useState(false);
  const profileContainer = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    accountRequest('me', undefined, signal).then(setProfile, (failure) => {
      if (!controller.signal.aborted) setError(accountError(failure));
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    function clearSnapshot() {
      const account = profileContainer.current;
      if (account) account.hidden = true;
    }
    function restore(event) {
      if (event.persisted) location.reload();
    }
    addEventListener('pagehide', clearSnapshot);
    addEventListener('pageshow', restore);
    return () => {
      removeEventListener('pagehide', clearSnapshot);
      removeEventListener('pageshow', restore);
    };
  }, []);

  async function logout() {
    const user = getOfflineUser();
    if (user && (await pendingCompletions(user.userId) || await pendingBoards(user.userId)) && !window.confirm(translate('offlineLogoutWarning'))) return;
    setPending(true);
    setError(undefined);
    try {
      try { await accountRequest('logout', {}); }
      catch {
        // Clear this shared device immediately; revoke its server session on reconnect.
        localStorage.setItem('learning-pending-logout', '1');
      }
      if (user) await clearAccountData(user.userId);
      localStorage.removeItem('learning-offline-user');
      setProfile(undefined);
      location.replace('/login');
    } catch (failure) {
      setError(accountError(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1>{translate('account')}</h1>
      {error && <p role="alert" className="form-error">{translate(error)}</p>}
      {profile ? (
        <div ref={profileContainer}>
          <p dir="auto">{profile.displayName} <bdi>{profile.email}</bdi></p>
          <button className="primary" onClick={() => void logout()} disabled={pending}>{translate('logout')}</button>
        </div>
      ) : error ? <a href="/login">{translate('login')}</a> : <p role="status">{translate('sending')}</p>}
    </>
  );
}
