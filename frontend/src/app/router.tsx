import { useEffect, useState } from 'react';
import { AccountForm, AccountPage, isAccountPath } from '../features/auth/AccountPages.tsx';
import { useLocale } from '../i18n/provider.tsx';
import type { MessageKey } from '../i18n/provider.tsx';

function Home() {
  const { translate } = useLocale();
  const [status, setStatus] = useState<MessageKey>('checkingApi');
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]);
    async function check() {
      try {
        const response = await fetch('/api/health', { signal });
        const body = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setStatus(body?.status === 'ok' ? 'apiConnected' : 'apiUnavailable');
      } catch {
        if (!controller.signal.aborted) setStatus('apiUnavailable');
      }
    }
    void check();
    return () => controller.abort();
  }, []);
  return (
    <>
      <h1>{translate('brand')}</h1>
      <p>{translate('intro')}</p>
      <div className="home-actions">
        <a href="/login" className="primary">{translate('login')}</a>
        <a href="/register">{translate('register')}</a>
      </div>
      <p role="status" className="connection-status">{translate(status)}</p>
    </>
  );
}

export function AppRouter() {
  const { language, selectLanguage, translate } = useLocale();
  const path = location.pathname.replace(/\/$/, '') || '/';
  return (
    <main className="welcome">
      <header className="account-header">
        {path === '/' ? <span aria-hidden="true" className="brand-mark">LT</span> : <a href="/" className="brand-link">{translate('brand')}</a>}
        <div className="languages">
          <button lang="en" aria-pressed={language === 'en'} onClick={() => selectLanguage('en')}>English</button>
          <button lang="ar" aria-pressed={language === 'ar'} onClick={() => selectLanguage('ar')}>العربية</button>
        </div>
      </header>
      {isAccountPath(path) ? <AccountForm path={path} /> : path === '/account' ? <AccountPage /> : <Home />}
    </main>
  );
}
