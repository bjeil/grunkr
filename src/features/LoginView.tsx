import { useState } from 'react';
import { Lock } from 'lucide-react';
import { login } from '../lib/auth';
import { formatIsoDateTime } from '../lib/format';

interface LoginViewProps {
  onSuccess: () => void;
  onContinueLocal: () => void;
}

export function LoginView({ onSuccess, onContinueLocal }: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(identifier, password);
      if (res.ok) {
        onSuccess();
      } else {
        setError(res.error ?? 'Kunne ikke logge inn. Sjekk brukernavn og passord.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <div className="login-card-wrap">
        <div className="login-brand">
          <img src="./icons/icon.svg" alt="Grunkr" width="56" height="56" className="login-mark" />
          <h1 className="login-title">Grunkr</h1>
          <p className="page-subtitle">Budsjett, felles kontoer og kalkulatorer</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="card login-form">
          <label className="field">
            <span className="field-label">Brukernavn eller e-post</span>
            <input
              type="text"
              className="input"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="bjorn_og_kristin"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">Passord</span>
            <input
              type="password"
              className="input"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          {error && (
            <div className="callout-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '11px 16px' }} disabled={loading}>
            <Lock size={15} aria-hidden="true" />
            {loading ? 'Logger inn…' : 'Logg inn'}
          </button>

          <div className="login-divider">
            <span>eller</span>
          </div>

          <button
            type="button"
            className="btn"
            style={{ width: '100%' }}
            onClick={onContinueLocal}
          >
            Fortsett lokalt uten innlogging
          </button>
        </form>

        <p className="login-foot text-mono">
          Synkroniserer mot Supabase · {formatIsoDateTime(__BUILD_TIME__)} · {__GIT_SHA__}
        </p>
      </div>
    </div>
  );
}
