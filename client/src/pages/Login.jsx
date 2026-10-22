import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('admin@crm.test');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const loggedInUser = await login(email, password);
      const defaultTo = loggedInUser?.role === 'super_admin' ? '/admin' : '/dashboard';
      const fromPath = location.state?.from?.pathname;
      const to = (fromPath && fromPath !== '/' && fromPath !== '/portal' && fromPath !== '/login') ? fromPath : defaultTo;
      navigate(to, { replace: true });
    } catch (err) {
      setError(err.message || 'Login failed');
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
          <h2>Close more deals with a CRM built for modern realtors.</h2>
          <p className="la-sub">
            Track listings, nurture leads, manage viewings, and keep every client relationship moving forward — all in
            one elegant workspace.
          </p>
        </div>
        <div className="la-stats">
          <div>
            <div className="n">1,240+</div>
            <div className="l">Listings managed</div>
          </div>
          <div>
            <div className="n">$84M</div>
            <div className="l">Deals closed</div>
          </div>
          <div>
            <div className="n">98%</div>
            <div className="l">Client retention</div>
          </div>
        </div>
      </div>

      <div className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <div style={{ marginBottom: 16 }}>
            <a href="/" className="link" style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
              ← Visit Public Property Portal
            </a>
          </div>

          <div className="login-mobile-brand">
            <div className="login-mobile-logo">
              <img src="/logo.webp" alt="NATSTONE HOMES" width="32" height="32" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <div className="login-mobile-title">NATSTONE HOMES</div>
          </div>

          <h1>Welcome back</h1>
          <div className="lf-sub">Sign in to your NATSTONE HOMES account</div>

          {error && <div className="login-error">{error}</div>}

          {/* Hidden honeypot */}
          <input type="text" name="_hp" style={{ display: 'none' }} tabIndex="-1" autoComplete="off" />

          <div className="field">
            <label>Email address</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@agency.com" required />
          </div>
          <div className="field" style={{ marginBottom: 6 }}>
            <label>Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
            <Link to="/forgot-password" className="link" style={{ fontSize: 12.5, color: '#0284c7', fontWeight: 600 }}>
              Forgot password?
            </Link>
          </div>

          <button className="btn primary block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
            {!busy && <Icon name="arrowRight" size={16} />}
          </button>

          <div className="login-hint" style={{ marginTop: 20 }}>
            <strong>Demo Accounts (Click to auto-fill):</strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              <button
                type="button"
                className="login-demo-btn"
                onClick={() => { setEmail('superadmin@natstonehomes.com'); setPassword('admin123'); setError(''); }}
              >
                <span className="login-demo-info">
                  <span>👑</span>
                  <span><strong>Super Admin:</strong> superadmin@natstonehomes.com</span>
                </span>
                <span className="login-demo-pwd">admin123</span>
              </button>
              <button
                type="button"
                className="login-demo-btn"
                onClick={() => { setEmail('admin@crm.test'); setPassword('admin123'); setError(''); }}
              >
                <span className="login-demo-info">
                  <span>🏢</span>
                  <span><strong>Agency Admin:</strong> admin@crm.test</span>
                </span>
                <span className="login-demo-pwd">admin123</span>
              </button>
              <button
                type="button"
                className="login-demo-btn"
                onClick={() => { setEmail('elena@crm.test'); setPassword('password123'); setError(''); }}
              >
                <span className="login-demo-info">
                  <span>👤</span>
                  <span><strong>Agent:</strong> elena@crm.test</span>
                </span>
                <span className="login-demo-pwd">password123</span>
              </button>
              <button
                type="button"
                className="login-demo-btn"
                onClick={() => { setEmail('priya@crm.test'); setPassword('password123'); setError(''); }}
              >
                <span className="login-demo-info">
                  <span>📊</span>
                  <span><strong>Accountant:</strong> priya@crm.test</span>
                </span>
                <span className="login-demo-pwd">password123</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
