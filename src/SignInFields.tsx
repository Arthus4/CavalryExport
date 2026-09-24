import I from './editor/Icons';
export default function SignInFields({
  email,
  password,
  showPassword,
  activation = false,
  onEmail,
  onPassword,
  onTogglePassword,
}: {
  email: string;
  password: string;
  showPassword: boolean;
  activation?: boolean;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onTogglePassword: () => void;
}) {
  return (
    <>
      <label>
        <span className="sr-only">Email address</span>
        <input
          autoFocus
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@studio.com"
          readOnly={activation}
          maxLength={254}
          required
          value={email}
          onChange={(event) => onEmail(event.target.value)}
        />
      </label>
      <div className="login-field">
        <label className="sr-only" htmlFor="login-password">
          Password
        </label>
        <div className="login-password">
          <input
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={activation ? 'new-password' : 'current-password'}
            minLength={activation ? 12 : 1}
            maxLength={128}
            placeholder={activation ? 'At least 12 characters' : 'Enter your password'}
            required
            value={password}
            onChange={(event) => onPassword(event.target.value)}
          />
          <button
            type="button"
            className="login-reveal"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            title={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            onClick={onTogglePassword}
          >
            {showPassword ? <I.EyeOff /> : <I.Eye />}
          </button>
        </div>
      </div>
    </>
  );
}
