import { createContext } from 'react';
export type Deployment = {
  mode: 'standalone' | 'control-plane' | 'node' | 'cloud';
  cloud?: boolean;
  renderLocation?: 'server' | 'desktop';
  assistantMode?: 'external';
  selfHosted?: boolean;
  companion?: boolean;
  desktop?: boolean;
  browserCompanion?: boolean;
  remoteCompanion?: boolean;
  projectStorage?: 'central' | 'node';
};
export const DeploymentContext = createContext<Deployment>({
  mode: 'standalone',
});
