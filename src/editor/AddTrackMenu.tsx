import { useId, useRef } from 'react';
import I from './Icons';

export function AddTrackActions({ onAdd }: { onAdd: (group: 'video' | 'audio') => void }) {
  return (
    <>
      <button type="button" onClick={() => onAdd('video')}>
        <I.Vid /> Add video track
      </button>
      <button type="button" onClick={() => onAdd('audio')}>
        <I.Music /> Add audio track
      </button>
    </>
  );
}

export default function AddTrackMenu({ onAdd }: { onAdd: (group: 'video' | 'audio') => void }) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        title="Add track"
        aria-label="Add track"
        popoverTarget={id}
      >
        <I.Plus />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="timeline-context-menu"
        aria-label="Add track"
        onToggle={(event) => {
          if (!event.currentTarget.matches(':popover-open') || !trigger.current || !menu.current)
            return;
          const anchor = trigger.current.getBoundingClientRect(),
            panel = menu.current;
          const { width, height } = panel.getBoundingClientRect();
          panel.style.left = Math.max(8, Math.min(anchor.left, innerWidth - width - 8)) + 'px';
          panel.style.top =
            Math.max(8, Math.min(anchor.bottom + 8, innerHeight - height - 8)) + 'px';
          panel.querySelector('button')?.focus({ preventScroll: true });
        }}
      >
        <AddTrackActions
          onAdd={(group) => {
            menu.current?.hidePopover();
            onAdd(group);
            trigger.current?.focus();
          }}
        />
      </div>
    </>
  );
}
