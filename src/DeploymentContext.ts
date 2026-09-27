import { createContext } from 'react';
export type Deployment = {
  mode: 'cloud';
  cloud: true;
  renderLocation?: 'server';
  assistantMode?: 'external';
  companion?: boolean;
  projectStorage?: 'cloud';
};
export const DeploymentContext = createContext<Deployment>({ mode: 'cloud', cloud: true });
