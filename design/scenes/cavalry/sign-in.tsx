export const meta = {
  title: 'Sign in',
  viewport: 'mobile',
  description: 'Connexion au Studio, démonstration sans authentification.',
};
import { useState } from 'react';
import SignInFields from '../../../src/SignInFields';
import I from '../../../src/editor/Icons';
import Auth from './_auth';
export default function SignIn() {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [show, setShow] = useState(false);
  return (
    <Auth>
      <form className="login-step" onSubmit={(event) => event.preventDefault()}>
        <header className="login-heading">
          <h1>Sign in</h1>
        </header>
        <fieldset className="login-fields">
          <SignInFields
            email={email}
            password={password}
            showPassword={show}
            onEmail={setEmail}
            onPassword={setPassword}
            onTogglePassword={() => setShow(!show)}
          />
        </fieldset>
        <div className="login-actions">
          <button type="button" className="primary" data-goto="cavalry/security">
            Continue <I.LogIn />
          </button>
        </div>
      </form>
      <footer className="login-help">
        <details>
          <summary>Need help signing in?</summary>
          <p>First visit or lost access? Ask your studio owner for an activation link.</p>
        </details>
      </footer>
    </Auth>
  );
}
