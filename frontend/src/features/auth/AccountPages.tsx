import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AccountProfile } from '@learning/contracts/auth';
import { accountRequest, ApiRequestError } from '../../app/api-client.ts';
import { useLocale } from '../../i18n/provider.tsx';
import type { MessageKey } from '../../i18n/provider.tsx';

const forms = {
  '/login': { title: 'login', submit: 'login', endpoint: 'login', fields: ['email', 'password'] },
  '/register': { title: 'register', submit: 'register', endpoint: 'register', fields: ['displayName', 'email', 'newPassword'], success: 'checkEmail' },
  '/forgot-password': { title: 'forgot', submit: 'sendLink', endpoint: 'forgot-password', fields: ['email'], success: 'linkRequested' },
  '/resend-verification': { title: 'resend', submit: 'sendLink', endpoint: 'resend-verification', fields: ['email'], success: 'linkRequested' },
  '/verify': { title: 'verify', submit: 'verify', endpoint: 'verify', fields: [], success: 'verified', token: true, hint: 'verifyHint' },
  '/reset-password': { title: 'reset', submit: 'savePassword', endpoint: 'reset-password', fields: ['newPassword'], success: 'passwordChanged', token: true, hint: 'resetHint' },
} satisfies Record<string, FormDefinition>;

type Field = 'displayName' | 'email' | 'password' | 'newPassword';
type FormDefinition = {
  title: MessageKey;
  submit: MessageKey;
  endpoint: string;
  fields: Field[];
  success?: MessageKey;
  token?: boolean;
  hint?: MessageKey;
};
export type AccountPath = keyof typeof forms;
export const isAccountPath = (path: string): path is AccountPath => Object.hasOwn(forms, path);

function Input({ field, label = field }: { field: Field; label?: MessageKey }) {
  const { translate } = useLocale();
  const secret = field === 'password' || field === 'newPassword';
  const newSecret = field === 'newPassword';
  return (
    <div className="field">
      <label htmlFor={field}>{translate(label)}</label>
      <input
        id={field}
        type={secret ? 'password' : field === 'email' ? 'email' : 'text'}
        name={newSecret ? 'password' : field}
        autoComplete={newSecret ? 'new-password' : secret ? 'current-password' : field === 'email' ? 'email' : 'name'}
        dir={field === 'email' ? 'ltr' : 'auto'}
        minLength={newSecret ? 12 : undefined}
        maxLength={secret ? 128 : field === 'email' ? 254 : 100}
        aria-describedby={newSecret ? 'password-hint' : undefined}
        required
      />
      {newSecret && <small id="password-hint">{translate('passwordHint')}</small>}
    </div>
  );
}

function accountError(error: unknown) {
  return error instanceof ApiRequestError ? error.message : 'unexpectedError';
}

export function AccountForm({ path }: { path: AccountPath }) {
  const form: FormDefinition = forms[path];
  const { translate } = useLocale();
  const [token] = useState(() => form.token ? new URLSearchParams(location.hash.slice(1)).get('token') : null);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (form.token && location.hash) history.replaceState(null, '', location.pathname + location.search);
  }, [form.token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (token) body.token = token;
    setPending(true);
    setError(undefined);
    try {
      await accountRequest(form.endpoint, body);
      if (path === '/login') location.assign('/account');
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
      <h1>{translate(form.title)}</h1>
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
        {path === '/login' ? <a href="/register">{translate('register')}</a> : <a href="/login">{translate('login')}</a>}
        {(path === '/login' || path === '/reset-password') && <a href="/forgot-password">{translate('forgot')}</a>}
        {(path === '/login' || path === '/register' || path === '/verify') && <a href="/resend-verification">{translate('resend')}</a>}
      </nav>
    </>
  );
}

export function AccountPage() {
  const { translate } = useLocale();
  const [profile, setProfile] = useState<AccountProfile>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const profileContainer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    accountRequest<AccountProfile>('me', undefined, signal).then(setProfile, (failure) => {
      if (!controller.signal.aborted) setError(accountError(failure));
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    function clearSnapshot() {
      const account = profileContainer.current;
      if (account) account.hidden = true;
    }
    function restore(event: PageTransitionEvent) {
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
    setPending(true);
    setError(undefined);
    try {
      await accountRequest('logout', {});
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
