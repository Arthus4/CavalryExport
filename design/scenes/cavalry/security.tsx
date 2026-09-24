export const meta = {
  title: 'Security code',
  viewport: 'mobile',
  description: 'Saisie native du code de sécurité dans six cases.',
};
import { useState } from 'react';
import SecurityCode from '../../../src/SecurityCode';
import Auth from './_auth';
export default function Security() {
  const [code, setCode] = useState('');
  return (
    <Auth>
      <form className="login-step" onSubmit={(event) => event.preventDefault()}>
        <header className="login-heading">
          <h1>Security code</h1>
          <p>Enter the 6-digit code from your authenticator.</p>
        </header>
        <div className="login-identity">
          <span>demo@studio.example</span>
          <button type="button" data-goto="cavalry/sign-in">
            Edit
          </button>
        </div>
        <fieldset className="login-fields">
          <SecurityCode
            value={code}
            onChange={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
          />
        </fieldset>
        <div className="login-actions">
          <button type="button" className="primary" data-goto="cavalry/projects">
            Sign in
          </button>
        </div>
      </form>
    </Auth>
  );
}
