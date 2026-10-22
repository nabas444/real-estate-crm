import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';

export default function ForbiddenPage({ requiredPermission, resourceName = 'this section' }) {
  return (
    <Layout>
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        textAlign: 'center',
        padding: '2rem'
      }}>
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          background: 'rgba(239, 68, 68, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '1.5rem',
          color: '#ef4444'
        }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--text-primary, #111827)', marginBottom: '0.75rem' }}>
          Access Restricted
        </h1>
        <p style={{ maxWidth: '440px', color: 'var(--text-secondary, #6b7280)', marginBottom: '1.5rem', lineHeight: 1.5 }}>
          Your current account role does not have permission to view {resourceName}.
          {requiredPermission ? ` (Requires "${requiredPermission}" permission)` : ''}
          <br />
          If you require access to this section, please contact your agency administrator.
        </p>
        <Link
          to="/dashboard"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.625rem 1.25rem',
            background: 'var(--primary-color, #2563eb)',
            color: '#fff',
            borderRadius: '0.5rem',
            fontWeight: 500,
            textDecoration: 'none'
          }}
        >
          Return to Dashboard
        </Link>
      </div>
    </Layout>
  );
}
