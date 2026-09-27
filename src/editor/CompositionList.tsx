import { type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react';
import { WorkspaceContext } from '../WorkspaceContext';
import { IconButton } from '../UI';
import I from './Icons';
import { moveCompositionsBefore } from './compositionOrder';
import type { ProjectComposition } from './projectStore';

export default function CompositionList({
  query,
  media = [],
  onChoose,
  disabled = false,
}: {
  query: string;
  media?: { id: string; content: ReactNode }[];
  onChoose?: (id: string) => void;
  disabled?: boolean;
}) {
  const workspace = useContext(WorkspaceContext);
  const [selection, setSelection] = useState<string[]>(() =>
    workspace.activeComposition ? [workspace.activeComposition] : [],
  );
  useLayoutEffect(() => {
    setSelection(workspace.activeComposition ? [workspace.activeComposition] : []);
  }, [workspace.activeComposition]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<'copy' | 'delete' | null>(null);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const dragging = useRef<string[]>([]);
  const draggingGroup = useRef<string | null>(null);
  const anchor = useRef<string | null>(workspace.activeComposition || null);
  const ids = workspace.compositions.map((c) => c.id);
  const selected = selection.filter((id) => ids.includes(id));
  const selectedGroups = selection.filter((id) =>
    workspace.assetGroups.some((group) => group.id === id),
  );
  function removeSelected() {
    if (workspace.busy || disabled) return;
    selectedGroups.forEach(workspace.deleteAssetGroup);
    if (selected.length) workspace.deleteCompositions(selected);
    setSelection([]);
  }
  function renameField(id: string, group = false) {
    return (
      <form
        className="library-group-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim())
            (group ? workspace.renameAssetGroup : workspace.renameComposition)(id, name);
          setRenaming(null);
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <span className="library-rename-icon">{group ? <I.Folder /> : <I.Composition />}</span>
        <input
          autoFocus
          aria-label={group ? 'Rename group' : 'Rename composition'}
          maxLength={group ? 48 : 80}
          value={name}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setRenaming(null);
          }}
        />
        <button
          aria-label={group ? 'Save group name' : 'Save composition name'}
          disabled={!name.trim() || workspace.busy}
        >
          <I.Check />
        </button>
      </form>
    );
  }
  const visible = workspace.compositions.filter((c) =>
    c.name.toLocaleLowerCase('en').includes(query),
  );
  const groupOf = (id: string) => workspace.assetGroupIds[id] ?? null;

  function row(composition: ProjectComposition) {
    return (
      <li
        className="library-composition-row"
        key={composition.id}
        data-selected={selected.includes(composition.id)}
        data-drop={dropTarget === composition.id}
        draggable={
          renaming !== composition.id && !disabled && !workspace.busy && (!!onChoose || !query)
        }
        onDragStart={(event) => {
          if (disabled || workspace.busy) {
            event.preventDefault();
            return;
          }
          dragging.current = selected.includes(composition.id) ? selected : [composition.id];
          setSelection([...dragging.current]);
          if (onChoose) {
            event.dataTransfer.setData(
              'application/x-cavalry-batch-sources',
              JSON.stringify(
                ids.filter((id) => dragging.current.includes(id)).map((id) => 'project:' + id),
              ),
            );
            event.dataTransfer.setData(
              'application/x-cavalry-batch-source',
              'project:' + composition.id,
            );
            event.dataTransfer.effectAllowed = 'copyMove';
            event.stopPropagation();
            return;
          }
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
            workspace.reorderCompositions(
              moveCompositionsBefore(ids, dragging.current, composition.id),
            );
          }
          dragging.current = [];
          setDropTarget(null);
        }}
        onDragEnd={() => {
          dragging.current = [];
          setDropTarget(null);
          setActionTarget(null);
        }}
      >
        {renaming === composition.id ? (
          renameField(composition.id)
        ) : (
          <button
            className="library-project"
            disabled={disabled || workspace.busy}
            title={composition.name + ' · Double-click to rename'}
            onDoubleClick={() => {
              setName(composition.name);
              setRenaming(composition.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'F2') {
                event.preventDefault();
                setName(composition.name);
                setRenaming(composition.id);
              }
            }}
            aria-pressed={selected.includes(composition.id)}
            aria-current={composition.id === workspace.activeComposition ? 'true' : undefined}
            onMouseDown={(event) => {
              if (event.shiftKey) event.preventDefault();
            }}
            onClick={(event) => {
              if (event.shiftKey && anchor.current) {
                const first = visible.findIndex((c) => c.id === anchor.current),
                  last = visible.findIndex((c) => c.id === composition.id);
                if (first >= 0) {
                  setSelection(
                    visible
                      .slice(Math.min(first, last), Math.max(first, last) + 1)
                      .map((c) => c.id),
                  );
                  return;
                }
              }
              if (event.ctrlKey || event.metaKey || event.shiftKey) {
                setSelection((previous) =>
                  previous.includes(composition.id)
                    ? previous.filter((id) => id !== composition.id)
                    : [...previous, composition.id],
                );
              } else {
                setSelection([composition.id]);
                if (!onChoose && composition.id !== workspace.activeComposition)
                  workspace.openComposition(composition.id);
              }
              anchor.current = composition.id;
            }}
          >
            <I.Composition />
            <span>{composition.name}</span>
          </button>
        )}
        {onChoose && renaming !== composition.id && (
          <button
            className="library-action library-row-add"
            aria-label={'Add ' + composition.name}
            title="Add to renders"
            disabled={disabled || workspace.busy}
            onClick={() => onChoose(composition.id)}
          >
            <I.Plus />
          </button>
        )}
      </li>
    );
  }
  function assets(groupId: string | null) {
    const comps = visible.filter((c) => groupOf(c.id) === groupId);
    const files = media.filter((item) => groupOf(item.id) === groupId);
    return (
      <>
        {comps.length > 0 && (
          <ul
            className="composition-list"
            onKeyDown={(event) => {
              if (
                (event.ctrlKey || event.metaKey) &&
                event.key.toLowerCase() === 'a' &&
                !workspace.busy
              ) {
                event.preventDefault();
                event.stopPropagation();
                setSelection(visible.map((c) => c.id));
              }
              if (event.key === 'Escape') {
                setSelection([]);
                event.stopPropagation();
              }
              if (
                event.key === 'Delete' &&
                selected.length &&
                !workspace.busy &&
                !(event.target instanceof HTMLSelectElement)
              ) {
                event.preventDefault();
                event.stopPropagation();
                removeSelected();
              }
            }}
          >
            {comps.map(row)}
          </ul>
        )}
        {files.length > 0 && (
          <section className="library-project-media" aria-label="Imported media">
            <div className="library-results">
              {files.map((item) => (
                <div key={item.id}>{item.content}</div>
              ))}
            </div>
          </section>
        )}
      </>
    );
  }
  function dropAction(action: 'copy' | 'delete') {
    return {
      'data-drop-action': actionTarget === action || undefined,
      onDragOver: (event: React.DragEvent<HTMLButtonElement>) => {
        if (
          workspace.busy ||
          (!dragging.current.length && !(action === 'delete' && draggingGroup.current))
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = action === 'copy' ? 'copy' : 'move';
        setDropTarget(null);
        setActionTarget(action);
      },
      onDragLeave: () => setActionTarget(null),
      onDrop: (event: React.DragEvent<HTMLButtonElement>) => {
        if (
          workspace.busy ||
          (!dragging.current.length && !(action === 'delete' && draggingGroup.current))
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        if (action === 'delete' && draggingGroup.current) {
          workspace.deleteAssetGroup(draggingGroup.current);
          draggingGroup.current = null;
          setActionTarget(null);
          return;
        }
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
    <details className="library-root library-compositions" open>
      <summary>
        <span>Source</span>
      </summary>
      {workspace.assetGroups.map((group) => (
        <details key={group.id} className="library-asset-group" open>
          <summary
            data-selected={selectedGroups.includes(group.id)}
            draggable={!workspace.busy && !disabled && renaming !== group.id}
            onDragStart={(event) => {
              draggingGroup.current = group.id;
              setSelection([group.id]);
              event.dataTransfer.setData('application/x-cavalry-group', group.id);
              event.dataTransfer.effectAllowed = 'move';
              event.stopPropagation();
            }}
            onDragEnd={() => {
              draggingGroup.current = null;
              setActionTarget(null);
            }}
            onClick={() => setSelection([group.id])}
            onDoubleClick={(event) => {
              if (workspace.busy || disabled) return;
              event.currentTarget.closest('details')!.open = true;
              setName(group.name);
              setRenaming(group.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Delete') {
                event.preventDefault();
                event.stopPropagation();
                removeSelected();
              }
              if (event.key === 'F2' && !workspace.busy && !disabled) {
                event.preventDefault();
                event.currentTarget.closest('details')!.open = true;
                setName(group.name);
                setRenaming(group.id);
              }
            }}
            onDragOver={(event) => {
              if (
                !workspace.busy &&
                (dragging.current.length || event.dataTransfer.types.includes('sourceid'))
              ) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
              }
            }}
            onDrop={(event) => {
              if (!workspace.busy) {
                const sourceId = event.dataTransfer.getData('sourceId');
                if (!dragging.current.length && !media.some((item) => item.id === sourceId)) return;
                event.preventDefault();
                event.stopPropagation();
                if (media.some((item) => item.id === sourceId))
                  workspace.assignAssetGroup(sourceId, group.id);
                dragging.current.forEach((id) => workspace.assignAssetGroup(id, group.id));
                dragging.current = [];
              }
            }}
          >
            <span className="library-disclosure">
              <I.ChevronUp />
            </span>
            <I.Folder />
            <span className="library-folder-name">{group.name}</span>
            <span className="library-count">
              {visible.filter((c) => groupOf(c.id) === group.id).length +
                media.filter((item) => groupOf(item.id) === group.id).length}
            </span>
          </summary>
          {renaming === group.id && renameField(group.id, true)}
          <div className="library-asset-group-rows">{assets(group.id)}</div>
        </details>
      ))}
      {assets(null)}
      {!visible.length && !media.length && <p className="library-empty">No matching assets.</p>}
      <div className="composition-list-actions">
        {!onChoose && (
          <IconButton
            {...dropAction('copy')}
            label="New composition · Drop to duplicate"
            disabled={workspace.busy}
            onClick={workspace.createComposition}
          >
            <I.Plus />
          </IconButton>
        )}
        <IconButton
          label="New group"
          disabled={workspace.busy || workspace.assetGroups.length >= 50}
          onClick={() => {
            let number = 1;
            while (workspace.assetGroups.some((group) => group.name === 'Group ' + number))
              number++;
            workspace.createAssetGroup('Group ' + number);
          }}
        >
          <I.Folder />
        </IconButton>
        <IconButton
          {...dropAction('delete')}
          className="library-delete"
          label="Delete selected assets · Drop to delete"
          disabled={disabled || workspace.busy || (!selected.length && !selectedGroups.length)}
          onClick={removeSelected}
        >
          <I.Trash />
        </IconButton>
      </div>
    </details>
  );
}
