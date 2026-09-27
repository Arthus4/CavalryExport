import { Notifications } from './Toast';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import AuthGate from './AuthGate';
import './index.css';
import { initializeTheme } from './theme';
import LandingPage from './LandingPage';

initializeTheme();
const root = ReactDOM.createRoot(document.getElementById('root')!);
const publicHome =
  location.pathname === '/' &&
  !location.search &&
  !location.hash &&
  !/\bElectron\//.test(navigator.userAgent);
if (publicHome) root.render(<LandingPage />);
else void openWorkspace();
async function openWorkspace() {
  // Retire the old local proxy without deleting browser project data.
  if (navigator.serviceWorker) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const registration of registrations) {
      const worker = registration.active ?? registration.waiting ?? registration.installing;
      if (worker && new URL(worker.scriptURL).pathname === '/local-companion-sw.js')
        await registration.unregister();
    }
    if (
      navigator.serviceWorker.controller &&
      new URL(navigator.serviceWorker.controller.scriptURL).pathname === '/local-companion-sw.js'
    ) {
      location.reload();
      return;
    }
  }
  root.render(
    <React.StrictMode>
      <Notifications>
        <AuthGate>
          <App />
        </AuthGate>
      </Notifications>
    </React.StrictMode>,
  );
}
