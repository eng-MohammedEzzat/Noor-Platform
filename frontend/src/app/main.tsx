import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function App() {
  const [status, setStatus] = useState('Checking API connection…');

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let mounted = true;

    async function checkConnection() {
      try {
        const response = await fetch('/api/health', { signal: controller.signal });
        if (!response.ok) throw new Error('Health endpoint failed');
        const health: unknown = await response.json();
        const healthy = typeof health === 'object' && health !== null && 'status' in health && health.status === 'ok';
        if (mounted) setStatus(healthy ? 'API connected' : 'API unavailable');
      } catch {
        if (mounted) setStatus('API unavailable');
      } finally {
        window.clearTimeout(timer);
      }
    }

    void checkConnection();
    return () => {
      mounted = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <main className="welcome">
      <h1>Learn Together</h1>
      <p>A distance learning workspace for schools.</p>
      <p role="status">{status}</p>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Application root element is missing.');
createRoot(root).render(<App />);
