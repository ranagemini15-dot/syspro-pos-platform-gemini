import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useAuthStore } from './store/authStore';
import './index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

// Forward uncaught frontend runtime errors to public.t_system_log (frmSystemLog) silently & throttled
let lastClientErrAt = 0;
function reportClientError(message: string, stack?: string, moduleName = 'Web POS Frontend') {
  const now = Date.now();
  if (now - lastClientErrAt < 5000) return;
  const token = useAuthStore.getState().accessToken;
  if (!token) return;
  lastClientErrAt = now;

  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
  void fetch(`${base}/api/v1/pos/client-log`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      event_category: 'CLIENT_ERROR',
      module_name: moduleName,
      description: `Uncaught error di ${window.location.pathname}`,
      error_message: message.slice(0, 1000),
      stack_trace: (stack || '').slice(0, 4000),
      machine_name: navigator.userAgent.slice(0, 95),
      app_version: 'web-pos-2.0',
    }),
  }).catch(() => undefined);
}

window.addEventListener('error', (ev) => {
  if (!ev.message) return;
  reportClientError(ev.message, ev.error instanceof Error ? ev.error.stack : `${ev.filename}:${ev.lineno}:${ev.colno}`);
});

window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason;
  const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled Promise Rejection');
  if (msg.includes('AbortError') || msg.includes('Failed to fetch')) return;
  reportClientError(msg, reason instanceof Error ? reason.stack : undefined, 'Web POS Promise');
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
