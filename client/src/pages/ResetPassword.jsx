import { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const emailParam = searchParams.get('email') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('Invalid or missing password reset token. Please request a new link.');
      return;
    }

    if (password.length < 10) {
      setError('New password must be at least 10 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setBusy(true);

    try {
      const apiBase = import.meta.env.VITE_API_URL || '';
      const res = await fetch(`${apiBase}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          new_password: password
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password reset failed');
      setSuccess(true);
    } catch (err) {
      setError(err.message || 'Failed to reset password');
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
          <h2>Set New Password</h2>
          <p className="la-sub">
            Update your credentials to restore full access to your agency workspace. All prior sessions will be invalidated for security.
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

          <h1>Create New Password</h1>
          <div className="lf-sub">
            {emailParam ? `Resetting credentials for ${emailParam}` : 'Please enter and confirm your new secure password.'}
          </div>

          {error && <div className="login-error">{error}</div>}

          {success ? (
            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8, padding: 18, color: '#065f46', marginTop: 16 }}>
              <strong style={{ display: 'block', fontSize: 15, marginBottom: 6 }}>Password Reset Successfully!</strong>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                Your password has been updated and existing sessions were revoked. You may now sign in with your new credentials.
              </p>
              <div style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="btn primary block"
                  onClick={() => navigate('/login')}
                  style={{ textAlign: 'center' }}
                >
                  Sign In Now
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Hidden honeypot */}
              <input type="text" name="_hp" style={{ display: 'none' }} tabIndex="-1" autoComplete="off" />

              <div className="field">
                <label>New Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  required
                />
              </div>

              <div className="field">
                <label>Confirm New Password</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  required
                />
              </div>

              <button className="btn primary block" type="submit" disabled={busy} style={{ marginTop: 12 }}>
                {busy ? 'Updating password…' : 'Set New Password'}
                {!busy && <Icon name="arrowRight" size={16} />}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
