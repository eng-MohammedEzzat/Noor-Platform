import { createRoot } from 'react-dom/client';
import { AppRouter } from './router.tsx';
import { LocaleProvider } from '../i18n/provider.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root element is missing.');
createRoot(root).render(<LocaleProvider><AppRouter /></LocaleProvider>);
