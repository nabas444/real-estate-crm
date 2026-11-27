import { useState } from 'react';
import Icon from '../Icon.jsx';

export default function CarsContactSection() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    title: '',
    message: '',
  });
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) {
      alert('Please fill in your name, email, and message.');
      return;
    }
    setSubmitted(true);
    setTimeout(() => {
      setSubmitted(false);
      setFormData({ name: '', email: '', title: '', message: '' });
      alert('Thank you for contacting Royal Cars! Our team will respond shortly.');
    }, 400);
  };

  return (
    <section
      style={{
        position: 'relative',
        background: 'linear-gradient(rgba(18, 18, 18, 0.82), rgba(18, 18, 18, 0.90)), url("/cars/keep-in-touch-bg.jpg") center bottom/cover no-repeat',
        padding: '80px 20px 60px',
        color: '#ffffff',
        textAlign: 'center',
        overflow: 'hidden',
      }}
    >
      <div style={{ maxWidth: 760, margin: '0 auto', position: 'relative', zIndex: 2 }}>
        <div
          style={{
            fontSize: '0.78rem',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.18em',
            color: 'var(--cars-gold)',
            marginBottom: 8,
          }}
        >
          CONTACT US NOW
        </div>

        <h2
          style={{
            fontSize: 'clamp(2rem, 3.5vw, 2.8rem)',
            fontWeight: 900,
            letterSpacing: '-0.02em',
            margin: '0 0 32px',
          }}
        >
          Keep <span style={{ color: 'var(--cars-gold)' }}>In Touch.</span>
        </h2>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Row 1: Name & Email */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <input
              type="text"
              placeholder="User name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
              style={{
                padding: '14px 18px',
                borderRadius: 4,
                border: '1px solid rgba(255, 255, 255, 0.15)',
                background: 'rgba(35, 35, 35, 0.85)',
                color: '#ffffff',
                fontSize: 13,
                outline: 'none',
              }}
            />
            <input
              type="email"
              placeholder="Email Address"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              required
              style={{
                padding: '14px 18px',
                borderRadius: 4,
                border: '1px solid rgba(255, 255, 255, 0.15)',
                background: 'rgba(35, 35, 35, 0.85)',
                color: '#ffffff',
                fontSize: 13,
                outline: 'none',
              }}
            />
          </div>

          {/* Row 2: Title Message */}
          <input
            type="text"
            placeholder="Title Message"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            style={{
              padding: '14px 18px',
              borderRadius: 4,
              border: '1px solid rgba(255, 255, 255, 0.15)',
              background: 'rgba(35, 35, 35, 0.85)',
              color: '#ffffff',
              fontSize: 13,
              outline: 'none',
            }}
          />

          {/* Row 3: Message Textarea */}
          <textarea
            placeholder="Message"
            rows={5}
            value={formData.message}
            onChange={(e) => setFormData({ ...formData, message: e.target.value })}
            required
            style={{
              padding: '14px 18px',
              borderRadius: 4,
              border: '1px solid rgba(255, 255, 255, 0.15)',
              background: 'rgba(35, 35, 35, 0.85)',
              color: '#ffffff',
              fontSize: 13,
              outline: 'none',
              resize: 'vertical',
            }}
          />

          {/* Submit Button */}
          <div style={{ marginTop: 12 }}>
            <button
              type="submit"
              disabled={submitted}
              style={{
                padding: '14px 44px',
                background: 'var(--cars-gold)',
                color: 'var(--cars-dark)',
                border: 'none',
                borderRadius: 4,
                fontWeight: 900,
                fontSize: '0.85rem',
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
              }}
            >
              {submitted ? 'SENDING...' : 'SEND MESSAGE NOW'}
            </button>
          </div>
        </form>

        {/* Decorative row of sports car badges */}
        <div
          style={{
            marginTop: 48,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 28,
            opacity: 0.6,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', color: '#9ca3af' }}>
            LUXURY FLEET AVAILABLE 24/7 IN ADDIS ABABA
          </span>
        </div>
      </div>
    </section>
  );
}
