import { useId, useRef } from 'react';
import type { CompField, Composition, MotionBlock } from './types';
import { IconButton, InspectorPanel } from '../UI';
import I from './Icons';

function FieldEditor({
  field,
  onChange,
}: {
  field: CompField;
  onChange: (id: string, value: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null),
    id = useId();
  const Icon = field.type === 'text' ? I.Text : field.type === 'image' ? I.Img : I.Vid;
  return (
    <div className="inspector-field">
      <label htmlFor={id}>
        <Icon />
        {field.label}
      </label>
      {field.type === 'text' ? (
        <textarea
          id={id}
          maxLength={5000}
          value={field.value}
          onChange={(e) => onChange(field.id, e.target.value)}
          rows={2}
        />
      ) : (
        <div className="inspector-file">
          {field.value ? (
            <>
              <span title={field.value}>{field.value}</span>
              <IconButton label={'Remove ' + field.label} onClick={() => onChange(field.id, '')}>
                <I.Close />
              </IconButton>
            </>
          ) : (
            <button id={id} onClick={() => fileRef.current?.click()}>
              <I.Upload />
              Import {field.type === 'image' ? 'an image' : 'a video'}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            hidden
            aria-label={field.label}
            accept={field.type === 'image' ? 'image/*' : 'video/*'}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onChange(field.id, file.name);
              e.target.value = '';
            }}
          />
        </div>
      )}
    </div>
  );
}

export default function BlockEditor({
  block,
  comp,
  onFieldChange,
  onClose,
  onDelete,
}: {
  block: MotionBlock;
  comp: Composition;
  onFieldChange: (blockId: string, fieldId: string, value: string) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <InspectorPanel
      title={comp.name}
      actions={
        <>
          <IconButton label="Remove clip" className="danger" onClick={onDelete}>
            <I.Trash />
          </IconButton>
          <IconButton label="Close properties" onClick={onClose}>
            <I.Close />
          </IconButton>
        </>
      }
    >
      <div className="inspector-metadata">
        {[comp.category, `${block.duration.toFixed(1)}s`, `@ ${block.startTime.toFixed(2)}s`].map(
          (text) => (
            <span key={text}>{text}</span>
          ),
        )}
      </div>
      <h3 className="inspector-section-title">Exposed properties</h3>
      {!comp.fields.length && (
        <p className="inspector-empty">
          No editable text. Expose text in the Cavalry Control Centre and upload the template again.
        </p>
      )}
      {comp.fields.map((field) => (
        <FieldEditor
          key={field.id}
          field={field}
          onChange={(fieldId, value) => onFieldChange(block.id, fieldId, value)}
        />
      ))}
    </InspectorPanel>
  );
}
