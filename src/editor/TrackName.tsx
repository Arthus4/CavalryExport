import { useEffect, useRef, useState } from 'react';
export default function TrackName({
  name,
  onRename,
}: {
  name: string;
  onRename: (name: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null),
    cancelled = useRef(false);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  const begin = () => {
    cancelled.current = false;
    setDraft(name);
  };
  if (!editing)
    return (
      <button
        type="button"
        className="track-name"
        aria-label={'Nom de piste : ' + name}
        title={name + ' · Double-clic pour renommer'}
        onDoubleClick={(e) => {
          e.stopPropagation();
          begin();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            e.currentTarget.click();
            begin();
          }
        }}
      >
        {name}
      </button>
    );
  return (
    <input
      ref={input}
      className="track-name"
      aria-label={'Nom de piste : ' + name}
      maxLength={48}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (!cancelled.current && draft.trim() && draft.trim() !== name) onRename(draft.trim());
        setDraft(null);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelled.current = true;
          setDraft(null);
        }
      }}
    />
  );
}
