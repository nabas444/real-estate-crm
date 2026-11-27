import React from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../auth.jsx';

export default function NotFoundPage({ message }) {
  const { user } = useAuth();

  const content = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: user ? '65vh' : '70vh',
        textAlign: 'center',
        padding: '2rem',
      }}
    >
      <div
        style={{
          fontSize: '5.5rem',
          fontWeight: 900,
          color: 'var(--primary-color, #2563eb)',
          lineHeight: 1,
          marginBottom: '1rem',
          opacity: 0.9,
          letterSpacing: '-0.03em',
        }}
      >
        404
      </div>
      <h1
        style={{
          fontSize: '1.85rem',
          fontWeight: 800,
          color: 'var(--text-primary, #0f172a)',
          marginBottom: '0.75rem',
        }}
      >
        Page Not Found
      </h1>
      <p
        style={{
          maxWidth: '480px',
          color: 'var(--text-secondary, #64748b)',
          marginBottom: '2rem',
          lineHeight: 1.6,
          fontSize: '0.95rem',
        }}
      >
        {message || "The page you are looking for doesn't exist, has been moved, or is currently disabled."}
      </p>
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link
          to={user ? '/dashboard' : '/'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.7rem 1.4rem',
            background: 'var(--primary-color, #2563eb)',
            color: '#ffffff',
            borderRadius: '0.5rem',
            fontWeight: 700,
            textDecoration: 'none',
            fontSize: '0.9rem',
          }}
        >
          {user ? 'Go to Dashboard' : 'Back to Home'}
        </Link>
        <button
          type="button"
          onClick={() => window.history.back()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.7rem 1.4rem',
            background: 'var(--surface-color, #ffffff)',
            color: 'var(--text-primary, #334155)',
            border: '1px solid var(--border-color, #cbd5e1)',
            borderRadius: '0.5rem',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '0.9rem',
          }}
        >
          Go Back
        </button>
      </div>
    </div>
  );

  if (user) {
    return <Layout>{content}</Layout>;
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
      <header
        style={{
          padding: '18px 32px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #e2e8f0',
          background: '#ffffff',
        }}
      >
        <Link
          to="/"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            textDecoration: 'none',
            color: '#0f172a',
            fontWeight: 800,
            fontSize: '1.15rem',
          }}
        >
          <img
            src="/logo.webp"
            alt="propertee"
            width="32"
            height="32"
            onError={(e) => {
              e.currentTarget.src = '/logo.png';
            }}
          />
          <span>propertee</span>
        </Link>
        <Link
          to="/"
          style={{
            fontSize: '0.85rem',
            fontWeight: 700,
            color: '#2563eb',
            textDecoration: 'none',
          }}
        >
          Explore Properties →
        </Link>
      </header>
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {content}
      </main>
    </div>
  );
}
