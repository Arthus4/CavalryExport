import { useContext } from 'react';
import ImportDialog from '../templates/ImportDialog';
import { AccountContext } from '../AccountContext';
import CompositionList from './CompositionList';
import { importMedia } from './media';
import { useState, useRef } from 'react';
import type { Composition, Source } from './types';
import I from './Icons';
import { useCatalog } from '../templates/Catalog';
import { clipEffectPresets } from './clipEffectPresets';

function showDragCard(e: React.DragEvent<HTMLElement>) {
  document.documentElement.dataset.libraryDrag = Array.from(e.dataTransfer.types).join(' ');
  const blank = document.createElement('canvas');
  blank.width = blank.height = 1;
  e.dataTransfer.setDragImage(blank, 0, 0);
  const card = e.currentTarget.cloneNode(true) as HTMLElement;
  const bounds = e.currentTarget.getBoundingClientRect();
  card.classList.add('library-drag-preview');
  card.inert = true;
  card.setAttribute('aria-hidden', 'true');
  Object.assign(card.style, {
    width: bounds.width + 'px',
    height: bounds.height + 'px',
    font: getComputedStyle(e.currentTarget).font,
  });
  document.body.append(card);
  const move = (event: DragEvent | React.DragEvent) => {
    card.style.left = event.clientX + 14 + 'px';
    card.style.top = event.clientY + 14 + 'px';
  };
  const clean = () => {
    delete document.documentElement.dataset.libraryDrag;
    card.remove();
    document.removeEventListener('dragover', move);
    document.removeEventListener('drop', clean);
    document.removeEventListener('dragend', clean);
  };
  move(e);
  document.addEventListener('dragover', move);
  document.addEventListener('drop', clean);
  document.addEventListener('dragend', clean);
}
function CompItem({
  comp,
  onAdd,
  renderMode = false,
  disabled = false,
}: {
  comp: Composition;
  onAdd: () => void;
  renderMode?: boolean;
  disabled?: boolean;
}) {
  return (
    <div
      className="library-drag-card"
      title={renderMode ? 'Drag to Batch · Click to add' : 'Drag to timeline · Double-click to add'}
      draggable={!disabled}
      data-comp-id={comp.id}
      onDragStart={(e) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        if (renderMode) e.dataTransfer.setData('application/x-cavalry-batch-source', comp.id);
        else {
          e.dataTransfer.setData('compId', comp.id);
          e.dataTransfer.setData(`comptrack-${comp.target}`, '1');
        }
        e.dataTransfer.effectAllowed = 'copy';
        showDragCard(e);
      }}
      onDoubleClick={(e) => {
        if (!disabled && !renderMode && !(e.target as HTMLElement).closest('button')) onAdd();
      }}
      onClick={(e) => {
        if (renderMode && !disabled && !(e.target as HTMLElement).closest('button')) onAdd();
      }}
      style={{ '--card-accent': comp.color } as React.CSSProperties}
    >
      <I.Composition />
      <div className="library-item-copy">
        <div className="library-item-name" title={comp.name}>
          {comp.name}
        </div>
      </div>
      <button
        className="library-action library-add"
        aria-label={'Add ' + comp.name}
        onClick={(e) => {
          e.stopPropagation();
          onAdd();
        }}
        disabled={disabled}
        title={renderMode ? 'Add to renders' : 'Add to timeline'}
      >
        <I.Plus />
      </button>
    </div>
  );
}

function SourceItem({
  source,
  onDelete,
  onAdd,
  onPreview,
  previewing = false,
}: {
  source: Source;
  onDelete?: () => void;
  onAdd?: () => void;
  onPreview?: () => void;
  previewing?: boolean;
}) {
  return (
    <>
      <div
        className="library-drag-card library-source-card"
        draggable={!!onAdd}
        title={onAdd ? 'Drag to timeline' : source.name}
        onDragStart={(e) => {
          e.dataTransfer.setData('sourceId', source.id);
          e.dataTransfer.setData('sourceName', source.name);
          e.dataTransfer.setData('sourceType', source.type);
          e.dataTransfer.setData('sourcetype-' + source.type, '1');
          e.dataTransfer.effectAllowed = 'copyMove';
          showDragCard(e);
        }}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) onAdd?.();
        }}
      >
        <span className="library-source-icon">
          {source.type === 'music' ? <I.Music /> : source.type === 'image' ? <I.Img /> : <I.Vid />}
        </span>
        <div className="library-source-name">
          <span title={source.name}>{source.name}</span>
        </div>
        {onPreview && (source.type === 'music' || source.type === 'video') && (
          <button
            className="library-action"
            aria-label={'Preview ' + source.name}
            aria-pressed={previewing}
            onClick={onPreview}
          >
            <I.Play />
          </button>
        )}
        {onAdd && (
          <button
            className="library-action"
            aria-label={'Add ' + source.name}
            title="Add to timeline"
            onClick={onAdd}
          >
            <I.Plus />
          </button>
        )}
        {onDelete && (
          <button
            className="library-action library-delete"
            aria-label={'Remove ' + source.name}
            title="Remove from library"
            onClick={onDelete}
          >
            <I.Trash />
          </button>
        )}
      </div>
    </>
  );
}

