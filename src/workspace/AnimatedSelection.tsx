import { Children, useLayoutEffect, useRef, type ReactNode } from 'react';

export function selectionTiming(element: Element, token = '--duration-navigation') {
  const value = getComputedStyle(element).getPropertyValue(token).trim();
  return {
    // Keep the explicitly requested click feedback on these selection controls.
    duration: parseFloat(value) * (value.endsWith('ms') ? 1 : 1000),
    easing: 'ease',
  };
}

type Position = { x: number; y: number; width: number; height: number };
const frame = (position: Position, opacity = 1) => ({
  transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
  width: position.width + 'px',
  height: position.height + 'px',
  opacity,
});

export default function AnimatedSelection({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className: string;
  label: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  const hovered = useRef<HTMLButtonElement | null>(null);
  const previous = useRef<boolean[]>([]);
  const showHover = (button: HTMLButtonElement) => {
    const node = group.current!;
    if (button.disabled || hovered.current === button) return;
    const marker = node.querySelector<HTMLElement>(':scope > .selection-hover')!;
    const bounds = node.getBoundingClientRect();
    const box = marker.getBoundingClientRect();
    const target = {
      x: button.offsetLeft,
      y: button.offsetTop,
      width: button.offsetWidth,
      height: button.offsetHeight,
    };
    const from = hovered.current
      ? { x: box.left - bounds.left, y: box.top - bounds.top, width: box.width, height: box.height }
      : target;
    const wasVisible = hovered.current !== null;
    marker.getAnimations().forEach((animation) => animation.cancel());
    Object.assign(marker.style, frame(target), {
      borderRadius: getComputedStyle(button).borderRadius,
    });
    marker.animate(
      [frame(from, wasVisible ? 1 : 0), frame(target)],
      selectionTiming(node, '--duration-normal'),
    );
    hovered.current = button;
  };
  const hideHover = () => {
    if (!hovered.current) return;
    const node = group.current!;
    const marker = node.querySelector<HTMLElement>(':scope > .selection-hover')!;
    marker.getAnimations().forEach((animation) => animation.cancel());
    marker.style.opacity = '0';
    marker.animate([{ opacity: 1 }, { opacity: 0 }], selectionTiming(node, '--duration-fast'));
    hovered.current = null;
  };
  useLayoutEffect(() => {
    const node = group.current!;
    const update = () => {
      if (!node.getClientRects().length || node.closest('[hidden]')) return;
      const buttons = [...node.querySelectorAll<HTMLButtonElement>(':scope > button')];
      const next = buttons.map((button) => button.getAttribute('aria-pressed') === 'true');
      const timing = selectionTiming(node, '--duration-normal');
      node
        .querySelectorAll<HTMLElement>(':scope > .selection-highlight')
        .forEach((marker, index) => {
          const button = buttons[index];
          if (!button) return;
          Object.assign(marker.style, {
            transform: `translate3d(${button.offsetLeft}px, ${button.offsetTop}px, 0)`,
            width: button.offsetWidth + 'px',
            height: button.offsetHeight + 'px',
            opacity: next[index] ? '1' : '0',
            borderRadius: getComputedStyle(button).borderRadius,
          });
          if (previous.current[index] !== undefined && previous.current[index] !== next[index]) {
            marker.getAnimations().forEach((animation) => animation.cancel());
            marker.animate(
              [{ opacity: previous.current[index] ? 1 : 0 }, { opacity: next[index] ? 1 : 0 }],
              timing,
            );
          }
        });
      previous.current = next;
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [children]);
  return (
    <div
      ref={group}
      className={className + ' animated-selection'}
      role="group"
      aria-label={label}
      onPointerOver={(event) => {
        const button = (event.target as Element).closest('button');
        if (button?.parentElement === group.current) showHover(button);
      }}
      onPointerLeave={hideHover}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLButtonElement) showHover(event.target);
      }}
      onBlurCapture={(event) => {
        if (!group.current?.contains(event.relatedTarget as Node)) hideHover();
      }}
    >
      <span className="selection-hover" aria-hidden="true" />
      {Array.from({ length: Children.count(children) }, (_, index) => (
        <span key={index} className="selection-highlight" aria-hidden="true" />
      ))}
      {children}
    </div>
  );
}
