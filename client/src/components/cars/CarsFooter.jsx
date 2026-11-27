import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../Icon.jsx';
import { useToast } from '../Toast.jsx';

export default function CarsFooter() {
  const [email, setEmail] = useState('');
  const toast = useToast();

  const handleSubscribe = (e) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      toast?.error?.('Please enter a valid email address');
      return;
    }
    toast?.success?.('Thank you for subscribing to our automotive updates!');
    setEmail('');
  };

  return (
    <footer className="royal-footer">
      <div className="royal-footer-inner">
        {/* Column 1: Brand & Newsletter */}
        <div>
          <Link to="/cars" className="royal-logo" style={{ marginBottom: 16 }}>
            <div className="royal-logo-shield">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.85 7h10.29l1.04 3H5.81l1.04-3zM19 17H5v-4.66l.12-.34h13.77l.11.34V17z" />
                <circle cx="7.5" cy="14.5" r="1.5" />
                <circle cx="16.5" cy="14.5" r="1.5" />
              </svg>
            </div>
            <div className="royal-logo-text">
              <span className="royal-logo-title" style={{ fontSize: '1.2rem' }}>
                ROYAL <span style={{ color: 'var(--cars-gold-dark)' }}>CARS</span>
              </span>
              <span className="royal-logo-sub" style={{ fontSize: '0.6rem' }}>
                AUTHENTIC QUALITY & CONFIDENCE
              </span>
            </div>
          </Link>

          <p style={{ fontSize: '0.82rem', color: 'var(--cars-muted)', lineHeight: 1.6, marginBottom: 20 }}>
            We know the difference is in the details and that's why our certified vehicles stand out for verified title books, pristine condition, and flexible bank financing.
          </p>

          <form onSubmit={handleSubscribe} style={{ display: 'flex', gap: 6, maxWidth: 300 }}>
            <input
              type="email"
              placeholder="Subscribe Newsletter"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="royal-input"
              style={{ fontSize: '0.8rem', padding: '9px 12px' }}
            />
            <button
              type="submit"
              className="cars-btn-gold"
              style={{ padding: '0 16px' }}
              aria-label="Subscribe"
            >
              <Icon name="mail" size={16} />
            </button>
          </form>
        </div>

        {/* Column 2: Phone lines & Useful Links */}
        <div>
          <div className="royal-call-block">
            <div className="royal-call-label">Call Us On Line 1</div>
            <div className="royal-call-num">100.1212.2000</div>
          </div>
          <div className="royal-call-block">
            <div className="royal-call-label">Call Us On Line 2</div>
            <div className="royal-call-num">100.2424.2000</div>
          </div>

          <div className="royal-footer-heading" style={{ marginTop: 24 }}>Useful Links</div>
          <ul className="royal-footer-links">
            <li><Link to="/privacy">Privacy Policy</Link></li>
            <li><Link to="/terms">Terms & Conditions</Link></li>
            <li><Link to="/cars/services">Copyright Notification</Link></li>
            <li><Link to="/login">Register for New Member</Link></li>
            <li><Link to="/cars/about">Press Releases</Link></li>
          </ul>
        </div>

        {/* Column 3: Our Info */}
        <div>
          <div className="royal-footer-heading">Our Info</div>
          <ul className="royal-footer-links">
            <li><Link to="/cars/about">About Royal Cars</Link></li>
            <li><Link to="/cars/services">Our Mission & Strategy</Link></li>
            <li><Link to="/cars/services">Our Vision & Values</Link></li>
            <li><Link to="/cars/about">Royal Cars Advantages</Link></li>
            <li><Link to="/cars/contact">Contact Us</Link></li>
            <li><Link to="/cars/faq">Frequently Asked Questions</Link></li>
          </ul>
        </div>

        {/* Column 4: Account Info */}
        <div>
          <div className="royal-footer-heading">Account Information</div>
          <ul className="royal-footer-links">
            <li><Link to="/login">Login to My Account</Link></li>
            <li><Link to="/cars/search">Browse Inventory</Link></li>
            <li><Link to="/cars/finance">Auto Financing Portal</Link></li>
            <li><Link to="/cars/sell">Consign & Trade-in</Link></li>
            <li><Link to="/client-portal">Client Dashboard</Link></li>
          </ul>

          <div style={{ marginTop: 24 }}>
            <Link
              to="/cars/search?view=map"
              className="cars-btn-gold"
              style={{ width: '100%', fontSize: '0.75rem', padding: '10px 14px' }}
            >
              <Icon name="map" size={15} />
              <span>RoyalCars On Map</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="royal-footer-bottom">
        <div>© {new Date().getFullYear()} RoyalCars.com by propertee flagship. All rights reserved.</div>
        <div style={{ display: 'flex', gap: 20 }}>
          <a href="#facebook" style={{ color: 'inherit', textDecoration: 'none' }}>Facebook</a>
          <a href="#twitter" style={{ color: 'inherit', textDecoration: 'none' }}>Twitter</a>
          <a href="#instagram" style={{ color: 'inherit', textDecoration: 'none' }}>Instagram</a>
        </div>
      </div>
    </footer>
  );
}
