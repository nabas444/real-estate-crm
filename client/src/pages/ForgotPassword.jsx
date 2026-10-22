import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      const apiBase = import.meta.env.VITE_API_URL || '';
      const res = await fetch(`${apiBase}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to request password reset');
      setSent(true);
    } catch (err) {
      setError(err.message || 'Error requesting reset link');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-art">
        <div className="la-brand">
          <span className="b" style={{ background: '#fff', padding: 4 }}>
            <img src="/logo.webp" alt="NATSTONE HOMES" width="38" height="38" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </span>
          NATSTONE HOMES
        </div>
        <div>
          <h2>Account Security & Recovery</h2>
          <p className="la-sub">
            Protect your workspace with end-to-end credential verification, cryptographic session management, and self-service account recovery.
          </p>
        </div>
      </div>

      <div className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <div style={{ marginBottom: 16 }}>
            <Link to="/login" className="link" style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
              ← Back to Sign In
            </Link>
          </div>

          <div className="login-mobile-brand">
            <div className="login-mobile-logo">
              <img src="/logo.webp" alt="NATSTONE HOMES" width="32" height="32" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <div className="login-mobile-title">NATSTONE HOMES</div>
          </div>

          <h1>Reset Password</h1>
          <div className="lf-sub">Enter your email address and we will dispatch a secure recovery link.</div>

          {error && <div className="login-error">{error}</div>}

          {sent ? (
            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8, padding: 18, color: '#065f46', marginTop: 16 }}>
              <strong style={{ display: 'block', fontSize: 15, marginBottom: 6 }}>Check your inbox</strong>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                If an account exists for <strong>{email}</strong>, a password reset link has been dispatched. The link will remain valid for 1 hour.
              </p>
              <div style={{ marginTop: 16 }}>
                <Link to="/login" className="btn primary block" style={{ textAlign: 'center' }}>
                  Return to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Invisible honeypot field for bot suppression */}
              <input type="text" name="_hp" style={{ display: 'none' }} tabIndex="-1" autoComplete="off" />

              <div className="field">
                <label>Email address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@agency.com"
                  required
                />
              </div>

              <button className="btn primary block" type="submit" disabled={busy} style={{ marginTop: 12 }}>
                {busy ? 'Sending link…' : 'Send Recovery Link'}
                {!busy && <Icon name="arrowRight" size={16} />}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
