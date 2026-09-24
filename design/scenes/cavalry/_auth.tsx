import type { ReactNode } from 'react';
import Brand from '../../../src/Brand';
import '../../../src/auth.css';

export default function Auth({ children }: { children: ReactNode }) {
  return (
    <main className="login-page">
      <header className="login-wordmark">
        <Brand />
      </header>
      <section className="login-card">{children}</section>
    </main>
  );
}
