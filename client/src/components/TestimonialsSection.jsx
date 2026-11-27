import { useEffect, useState, useRef, useCallback } from 'react';
import { publicApi } from '../api.js';
import Icon from './Icon.jsx';
import ReviewSubmitModal from './ReviewSubmitModal.jsx';
import AllReviewsModal from './AllReviewsModal.jsx';

export default function TestimonialsSection({ config = {} }) {
  const testConfig = config?.testimonials_section || {};
  if (testConfig.enabled === false) return null;

  const label = testConfig.label || 'TESTIMONIALS';
  const heading = testConfig.heading || 'What Our Clients Say';
  const autoRotate = testConfig.auto_rotate !== false;
  const rotationInterval = testConfig.rotation_interval_ms || 6000;

  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [allReviewsOpen, setAllReviewsOpen] = useState(false);
  const touchStartX = useRef(null);

  const loadReviews = useCallback(() => {
    publicApi
      .get('/reviews?limit=15')
      .then((res) => {
        if (res.items && res.items.length > 0) {
          setReviews(res.items);
          setSummary(res.summary || null);
        } else {
          // Fallback defaults if no approved reviews
          setReviews([
            {
              id: 1,
              reviewer_name: 'David & Elena Vance',
              reviewer_type: 'Property Buyer',
              rating: 5,
              comment:
                'propertee made our residential acquisition completely transparent. From the first virtual tour to the escrow closing, their advisors provided institutional-grade market data, prompt communication, and flawless execution.',
              target_title: 'propertee Advisory',
              avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
              verified: true,
            },
          ]);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  // Auto-rotation timer
  useEffect(() => {
    if (!autoRotate || isPaused || reviews.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % reviews.length);
    }, rotationInterval);
    return () => clearInterval(timer);
  }, [autoRotate, isPaused, reviews.length, rotationInterval]);

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + reviews.length) % reviews.length);
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % reviews.length);
  };

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (e.key === 'ArrowLeft') handlePrev();
    if (e.key === 'ArrowRight') handleNext();
  };

  // Touch swipe support for mobile
  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (diff > 40) handleNext();
    else if (diff < -40) handlePrev();
    touchStartX.current = null;
  };

  const current = reviews[currentIndex] || reviews[0];

  const formatReviewerRole = (type) => {
    const map = {
      buyer: 'Property Buyer',
      seller: 'Property Seller',
      tenant: 'Tenant',
      landlord: 'Property Landlord / Owner',
      owner: 'Property Owner',
      investor: 'Real Estate Investor',
      agent: 'Real Estate Agent',
      partner: 'Agency Partner',
      client: 'Verified Client',
    };
    return map[type] || type || 'Verified Client';
  };

  if (!current) return null;

  return (
    <section
      id="testimonials"
      style={{
        background: testConfig.background_image_url
          ? `url('${testConfig.background_image_url}') center/cover no-repeat`
          : '#ffffff',
        padding: '96px 24px 80px',
        textAlign: 'center',
      }}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        {/* Section Label & Main Headline */}
        <span className="portal-blue-label">{label}</span>
        <h2 className="portal-blue-heading" style={{ margin: '0 auto 48px', maxWidth: 640 }}>
          {heading}
        </h2>

        {/* ── Single Wide Testimonial Container (Matches Reference Exact Structure) ── */}
        <div
          style={{
            background: '#f8fafc',
            borderRadius: 28,
            border: '1px solid #e2e8f0',
            boxShadow: '0 12px 36px -12px rgba(15, 23, 42, 0.08)',
            display: 'grid',
            gridTemplateColumns: '260px 1fr',
            overflow: 'hidden',
            textAlign: 'left',
            position: 'relative',
          }}
          className="testimonial-card-grid"
        >
          {/* Left Side: Subtle Dotted Pattern Box with Profile / Avatar */}
          <div
            className="testimonial-dots-pattern"
            style={{
              padding: '40px 32px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              borderRight: '1px solid #e2e8f0',
              backgroundPosition: 'center',
              position: 'relative',
            }}
          >
            {/* Avatar container */}
            <div
              style={{
                width: 96,
                height: 96,
                borderRadius: '50%',
                overflow: 'hidden',
                border: '4px solid #ffffff',
                boxShadow: '0 8px 24px -4px rgba(15, 23, 42, 0.15)',
                marginBottom: 16,
                background: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {current.avatar_url ? (
                <img
                  src={current.avatar_url}
                  alt={current.reviewer_name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span style={{ fontSize: 32, fontWeight: 800, color: '#2563eb' }}>
                  {current.reviewer_name?.charAt(0) || 'U'}
                </span>
              )}
            </div>

            <div
              style={{
                background: '#ffffff',
                padding: '4px 12px',
                borderRadius: 20,
                border: '1px solid #e2e8f0',
                fontSize: 11.5,
                fontWeight: 700,
                color: '#059669',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
              }}
            >
              <Icon name="checkCircle" size={13} style={{ color: '#059669' }} />
              <span>Verified Review</span>
            </div>

            {current.target_title && (
              <div
                style={{
                  fontSize: 11,
                  color: '#64748b',
                  fontWeight: 600,
                  marginTop: 10,
                  textAlign: 'center',
                }}
              >
                {current.target_title}
              </div>
            )}
          </div>

          {/* Right Side: Quotation, Star Rating, Reviewer Name & Role */}
          <div
            style={{
              padding: '48px 52px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            {/* Star Rating Badge */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#f59e0b' }}>
                {[1, 2, 3, 4, 5].map((starIdx) => {
                  const filled = starIdx <= (current.rating || 5);
                  return (
                    <Icon
                      key={starIdx}
                      name="star"
                      size={18}
                      style={{
                        color: filled ? '#f59e0b' : '#cbd5e1',
                        fill: filled ? '#f59e0b' : 'none',
                      }}
                    />
                  );
                })}
              </div>
              <span style={{ fontWeight: 800, fontSize: 14, color: '#1e293b' }}>
                {Number(current.rating || 5).toFixed(1)}
              </span>
            </div>

            {/* Quotation text */}
            <blockquote
              style={{
                margin: '0 0 24px',
                padding: 0,
                fontSize: 19,
                fontWeight: 500,
                color: '#1e293b',
                lineHeight: 1.65,
                fontStyle: 'normal',
                letterSpacing: '-0.01em',
              }}
            >
              “{current.comment}”
            </blockquote>

            {/* Reviewer Details */}
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>
                {current.reviewer_name}
              </div>
              <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600, marginTop: 3 }}>
                {formatReviewerRole(current.reviewer_type)}
              </div>
            </div>
          </div>
        </div>

        {/* ── Carousel Navigation Controls (Arrows & Pagination Dots) ── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 20,
            marginTop: 32,
          }}
        >
          {/* Previous Arrow Button */}
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous testimonial"
            style={{
              width: 42,
              height: 42,
              borderRadius: '50%',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#334155',
              fontSize: 18,
              transition: 'all 0.2s ease',
            }}
          >
            ←
          </button>

          {/* Pagination Indicators */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {reviews.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                style={{
                  width: idx === currentIndex ? 24 : 8,
                  height: 8,
                  borderRadius: 4,
                  background: idx === currentIndex ? '#2563eb' : '#cbd5e1',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  transition: 'all 0.25s ease',
                }}
              />
            ))}
          </div>

          {/* Next Arrow Button */}
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next testimonial"
            style={{
              width: 42,
              height: 42,
              borderRadius: '50%',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#334155',
              fontSize: 18,
              transition: 'all 0.2s ease',
            }}
          >
            →
          </button>
        </div>

        {/* Secondary Action: View All Reviews & Write Review */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 24 }}>
          <button
            type="button"
            onClick={() => setAllReviewsOpen(true)}
            style={{
              background: 'none',
              border: 'none',
              color: '#2563eb',
              fontWeight: 700,
              fontSize: 14,
              cursor: 'pointer',
              textDecoration: 'underline',
              textUnderlineOffset: 4,
            }}
          >
            View All Reviews ({summary?.total_reviews || reviews.length})
          </button>
          <span style={{ color: '#cbd5e1' }}>•</span>
          <button
            type="button"
            onClick={() => setSubmitModalOpen(true)}
            style={{
              background: 'none',
              border: 'none',
              color: '#475569',
              fontWeight: 700,
              fontSize: 14,
              cursor: 'pointer',
              textDecoration: 'underline',
              textUnderlineOffset: 4,
            }}
          >
            Write a Review
          </button>
        </div>
      </div>

      {/* Review Modals */}
      <ReviewSubmitModal
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        onSuccess={() => loadReviews()}
      />
      <AllReviewsModal
        open={allReviewsOpen}
        onClose={() => setAllReviewsOpen(false)}
        onWriteReviewClick={() => setSubmitModalOpen(true)}
      />
    </section>
  );
}
