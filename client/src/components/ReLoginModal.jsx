import React, { useState, useEffect } from 'react';
import { useAuth } from '../auth.jsx';
import { Modal, Button } from './ui.jsx';

export default function ReLoginModal() {
  const { user, login } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const handleExpired = () => {
      window.__CRM_PRESERVE_SESSION_DRAFT = true;
      setIsOpen(true);
    };

    window.addEventListener('crm-session-expired', handleExpired);
    return () => {
      window.removeEventListener('crm-session-expired', handleExpired);
    };
  }, []);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password) {
      setError('Password is required');
      return;
    }

    try {
      setLoading(true);
      setError('');
      window.__CRM_REAUTHENTICATING = true;
      await login(user.email, password);
      window.__CRM_PRESERVE_SESSION_DRAFT = false;
      window.__CRM_REAUTHENTICATING = false;
      setIsOpen(false);
      setPassword('');
    } catch (err) {
      setError(err.message || 'Incorrect password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDiscard = () => {
    window.__CRM_PRESERVE_SESSION_DRAFT = false;
    window.__CRM_REAUTHENTICATING = false;
    setIsOpen(false);
    window.location.href = '/login';
  };

  return (
    <Modal
      open={isOpen}
      onClose={() => {}}
      title="Session Expired"
    >
      <form onSubmit={handleSubmit} style={{ padding: '0.5rem 0' }}>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary, #64748b)', marginBottom: '1.25rem', lineHeight: 1.5 }}>
          Your session timed out for security. Enter your password to re-authenticate and continue without losing your unsaved work.
        </p>

        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary, #1e293b)', marginBottom: '0.375rem' }}>
            Account
          </label>
          <div style={{ padding: '0.5rem 0.75rem', background: 'var(--bg-subtle, #f8fafc)', borderRadius: '0.375rem', fontSize: '0.875rem', color: '#334155', border: '1px solid var(--border, #e2e8f0)' }}>
            {user.email}
          </div>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary, #1e293b)', marginBottom: '0.375rem' }}>
            Password
          </label>
          <input
            type="password"
            className="input"
            style={{ width: '100%', padding: '0.625rem 0.75rem', borderRadius: '0.375rem', border: '1px solid var(--border, #cbd5e1)', fontSize: '0.875rem' }}
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            required
            disabled={loading}
          />
        </div>

        {error && (
          <div style={{ padding: '0.625rem', background: '#fee2e2', color: '#b91c1c', borderRadius: '0.375rem', fontSize: '0.8125rem', marginBottom: '1.25rem' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', borderTop: '1px solid var(--line, #e2e8f0)', paddingTop: '1rem' }}>
          <Button type="button" variant="ghost" onClick={handleDiscard}>
            Sign Out &amp; Discard
          </Button>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? 'Unlocking...' : 'Unlock & Keep Draft'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
