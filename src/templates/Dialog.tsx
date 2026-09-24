import { useEffect, useRef, useId, type ReactNode } from 'react';
import { IconButton } from '../UI';
import I from '../editor/Icons';
import { Notifications } from '../Toast';
export default function Dialog({
  title,
  onClose,
  busy = false,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="template-dialog"
      ref={ref}
      aria-labelledby={titleId}
      aria-busy={busy}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <IconButton label="Close" disabled={busy} onClick={onClose}>
          <I.Close />
        </IconButton>
      </header>
      {/* The host must remain inside the modal to avoid native dialog inertness. */}
      <Notifications>{children}</Notifications>
    </dialog>
  );
}
