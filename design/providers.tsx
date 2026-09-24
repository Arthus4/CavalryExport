// Mock contexts wrapped around every frame. Scaffolded by marver init from what it detected - yours to edit.
import type { ReactNode } from 'react';
import { Notifications } from '../src/Toast';

export default function Providers({ children }: { children: ReactNode }) {
  return <Notifications>{children}</Notifications>;
}