function LibrarySidebar({
  onAdd,
  sources,
  onImportSources,
  onDeleteSource,
  canDeleteSource = () => true,
  onAddSource,
  onPreviewSource,
  previewSourceId,
  importInputRef,
  onChooseComposition,
  onApplyClipEffect,
  disabled = false,
}: {
  importInputRef?: React.RefObject<HTMLInputElement | null>;
  onAdd: (c: Composition) => void;
  sources: Source[];
  onImportSources?: (ss: Source[]) => void;
  onDeleteSource?: (id: string) => void;
  canDeleteSource?: (id: string) => boolean;
  onAddSource?: (s: Source) => void;
  onPreviewSource?: (s: Source) => void;
  previewSourceId?: string;
  onChooseComposition?: (id: string) => void;
  onApplyClipEffect?: (id: string) => void;
  disabled?: boolean;
}) {
  const account = useContext(AccountContext);
  const renderMode = !!onChooseComposition;

  const [cavalryFile, setCavalryFile] = useState<File | null>(null);
  const [mediaError, setMediaError] = useState(''),
    [importing, setImporting] = useState(false);
  const importLock = useRef(false);
  const [search, setSearch] = useState('');

  const { library, error, retry } = useCatalog();
  const query = search.trim().toLocaleLowerCase('en');
  const compositions = library.filter((c) =>
    (c.name + ' ' + (c.folder || c.category)).toLocaleLowerCase('en').includes(query),
  );
  const media = sources.filter((s) => s.name.toLocaleLowerCase('en').includes(query));
  const folders = [
    ...new Set(compositions.map((c) => c.folder || (c.imported ? 'Compositions' : c.category))),
  ];
  const handleImport = async (files: FileList | File[]) => {
    if (importLock.current) return;
    importLock.current = true;
    setImporting(true);
    setMediaError('');
    try {
      const list = Array.from(files),
        scenes = list.filter((f) => /\.(cv|cav)$/i.test(f.name));
      if (scenes.length > 1) throw new Error('Import one Cavalry file at a time.');
      if (scenes.length && !account.owner)
        throw new Error('Sign in as an administrator to import Cavalry templates.');
      const mediaFiles = list.filter((f) => !scenes.includes(f));
      if (mediaFiles.length && onImportSources) onImportSources(await importMedia(mediaFiles));
      if (scenes.length) setCavalryFile(scenes[0]);
      setSearch('');
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : 'Could not import.');
    } finally {
      importLock.current = false;
      setImporting(false);
    }
  };
  return (
    <aside
      className="library-sidebar"
      aria-label="Library"
      onDragOver={(e) => {
        if (!renderMode && e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!renderMode && e.dataTransfer.files.length) {
          e.preventDefault();
          e.stopPropagation();
          handleImport(e.dataTransfer.files);
        }
      }}
    >
      <header className="library-header">
        <span className="library-heading">Library</span>
      </header>
      <div className="library-search">
        <I.Search />
        <input
          type="search"
          aria-label="Search the library"
          placeholder="Search assets…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button aria-label="Clear search" onClick={() => setSearch('')}>
            <I.Close />
          </button>
        )}
      </div>
      <input
        ref={importInputRef}
        type="file"
        multiple
        accept={account.owner ? '.cv,.cav,video/*,image/*,audio/*' : 'video/*,image/*,audio/*'}
        hidden
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          if (files.length) void handleImport(files);
        }}
      />
      <div className="library-scroll">
        {importing && (
          <p className="library-empty" role="status">
            Reading media…
          </p>
        )}
        {mediaError && (
          <p className="library-empty" role="alert">
            {mediaError}
          </p>
        )}
        <CompositionList
          query={query}
          onChoose={onChooseComposition}
          disabled={disabled}
          media={media.map((s) => ({
            id: s.id,
            content: (
              <SourceItem
                key={s.id}
                source={s}
                onAdd={onAddSource ? () => onAddSource(s) : undefined}
                onPreview={onPreviewSource ? () => onPreviewSource(s) : undefined}
                previewing={previewSourceId === s.id}
                onDelete={
                  onDeleteSource && canDeleteSource(s.id) ? () => onDeleteSource(s.id) : undefined
                }
              />
            ),
          }))}
        />
        <details open className="library-root">
          <summary>
            <span>Motion</span>
          </summary>
          <section aria-label="Cavalry compositions" className="library-section">
            {error && (
              <div className="library-empty" role="alert">
                <p>Library unavailable.</p>
                <button onClick={retry}>Retry</button>
              </div>
            )}
            {query ? (
              <div className="library-results">
                {compositions.map((c) => (
                  <CompItem
                    key={c.id}
                    comp={c}
                    onAdd={() => onAdd(c)}
                    renderMode={renderMode}
                    disabled={disabled}
                  />
                ))}
              </div>
            ) : (
              folders.map((folder) => {
                const items = compositions.filter(
                  (c) => (c.folder || (c.imported ? 'Compositions' : c.category)) === folder,
                );
                return (
                  <details
                    key={folder}
                    className="library-folder"
                    style={
                      {
                        '--folder-color': items[0]?.folderColor || 'var(--color-text-dim)',
                      } as React.CSSProperties
                    }
                  >
                    <summary>
                      <span className="library-disclosure">
                        <I.ChevronUp />
                      </span>
                      <I.Folder />
                      <span className="library-folder-name" title={folder}>
                        {folder}
                      </span>
                      <span className="library-count">{items.length}</span>
                    </summary>
                    <div>
                      {items.map((c) => (
                        <CompItem
                          key={c.id}
                          comp={c}
                          onAdd={() => onAdd(c)}
                          renderMode={renderMode}
                          disabled={disabled}
                        />
                      ))}
                    </div>
                  </details>
                );
              })
            )}
            {!compositions.length && !error && (
              <p className="library-empty">
                {query ? 'No compositions found.' : 'Your Motion templates will appear here.'}
              </p>
            )}
          </section>
        </details>
        {!renderMode && (
          <details open className="library-root">
            <summary>
              <span>Effects</span>
            </summary>
            <section className="library-section" aria-label="Effects">
              {(['video', 'audio'] as const).map((group) => {
                const effects = clipEffectPresets.filter(
                  (effect) =>
                    effect.group === group &&
                    (effect.name + ' ' + group).toLowerCase().includes(query),
                );
                return (
                  effects.length > 0 && (
                    <details key={group} open className="library-folder">
                      <summary>
                        <span className="library-disclosure">
                          <I.ChevronUp />
                        </span>
                        {group === 'video' ? <I.Vid /> : <I.Music />}
                        <span className="library-folder-name">
                          {group === 'video' ? 'Video' : 'Audio'}
                        </span>
                        <span className="library-count">{effects.length}</span>
                      </summary>
                      <div>
                        {effects.map((effect) => (
                          <button
                            key={effect.id}
                            type="button"
                            className="library-drag-card clip-effect-card"
                            draggable={!disabled}
                            disabled={disabled}
                            title={
                              'Drag onto a ' + group + ' clip; click to apply to the selected clip'
                            }
                            onDragStart={(event) => {
                              event.dataTransfer.setData(
                                'application/x-cavalry-clip-effect',
                                effect.id,
                              );
                              event.dataTransfer.setData('clip-effect-' + group, '1');
                              if (
                                [
                                  'fade-to-black',
                                  'fade-from-black',
                                  'crossfade',
                                  'audio-fade-in',
                                  'audio-fade-out',
                                ].includes(effect.id)
                              )
                                event.dataTransfer.setData('clip-effect-transition', '1');
                              event.dataTransfer.effectAllowed = 'copy';
                              showDragCard(event);
                            }}
                            onClick={() => onApplyClipEffect?.(effect.id)}
                          >
                            {group === 'video' ? <I.Vid /> : <I.Music />}
                            <span>{effect.name}</span>
                          </button>
                        ))}
                      </div>
                    </details>
                  )
                );
              })}
            </section>
          </details>
        )}
      </div>
      {cavalryFile && (
        <ImportDialog
          initialFile={cavalryFile}
          onClose={() => setCavalryFile(null)}
          onImported={() => setSearch('')}
        />
      )}
    </aside>
  );
}
export default LibrarySidebar;
