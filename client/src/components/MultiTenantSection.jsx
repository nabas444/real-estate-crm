export default function MultiTenantSection({ config = {}, onContactClick }) {
  const multiConfig = config?.multi_tenant || {};
  if (multiConfig.enabled === false) return null;

  const label = multiConfig.label || 'MULTI-TENANT SOLUTION';
  const ctaText = multiConfig.cta_text || 'Contact Us for Agency Setup';

  return (
    <section
      id="multi-tenant"
      style={{
        background: 'radial-gradient(circle at 75% 50%, rgba(219, 234, 254, 0.65) 0%, rgba(240, 246, 255, 0) 58%), #f7faff',
        padding: '90px 24px',
        borderTop: '1px solid #e8f0fe',
        borderBottom: '1px solid #e8f0fe',
        fontFamily: "'Manrope', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1220,
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 48,
          alignItems: 'center',
        }}
      >
        {/* Left Column: Heading, Copy & Action */}
        <div style={{ maxWidth: 560 }}>
          {/* Badge */}
          <div
            style={{
              display: 'inline-block',
              background: '#eaf3ff',
              border: '1.5px solid #bfdbfe',
              borderRadius: 9999,
              padding: '6px 18px',
              color: '#0066ff',
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              marginBottom: 20,
              fontFamily: "'Manrope', system-ui, sans-serif",
            }}
          >
            {label}
          </div>

          {/* Heading */}
          <h2
            style={{
              fontSize: 'clamp(34px, 4.4vw, 54px)',
              fontWeight: 900,
              color: '#0066ff',
              lineHeight: 1.14,
              letterSpacing: '-0.028em',
              margin: '0 0 22px',
              fontFamily: "'Manrope', system-ui, sans-serif",
            }}
          >
            Manage Your Own<br />Real Estate Agency
          </h2>

          {/* Description */}
          <p
            style={{
              color: '#556987',
              fontSize: 16.5,
              lineHeight: 1.68,
              fontWeight: 500,
              margin: '0 0 34px',
              maxWidth: 510,
              fontFamily: "'Manrope', system-ui, sans-serif",
            }}
          >
            Run your own property listings, manage your agents and staff, and handle your business operations with ease.
            Our multi-tenant CRM gives agencies the flexibility and control they need to grow.
          </p>

          {/* Button */}
          <button
            type="button"
            onClick={onContactClick}
            style={{
              background: '#0066ff',
              color: '#ffffff',
              padding: '14px 28px',
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 15,
              border: 'none',
              boxShadow: '0 10px 24px -4px rgba(0, 102, 255, 0.38)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              fontFamily: "'Manrope', system-ui, sans-serif",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#0052cc';
              e.currentTarget.style.transform = 'translateY(-2px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = '#0066ff';
              e.currentTarget.style.transform = 'none';
            }}
          >
            <span>{ctaText}</span>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transition: 'transform 0.2s ease' }}
            >
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>
        </div>

        {/* Right Column: High-Resolution Architecture Diagram */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            position: 'relative',
          }}
        >
          <img
            src="/manage-diagram.png"
            alt="Manage Your Own Real Estate Agency Multi-Tenant Architecture"
            style={{
              width: '100%',
              maxWidth: 560,
              height: 'auto',
              display: 'block',
              objectFit: 'contain',
              filter: 'drop-shadow(0 14px 34px rgba(0, 102, 255, 0.08))',
            }}
          />
        </div>
      </div>
    </section>
  );
}
