import { Link } from 'react-router-dom';

export default function CarsSubpageBanner({
  title = 'Royal Cars',
  highlight = 'Vehicles.',
  breadcrumb = 'VEHICLES',
}) {
  return (
    <section
      style={{
        position: 'relative',
        background: 'linear-gradient(rgba(10, 10, 10, 0.78), rgba(10, 10, 10, 0.88)), url("/cars/subpage-hero.jpg") center 65%/cover no-repeat',
        padding: '80px 20px',
        textAlign: 'center',
        color: '#ffffff',
        borderBottom: '4px solid var(--cars-gold)',
        overflow: 'hidden',
      }}
    >
      <div style={{ maxWidth: 1140, margin: '0 auto', position: 'relative', zIndex: 2 }}>
        <h1
          style={{
            fontSize: 'clamp(2rem, 4vw, 3.2rem)',
            fontWeight: 900,
            letterSpacing: '-0.02em',
            margin: '0 0 12px',
            color: '#ffffff',
          }}
        >
          {title} <span style={{ color: 'var(--cars-gold)' }}>{highlight}</span>
        </h1>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.78rem',
            fontWeight: 800,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: '#d1d5db',
          }}
        >
          <Link to="/cars" style={{ color: '#ffffff', textDecoration: 'none' }}>
            HOME
          </Link>
          <span style={{ color: 'var(--cars-gold)' }}>›</span>
          <span style={{ color: 'var(--cars-gold)' }}>{breadcrumb}</span>
        </div>
      </div>
    </section>
  );
}
