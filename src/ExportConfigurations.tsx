import I from './editor/Icons';
import { useState } from 'react';
import type { Resolution } from './editor/types';
import './export-configurations.css';

export type ExportConfiguration = { id: string; format: Resolution; fileFormat: 'mp4' | 'mov' };
const resolutions: Resolution[] = ['landscape', 'portrait', 'square'];
const extensions = ['mp4', 'mov'] as const;
export const outputKey = ({ format, fileFormat }: ExportConfiguration) =>
  format + (fileFormat === 'mov' ? '-alpha' : '');
export const initialConfiguration = (): ExportConfiguration => ({
  id: crypto.randomUUID(),
  format: 'landscape',
  fileFormat: 'mp4',
});

export default function ExportConfigurations({
  value,
  onChange,
  disabled = false,
  maxConfigurations = 6,
}: {
  value: ExportConfiguration[];
  onChange: (next: ExportConfiguration[]) => void;
  disabled?: boolean;
  maxConfigurations?: number;
}) {
  const [details, setDetails] = useState<string | null>(null);
  const used = new Set(value.map(outputKey));
  const next = extensions
    .flatMap((fileFormat) => resolutions.map((format) => ({ format, fileFormat })))
    .find((item) => !used.has(outputKey({ ...item, id: '' })));
  const update = (id: string, changes: Partial<ExportConfiguration>) =>
    onChange(value.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  return (
    <div className="export-configurations" aria-label="Export configurations">
      {value.map((item, index) => (
        <div className="export-configuration" key={item.id}>
          <span className="export-configuration-index" aria-hidden="true">
            {index + 1}
          </span>
          <label>
            <span>Format</span>
            <select
              aria-label={'File format ' + (index + 1)}
              value={item.fileFormat}
              disabled={disabled}
              onChange={(event) =>
                update(item.id, { fileFormat: event.target.value as 'mp4' | 'mov' })
              }
            >
              {extensions.map((extension) => (
                <option
                  key={extension}
                  value={extension}
                  disabled={
                    used.has(item.format + (extension === 'mov' ? '-alpha' : '')) &&
                    item.fileFormat !== extension
                  }
                >
                  {extension}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Ratio</span>
            <select
              aria-label={'Aspect ratio ' + (index + 1)}
              value={item.format}
              disabled={disabled}
              onChange={(event) => update(item.id, { format: event.target.value as Resolution })}
            >
              {resolutions.map((format) => (
                <option
                  key={format}
                  value={format}
                  disabled={
                    used.has(format + (item.fileFormat === 'mov' ? '-alpha' : '')) &&
                    item.format !== format
                  }
                >
                  {format === 'landscape' ? '16:9' : format === 'portrait' ? '9:16' : '1:1'}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="export-configuration-details"
            aria-label={'Format settings ' + (index + 1)}
            aria-expanded={details === item.id}
            onClick={() => setDetails(details === item.id ? null : item.id)}
          >
            <I.Gear />
          </button>
          {details === item.id && (
            <span className="export-configuration-codec">
              {item.fileFormat === 'mov' ? 'ProRes 4444 · alpha' : 'H.264'}
            </span>
          )}
          {value.length > 1 && (
            <button
              type="button"
              className="export-configuration-remove"
              aria-label={'Remove configuration ' + (index + 1)}
              disabled={disabled}
              onClick={() => onChange(value.filter((other) => other.id !== item.id))}
            >
              ×
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className="export-configuration-add"
        disabled={disabled || !next || value.length >= maxConfigurations}
        onClick={() => {
          if (next) {
            setDetails(null);
            onChange([...value, { ...next, id: crypto.randomUUID() }]);
          }
        }}
        aria-label="Add export configuration"
      >
        <I.Plus /> <span>Add output</span>
      </button>
    </div>
  );
}
