import type { ReactNode } from 'react';
import { go } from '@marver-design/marver/runtime';
import { AccountContext } from '../../src/AccountContext';
import { DeploymentContext } from '../../src/DeploymentContext';
import { CatalogProvider } from '../../src/templates/Catalog';
import { fixtureState, email, deployment } from '../fixtures';

export default function Preview({
  children,
  state = 'default',
  studio = false,
}: {
  children: ReactNode;
  state?: string;
  studio?: boolean;
}) {
  fixtureState(state);
  return (
    <AccountContext.Provider
      value={{
        email,
        owner: true,
        admin: () => go('admin/clients'),
        settings: () => go('account/profile'),
        login: () => go('cavalry/sign-in'),
        logout: () => go('cavalry/sign-in'),
      }}
    >
      <DeploymentContext.Provider value={studio ? { mode: 'cloud', cloud: true } : deployment}>
        <CatalogProvider>{children}</CatalogProvider>
      </DeploymentContext.Provider>
    </AccountContext.Provider>
  );
}
