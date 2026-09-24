import I from './Icons';
export default function ProjectTabMenu({
  id,
  name,
  busy,
  onRename,
  onSave,
  onDuplicate,
  onClose,
  onDelete,
}: {
  id: string;
  name: string;
  busy: boolean;
  onRename: (name: string) => void;
  onSave: () => void;
  onDuplicate: () => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const panelId = 'project-menu-' + id;
  const dismiss = () => document.getElementById(panelId)?.hidePopover();
  return (
    <>
      <button
        className="montage-tab-menu-trigger"
        title="Project options"
        aria-label={'Options for ' + name}
        popoverTarget={panelId}
        disabled={busy}
        onClick={(e) => {
          const panel = document.getElementById(panelId),
            rect = e.currentTarget.parentElement!.getBoundingClientRect();
          if (panel) {
            const width = parseFloat(getComputedStyle(panel).width);
            panel.style.left =
              Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
            panel.style.top = rect.bottom + 8 + 'px';
            panel.style.maxHeight = Math.max(120, window.innerHeight - rect.bottom - 16) + 'px';
          }
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m7 9.5 5 5 5-5" />
        </svg>
      </button>
      <div
        id={panelId}
        popover="auto"
        className="project-tab-menu"
        aria-label={'Project options for ' + name}
        onDragStart={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get('name') || '').trim();
            if (!value) return;
            onRename(value);
            dismiss();
          }}
        >
          <label htmlFor={panelId + '-name'}>Project name</label>
          <input
            id={panelId + '-name'}
            name="name"
            key={name}
            defaultValue={name}
            maxLength={80}
            required
            autoComplete="off"
            disabled={busy}
          />
          <button className="project-rename" disabled={busy}>
            Rename
          </button>
        </form>
        <div className="project-menu-actions">
          <button
            disabled={busy}
            onClick={() => {
              dismiss();
              onSave();
            }}
          >
            <I.Save />
            <span>Save</span>
            <small>Ctrl / ⌘ S</small>
          </button>
          <button
            disabled={busy}
            onClick={() => {
              dismiss();
              onDuplicate();
            }}
          >
            <I.Copy />
            <span>Duplicate</span>
          </button>
          <button
            disabled={busy}
            onClick={() => {
              dismiss();
              onClose();
            }}
          >
            <I.LogOut />
            <span>Close</span>
          </button>
        </div>
        <button
          className="project-delete"
          disabled={busy}
          onClick={() => {
            dismiss();
            onDelete();
          }}
        >
          <I.Trash />
          <span>Delete project</span>
        </button>
      </div>
    </>
  );
}
