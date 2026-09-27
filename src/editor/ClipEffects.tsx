import type { MediaBlock } from './types';
export default function ClipEffects({
  block,
  onChange,
}: {
  block: MediaBlock;
  onChange: (patch: Partial<MediaBlock>) => void;
}) {
  const fields = [
    ...(block.track === 'audio' || block.source?.type === 'video'
      ? [{ key: 'volume', label: 'Volume', max: 1, step: 0.05, value: 1 }]
      : []),
    ...(block.track !== 'audio'
      ? ['brightness', 'contrast', 'saturation'].map((key) => ({
          key,
          label: key[0].toUpperCase() + key.slice(1),
          max: 2,
          step: 0.05,
          value: 1,
        }))
      : []),
  ];
  return (
    <section className="clip-effects" aria-label="Clip effects">
      <h3>Clip adjustments</h3>
      {fields.map((field) => (
        <label key={field.key}>
          {field.label}
          <input
            type="number"
            min={0}
            max={field.max}
            step={field.step}
            value={(block[field.key as keyof MediaBlock] as number) ?? field.value}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber;
              if (Number.isFinite(value))
                onChange({ [field.key]: Math.max(0, Math.min(field.max, value)) });
            }}
          />
        </label>
      ))}
      <button
        onClick={() =>
          onChange({ volume: 1, brightness: 1, contrast: 1, saturation: 1 })
        }
      >
        Reset adjustments
      </button>
    </section>
  );
}
