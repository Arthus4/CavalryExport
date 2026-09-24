import { Notifications } from './Toast';
import CompanionUnavailable from './CompanionUnavailable';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import AuthGate from './AuthGate';
import './index.css';
import { initializeTheme } from './theme';
import { initializeLocalCompanion } from './localCompanion';
import LandingPage from './LandingPage';

initializeTheme();
const root = ReactDOM.createRoot(document.getElementById('root')!);
const publicHome =
  location.pathname === '/' &&
  !location.search &&
  !location.hash &&
  !/\bElectron\//.test(navigator.userAgent);
if (publicHome) root.render(<LandingPage />);
else
  void initializeLocalCompanion()
    .then(() =>
      root.render(
        <React.StrictMode>
          <Notifications>
            <AuthGate>
              <App />
            </AuthGate>
          </Notifications>
        </React.StrictMode>,
      ),
    )
    .catch((error) =>
      root.render(
        <Notifications>
          <CompanionUnavailable message={error.message} />
        </Notifications>,
      ),
    );
