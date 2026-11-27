import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import CarCard from '../../components/cars/CarCard.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { SEO } from '../../components/ui.jsx';

export default function CarsLanding() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState([]);
  const [featuredVehicles, setFeaturedVehicles] = useState([]);
  const [makes, setMakes] = useState([]);
  const [activeBrandTab, setActiveBrandTab] = useState('all');

  // Search filter bar inputs
  const [searchBrand, setSearchBrand] = useState('');
  const [searchType, setSearchType] = useState('');
  const [searchPrice, setSearchPrice] = useState('');

  // FAQ accordion state
  const [openFaq, setOpenFaq] = useState(0);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get('/public/vehicles?limit=12').catch(() => ({ items: [] })),
      api.get('/public/vehicles/makes').catch(() => []),
    ]).then(([vehRes, mks]) => {
      const list = vehRes.items || [];
      setVehicles(list);
      setFeaturedVehicles(list.slice(0, 3));
      setMakes(Array.isArray(mks) ? mks : []);
    }).finally(() => {
      setLoading(false);
    });
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const query = new URLSearchParams();
    if (searchBrand) query.set('make_id', searchBrand);
    if (searchType) query.set('body_type', searchType);
    if (searchPrice) query.set('price_max', searchPrice);
    navigate(`/cars/search?${query.toString()}`);
  };

  const filteredVehicles = activeBrandTab === 'all'
    ? vehicles.slice(0, 6)
    : vehicles.filter((v) => String(v.make_id) === String(activeBrandTab)).slice(0, 6);

  const faqs = [
    {
      q: 'How to reserve a car here?',
      a: 'Select your preferred car, choose your dates or schedule a viewing, and click "Reserve Now". Our concierge will confirm availability and guide you through the process within minutes.'
    },
    {
      q: 'How can i select a car for sale or rent?',
      a: 'Browse our verified inventory by brand, body type, or price range. Every vehicle includes multi-point inspection reports, transparent pricing, and instant financing options.'
    },
    {
      q: 'Do you have VIP airport pickup & test drive?',
      a: 'Yes. We provide scheduled chauffeur services and doorstep test-drive delivery across Addis Ababa for pre-qualified buyers and renters.'
    },
    {
      q: 'What documents are required?',
      a: 'For reservations, a valid government ID or passport and driving license. For purchases, our legal team assists with Libre title book transfer and customs documentation.'
    }
  ];

  return (
    <div className="cars-theme">
      <SEO
        title="Royal Cars | Luxury & Certified Automotive Marketplace"
        description="Discover luxury vehicles for rent and sale in Addis Ababa. Transparent pricing, verified title books, and instant financing."
      />

      <CarsHeader />

      {/* 1. HERO SLIDER SECTION (Matching 1.home1.jpg) */}
      <section
        style={{
          position: 'relative',
          background: 'linear-gradient(rgba(10, 10, 10, 0.72), rgba(15, 15, 15, 0.85)), url("/cars/landing-hero.jpg") center/cover no-repeat',
          minHeight: 520,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          textAlign: 'center',
          padding: '80px 20px 100px',
        }}
      >
        <div style={{ maxWidth: 860, margin: '0 auto' }}>
          <div style={{ fontSize: '0.9rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.2em', color: 'var(--cars-gold)', marginBottom: 12 }}>
            CERTIFIED &amp; VERIFIED VEHICLES
          </div>
          <h1 style={{ fontSize: '3.6rem', fontWeight: 900, letterSpacing: '-0.02em', margin: '0 0 16px', lineHeight: 1.1 }}>
            Volkswagen <span style={{ color: 'var(--cars-gold)' }}>GTR</span>
          </h1>
          <div style={{ display: 'inline-block', background: 'rgba(255, 255, 255, 0.1)', padding: '6px 18px', borderRadius: 20, fontSize: '0.85rem', fontWeight: 700, letterSpacing: '0.08em', marginBottom: 28 }}>
            FOR RENT OR SALE • <span style={{ color: 'var(--cars-gold)' }}>45.00 USD PER DAY / BEST VALUE</span>
          </div>
          <div>
            <Link to="/cars/search" className="cars-btn-gold" style={{ padding: '14px 36px', fontSize: '0.95rem' }}>
              Reserve Now
            </Link>
          </div>
        </div>
      </section>

      {/* 2. FLOATING QUICK SEARCH BAR OVERLAY (carModuleUI) */}
      <div className="royal-search-bar">
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-muted)' }}>
            120+ CARS TYPE & BRANDS
          </span>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '2px 0 0', color: varDark() }}>
            Search Your <span style={{ color: 'var(--cars-gold)' }}>Best Cars.</span>
          </h2>
        </div>

        <form onSubmit={handleSearchSubmit} className="royal-search-grid">
          <div>
            <label className="royal-field-label">Car Brand</label>
            <select
              value={searchBrand}
              onChange={(e) => setSearchBrand(e.target.value)}
              className="royal-select"
            >
              <option value="">Any Brands</option>
              {makes.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="royal-field-label">Car Type</label>
            <select
              value={searchType}
              onChange={(e) => setSearchType(e.target.value)}
              className="royal-select"
            >
              <option value="">Any Type</option>
              <option value="suv">SUV & 4WD</option>
              <option value="sedan">Sedan</option>
              <option value="pickup">Pickup</option>
              <option value="hatchback">Hatchback</option>
              <option value="van">Van & Minivan</option>
              <option value="coupe">Coupe</option>
            </select>
          </div>

          <div>
            <label className="royal-field-label">Car Price</label>
            <select
              value={searchPrice}
              onChange={(e) => setSearchPrice(e.target.value)}
              className="royal-select"
            >
              <option value="">Price Range</option>
              <option value="2000000">Under 2M ETB ($50/day)</option>
              <option value="5000000">Under 5M ETB ($100/day)</option>
              <option value="8000000">Under 8M ETB ($200/day)</option>
              <option value="15000000">Luxury 8M+ ETB</option>
            </select>
          </div>

          <div>
            <button type="submit" className="cars-btn-gold" style={{ height: 44, width: '100%' }}>
              Search Car Now
            </button>
          </div>
        </form>
      </div>

      {/* 3. ROYAL CARS ADVANTAGES (3 Boxes matching carModuleUI) */}
      <section style={{ padding: '40px 20px 70px' }}>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div className="section-subtitle">120+ CARS TYPE & BRANDS</div>
          <h2 className="section-title">
            Royal Cars <span className="highlight">Advantages.</span>
          </h2>
        </div>

        <div className="royal-advantages-grid">
          <div className="royal-advantage-card">
            <div className="royal-adv-icon">
              <Icon name="phone" size={32} />
            </div>
            <h3 className="royal-adv-title">24/7 Customer Online Support</h3>
            <p className="royal-adv-sub">Call us anywhere anytime with full roadside assistance and live support.</p>
          </div>

          <div className="royal-advantage-card active">
            <div className="royal-adv-icon">
              <Icon name="calendar" size={32} />
            </div>
            <h3 className="royal-adv-title">Reservation Anytime You Wants</h3>
            <p className="royal-adv-sub">Instant 24/7 online booking with immediate confirmation and delivery.</p>
          </div>

          <div className="royal-advantage-card">
            <div className="royal-adv-icon">
              <Icon name="map" size={32} />
            </div>
            <h3 className="royal-adv-title">Lots of Picking Locations</h3>
            <p className="royal-adv-sub">250+ pick-up and viewing locations across major hubs and showrooms.</p>
          </div>
        </div>
      </section>

      {/* 4. WHO ROYAL CARS ARE (About Teaser matching 1.home1.jpg) */}
      <section style={{ background: '#ffffff', padding: '80px 20px', borderTop: '1px solid var(--cars-border)', borderBottom: '1px solid var(--cars-border)' }}>
        <div style={{ maxWidth: 1140, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 50, alignItems: 'center' }}>
          <div>
            <img
              src="/cars/about-video-bg.jpg"
              alt="Who Royal Cars Are"
              style={{ width: '100%', borderRadius: 4, objectFit: 'cover', height: 340, boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}
            />
          </div>

          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-muted)', marginBottom: 6 }}>
              KNOW MORE ABOUT US
            </div>
            <h2 style={{ fontSize: '2.2rem', fontWeight: 900, color: 'var(--cars-dark)', margin: '0 0 18px', lineHeight: 1.2 }}>
              Who <span style={{ color: 'var(--cars-gold)' }}>Royal Cars</span> Are.
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--cars-muted)', lineHeight: 1.7, marginBottom: 20 }}>
              We know the difference is in the details and that's why our car rental & sales services in the tourism and business industry stand out for their quality and good taste.
            </p>

            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 24px', display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.85rem', fontWeight: 700, color: 'var(--cars-dark)' }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="check" size={13} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} /> We working since 1980 with 6,000 customers
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="check" size={13} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} /> All brand & type cars in our garage
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="check" size={13} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} /> 1,000+ picking locations around the country
              </li>
            </ul>

            <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
              <Link to="/cars/about" className="cars-btn-gold">
                View All Vehicles
              </Link>
              <div style={{ fontStyle: 'italic', fontWeight: 900, fontSize: '1.2rem', color: 'var(--cars-muted)' }}>
                John M.C
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. MEMBER DISCOUNT BANNER (carModuleUI) */}
      <section style={{ background: '#181818', color: '#ffffff', padding: '36px 20px' }}>
        <div style={{ maxWidth: 1140, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 20 }}>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.15em', color: 'var(--cars-gold)' }}>
              NEW MEMBER DISCOUNT
            </div>
            <h3 style={{ fontSize: '1.6rem', fontWeight: 900, margin: '4px 0 0' }}>
              Reserved Now & Get <span style={{ color: 'var(--cars-gold)' }}>50% Off</span> for Audi & Mercedes Only.
            </h3>
          </div>
          <Link to="/login" className="cars-btn-gold" style={{ padding: '12px 28px' }}>
            Sign Up Now
          </Link>
        </div>
      </section>

      {/* 6. OUR BEST OFFERS (3 Columns matching 1.home1.jpg) */}
      <section style={{ padding: '80px 20px' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div className="section-subtitle">FEATURED CARS</div>
          <h2 className="section-title">
            Our <span className="highlight">Best Offers.</span>
          </h2>
        </div>

        <div style={{ maxWidth: 1140, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
          {featuredVehicles.length > 0 ? (
            featuredVehicles.map((v, i) => (
              <CarCard key={v.id} vehicle={v} featured={i === 1} />
            ))
          ) : (
            // Standalone Fallback matching the design template exactly
            <>
              <CarCard vehicle={{ id: 101, make_name: 'Volk', model_name: 'GTR', price: 4500000, year: 2017, transmission: 'manual', fuel_type: 'petrol', engine_cc: 2300 }} />
              <CarCard vehicle={{ id: 102, make_name: 'Audi', model_name: 'R8', price: 6500000, year: 2021, transmission: 'auto', fuel_type: 'petrol', engine_cc: 5200 }} featured={true} />
              <CarCard vehicle={{ id: 103, make_name: 'Hyundai', model_name: 'ZE', price: 3800000, year: 2020, transmission: 'auto', fuel_type: 'hybrid', engine_cc: 2000 }} />
            </>
          )}
        </div>
      </section>

      {/* 7. TWO PROMOTIONAL BANNERS SIDE-BY-SIDE */}
      <section style={{ maxWidth: 1140, margin: '0 auto 80px', padding: '0 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <div style={{ background: 'linear-gradient(rgba(18, 18, 18, 0.75), rgba(18, 18, 18, 0.90)), url("/cars/black-friday-bg.jpg") center/cover', borderRadius: 4, padding: '40px 30px', color: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--cars-gold)', marginBottom: 8 }}>
            BLACK CARS DISCOUNT 70%
          </span>
          <h3 style={{ fontSize: '1.5rem', fontWeight: 900, margin: '0 0 16px' }}>
            Special Offers for Black Friday.
          </h3>
          <Link to="/cars/search" className="cars-btn-gold" style={{ alignSelf: 'flex-start', padding: '10px 20px' }}>
            Book Now
          </Link>
        </div>

        <div style={{ background: 'linear-gradient(rgba(245, 179, 1, 0.88), rgba(245, 179, 1, 0.94)), url("/cars/insurance-banner-bg.jpg") center/cover', borderRadius: 4, padding: '40px 30px', color: 'var(--cars-dark)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#ffffff', marginBottom: 8 }}>
            SERVICES SPECIAL OFFER
          </span>
          <h3 style={{ fontSize: '1.5rem', fontWeight: 900, margin: '0 0 16px' }}>
            Rent 3 Days &amp; Get Free Insurance.
          </h3>
          <Link to="/cars/services" className="cars-btn-dark" style={{ alignSelf: 'flex-start', padding: '10px 20px' }}>
            Explore Services
          </Link>
        </div>
      </section>

      {/* 8. FIND YOUR BEST VEHICLES (Brand Tabs + 6-Card Grid matching 1.home1.jpg) */}
      <section style={{ background: '#ffffff', padding: '80px 20px', borderTop: '1px solid var(--cars-border)' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div className="section-subtitle">OUR VEHICLES BRANDS & TYPE</div>
          <h2 className="section-title">
            Find Your <span className="highlight">Best Vehicles.</span>
          </h2>
        </div>

        <div style={{ maxWidth: 1140, margin: '0 auto', display: 'grid', gridTemplateColumns: '240px 1fr', gap: 30, alignItems: 'start' }}>
          {/* Vertical Brand Tabs */}
          <div style={{ background: '#faf8f2', border: '1px solid var(--cars-border)', borderRadius: 4, overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => setActiveBrandTab('all')}
              style={{
                width: '100%',
                padding: '14px 20px',
                textAlign: 'left',
                border: 'none',
                background: activeBrandTab === 'all' ? 'var(--cars-gold)' : 'transparent',
                color: activeBrandTab === 'all' ? 'var(--cars-dark)' : 'var(--cars-text)',
                fontWeight: 800,
                fontSize: '0.85rem',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                cursor: 'pointer',
                borderBottom: '1px solid var(--cars-border)',
              }}
            >
              All Manufacturer
            </button>

            {makes.slice(0, 7).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveBrandTab(String(m.id))}
                style={{
                  width: '100%',
                  padding: '14px 20px',
                  textAlign: 'left',
                  border: 'none',
                  background: activeBrandTab === String(m.id) ? 'var(--cars-gold)' : 'transparent',
                  color: activeBrandTab === String(m.id) ? 'var(--cars-dark)' : 'var(--cars-text)',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  cursor: 'pointer',
                  borderBottom: '1px solid var(--cars-border)',
                }}
              >
                {m.name}
              </button>
            ))}
          </div>

          {/* 6-Card Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 20 }}>
            {filteredVehicles.map((v) => (
              <CarCard key={v.id} vehicle={v} />
            ))}
          </div>
        </div>
      </section>

      {/* 9. YELLOW STATS RIBBON (carModuleUI) */}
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

      {/* 10. FREQUENTLY ASK & QUESTIONS (2-Column Accordion matching 1.home1.jpg) */}
      <section style={{ padding: '80px 20px' }}>
        <div style={{ maxWidth: 1140, margin: '0 auto 40px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div className="section-subtitle" style={{ textAlign: 'left' }}>FIND YOUR ANSWER HERE</div>
            <h2 className="section-title" style={{ textAlign: 'left', margin: 0 }}>
              Frequently <span className="highlight">Ask & Questions.</span>
            </h2>
          </div>
          <Link to="/cars/faq" className="cars-btn-gold">
            Make A Questions
          </Link>
        </div>

        <div className="royal-faq-grid">
          {faqs.map((f, i) => (
            <div key={i} className="royal-faq-item">
              <div
                className={`royal-faq-header ${openFaq === i ? 'open' : ''}`}
                onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
              >
                <span>{f.q}</span>
                <div className="royal-faq-icon-box">
                  {openFaq === i ? '−' : '+'}
                </div>
              </div>
              {openFaq === i && (
                <div className="royal-faq-body">
                  {f.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 11. KEEP IN TOUCH BANNER */}
      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}

function varDark() {
  return '#181818';
}
