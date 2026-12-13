import { useEffect, useState } from 'react';
import { useLocale } from '../i18n/provider.jsx';

export function InterfaceIcon({ name, ...props }) {
  const paths = {
    schools: <><path d="m3 10 9-6 9 6-9 6-9-6Z" /><path d="M6 12v6c4 3 8 3 12 0v-6M21 10v7" /></>,
    offlineDownloads: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" /></>,
    personalBoards: <><rect x="3" y="3" width="18" height="14" rx="2" /><path d="m8 21 4-4 4 4M7 8h10M7 12h6" /></>,
    sharedBoards: <><rect x="3" y="3" width="18" height="13" rx="2" /><path d="M8 21v-5m8 5v-5M7 8h10M7 12h5" /></>,
    courses: <><path d="M12 5C9 3 5 3 3 4v16c3-1 6-1 9 1 3-2 6-2 9-1V4c-2-1-6-1-9 1Zm0 0v16" /></>,
    assignments: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V2h6v2M9 10h6M9 15h4" /></>,
    quizzes: <><path d="M7 3h10l3 3v15H4V3h3Zm7 0v5h6M8 13h8M8 17h5" /></>,
    progressTitle: <><path d="M4 3v18h17M8 16v-4m5 4V8m5 8V5" /></>,
    meetings: <><rect x="3" y="6" width="12" height="13" rx="2" /><path d="m15 10 6-3v11l-6-3" /></>,
    account: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] ?? paths.courses}</svg>;
}

export function PageHeader({ title, description, backHref, backLabel, children }) {
  return <header className="page-heading">
    {backHref && <a className="page-back-link" href={backHref}>{backLabel}</a>}
    <div className="page-heading-row"><div><h1 dir="auto">{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="page-heading-actions">{children}</div>}</div>
  </header>;
}

export function EmptyState({ title, description, icon = 'courses', children }) {
  return <div className="empty-state"><span className="empty-state-icon"><InterfaceIcon name={icon} /></span><p className="empty-state-title">{title}</p>{description && <p>{description}</p>}{children}</div>;
}

export function ConnectionNotice() {
  const { translate } = useLocale();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    addEventListener('online', update);
    addEventListener('offline', update);
    return () => { removeEventListener('online', update); removeEventListener('offline', update); };
  }, []);
  return <div className="connection-notice" role="status">{!online && <p>{translate('workspaceOffline')} <a href="/downloads">{translate('offlineDownloads')}</a></p>}</div>;
}
