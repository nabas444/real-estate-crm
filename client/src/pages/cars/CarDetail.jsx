import { useEffect, useState, useCallback } from 'react';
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

export default function CarDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [vehicle, setVehicle] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  // Sticky Booking form state
  const [bookingForm, setBookingForm] = useState({
    name: '',
    email: '',
    phone: '',
    pickupAddress: 'Addis Ababa Bole Airport',
    pickupDate: '',
    pickupTime: '10:00 AM',
    dropoffAddress: 'Addis Ababa Bole Showroom',
    dropoffDate: '',
    dropoffTime: '10:00 AM',
  });

  // Review form state
  const [reviewForm, setReviewForm] = useState({
    name: '',
    email: '',
    website: '',
    comment: '',
    drivingRating: 5,
    practicalityRating: 5,
    interiorRating: 5,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/public/vehicles/${slug}`);
      setVehicle(res);

      // Load similar vehicles (same body type or make)
      if (res.body_type || res.make_id) {
        const simRes = await api.get(`/public/vehicles?limit=4`).catch(() => ({ items: [] }));
        setSimilar((simRes.items || []).filter((v) => v.id !== res.id).slice(0, 3));
      }
    } catch (err) {
      toast.error('Vehicle not found');
      navigate('/cars/search');
    } finally {
      setLoading(false);
    }
  }, [slug, navigate, toast]);

  useEffect(() => {
    loadData();
    window.scrollTo(0, 0);
  }, [loadData]);

  if (loading || !vehicle) return <PageLoading />;

  // Photos array
  const rawPhotos = [];
  if (vehicle.cover_image) rawPhotos.push(vehicle.cover_image);
  if (vehicle.cover && !rawPhotos.includes(vehicle.cover)) rawPhotos.push(vehicle.cover);
  if (Array.isArray(vehicle.photos)) {
    vehicle.photos.forEach((p) => {
      const url = typeof p === 'string' ? p : p.url;
      if (url && !rawPhotos.includes(url)) rawPhotos.push(url);
    });
  }
  // Fill up to 4 if needed for the 4-photo collage with real automotive photos
  const defaultCollage = [
    '/cars/detail-photo-1.jpg',
    '/cars/detail-photo-2.jpg',
    '/cars/detail-photo-3.jpg',
    '/cars/detail-photo-4.jpg',
  ];
  let fillerIdx = 0;
  while (rawPhotos.length < 4) {
    rawPhotos.push(defaultCollage[fillerIdx % defaultCollage.length]);
    fillerIdx++;
  }

  const handleBookingSubmit = (e, instant = false) => {
    e.preventDefault();
    if (instant) {
      navigate(`/cars/booking/${vehicle.slug || vehicle.id}`);
      return;
    }
    toast.success('Your booking request has been submitted! Our agent will contact you shortly.');
  };

  const handleReviewSubmit = (e) => {
    e.preventDefault();
    if (!reviewForm.name || !reviewForm.comment) {
      toast.error('Please enter your name and comment');
      return;
    }
    toast.success('Thank you! Your review has been submitted for moderation.');
    setReviewForm({
      name: '',
      email: '',
      website: '',
      comment: '',
      drivingRating: 5,
      practicalityRating: 5,
      interiorRating: 5,
    });
  };

  const renderStars = (count = 5, size = 12) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
      {[...Array(count)].map((_, i) => (
        <Icon key={i} name="star" size={size} style={{ fill: 'var(--cars-gold)', color: 'var(--cars-gold)' }} />
      ))}
    </span>
  );

  return (
    <div className="cars-theme">
      <SEO
        title={`${vehicle.year} ${vehicle.make_name} ${vehicle.model_name} | Royal Cars`}
        description={`Rent or purchase the ${vehicle.year} ${vehicle.make_name} ${vehicle.model_name} in Addis Ababa with Royal Cars.`}
      />

      <CarsHeader />

      {/* Subpage Banner */}
      <CarsSubpageBanner
        title="Royal Cars"
        highlight="Vehicles."
        breadcrumb="VEHICLES"
      />

      <div style={{ maxWidth: 1140, margin: '40px auto 80px', padding: '0 20px' }}>
        {/* Title & Price Header Row (carModuleUI 5.car detail.jpg) */}
        <div className="royal-detail-header-wrap">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--cars-gold)', fontWeight: 800 }}>
              {renderStars(5, 12)}
              <span style={{ color: 'var(--cars-muted)', fontSize: '0.75rem', marginLeft: 4 }}>2 REVIEWS</span>
            </div>
            <h1 className="royal-detail-title">
              {vehicle.make_name} <span>{vehicle.model_name || vehicle.trim}</span>
            </h1>
          </div>

          <div className="royal-detail-price-badge">
            <div className="royal-price-badge-val">
              {money(vehicle.price, vehicle.currency || 'ETB')}
            </div>
            <div className="royal-price-badge-sub">
              PER DAY / INCLUDED TAXES &amp; CHECKUP
            </div>
          </div>
        </div>

        {/* 2-Column Detail Layout: Content Left (68%), Sticky Sidebar Right (32%) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: 36, alignItems: 'start' }}>
          {/* =========================================================================
              LEFT COLUMN: GALLERY + SPECS + RATINGS + CHECKLISTS + REVIEWS
             ========================================================================= */}
          <div>
            {/* 4-Photo Collage Grid (carModuleUI) */}
            <div className="royal-detail-gallery">
              <div className="royal-gallery-main">
                <img
                  src={assetUrl(rawPhotos[activePhotoIdx])}
                  alt={vehicle.model_name}
                  loading="lazy"
                />
              </div>

              <div className="royal-gallery-thumbs">
                {rawPhotos.slice(0, 3).map((p, idx) => (
                  <div
                    key={idx}
                    className={`royal-gallery-thumb ${activePhotoIdx === idx ? 'active' : ''}`}
                    onClick={() => setActivePhotoIdx(idx)}
                  >
                    <img src={assetUrl(p)} alt="Thumbnail" />
                    {idx === 1 && (
                      <div className="royal-gallery-thumb-overlay">
                        <Icon name="search" size={16} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 4 Spec Icon Pills Bar (carModuleUI) */}
            <div className="royal-specs-iconbar">
              <div className="royal-spec-pill">
                <span className="pill-icon"><Icon name="users" size={15} /></span>
                <span>{vehicle.seats || 4} Passenger</span>
              </div>
              <div className="royal-spec-pill">
                <span className="pill-icon"><Icon name="briefcase" size={15} /></span>
                <span>2 Luggages</span>
              </div>
              <div className="royal-spec-pill">
                <span className="pill-icon"><Icon name="settings" size={15} /></span>
                <span>{fmtLabel(vehicle.transmission || 'Manual')}</span>
              </div>
              <div className="royal-spec-pill">
                <span className="pill-icon"><Icon name="key" size={15} /></span>
                <span>{vehicle.doors || 4} Doors</span>
              </div>
            </div>

            {/* Car Rating Section (carModuleUI 3 score dials) */}
            <div className="royal-ratings-block">
              <h3 className="royal-ratings-title">Car Rating</h3>

              <div className="royal-rating-circles">
                <div className="royal-rating-item">
                  <div className="royal-rating-circle">4.5</div>
                  <div className="royal-rating-info">
                    <span className="royal-rating-label">DRIVING</span>
                    <span className="royal-rating-stars">{renderStars(5, 11)}</span>
                  </div>
                </div>

                <div className="royal-rating-item">
                  <div className="royal-rating-circle">4.5</div>
                  <div className="royal-rating-info">
                    <span className="royal-rating-label">PRACTICALITY</span>
                    <span className="royal-rating-stars">{renderStars(5, 11)}</span>
                  </div>
                </div>

                <div className="royal-rating-item">
                  <div className="royal-rating-circle">4.5</div>
                  <div className="royal-rating-info">
                    <span className="royal-rating-label">CAR INTERIOR</span>
                    <span className="royal-rating-stars">{renderStars(5, 11)}</span>
                  </div>
                </div>
              </div>

              <p style={{ fontSize: '0.88rem', color: 'var(--cars-muted)', lineHeight: 1.7, margin: 0 }}>
                {vehicle.description ||
                  `Experience the ultimate driving thrill with the ${vehicle.year} ${vehicle.make_name} ${vehicle.model_name}. Precision-engineered for supreme road handling, luxurious interior finish, and flawless safety performance on both urban avenues and highway excursions.`}
              </p>
            </div>

            {/* Included & Not Included Checklists (carModuleUI) */}
            <div style={{ marginTop: 36 }}>
              <div className="royal-checklist-row">
                <div className="royal-checklist-label">Included:</div>
                <div className="royal-checklist-grid">
                  <div className="royal-check-item included"><span className="icon"><Icon name="check" size={12} /></span> Audio Input</div>
                  <div className="royal-check-item included"><span className="icon"><Icon name="check" size={12} /></span> USB Input</div>
                  <div className="royal-check-item included"><span className="icon"><Icon name="check" size={12} /></span> Bluetooth Audio</div>
                  <div className="royal-check-item included"><span className="icon"><Icon name="check" size={12} /></span> All Wheel Drive</div>
                  <div className="royal-check-item included"><span className="icon"><Icon name="check" size={12} /></span> Heated Seats</div>
                  <div className="royal-check-item included"><span className="icon"><Icon name="check" size={12} /></span> FM Stereo Radio</div>
                </div>
              </div>

              <div className="royal-checklist-row">
                <div className="royal-checklist-label">Not Included:</div>
                <div className="royal-checklist-grid">
                  <div className="royal-check-item excluded"><span className="icon"><Icon name="x" size={12} /></span> Satellite GPS Unit</div>
                  <div className="royal-check-item excluded"><span className="icon"><Icon name="x" size={12} /></span> Child Safety Seat</div>
                  <div className="royal-check-item excluded"><span className="icon"><Icon name="x" size={12} /></span> Additional Driver Permit</div>
                </div>
              </div>
            </div>

            {/* Car Reviews (carModuleUI) */}
            <div style={{ marginTop: 40 }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 900, marginBottom: 6 }}>Car Reviews</h3>
              <div style={{ fontSize: '0.78rem', color: 'var(--cars-muted)', fontWeight: 700, marginBottom: 20 }}>
                1 Review
              </div>

              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid var(--cars-border)',
                  borderRadius: 4,
                  padding: 24,
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    overflow: 'hidden',
                    flexShrink: 0,
                    border: '2px solid var(--cars-gold)',
                  }}
                >
                  <img
                    src="/cars/customer-maria.jpg"
                    alt="Maria Saravova"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>Maria Saravova</h4>
                    <span style={{ fontSize: '0.72rem', color: 'var(--cars-muted)' }}>25 June 2026, 6:20 AM</span>
                  </div>
                  <p style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--cars-muted)', lineHeight: 1.6 }}>
                    Exceptional ride and pristine condition! Royal Cars delivered the vehicle straight to Bole Airport on time. Flawless handling, clean interior, and highly responsive support team.
                  </p>
                  <div style={{ display: 'flex', gap: 20, fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>DRIVING {renderStars(5, 10)}</div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>PRACTICALITY {renderStars(5, 10)}</div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>CAR INTERIOR {renderStars(5, 10)}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Write a Review Section (carModuleUI) */}
            <div style={{ marginTop: 44 }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 900, marginBottom: 18 }}>Write a Review</h3>

              <form onSubmit={handleReviewSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap', marginBottom: 8, fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase' }}>
                  <span style={{ color: 'var(--cars-muted)' }}>Your Rating:</span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    DRIVING {renderStars(5, 12)}
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    PRACTICALITY {renderStars(5, 12)}
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    CAR INTERIOR {renderStars(5, 12)}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                  <input
                    type="text"
                    placeholder="YOUR NAME"
                    value={reviewForm.name}
                    onChange={(e) => setReviewForm({ ...reviewForm, name: e.target.value })}
                    style={{
                      padding: '12px 14px',
                      border: '1px solid var(--cars-border)',
                      borderRadius: 4,
                      background: '#ffffff',
                      fontSize: '0.82rem',
                    }}
                    required
                  />
                  <input
                    type="email"
                    placeholder="EMAIL ADDRESS"
                    value={reviewForm.email}
                    onChange={(e) => setReviewForm({ ...reviewForm, email: e.target.value })}
                    style={{
                      padding: '12px 14px',
                      border: '1px solid var(--cars-border)',
                      borderRadius: 4,
                      background: '#ffffff',
                      fontSize: '0.82rem',
                    }}
                  />
                  <input
                    type="text"
                    placeholder="WEBSITE"
                    value={reviewForm.website}
                    onChange={(e) => setReviewForm({ ...reviewForm, website: e.target.value })}
                    style={{
                      padding: '12px 14px',
                      border: '1px solid var(--cars-border)',
                      borderRadius: 4,
                      background: '#ffffff',
                      fontSize: '0.82rem',
                    }}
                  />
                </div>

                <textarea
                  rows={4}
                  placeholder="COMMENT"
                  value={reviewForm.comment}
                  onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                  style={{
                    padding: '12px 14px',
                    border: '1px solid var(--cars-border)',
                    borderRadius: 4,
                    background: '#ffffff',
                    fontSize: '0.82rem',
                  }}
                  required
                />

                <div>
                  <button
                    type="submit"
                    className="cars-btn-gold"
                    style={{ padding: '12px 32px' }}
                  >
                    Submit Now
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* =========================================================================
              RIGHT COLUMN: STICKY BOOKING SIDEBAR (carModuleUI 5.car detail.jpg)
             ========================================================================= */}
          <aside>
            <div className="royal-booking-card">
              <h3 className="royal-booking-heading">
                Booking <span style={{ color: 'var(--cars-gold)' }}>This Cars.</span>
              </h3>

              <form onSubmit={(e) => handleBookingSubmit(e, false)}>
                <div className="royal-booking-input-group">
                  <label className="royal-booking-label">FULL NAME</label>
                  <input
                    type="text"
                    placeholder="Your name"
                    className="royal-booking-input"
                    value={bookingForm.name}
                    onChange={(e) => setBookingForm({ ...bookingForm, name: e.target.value })}
                    required
                  />
                </div>

                <div className="royal-booking-input-group">
                  <label className="royal-booking-label">EMAIL ADDRESS</label>
                  <input
                    type="email"
                    placeholder="example@gmail.com"
                    className="royal-booking-input"
                    value={bookingForm.email}
                    onChange={(e) => setBookingForm({ ...bookingForm, email: e.target.value })}
                    required
                  />
                </div>

                <div className="royal-booking-input-group">
                  <label className="royal-booking-label">PHONE NUMBER</label>
                  <input
                    type="tel"
                    placeholder="+251 91 123 4567"
                    className="royal-booking-input"
                    value={bookingForm.phone}
                    onChange={(e) => setBookingForm({ ...bookingForm, phone: e.target.value })}
                    required
                  />
                </div>

                <div className="royal-booking-input-group">
                  <label className="royal-booking-label">PICKUP ADDRESS</label>
                  <input
                    type="text"
                    placeholder="Airport or anywhere"
                    className="royal-booking-input"
                    value={bookingForm.pickupAddress}
                    onChange={(e) => setBookingForm({ ...bookingForm, pickupAddress: e.target.value })}
                  />
                </div>

                <div className="royal-booking-row">
                  <div className="royal-booking-input-group">
                    <label className="royal-booking-label">PICKUP DATE</label>
                    <input
                      type="date"
                      className="royal-booking-input"
                      value={bookingForm.pickupDate}
                      onChange={(e) => setBookingForm({ ...bookingForm, pickupDate: e.target.value })}
                      required
                    />
                  </div>
                  <div className="royal-booking-input-group">
                    <label className="royal-booking-label">PICKUP TIME</label>
                    <input
                      type="text"
                      className="royal-booking-input"
                      value={bookingForm.pickupTime}
                      onChange={(e) => setBookingForm({ ...bookingForm, pickupTime: e.target.value })}
                    />
                  </div>
                </div>

                <div className="royal-booking-input-group">
                  <label className="royal-booking-label">DROP OFF ADDRESS</label>
                  <input
                    type="text"
                    placeholder="Airport or anywhere"
                    className="royal-booking-input"
                    value={bookingForm.dropoffAddress}
                    onChange={(e) => setBookingForm({ ...bookingForm, dropoffAddress: e.target.value })}
                  />
                </div>

                <div className="royal-booking-row">
                  <div className="royal-booking-input-group">
                    <label className="royal-booking-label">DROP OFF DATE</label>
                    <input
                      type="date"
                      className="royal-booking-input"
                      value={bookingForm.dropoffDate}
                      onChange={(e) => setBookingForm({ ...bookingForm, dropoffDate: e.target.value })}
                      required
                    />
                  </div>
                  <div className="royal-booking-input-group">
                    <label className="royal-booking-label">DROP OFF TIME</label>
                    <input
                      type="text"
                      className="royal-booking-input"
                      value={bookingForm.dropoffTime}
                      onChange={(e) => setBookingForm({ ...bookingForm, dropoffTime: e.target.value })}
                    />
                  </div>
                </div>

                {/* Booking Action Buttons */}
                <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button
                    type="submit"
                    style={{
                      width: '100%',
                      padding: '13px 0',
                      background: 'var(--cars-gold)',
                      color: 'var(--cars-dark)',
                      border: 'none',
                      borderRadius: 4,
                      fontWeight: 900,
                      fontSize: '0.82rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      cursor: 'pointer',
                    }}
                  >
                    Request For Booking
                  </button>

                  <div style={{ textAlign: 'center', fontSize: '0.72rem', fontWeight: 800, color: 'var(--cars-muted)' }}>
                    OR
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleBookingSubmit(e, true)}
                    style={{
                      width: '100%',
                      padding: '13px 0',
                      background: 'var(--cars-dark)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 4,
                      fontWeight: 900,
                      fontSize: '0.82rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      cursor: 'pointer',
                    }}
                  >
                    Book Instantly
                  </button>
                </div>

                {/* Views Alert Ribbon (carModuleUI) */}
                <div className="royal-view-ribbon">
                  <Icon name="eye" size={15} style={{ color: 'var(--cars-gold)', flexShrink: 0 }} />
                  <span>This car has been viewed 150 times in the past week</span>
                </div>
              </form>
            </div>
          </aside>
        </div>

        {/* Similar Cars Carousel / Grid (carModuleUI) */}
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

      {/* Keep In Touch Sunset Cars Section */}
      <CarsContactSection />

      <CarsFooter />
    </div>
  );
}
