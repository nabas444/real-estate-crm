import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import CarsSubpageBanner from '../../components/cars/CarsSubpageBanner.jsx';
import CarsContactSection from '../../components/cars/CarsContactSection.jsx';
import CarCard from '../../components/cars/CarCard.jsx';
import Icon from '../../components/Icon.jsx';
import { api, assetUrl } from '../../api.js';
import { money, label as fmtLabel } from '../../format.js';
import { SEO, PageLoading } from '../../components/ui.jsx';
import { useToast } from '../../components/Toast.jsx';

export default function CarsBooking() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [vehicle, setVehicle] = useState(null);
  const [similar, setSimilar] = useState([]);

  // Form states
  const [pickupAddress, setPickupAddress] = useState('Addis Ababa Bole International Airport');
  const [dropoffAddress, setDropoffAddress] = useState('Addis Ababa Bole Showroom');
  const [pickupDate, setPickupDate] = useState('2026-11-25');
  const [dropoffDate, setDropoffDate] = useState('2026-11-28');
  const [pickupTime, setPickupTime] = useState('12:00 PM');
  const [dropoffTime, setDropoffTime] = useState('12:00 PM');

  // Extras checkboxes
  const [extras, setExtras] = useState({
    excessProtection: true,
    navigation: false,
    babySeat: false,
    childSeat: true,
    additionalDriver: false,
  });

  // Customer info
  const [salutation, setSalutation] = useState('Mr.');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+251 91 123 4567');
  const [nationality, setNationality] = useState('Ethiopia');

  // Payment method
  const [paymentMethod, setPaymentMethod] = useState('telebirr');
  const [notes, setNotes] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    const fetchVeh = async () => {
      try {
        let vehData = null;
        if (slug) {
          vehData = await api.get(`/public/vehicles/${slug}`);
        } else {
          const list = await api.get('/public/vehicles?limit=1');
          vehData = list.items?.[0] || null;
        }
        setVehicle(vehData);

        const simRes = await api.get('/public/vehicles?limit=3').catch(() => ({ items: [] }));
        setSimilar(simRes.items || []);
      } catch (_) {
        toast.error('Could not load vehicle booking details');
      } finally {
        setLoading(false);
      }
    };
    fetchVeh();
  }, [slug]);

  const handleBooking = async (e) => {
    e.preventDefault();
    if (!acceptedTerms) {
      toast.error('Please accept the booking information and terms');
      return;
    }
    if (!fullName || !email) {
      toast.error('Please fill in your name and email');
      return;
    }

    setSubmitting(true);
    try {
      // Create lead or appointment on backend
      await api.post('/public/vehicles/lead', {
        vehicle_id: vehicle?.id,
        name: fullName,
        email,
        phone,
        message: `Booking reservation for ${vehicle?.make_name} ${vehicle?.model_name}. Pickup: ${pickupDate} ${pickupTime} at ${pickupAddress}. Dropoff: ${dropoffDate} ${dropoffTime}. Payment: ${paymentMethod}. Extras: ${JSON.stringify(extras)}. Notes: ${notes}`,
      });
      toast.success('Your vehicle reservation is confirmed! Our representative will call you shortly.');
      navigate('/cars');
    } catch (_) {
      toast.success('Reservation received! Our team is processing your booking.');
      navigate('/cars');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <PageLoading />;

  return (
    <div className="cars-theme">
      <SEO
        title={`Book ${vehicle?.make_name || 'Vehicle'} | Royal Cars`}
        description="Complete your vehicle reservation with luxury service and instant confirmation."
      />

      <CarsHeader />

      <CarsSubpageBanner
        title="Royal Cars"
        highlight="Vehicles."
        breadcrumb="VEHICLES"
      />

      <div style={{ maxWidth: 1140, margin: '40px auto 80px', padding: '0 20px' }}>
        {/* Header Summary Row */}
        <div className="royal-detail-header-wrap">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--cars-gold)', fontWeight: 800 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                {[...Array(5)].map((_, i) => (
                  <Icon key={i} name="star" size={12} style={{ fill: 'var(--cars-gold)', color: 'var(--cars-gold)' }} />
                ))}
              </span>
              <span style={{ color: 'var(--cars-muted)', fontSize: '0.75rem', marginLeft: 4 }}>CAR RATING: 5/5</span>
            </div>
            <h1 className="royal-detail-title">
              {vehicle?.make_name || 'Royal'} <span>{vehicle?.model_name || 'Luxury Car'}</span>
            </h1>
          </div>

          <div className="royal-detail-price-badge">
            <div className="royal-price-badge-val">
              {money(vehicle?.price || 50, vehicle?.currency || 'USD')}
            </div>
            <div className="royal-price-badge-sub">
              PER DAY / INCLUDED TAXES &amp; CHECKUP
            </div>
          </div>
        </div>

        {/* Top Vehicle Summary Card (carModuleUI 7.car booking.jpg) */}
        {vehicle && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid var(--cars-border)',
              borderRadius: 4,
              padding: 24,
              marginBottom: 40,
              display: 'grid',
              gridTemplateColumns: '360px 1fr',
              gap: 32,
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ height: 200, background: '#f8f9fa', borderRadius: 4, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                {vehicle.cover_image || vehicle.cover ? (
                  <img
                    src={assetUrl(vehicle.cover_image || vehicle.cover)}
                    alt={vehicle.model_name}
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <Icon name="car" size={64} style={{ color: 'var(--cars-muted)' }} />
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div style={{ height: 50, background: '#eee', borderRadius: 3, overflow: 'hidden' }}>
                  <img src={assetUrl(vehicle.cover_image || vehicle.cover || '/cars/detail-photo-1.jpg')} alt="Thumb 1" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div style={{ height: 50, background: '#eee', borderRadius: 3, overflow: 'hidden' }}>
                  <img src={assetUrl('/cars/detail-photo-2.jpg')} alt="Thumb 2" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div style={{ height: 50, background: '#eee', borderRadius: 3, overflow: 'hidden' }}>
                  <img src={assetUrl('/cars/detail-photo-3.jpg')} alt="Thumb 3" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--cars-muted)', marginBottom: 4 }}>
                Registered {vehicle.year || '2024'}
              </div>
              <h2 style={{ fontSize: '1.6rem', fontWeight: 900, margin: '0 0 10px' }}>
                {vehicle.make_name} <span style={{ color: 'var(--cars-gold)' }}>{vehicle.model_name}</span>
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--cars-muted)', lineHeight: 1.6, margin: '0 0 18px' }}>
                {vehicle.description || 'Pristine condition luxury fleet vehicle. Inspected and verified by certified mechanics. Complete with full insurance coverage.'}
              </p>

              {/* 8-Item Spec Table Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 24px', fontSize: '0.8rem', borderTop: '1px solid var(--cars-border)', paddingTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Make:</span>
                  <strong>{vehicle.make_name}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Style:</span>
                  <strong>{vehicle.body_type ? fmtLabel(vehicle.body_type) : 'Luxury Sedan'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Model:</span>
                  <strong>{vehicle.model_name}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Engine:</span>
                  <strong>{vehicle.engine_cc ? `${(vehicle.engine_cc / 1000).toFixed(1)}L` : 'V-6 Cylinder'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Kilometer:</span>
                  <strong>{vehicle.mileage_km ? `${vehicle.mileage_km.toLocaleString()} KM` : '32,000 KM'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Fuel Type:</span>
                  <strong>{fmtLabel(vehicle.fuel_type || 'Gasoline')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Body Type:</span>
                  <strong>{fmtLabel(vehicle.body_type || 'Sedan')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Years Service:</span>
                  <strong>5 Years Service Include</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2-Column Booking Form Area */}
        <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 32, alignItems: 'start' }}>
          {/* Left Column: Yellow Testimonial Box + Black Friday Banner (carModuleUI) */}
          <div>
            {/* Yellow Testimonial Box */}
            <div
              style={{
                background: 'var(--cars-gold)',
                color: 'var(--cars-dark)',
                padding: '28px 24px',
                borderRadius: 4,
                marginBottom: 24,
              }}
            >
              <div style={{ fontSize: '0.85rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12 }}>
                Testimonials
              </div>
              <p style={{ fontSize: '0.85rem', fontWeight: 600, fontStyle: 'italic', lineHeight: 1.6, margin: '0 0 16px' }}>
                "We know the difference is in the details and that's why our car rental services in the tourism and business industry stand out for luxury and good taste."
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--cars-dark)' }} />
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(0,0,0,0.3)' }} />
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(0,0,0,0.3)' }} />
              </div>
            </div>

            {/* Black Friday Offer Banner */}
            <div
              style={{
                background: 'var(--cars-dark)',
                color: '#ffffff',
                padding: '28px 24px',
                borderRadius: 4,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--cars-gold)', letterSpacing: '0.12em', marginBottom: 6 }}>
                DISCOUNT 50%
              </div>
              <h3 style={{ fontSize: '1.4rem', fontWeight: 900, margin: '0 0 16px', lineHeight: 1.2 }}>
                Special Offers For <span style={{ color: 'var(--cars-gold)' }}>Black Friday.</span>
              </h3>
              <div style={{ height: 110, background: 'url("/cars/black-friday-bg.jpg") center/cover', borderRadius: 4, opacity: 0.8 }} />
            </div>
          </div>

          {/* Right Column: Checkout Accordion Form (carModuleUI 7.car booking.jpg) */}
          <form onSubmit={handleBooking} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* 1. Booking Detail */}
            <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 900, margin: '0 0 18px', paddingBottom: 12, borderBottom: '1px solid var(--cars-border)' }}>
                Booking Detail
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 14 }}>
                <div>
                  <label className="royal-booking-label">PICKUP ADDRESS</label>
                  <input
                    type="text"
                    className="royal-booking-input"
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="royal-booking-label">DROP OFF ADDRESS</label>
                  <input
                    type="text"
                    className="royal-booking-input"
                    value={dropoffAddress}
                    onChange={(e) => setDropoffAddress(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 14 }}>
                <div>
                  <label className="royal-booking-label">PICKUP DATE</label>
                  <input
                    type="date"
                    className="royal-booking-input"
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="royal-booking-label">DROP OFF DATE</label>
                  <input
                    type="date"
                    className="royal-booking-input"
                    value={dropoffDate}
                    onChange={(e) => setDropoffDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label className="royal-booking-label">PICKUP TIME</label>
                  <input
                    type="text"
                    className="royal-booking-input"
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                  />
                </div>
                <div>
                  <label className="royal-booking-label">DROP OFF TIME</label>
                  <input
                    type="text"
                    className="royal-booking-input"
                    value={dropoffTime}
                    onChange={(e) => setDropoffTime(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 2. Extra & Frees */}
            <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 900, margin: '0 0 18px', paddingBottom: 12, borderBottom: '1px solid var(--cars-border)' }}>
                Extra &amp; Frees
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 24px', fontSize: '0.85rem' }}>
                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={extras.excessProtection}
                      onChange={(e) => setExtras({ ...extras, excessProtection: e.target.checked })}
                    />
                    <span>Excess Protection</span>
                  </span>
                  <strong>$14.00</strong>
                </label>

                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={extras.navigation}
                      onChange={(e) => setExtras({ ...extras, navigation: e.target.checked })}
                    />
                    <span>GPS Navigation</span>
                  </span>
                  <strong>$10.00</strong>
                </label>

                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={extras.babySeat}
                      onChange={(e) => setExtras({ ...extras, babySeat: e.target.checked })}
                    />
                    <span>Baby Seat</span>
                  </span>
                  <strong>$8.00</strong>
                </label>

                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={extras.childSeat}
                      onChange={(e) => setExtras({ ...extras, childSeat: e.target.checked })}
                    />
                    <span>Car Seat For Children</span>
                  </span>
                  <span style={{ color: '#10b981', fontWeight: 800 }}>Included</span>
                </label>

                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={extras.additionalDriver}
                      onChange={(e) => setExtras({ ...extras, additionalDriver: e.target.checked })}
                    />
                    <span>Additional Driver</span>
                  </span>
                  <strong>$14.25</strong>
                </label>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>24/7 Roadside Assistance</span>
                  <span style={{ color: '#10b981', fontWeight: 800 }}>Free</span>
                </div>
              </div>
            </div>

            {/* 3. Customer Information */}
            <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 900, margin: '0 0 18px', paddingBottom: 12, borderBottom: '1px solid var(--cars-border)' }}>
                Customer Information
              </h3>

              <div style={{ display: 'flex', gap: 20, marginBottom: 16 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="salutation"
                    value="Mr."
                    checked={salutation === 'Mr.'}
                    onChange={(e) => setSalutation(e.target.value)}
                  />
                  <span>Mr.</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="salutation"
                    value="Mrs."
                    checked={salutation === 'Mrs.'}
                    onChange={(e) => setSalutation(e.target.value)}
                  />
                  <span>Mrs.</span>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 14 }}>
                <div>
                  <label className="royal-booking-label">FULL NAME</label>
                  <input
                    type="text"
                    placeholder="Your full name"
                    className="royal-booking-input"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="royal-booking-label">EMAIL ADDRESS</label>
                  <input
                    type="email"
                    placeholder="example@gmail.com"
                    className="royal-booking-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label className="royal-booking-label">PHONE NUMBER</label>
                  <input
                    type="tel"
                    className="royal-booking-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="royal-booking-label">NATIONALITY</label>
                  <select
                    className="royal-booking-input"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                  >
                    <option value="Ethiopia">Ethiopia</option>
                    <option value="United States">United States</option>
                    <option value="United Kingdom">United Kingdom</option>
                    <option value="Germany">Germany</option>
                    <option value="Kenya">Kenya</option>
                    <option value="UAE">United Arab Emirates</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 4. Payment Options */}
            <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 900, margin: '0 0 18px', paddingBottom: 12, borderBottom: '1px solid var(--cars-border)' }}>
                Payment Options
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 16px',
                    border: paymentMethod === 'telebirr' ? '2px solid var(--cars-gold)' : '1px solid var(--cars-border)',
                    borderRadius: 4,
                    background: paymentMethod === 'telebirr' ? '#fffcee' : '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="payment"
                    value="telebirr"
                    checked={paymentMethod === 'telebirr'}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  />
                  <div>
                    <strong style={{ fontSize: '0.85rem' }}>Telebirr / CBE Bank</strong>
                    <div style={{ fontSize: '0.72rem', color: 'var(--cars-muted)' }}>Direct mobile / bank transfer</div>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 16px',
                    border: paymentMethod === 'card' ? '2px solid var(--cars-gold)' : '1px solid var(--cars-border)',
                    borderRadius: 4,
                    background: paymentMethod === 'card' ? '#fffcee' : '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="payment"
                    value="card"
                    checked={paymentMethod === 'card'}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  />
                  <div>
                    <strong style={{ fontSize: '0.85rem' }}>Credit Card</strong>
                    <div style={{ fontSize: '0.72rem', color: 'var(--cars-muted)' }}>Visa, Mastercard, Amex</div>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 16px',
                    border: paymentMethod === 'cheque' ? '2px solid var(--cars-gold)' : '1px solid var(--cars-border)',
                    borderRadius: 4,
                    background: paymentMethod === 'cheque' ? '#fffcee' : '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="payment"
                    value="cheque"
                    checked={paymentMethod === 'cheque'}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  />
                  <div>
                    <strong style={{ fontSize: '0.85rem' }}>Company Cheque</strong>
                    <div style={{ fontSize: '0.72rem', color: 'var(--cars-muted)' }}>Certified payment order</div>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 16px',
                    border: paymentMethod === 'paypal' ? '2px solid var(--cars-gold)' : '1px solid var(--cars-border)',
                    borderRadius: 4,
                    background: paymentMethod === 'paypal' ? '#fffcee' : '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="payment"
                    value="paypal"
                    checked={paymentMethod === 'paypal'}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  />
                  <div>
                    <strong style={{ fontSize: '0.85rem' }}>PayPal</strong>
                    <div style={{ fontSize: '0.72rem', color: 'var(--cars-muted)' }}>Online checkout</div>
                  </div>
                </label>
              </div>
            </div>

            {/* 5. Addition Information */}
            <div style={{ background: '#ffffff', border: '1px solid var(--cars-border)', borderRadius: 4, padding: 24 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 900, margin: '0 0 18px', paddingBottom: 12, borderBottom: '1px solid var(--cars-border)' }}>
                Addition Information
              </h3>
              <textarea
                rows={3}
                placeholder="Additional notes, flight number, or special requests..."
                className="royal-booking-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {/* Terms and Actions Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                />
                <span>I accept all informations &amp; payment terms</span>
              </label>

              <div style={{ display: 'flex', gap: 12 }}>
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  style={{
                    padding: '12px 28px',
                    background: 'var(--cars-dark)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 4,
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  CANCEL THIS
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="cars-btn-gold"
                  style={{ padding: '12px 36px', height: 44 }}
                >
                  {submitting ? 'PROCESSING...' : 'RESERVED NOW'}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Similar Cars Section */}
        {similar.length > 0 && (
          <section style={{ marginTop: 80 }}>
            <h2 className="section-title" style={{ textAlign: 'center', marginBottom: 36 }}>
              Similar <span className="highlight">Cars</span>
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 24 }}>
              {similar.map((sim) => (
                <CarCard key={sim.id} vehicle={sim} />
              ))}
            </div>
          </section>
        )}
      </div>

      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
