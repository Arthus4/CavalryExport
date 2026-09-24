import { EmptyState, IconButton, PageHeading, ProgressRing } from '../../../src/UI';
import I from '../../../src/editor/Icons';

export const meta = {
  title: 'Shared UI contract',
  viewport: 'laptop',
  description:
    'Production primitives: controls, disabled/error states, focus, progress and empty-state hierarchy.',
};

export default function Variants() {
  return (
    <main className="ui-page">
      <PageHeading
        title="Shared UI"
        description="The same primitives across Studio, web and companion."
      />
      <div className="settings-form">
        <fieldset>
          <legend>Actions</legend>
          <div className="settings-actions">
            <button className="primary">Continue</button>
            <button>Cancel</button>
            <button disabled>Unavailable</button>
            <IconButton label="Settings">
              <I.Gear />
            </IconButton>
            <IconButton label="Delete" className="danger">
              <I.Trash />
            </IconButton>
          </div>
        </fieldset>
        <label>
          Default
          <input placeholder="Project name" />
        </label>
        <label>
          Invalid
          <input aria-invalid="true" aria-describedby="invalid-help" defaultValue="" />
          <span id="invalid-help">Enter a project name.</span>
        </label>
        <label>
          Disabled
          <input disabled value="Read-only preview" readOnly />
        </label>
        <label>
          Keyboard focus
          <input type="range" aria-label="Preview volume" />
        </label>
        <div className="settings-actions">
          <ProgressRing value={45} label="Rendering 45%" />
          <ProgressRing label="Connecting" />
        </div>
      </div>
      <EmptyState
        icon={<I.Vid />}
        title="No projects yet"
        description="Create a project to add media and motion templates."
      >
        <button className="primary">Create a project</button>
      </EmptyState>
    </main>
  );
}
