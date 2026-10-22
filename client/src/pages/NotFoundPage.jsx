import React from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';

export default function NotFoundPage() {
  return (
    <Layout>
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '65vh',
        textAlign: 'center',
        padding: '2rem'
      }}>
        <div style={{
          fontSize: '5rem',
          fontWeight: 800,
          color: 'var(--primary-color, #2563eb)',
          lineHeight: 1,
          marginBottom: '1rem',
          opacity: 0.85
        }}>
          404
        </div>
        <h1 style={{
          fontSize: '1.75rem',
          fontWeight: 700,
          color: 'var(--text-primary, #111827)',
          marginBottom: '0.75rem'
        }}>
          Page Not Found
        </h1>
        <p style={{
          maxWidth: '460px',
          color: 'var(--text-secondary, #6b7280)',
          marginBottom: '2rem',
          lineHeight: 1.6
        }}>
          The page you are looking for doesn't exist, has been moved, or the link may be broken.
        </p>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <Link
            to="/dashboard"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.625rem 1.25rem',
              background: 'var(--primary-color, #2563eb)',
              color: '#ffffff',
              borderRadius: '0.5rem',
              fontWeight: 500,
              textDecoration: 'none'
            }}
          >
            Go to Dashboard
          </Link>
          <button
            type="button"
            onClick={() => window.history.back()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.625rem 1.25rem',
              background: 'var(--surface-color, #ffffff)',
              color: 'var(--text-primary, #374151)',
              border: '1px solid var(--border-color, #d1d5db)',
              borderRadius: '0.5rem',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Go Back
          </button>
        </div>
      </div>
    </Layout>
  );
}
