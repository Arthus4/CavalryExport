import Toast from './Toast';
import Brand from './Brand';
import './desktop-panel.css';
export default function DesktopLoading({
  message = 'Connecting to your platform…',
  error = false,
}: {
  message?: string;
  error?: boolean;
}) {
  return (
    <main className="desktop-loading">
      <div className="companion-brand">
        <Brand markOnly />
      </div>
      <span className="desktop-spinner" aria-hidden="true" />
      <h1>Starting CavalryExport Desktop</h1>
      {error ? <Toast message={message} /> : <p role="status">{message}</p>}
      <small>Preparing file synchronization</small>
    </main>
  );
}
