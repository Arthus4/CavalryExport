import { type ReactNode, useContext, useRef, useState } from 'react';
import { WorkspaceContext } from '../WorkspaceContext';
import { IconButton } from '../UI';
import I from './Icons';
import { moveCompositionsBefore } from './compositionOrder';

export default function CompositionList({
  query,
  children,
}: {
  query: string;
  children?: ReactNode;
}) {
  const workspace = useContext(WorkspaceContext);
  const [selection, setSelection] = useState<string[]>(() =>
    workspace.activeComposition ? [workspace.activeComposition] : [],
  );
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<'copy' | 'delete' | null>(null);
  const dragging = useRef<string[]>([]);
  const anchor = useRef<string | null>(workspace.activeComposition || null);
  const ids = workspace.compositions.map((c) => c.id);
  const selected = selection.filter((id) => ids.includes(id));
  const visible = workspace.compositions.filter((c) =>
    c.name.toLocaleLowerCase('en').includes(query),
  );
  function toggle(id: string) {
    setSelection((previous) =>
      previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id],
    );
    anchor.current = id;
  }
  function move(target: string | null, moving = selected) {
    workspace.reorderCompositions(moveCompositionsBefore(ids, moving, target));
  }
  function dropAction(action: 'copy' | 'delete') {
    return {
      'data-drop-action': actionTarget === action || undefined,
      onDragOver: (event: React.DragEvent<HTMLButtonElement>) => {
        if (workspace.busy || !dragging.current.length) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = action === 'copy' ? 'copy' : 'move';
        setDropTarget(null);
        setActionTarget(action);
      },
      onDragLeave: () => setActionTarget(null),
      onDrop: (event: React.DragEvent<HTMLButtonElement>) => {
        if (workspace.busy || !dragging.current.length) return;
        event.preventDefault();
        event.stopPropagation();
        const ids = [...dragging.current];
        dragging.current = [];
        setActionTarget(null);
        setDropTarget(null);
        if (action === 'copy') workspace.duplicateCompositions(ids);
        else workspace.deleteCompositions(ids);
      },
    };
  }
  return (
    <section className="library-compositions" aria-label="Project assets">
      <header className="composition-list-heading">
        <h2>Project assets</h2>
      </header>
      <ul
        className="composition-list"
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            if (!workspace.busy) setSelection(visible.map((composition) => composition.id));
          }
          if (event.key === 'Escape') {
            setSelection([]);
            event.stopPropagation();
          }
          if (event.key === 'Delete' && selected.length && !workspace.busy) {
            event.preventDefault();
            event.stopPropagation();
            workspace.deleteCompositions(selected);
          }
        }}
      >
        {visible.map((composition) => (
          <li
            className="library-composition-row"
            key={composition.id}
            data-selected={selected.includes(composition.id)}
            data-drop={dropTarget === composition.id}
            draggable={!workspace.busy && !query}
            onDragStart={(event) => {
              dragging.current = selected.includes(composition.id) ? selected : [composition.id];
              setSelection([...dragging.current]);
              event.dataTransfer.setData(
                'application/x-cavalry-compositions',
                JSON.stringify(dragging.current),
              );
              event.dataTransfer.effectAllowed = 'copyMove';
              event.stopPropagation();
            }}
            onDragOver={(event) => {
              if (dragging.current.length && !workspace.busy) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDropTarget(composition.id);
              }
            }}
            onDrop={(event) => {
              if (dragging.current.length && !workspace.busy) {
                event.preventDefault();
                event.stopPropagation();
                move(composition.id, dragging.current);
              }
              dragging.current = [];
              setDropTarget(null);
            }}
            onDragEnd={() => {
              setActionTarget(null);
              dragging.current = [];
              setDropTarget(null);
            }}
          >
            <button
              className="library-project"
              aria-pressed={selected.includes(composition.id)}
              aria-current={composition.id === workspace.activeComposition ? 'true' : undefined}
              disabled={workspace.busy}
              title={composition.name}
              onMouseDown={(event) => {
                if (event.shiftKey) event.preventDefault();
              }}
              onClick={(event) => {
                if (event.shiftKey && anchor.current) {
                  const visibleIds = visible.map((c) => c.id),
                    first = visibleIds.indexOf(anchor.current),
                    last = visibleIds.indexOf(composition.id);
                  if (first >= 0) {
                    setSelection(
                      visibleIds.slice(Math.min(first, last), Math.max(first, last) + 1),
                    );
                    return;
                  }
                }
                if (event.ctrlKey || event.metaKey || event.shiftKey) toggle(composition.id);
                else {
                  setSelection([composition.id]);
                  anchor.current = composition.id;
                  if (composition.id !== workspace.activeComposition)
                    workspace.openComposition(composition.id);
                }
              }}
            >
              <I.Composition />
              <span>{composition.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {!visible.length && <p className="library-empty">No matching compositions.</p>}
      {children}
      <div className="composition-list-actions">
        <IconButton
          {...dropAction('copy')}
          label="New composition · Drop to duplicate"
          disabled={workspace.busy}
          onClick={workspace.createComposition}
        >
          <I.Plus />
        </IconButton>
        <IconButton
          {...dropAction('delete')}
          label="Delete selected compositions · Drop to delete"
          disabled={workspace.busy || !selected.length}
          onClick={() => workspace.deleteCompositions(selected)}
        >
          <I.Trash />
        </IconButton>
      </div>
    </section>
  );
}
