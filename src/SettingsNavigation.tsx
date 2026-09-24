type Item<T extends string> = { id: T; label: string };

export default function SettingsNavigation<T extends string>({
  items,
  value,
  onChange,
  label,
  vertical = false,
  disabled = false,
}: {
  items: readonly Item<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  vertical?: boolean;
  disabled?: boolean;
}) {
  return (
    <nav
      className={'settings-navigation' + (vertical ? ' settings-navigation-vertical' : '')}
      aria-label={label}
    >
      <div className="settings-navigation-links">
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-current={value === item.id ? 'page' : undefined}
            disabled={disabled}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="settings-navigation-mobile">
        {label}
        <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
