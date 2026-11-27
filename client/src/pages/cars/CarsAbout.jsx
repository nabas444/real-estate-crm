import { Link } from 'react-router-dom';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import { SEO } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

export default function CarsAbout() {
  return (
    <div className="cars-theme">
      <SEO
        title="About Us | Royal Cars"
        description="Learn more about Royal Cars luxury fleet, executive chauffeur drivers, and 24/7 rental operations."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="About"
        highlight="Royal Cars"
        breadcrumb="ABOUT US"
      />

      {/* Welcome Section (carModuleUI 8.about us.jpg) */}
      <section style={{ maxWidth: 1140, margin: '60px auto', padding: '0 20px', textAlign: 'center' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)', marginBottom: 8 }}>
          120+ CARS TYPE &amp; BRANDS
        </div>
        <h2 style={{ fontSize: '2.4rem', fontWeight: 900, margin: '0 0 20px' }}>
          Welcome to <span style={{ color: 'var(--cars-gold)' }}>Royal Cars.</span>
        </h2>
        <p style={{ maxWidth: 700, margin: '0 auto 40px', fontSize: '0.9rem', color: 'var(--cars-muted)', lineHeight: 1.7 }}>
          We know the difference is in the details and that's why our car rental services in the tourism and business industry stand out for their pristine quality, reliable performance, and good taste.
        </p>

        {/* Video / Big Image Banner with Play Button */}
        <div
          style={{
            position: 'relative',
            borderRadius: 4,
            overflow: 'hidden',
            height: 440,
            background: 'url("/cars/about-video-bg.jpg") center/cover no-repeat',
            boxShadow: '0 8px 30px rgba(0,0,0,0.08)',
            marginBottom: 48,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0,0,0,0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: '#ffffff',
                color: 'var(--cars-dark)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 28,
                cursor: 'pointer',
                boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
                paddingLeft: 4,
              }}
            >
              ▶
            </div>
          </div>
        </div>

        {/* 2 Paragraph Text & Highlighted Quote */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 36, textAlign: 'left', marginBottom: 60 }}>
          <p style={{ fontSize: '0.88rem', color: 'var(--cars-muted)', lineHeight: 1.8 }}>
            We know the difference is in the details and that's why our car rental services in the tourism and business industry stand out for their quality and good taste. Whether you need executive airport transfers, wedding luxury convoys, or daily rentals across Addis Ababa, our verified fleet guarantees premier comfort.
          </p>
          <div
            style={{
              borderLeft: '4px solid var(--cars-gold)',
              paddingLeft: 20,
              fontSize: '0.95rem',
              fontWeight: 700,
              color: 'var(--cars-dark)',
              lineHeight: 1.7,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            "We know the difference is in the details and that's why our car rental services, in the tourism and business industry, stand out for their quality and good taste."
          </div>
        </div>

        {/* 4 Advantage Boxes */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20, marginBottom: 40 }}>
          <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: '32px 18px', textAlign: 'center' }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(245, 179, 1, 0.1)', color: 'var(--cars-gold)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Icon name="users" size={24} />
            </div>
            <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem', fontWeight: 800 }}>Million Staffs</h4>
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--cars-muted)' }}>Our staff can picking you anywhere anytime</p>
          </div>

          <div style={{ background: 'var(--cars-gold)', color: 'var(--cars-dark)', borderRadius: 4, padding: '32px 18px', textAlign: 'center', transform: 'translateY(-4px)', boxShadow: '0 4px 14px rgba(245, 179, 1, 0.25)' }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(0,0,0,0.08)', color: 'var(--cars-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Icon name="shield" size={24} />
            </div>
            <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem', fontWeight: 900 }}>Free Insurance</h4>
            <p style={{ margin: 0, fontSize: '0.75rem', fontWeight: 600 }}>Rent a car 3 days &amp; get free insurance</p>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: '32px 18px', textAlign: 'center' }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(245, 179, 1, 0.1)', color: 'var(--cars-gold)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Icon name="checkCircle" size={24} />
            </div>
            <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem', fontWeight: 800 }}>Trusted Rent</h4>
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--cars-muted)' }}>We working since 2017 with 4,000 customers</p>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: '32px 18px', textAlign: 'center' }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(245, 179, 1, 0.1)', color: 'var(--cars-gold)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Icon name="car" size={24} />
            </div>
            <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem', fontWeight: 800 }}>All Type Cars</h4>
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--cars-muted)' }}>We have all brand &amp; type cars in our garage</p>
          </div>
        </div>

        {/* 2 CTA Buttons */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 16 }}>
          <Link to="/cars/search" className="cars-btn-gold" style={{ padding: '14px 36px', textDecoration: 'none' }}>
            View All Vehicles
          </Link>
          <Link
            to="/cars/booking"
            style={{
              padding: '14px 36px',
              background: 'var(--cars-dark)',
              color: '#ffffff',
              borderRadius: 4,
              fontWeight: 800,
              fontSize: '0.85rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              textDecoration: 'none',
            }}
          >
            Reserved Car
          </Link>
        </div>
      </section>

      {/* 4-Stat Ribbon (carModuleUI) */}
      <section className="royal-stats-ribbon">
        <div className="royal-stats-inner">
          <div>
            <div className="royal-stat-num">1,172,700</div>
            <div className="royal-stat-label">Happy Customers</div>
          </div>
          <div>
            <div className="royal-stat-num">2,450</div>
            <div className="royal-stat-label">Cars in Garage</div>
          </div>
          <div>
            <div className="royal-stat-num">1,211,100</div>
            <div className="royal-stat-label">Total Kilometer/Mil</div>
          </div>
          <div>
            <div className="royal-stat-num">47,250</div>
            <div className="royal-stat-label">Car Center Solutions</div>
          </div>
        </div>
      </section>

      {/* Our Drivers Section (carModuleUI 8.about us.jpg & 9.drivers.jpg) */}
      <section style={{ maxWidth: 1140, margin: '80px auto', padding: '0 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 40, alignItems: 'center', marginBottom: 48 }}>
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)', marginBottom: 6 }}>
              EXPERIENCED CHAUFFEURS
            </div>
            <h2 style={{ fontSize: '2rem', fontWeight: 900, margin: 0 }}>
              Our <span style={{ color: 'var(--cars-gold)' }}>Drivers.</span>
            </h2>
          </div>

          <div>
            <h3 style={{ fontSize: '1.4rem', fontWeight: 900, margin: '0 0 6px' }}>Roberto Garcia</h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--cars-gold-dark)', fontWeight: 700, marginBottom: 12 }}>
              5 Years Experienced as Driver
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--cars-muted)', lineHeight: 1.6, margin: '0 0 16px' }}>
              We know the difference is in the details and that's why our car rental services, in the tourism and business industry, stand out for their quality and good taste.
            </p>
            <div style={{ display: 'flex', gap: 14, fontSize: '0.75rem', fontWeight: 800, color: 'var(--cars-muted)' }}>
              <span>Facebook</span>
              <span>•</span>
              <span>Twitter</span>
              <span>•</span>
              <span>Behance</span>
            </div>
          </div>
        </div>

        {/* 3 Driver Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
          <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24, textAlign: 'center' }}>
            <div style={{ width: 100, height: 100, borderRadius: '50%', background: '#f3f4f6', margin: '0 auto 16px', overflow: 'hidden' }}>
              <img src="/cars/driver-luis.jpg" alt="Luis Henrique" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h4 style={{ margin: '0 0 4px', fontSize: '1rem', fontWeight: 900 }}>Luis Henrique</h4>
            <div style={{ fontSize: '0.75rem', color: 'var(--cars-muted)', marginBottom: 12 }}>5 Years Experience</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--cars-gold)', fontWeight: 800 }}>f &nbsp; t &nbsp; in</div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24, textAlign: 'center' }}>
            <div style={{ width: 100, height: 100, borderRadius: '50%', background: '#f3f4f6', margin: '0 auto 16px', overflow: 'hidden' }}>
              <img src="/cars/driver-roberto.jpg" alt="Robertho Garcia" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h4 style={{ margin: '0 0 4px', fontSize: '1rem', fontWeight: 900 }}>Robertho Garcia</h4>
            <div style={{ fontSize: '0.75rem', color: 'var(--cars-muted)', marginBottom: 12 }}>5 Years Experience</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--cars-gold)', fontWeight: 800 }}>f &nbsp; t &nbsp; in</div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24, textAlign: 'center' }}>
            <div style={{ width: 100, height: 100, borderRadius: '50%', background: '#f3f4f6', margin: '0 auto 16px', overflow: 'hidden' }}>
              <img src="/cars/driver-daniel.jpg" alt="Daniel Quaresma" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h4 style={{ margin: '0 0 4px', fontSize: '1rem', fontWeight: 900 }}>Daniel Quaresma</h4>
            <div style={{ fontSize: '0.75rem', color: 'var(--cars-muted)', marginBottom: 12 }}>5 Years Experience</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--cars-gold)', fontWeight: 800 }}>f &nbsp; t &nbsp; in</div>
          </div>
        </div>
      </section>

      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
