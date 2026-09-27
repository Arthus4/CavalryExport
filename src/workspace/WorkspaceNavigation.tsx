import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { selectionTiming } from './AnimatedSelection';

// Topbars remount between workspace pages; carry the visible position across the click.
let handoff: {
  left: number;
  width: number;
  colors: string[];
  target: number;
  expires: number;
  remaining: number;
  owner: HTMLElement;
  rollback: ReturnType<typeof setTimeout>;
} | null = null;

export default function WorkspaceNavigation({ children }: { children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const previous = useRef<{ x: number; width: number; index: number } | null>(null);

  useLayoutEffect(() => {
    const node = nav.current!;
    const marker = indicator.current!;
    const track = marker.parentElement!;
    const update = () => {
      if (!node.getClientRects().length || node.closest('[hidden]')) return;
      const buttons = [...node.querySelectorAll<HTMLButtonElement>('button')];
      const index = buttons.findIndex((button) => button.getAttribute('aria-current') === 'page');
      node.dataset.armed = 'true';
      if (index < 0) {
        delete node.dataset.visible;
        previous.current = null;
        return;
      }
      const button = buttons[index];
      const buttonBox = button.getBoundingClientRect();
      const trackBox = track.getBoundingClientRect();
      const next = { x: buttonBox.left - trackBox.left, width: buttonBox.width, index };
      const transfer =
        handoff && handoff.expires > performance.now() && handoff.target === index ? handoff : null;
      if (
        !transfer &&
        previous.current?.x === next.x &&
        previous.current.width === next.width &&
        previous.current.index === index
      )
        return;
      const box = marker.getBoundingClientRect();
      const parent = track.getBoundingClientRect();
      const from = transfer
        ? { x: transfer.left - parent.left, width: transfer.width }
        : { x: box.left - parent.left, width: box.width };
      const animate = !!transfer || !!previous.current;
      if (transfer) {
        clearTimeout(transfer.rollback);
        handoff = null;
      }
      marker.getAnimations().forEach((animation) => animation.cancel());
      marker.style.width = next.width + 'px';
      marker.style.transform = `translate3d(${next.x}px, 0, 0)`;
      node.dataset.ready = 'true';
      node.dataset.visible = 'true';
      const duration = Math.max(0, transfer ? transfer.remaining : selectionTiming(node).duration);
      if (animate && duration > 0) {
        marker.animate(
          [
            { transform: `translate3d(${from.x}px, 0, 0)`, width: from.width + 'px' },
            { transform: `translate3d(${next.x}px, 0, 0)`, width: next.width + 'px' },
          ],
          { duration, easing: 'ease' },
        );
        if (transfer)
          buttons.forEach((item, i) => {
            const color = getComputedStyle(item).color;
            item.getAnimations().forEach((animation) => animation.cancel());
            if (transfer.colors[i])
              item.animate([{ color: transfer.colors[i] }, { color }], {
                duration,
                easing: 'ease',
              });
          });
      }
      previous.current = next;
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(track);
    return () => {
      observer.disconnect();
      if (handoff?.owner === node) {
        const box = marker.getBoundingClientRect();
        if (box.width) {
          const motion = marker
            .getAnimations()
            .find((animation) =>
              (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform),
            );
          // Count animation time, not time spent rendering the next page.
          if (motion)
            handoff.remaining = Math.max(
              0,
              Number(motion.effect!.getTiming().duration) - Number(motion.currentTime ?? 0),
            );
          handoff.left = box.left;
          handoff.width = box.width;
        }
      }
    };
  }, [children]);

  return (
    <nav
      ref={nav}
      className="workspace-navigation"
      aria-label="Workspace"
      onClickCapture={(event) => {
        const button = (event.target as Element).closest<HTMLButtonElement>('button');
        if (!button || button.disabled || button.getAttribute('aria-current') === 'page') return;
        const buttons = [...nav.current!.querySelectorAll('button')];
        const marker = indicator.current!;
        const box = marker.getBoundingClientRect();
        const parent = marker.parentElement!.getBoundingClientRect();
        const target = button.getBoundingClientRect();
        const timing = selectionTiming(nav.current!);
        if (handoff) clearTimeout(handoff.rollback);
        marker.getAnimations().forEach((animation) => animation.cancel());
        marker.animate(
          [
            {
              transform: `translate3d(${box.left - parent.left}px, 0, 0)`,
              width: box.width + 'px',
            },
            {
              transform: `translate3d(${target.left - parent.left}px, 0, 0)`,
              width: target.width + 'px',
            },
          ],
          { ...timing, fill: 'forwards' },
        );
        handoff = {
          left: box.left,
          width: box.width,
          colors: buttons.map((item) => getComputedStyle(item).color),
          target: buttons.indexOf(button),
          expires: performance.now() + 3000,
          remaining: timing.duration,
          owner: nav.current!,
          rollback: setTimeout(() => {
            if (marker.isConnected)
              marker.getAnimations().forEach((animation) => animation.cancel());
            handoff = null;
          }, 3000),
        };
      }}
    >
      <div className="workspace-navigation-track">
        <span ref={indicator} className="workspace-navigation-indicator" aria-hidden="true" />
        {children}
      </div>
    </nav>
  );
}
