export default function MultiTenantSection({ config = {}, onContactClick }) {
  const multiConfig = config?.multi_tenant || config?.multi_tenant_pitch || {};
  if (multiConfig.enabled === false) return null;

  const label = multiConfig.label || 'MULTI-TENANT SOLUTION';
  const heading = multiConfig.heading || null;
  const description = multiConfig.description || multiConfig.body_text || 'Run your own property listings, manage your agents and staff, and handle your business operations with ease. Our multi-tenant CRM gives agencies the flexibility and control they need to grow.';
  const ctaText = multiConfig.cta_text || 'Contact Us for Agency Setup';
  const ctaLink = multiConfig.cta_link || '/agencies';

  return (
    <section
      id="multi-tenant"
      style={{
        background: multiConfig.background_image_url
          ? `linear-gradient(rgba(247, 250, 255, 0.92), rgba(247, 250, 255, 0.92)), url('${multiConfig.background_image_url}') center/cover no-repeat`
          : 'radial-gradient(circle at 75% 50%, rgba(219, 234, 254, 0.65) 0%, rgba(240, 246, 255, 0) 58%), #f7faff',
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
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          gap: 'clamp(24px, 4vw, 48px)',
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
            {heading || (
              <>
                Manage Your Own<br />Real Estate Agency
              </>
            )}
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
            {description}
          </p>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <a
              href={ctaLink}
              style={{
                background: '#0066ff',
                color: '#ffffff',
                padding: '14px 28px',
                borderRadius: 10,
                fontWeight: 700,
                fontSize: 15,
                border: 'none',
                textDecoration: 'none',
                boxShadow: '0 10px 24px -4px rgba(0, 102, 255, 0.38)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                fontFamily: "'Manrope', system-ui, sans-serif",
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
              >
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>
            </a>
            <a
              href="/agencies"
              style={{
                background: '#ffffff',
                color: '#0066ff',
                padding: '13px 22px',
                borderRadius: 10,
                fontWeight: 700,
                fontSize: 14.5,
                border: '1.5px solid #bfdbfe',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                transition: 'all 0.2s ease',
                fontFamily: "'Manrope', system-ui, sans-serif",
              }}
            >
              <span>Browse Agencies Directory</span>
            </a>
          </div>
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
          <picture>
            <source type="image/avif" srcSet="/manage-diagram.avif" />
            <source type="image/webp" srcSet="/manage-diagram.webp" />
            <img
              src="/manage-diagram.png"
              alt="Manage Your Own Real Estate Agency Multi-Tenant Architecture"
              width="560"
              height="380"
              loading="lazy"
              decoding="async"
              style={{
                width: '100%',
                maxWidth: 560,
                height: 'auto',
                aspectRatio: '560/380',
                display: 'block',
                objectFit: 'contain',
                filter: 'drop-shadow(0 14px 34px rgba(0, 102, 255, 0.08))',
              }}
            />
          </picture>
        </div>
      </div>
    </section>
  );
}
