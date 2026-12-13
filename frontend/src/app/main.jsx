import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import { AppRouter } from './router.jsx';
import { LocaleProvider } from '../i18n/provider.jsx';
import './styles.css';
import './interface.css';
import './brand.css';
import { getOfflineUser } from '../offline/session-partition.js';
import { syncCompletions } from '../offline/completion-queue.js';
import { registerOfflineWorker } from '../offline/service-worker.js';
import { reconcileLogout } from './api-client.js';

void Promise.resolve(registerOfflineWorker()).catch(() => {
  // Downloads report storage availability when the user requests offline access.
});

function synchronize() {
  if (navigator.onLine) void reconcileLogout().catch(() => {});
  const user = getOfflineUser();
  if (navigator.onLine && user) void syncCompletions(user.userId).catch(() => {
    // Pending events remain stored until an authenticated retry succeeds.
  });
}
addEventListener('online', synchronize);
addEventListener('pageshow', synchronize);
addEventListener('storage', (event) => {
  if (event.key === 'learning-offline-user') location.reload();
});

const root = document.getElementById('root');
if (!root) throw new Error('Application root element is missing.');
createRoot(root).render(<LocaleProvider><AppRouter /></LocaleProvider>);
