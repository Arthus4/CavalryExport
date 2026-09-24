import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './UI';
import I from './editor/Icons';

const Region = createContext<HTMLDivElement | null>(null);

export function Notifications({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <Region.Provider value={host}>
      {children}
      <div ref={setHost} className="ui-notifications" popover="manual" aria-label="Notifications" />
    </Region.Provider>
  );
}

export default function Toast({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  const host = useContext(Region),
    [dismissed, setDismissed] = useState<string | null>(null);
  const visible = dismissed !== message;
  useEffect(() => {
    // Re-enter the top layer for a new alert, including when a dialog is open.
    if (host && message && visible) {
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
    }
  }, [host, message, visible]);
  return host && visible
    ? createPortal(
        <div className="ui-toast" role="alert">
          <span>{message}</span>
          <IconButton
            label="Dismiss notification"
            onClick={onDismiss ?? (() => setDismissed(message))}
          >
            <I.Close />
          </IconButton>
        </div>,
        host,
      )
    : null;
}
