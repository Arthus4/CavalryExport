import type { ComponentProps, ReactNode } from 'react';
import I from './editor/Icons';

export function ProgressRing({ label, value }: { label: string; value?: number }) {
  const progress =
    value !== undefined && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : undefined;
  return (
    <span
      className="ui-progress-ring"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
      data-indeterminate={progress === undefined || undefined}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle className="ui-progress-track" cx="10" cy="10" r="8" />
        <circle
          className="ui-progress-value"
          cx="10"
          cy="10"
          r="8"
          pathLength="100"
          strokeDasharray={`${progress ?? 25} 100`}
        />
      </svg>
    </span>
  );
}

export function AppHeader({ className = '', ...props }: ComponentProps<'header'>) {
  return <header className={'ui-header ' + className} {...props} />;
}

export function PageHeading({
  title,
  description,
  children,
  headingProps,
}: {
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
  headingProps?: ComponentProps<'h1'>;
}) {
  return (
    <header className="ui-page-heading">
      <div>
        <h1 {...headingProps}>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  children,
  className = '',
}: {
  title: ReactNode;
  description: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={'ui-empty ' + className}>
      {icon && (
        <span className="ui-empty-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}

export function IconButton({
  label,
  className = '',
  type = 'button',
  ...props
}: Omit<ComponentProps<'button'>, 'aria-label'> & { label: string }) {
  return (
    <button
      type={type}
      className={'ui-icon-button ' + className}
      aria-label={label}
      title={label}
      {...props}
    />
  );
}

export function SelectionActions({
  count,
  disabled = false,
  inactive = false,
  label,
  clearLabel = 'Clear selection',
  trashLabel = 'Move ' + count + ' to Trash',
  onClear,
  onTrash,
  children,
}: {
  count: number;
  disabled?: boolean;
  inactive?: boolean;
  label: string;
  clearLabel?: string;
  trashLabel?: string;
  onClear: () => void;
  onTrash: () => void;
  children?: ReactNode;
}) {
  return (
    <div
      className="file-selection-bar"
      role="group"
      aria-label={label}
      data-hidden={inactive || undefined}
      aria-hidden={inactive || undefined}
    >
      {children}
      <IconButton label={clearLabel} disabled={disabled || !count} onClick={onClear}>
        <I.Close />
      </IconButton>
      <span aria-live="polite">{count} selected</span>
      <IconButton label={trashLabel} disabled={disabled || !count} onClick={onTrash}>
        <I.Trash />
      </IconButton>
    </div>
  );
}

export function InspectorPanel({
  title,
  actions,
  children,
  className = '',
}: {
  title: string;
  actions: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <aside className={'inspector-panel ' + className}>
      <header className="inspector-heading">
        <h2 title={title}>{title}</h2>
        <div className="ui-header-actions">{actions}</div>
      </header>
      <div className="inspector-content">{children}</div>
    </aside>
  );
}

export function WorkspaceBack({
  onClick,
  disabled = false,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="admin-studio-back ui-workspace-back"
      aria-label="Back to workspace"
      onClick={onClick}
      disabled={disabled}
    >
      <span className="ui-back-long">Back to workspace</span>
      <span className="ui-back-short" aria-hidden="true">
        Workspace
      </span>
    </button>
  );
}
