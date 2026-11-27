import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import { SEO } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

export default function CarsServices() {
  const advantages = [
    {
      iconName: 'phone',
      title: '24/7 Customer Online Support',
      desc: 'Call Us Anywhere Anytime',
      active: false,
    },
    {
      iconName: 'calendar',
      title: 'Reservation Anytime You Wants',
      desc: '24/7 Online Instant Reservation',
      active: true,
    },
    {
      iconName: 'pin',
      title: 'Lots of Picking Locations',
      desc: '250+ Pickup & Dropoff Hubs',
      active: false,
    },
  ];

  const offers = [
    { iconName: 'car', title: 'Chauffeur Drive', desc: 'Our certified executive chauffeurs pick you up anywhere anytime with VIP greeting.' },
    { iconName: 'zap', title: 'Fast Response', desc: 'Instant verification, swift dispatch, and dedicated account managers on call.' },
    { iconName: 'briefcase', title: 'Pickup & Delivery', desc: 'Complimentary doorstep delivery to Bole Airport, luxury hotels, and corporate offices.' },
    { iconName: 'tag', title: 'Fuel Plans', desc: 'Flexible full-to-full or prepaid fuel options with guaranteed transparent pricing.' },
    { iconName: 'users', title: 'Million Staffs', desc: 'Experienced logistics crew and certified vehicle inspectors stationed across the city.' },
    { iconName: 'shield', title: 'Free Insurance', desc: 'Comprehensive full collision damage waiver included on rentals exceeding 3 days.' },
    { iconName: 'checkCircle', title: 'Trusted Rent', desc: 'Proudly serving thousands of diplomatic missions, corporations, and visitors since 2017.' },
    { iconName: 'compass', title: 'All Type Cars', desc: 'Full premium inventory spanning executive sedans, rugged 4x4 SUVs, and electric vehicles.' },
  ];

  return (
    <div className="cars-theme">
      <SEO
        title="Our Services | Royal Cars"
        description="Explore premium automotive services including chauffeur drive, airport concierge, luxury car rentals, and fleet management."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="Our"
        highlight="Services."
        breadcrumb="SERVICES"
      />

      {/* 3 Top Advantage Cards (carModuleUI 11.services.jpg) */}
      <section style={{ maxWidth: 1140, margin: '60px auto', padding: '0 20px', textAlign: 'center' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)', marginBottom: 8 }}>
          120+ CARS TYPE &amp; BRANDS
        </div>
        <h2 style={{ fontSize: '2.4rem', fontWeight: 900, margin: '0 0 48px' }}>
          Royal Cars <span style={{ color: 'var(--cars-gold)' }}>Advantages.</span>
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24, marginBottom: 80 }}>
          {advantages.map((adv, i) => (
            <div
              key={i}
              style={{
                background: adv.active ? 'var(--cars-gold)' : '#ffffff',
                color: 'var(--cars-dark)',
                border: adv.active ? 'none' : '1px solid var(--cars-border)',
                borderRadius: 4,
                padding: '40px 24px',
                textAlign: 'center',
                boxShadow: adv.active ? '0 8px 24px rgba(245, 179, 1, 0.25)' : 'none',
                transform: adv.active ? 'translateY(-6px)' : 'none',
                transition: 'transform 0.2s ease',
              }}
            >
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: '50%',
                  background: adv.active ? 'rgba(0,0,0,0.08)' : 'rgba(245, 179, 1, 0.12)',
                  color: adv.active ? 'var(--cars-dark)' : 'var(--cars-gold)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                }}
              >
                <Icon name={adv.iconName} size={26} />
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: '1.15rem', fontWeight: 900 }}>{adv.title}</h3>
              <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 600, opacity: 0.85 }}>{adv.desc}</p>
            </div>
          ))}
        </div>

        {/* 8 Offers Grid (carModuleUI 11.services.jpg) */}
        <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)', marginBottom: 8 }}>
          OUR SERVICES
        </div>
        <h2 style={{ fontSize: '2.4rem', fontWeight: 900, margin: '0 0 48px' }}>
          What We <span style={{ color: 'var(--cars-gold)' }}>Offers.</span>
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24 }}>
          {offers.map((off, i) => (
            <div
              key={i}
              style={{
                background: '#ffffff',
                border: '1px solid var(--cars-border)',
                borderRadius: 4,
                padding: '36px 20px',
                textAlign: 'center',
                transition: 'all 0.2s ease',
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  background: 'rgba(245, 179, 1, 0.1)',
                  color: 'var(--cars-gold)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                }}
              >
                <Icon name={off.iconName} size={24} />
              </div>
              <h4 style={{ margin: '0 0 10px', fontSize: '1rem', fontWeight: 900 }}>{off.title}</h4>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--cars-muted)', lineHeight: 1.6 }}>{off.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
