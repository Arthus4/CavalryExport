import { useRef, useState } from 'react';

// One native input keeps autofill, paste, selection and screen-reader navigation intact.
export default function SecurityCode({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null),
    [selection, setSelection] = useState({ start: 0, end: 0 });
  return (
    <div className="login-field">
      <label htmlFor="login-code">Security code</label>
      <div
        className="security-code"
        onClick={(event) => {
          const slot = (event.target as HTMLElement).closest<HTMLElement>('[data-digit]');
          if (!input.current || input.current.disabled) return;
          input.current.focus();
          if (slot) {
            const position = Math.min(Number(slot.dataset.digit), value.length);
            input.current.setSelectionRange(position, Math.min(position + 1, value.length));
          }
        }}
      >
        <input
          ref={input}
          id="login-code"
          autoFocus
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onSelect={(event) =>
            setSelection({
              start: event.currentTarget.selectionStart ?? 0,
              end: event.currentTarget.selectionEnd ?? 0,
            })
          }
          onPaste={(event) => {
            event.preventDefault();
            const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            digits
              .split('')
              .forEach((_, index) =>
                window.setTimeout(() => onChange(digits.slice(0, index + 1)), index * 55),
              );
          }}
        />
        <div className="security-code-slots" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <span
              key={index}
              data-digit={index}
              data-filled={value[index] ? 'true' : undefined}
              data-selected={
                index >= Math.min(selection.start, 5) &&
                index <= Math.max(selection.start, selection.end - 1)
              }
            >
              {value[index] || ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
