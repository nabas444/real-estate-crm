import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import { SEO } from '../../components/ui.jsx';

export default function CarsDrivers() {
  const drivers = [
    {
      name: 'Luis Henrique',
      exp: '5 Years Experience',
      img: '/cars/driver-luis.jpg',
      socials: ['Facebook', 'Twitter', 'Instagram'],
    },
    {
      name: 'Robertho Garcia',
      exp: '5 Years Experience',
      img: '/cars/driver-roberto.jpg',
      socials: ['Facebook', 'Twitter', 'Behance'],
    },
    {
      name: 'Daniel Quaresma',
      exp: '5 Years Experience',
      img: '/cars/driver-daniel.jpg',
      socials: ['Facebook', 'Twitter', 'LinkedIn'],
    },
  ];

  return (
    <div className="cars-theme">
      <SEO
        title="Our Drivers | Royal Cars"
        description="Meet the professional certified chauffeurs and executive drivers of Royal Cars."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="Our"
        highlight="Drivers."
        breadcrumb="DRIVERS"
      />

      {/* Drivers Showcase Section (carModuleUI 9.drivers.jpg) */}
      <section style={{ maxWidth: 1140, margin: '80px auto', padding: '0 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 48, alignItems: 'center', marginBottom: 56 }}>
          <div>
            <h2 style={{ fontSize: '2.2rem', fontWeight: 900, margin: '0 0 12px' }}>
              Our <span style={{ color: 'var(--cars-gold)' }}>Drivers.</span>
            </h2>
            <div style={{ width: 44, height: 4, background: 'var(--cars-gold)', borderRadius: 2 }} />
          </div>

          <div>
            <h3 style={{ fontSize: '1.5rem', fontWeight: 900, margin: '0 0 6px' }}>Roberto Garcia</h3>
            <div style={{ fontSize: '0.82rem', color: 'var(--cars-gold-dark)', fontWeight: 800, marginBottom: 14 }}>
              5 Years Experienced as Driver
            </div>
            <p style={{ fontSize: '0.88rem', color: 'var(--cars-muted)', lineHeight: 1.7, margin: '0 0 18px' }}>
              We know the difference is in the details and that's why our car rental services in the tourism and business industry stand out for their quality and good taste. Every chauffeur undergoes rigorous defensive driving and VIP etiquette certification.
            </p>

            <div style={{ display: 'flex', gap: 20, fontSize: '0.78rem', fontWeight: 800, color: 'var(--cars-muted)' }}>
              <span style={{ cursor: 'pointer' }}>f Facebook</span>
              <span style={{ cursor: 'pointer' }}>t Twitter</span>
              <span style={{ cursor: 'pointer' }}>Bē Behance</span>
              <span style={{ cursor: 'pointer' }}>g+ Google+</span>
            </div>
          </div>
        </div>

        {/* 3 Driver Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 28, marginBottom: 40 }}>
          {drivers.map((d, i) => (
            <div
              key={i}
              style={{
                background: '#ffffff',
                border: '1px solid var(--cars-border)',
                borderRadius: 4,
                padding: '32px 24px',
                textAlign: 'center',
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              }}
            >
              <div
                style={{
                  width: 120,
                  height: 120,
                  borderRadius: '50%',
                  background: '#f3f4f6',
                  margin: '0 auto 20px',
                  overflow: 'hidden',
                  border: '3px solid var(--cars-gold)',
                }}
              >
                <img src={d.img} alt={d.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
              <h4 style={{ margin: '0 0 6px', fontSize: '1.1rem', fontWeight: 900 }}>{d.name}</h4>
              <div style={{ fontSize: '0.78rem', color: 'var(--cars-muted)', fontWeight: 700, marginBottom: 16 }}>
                {d.exp}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 12, fontSize: '0.75rem', color: 'var(--cars-gold)', fontWeight: 800 }}>
                <span>f</span>
                <span>t</span>
                <span>in</span>
              </div>
            </div>
          ))}
        </div>

        {/* Carousel Dots */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--cars-gold)' }} />
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'rgba(0,0,0,0.15)' }} />
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'rgba(0,0,0,0.15)' }} />
        </div>
      </section>

      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
