import { useContext, useEffect } from 'react';
import ImportDialog from '../templates/ImportDialog';
import { AccountContext } from '../AccountContext';
import CompositionList from './CompositionList';
import { importMedia } from './media';
import { useState, useRef } from 'react';
import type { Composition, Source } from './types';
import I from './Icons';
import { useCatalog } from '../templates/Catalog';

function showDragCard(e: React.DragEvent<HTMLDivElement>) {
  document.documentElement.dataset.libraryDrag = Array.from(e.dataTransfer.types).join(' ');
  const blank = document.createElement('canvas');
  blank.width = blank.height = 1;
  e.dataTransfer.setDragImage(blank, 0, 0);
  const card = e.currentTarget.cloneNode(true) as HTMLDivElement;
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
function CompItem({ comp, onAdd }: { comp: Composition; onAdd: () => void }) {
  return (
    <div
      className="library-drag-card"
      title="Drag to timeline · Double-click to add"
      draggable
      data-comp-id={comp.id}
      onDragStart={(e) => {
        e.dataTransfer.setData('compId', comp.id);
        e.dataTransfer.setData(`comptrack-${comp.target}`, '1');
        e.dataTransfer.effectAllowed = 'copy';
        showDragCard(e);
      }}
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).closest('button')) onAdd();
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
        title="Add to timeline"
      >
        <I.Plus />
      </button>
    </div>
  );
}

function SourcePreview({ source }: { source: Source }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!source.file) {
      setUrl(source.url ?? '');
      return;
    }
    const next = URL.createObjectURL(source.file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [source.file, source.url]);
  return url ? (
    <audio controls preload="metadata" src={url} aria-label={'Preview audio: ' + source.name} />
  ) : null;
}
function SourceItem({
  source,
  onDelete,
  onAdd,
}: {
  source: Source;
  onDelete?: () => void;
  onAdd: () => void;
}) {
  const [preview, setPreview] = useState(false);
  return (
    <>
      <div
        className="library-drag-card library-source-card"
        draggable
        title="Drag to timeline"
        onDragStart={(e) => {
          e.dataTransfer.setData('sourceId', source.id);
          e.dataTransfer.setData('sourceName', source.name);
          e.dataTransfer.setData('sourceType', source.type);
          e.dataTransfer.setData('sourcetype-' + source.type, '1');
          e.dataTransfer.effectAllowed = 'copy';
          showDragCard(e);
        }}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) onAdd();
        }}
      >
        <span className="library-source-icon">
          {source.type === 'music' ? <I.Music /> : source.type === 'image' ? <I.Img /> : <I.Vid />}
        </span>
        <div className="library-source-name">
          <span title={source.name}>{source.name}</span>
        </div>
        {(source.type === 'music' || source.hasAudio) && (
          <button
            className="library-action"
            aria-label={'Preview ' + source.name}
            aria-expanded={preview}
            onClick={() => setPreview((v) => !v)}
          >
            <I.Play />
          </button>
        )}
        <button
          className="library-action"
          aria-label={'Add ' + source.name}
          title="Add to timeline"
          onClick={onAdd}
        >
          <I.Plus />
        </button>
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
      {preview && (
        <div className="library-audio-preview">
          <SourcePreview source={source} />
        </div>
      )}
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
  importInputRef,
}: {
  importInputRef?: React.RefObject<HTMLInputElement | null>;
  onAdd: (c: Composition) => void;
  sources: Source[];
  onImportSources: (ss: Source[]) => void;
  onDeleteSource: (id: string) => void;
  canDeleteSource?: (id: string) => boolean;
  onAddSource: (s: Source) => void;
}) {
  const account = useContext(AccountContext);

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
      if (mediaFiles.length) onImportSources(await importMedia(mediaFiles));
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
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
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
        <i className="fa fa-search" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search the library"
          placeholder="Search assets…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button aria-label="Clear search" onClick={() => setSearch('')}>
            ×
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
        <div className="library-project-assets">
          <CompositionList query={query}>
            {media.length > 0 && (
              <section className="library-project-media" aria-label="Imported media">
                <div className="library-results">
                  {media.map((s) => (
                    <SourceItem
                      key={s.id}
                      source={s}
                      onAdd={() => onAddSource(s)}
                      onDelete={canDeleteSource(s.id) ? () => onDeleteSource(s.id) : undefined}
                    />
                  ))}
                </div>
              </section>
            )}
          </CompositionList>
        </div>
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
                  <CompItem key={c.id} comp={c} onAdd={() => onAdd(c)} />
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
                      <I.Folder />
                      <span title={folder}>{folder}</span>
                    </summary>
                    <div>
                      {items.map((c) => (
                        <CompItem key={c.id} comp={c} onAdd={() => onAdd(c)} />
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
      </div>
      {cavalryFile && (
        <ImportDialog
          initialFile={cavalryFile}
          onClose={() => setCavalryFile(null)}
          onImported={() => setSearch('')}
        />
      )}
      <footer className="library-footer">
        <i className="fa fa-hand-pointer-o" aria-hidden="true" />
        <span>Drag to timeline · Double-click to add</span>
      </footer>
    </aside>
  );
}
export default LibrarySidebar;
