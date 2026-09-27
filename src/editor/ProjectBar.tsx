import type { ReactNode, Ref } from 'react';
import Brand from '../Brand';
import I from './Icons';
import { AppHeader } from '../UI';
import SettingsMenu from '../templates/SettingsMenu';

export function WorkspaceTopbar({
  navigation,
  tabs,
  trash,
  children,
  onImport,
  onHome,
  title,
}: {
  navigation?: (tabs: ReactNode) => ReactNode;
  tabs?: ReactNode;
  trash?: ReactNode;
  children?: ReactNode;
  onHome?: () => void;
  title?: string;
  onImport?: () => void;
}) {
  return (
    <AppHeader className="editor-topbar">
      {navigation ? (
        navigation(tabs)
      ) : (
        <>
          <button className="projects-back" aria-label="Home" title="Home" onClick={onHome}>
            <Brand markOnly />
          </button>
          <div className="project-navigation">{title}</div>
        </>
      )}
      <div className="editor-top-actions">
        {trash}
        <SettingsMenu onImport={onImport} />
        {children}
      </div>
    </AppHeader>
  );
}

export default function ProjectBar({
  children,
  busy,
  workspaceTabs,
  tabsRef,
  onHome,
  onCreate,
}: {
  children: ReactNode;
  busy: boolean;
  workspaceTabs?: ReactNode;
  tabsRef?: Ref<HTMLDivElement>;
  onHome: () => void;
  onCreate: () => void;
}) {
  return (
    <>
      <button
        className="projects-back"
        title="Home"
        aria-label="Home"
        disabled={busy}
        onClick={onHome}
      >
        <Brand markOnly />
      </button>
      {workspaceTabs}
      <div className="project-navigation">
        <div ref={tabsRef} className="montage-tabs" role="group" aria-label="Open projects">
          {children}
        </div>
        <button
          className="new-montage"
          title="New project"
          aria-label="New project"
          disabled={busy}
          onClick={onCreate}
        >
          <I.Plus />
        </button>
      </div>
    </>
  );
}
