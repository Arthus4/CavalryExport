import mark from './brand-mark.svg?raw';

export default function Brand({ markOnly = false }: { markOnly?: boolean }) {
  return (
    <span className="cavalry-brand" role="img" aria-label="Cavalry Export">
      <span
        className="cavalry-brand-mark"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: mark }}
      />
      {!markOnly && (
        <span className="cavalry-brand-name" aria-hidden="true">
          <strong>Cavalry</strong>
          <span>Export</span>
        </span>
      )}
    </span>
  );
}
