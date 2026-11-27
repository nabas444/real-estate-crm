import { useState, useEffect } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import Icon from '../Icon.jsx';

export default function CarsHeader({ compareCount = 0 }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [storedCompareCount, setStoredCompareCount] = useState(compareCount);
  const navigate = useNavigate();

  useEffect(() => {
    const updateCompare = () => {
      try {
        const raw = localStorage.getItem('cars_compare_ids');
        const ids = raw ? JSON.parse(raw) : [];
        setStoredCompareCount(ids.length);
      } catch (_) {}
    };
    updateCompare();
    window.addEventListener('storage', updateCompare);
    return () => window.removeEventListener('storage', updateCompare);
  }, [compareCount]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/cars/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
    }
  };

  return (
    <header className="royal-header">
      <div className="royal-header-inner">
        {/* Brand Shield Logo matching carModuleUI */}
        <Link to="/cars" className="royal-logo">
          <div className="royal-logo-shield">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.85 7h10.29l1.04 3H5.81l1.04-3zM19 17H5v-4.66l.12-.34h13.77l.11.34V17z" />
              <circle cx="7.5" cy="14.5" r="1.5" />
              <circle cx="16.5" cy="14.5" r="1.5" />
            </svg>
          </div>
          <div className="royal-logo-text">
            <span className="royal-logo-title">ROYAL CARS</span>
            <span className="royal-logo-sub">RENT CAR TEMPLATE</span>
          </div>
        </Link>

        {/* 6 Clean Desktop Navigation Links (carModuleUI) */}
        <nav className="royal-nav-links">
          <NavLink to="/cars" end className={({ isActive }) => `royal-nav-link ${isActive ? 'active' : ''}`}>
            Home
          </NavLink>
          <NavLink to="/cars/about" className={({ isActive }) => `royal-nav-link ${isActive ? 'active' : ''}`}>
            About Us
          </NavLink>
          <NavLink to="/cars/search" className={({ isActive }) => `royal-nav-link ${isActive ? 'active' : ''}`}>
            Vehicles
          </NavLink>
          <NavLink to="/cars/gallery" className={({ isActive }) => `royal-nav-link ${isActive ? 'active' : ''}`}>
            Gallery
          </NavLink>
          <NavLink to="/cars/drivers" className={({ isActive }) => `royal-nav-link ${isActive ? 'active' : ''}`}>
            Drivers
          </NavLink>
          <NavLink to="/cars/contact" className={({ isActive }) => `royal-nav-link ${isActive ? 'active' : ''}`}>
            Contact Us
          </NavLink>
        </nav>

        {/* Right Actions: Real Estate Portal Switcher + Login + Search Buttons (carModuleUI) */}
        <div className="royal-header-actions">
          {/* Subtle Real Estate Portal Switcher */}
          <Link
            to="/"
            className="royal-portal-switch"
            title="Switch to Real Estate Portal"
          >
            <Icon name="home" size={14} />
            <span>Real Estate</span>
          </Link>

          {/* Compare Badge if any vehicles selected */}
          {storedCompareCount > 0 && (
            <Link
              to="/cars/compare"
              className="royal-portal-switch"
              style={{ background: 'var(--cars-dark)', color: '#ffffff' }}
              title={`Compare ${storedCompareCount} vehicles`}
            >
              <Icon name="scale" size={14} />
              <span>{storedCompareCount}</span>
            </Link>
          )}

          {/* LOGIN Button (carModuleUI: vertical icon + text) */}
          <Link
            to="/login"
            className="royal-action-icon-btn"
            title="User & Staff Login"
          >
            <Icon name="lock" size={16} />
            <span className="royal-action-icon-label">LOGIN</span>
          </Link>

          {/* SEARCH Button (carModuleUI: vertical icon + text) */}
          <button
            type="button"
            className="royal-action-icon-btn"
            onClick={() => setSearchOpen(!searchOpen)}
            title="Search Vehicles"
          >
            <Icon name="search" size={16} />
            <span className="royal-action-icon-label">SEARCH</span>
          </button>

          {/* Mobile Hamburger Button */}
          <button
            type="button"
            className="royal-action-icon-btn"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
            style={{ display: 'none' }}
            id="royal-mobile-menu-btn"
          >
            <Icon name={mobileOpen ? 'x' : 'menu'} size={20} />
          </button>
        </div>
      </div>

      {/* Dropdown Quick Search Bar */}
      {searchOpen && (
        <div className="royal-search-dropdown">
          <form onSubmit={handleSearchSubmit} className="royal-search-dropdown-inner">
            <input
              type="text"
              placeholder="Search by make, model, year, body type..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              style={{
                flex: 1,
                padding: '12px 18px',
                borderRadius: 4,
                border: '1px solid #444',
                background: '#222',
                color: '#fff',
                fontSize: 14,
                outline: 'none',
              }}
            />
            <button
              type="submit"
              className="cars-btn-gold"
              style={{ padding: '12px 24px', fontSize: 13 }}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#aaa',
                cursor: 'pointer',
                padding: '0 8px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="x" size={16} />
            </button>
          </form>
        </div>
      )}

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div
          style={{
            position: 'absolute',
            top: 72,
            left: 0,
            right: 0,
            background: 'var(--cars-gold)',
            borderBottom: '2px solid var(--cars-dark)',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            boxShadow: '0 8px 20px rgba(0,0,0,0.15)',
            zIndex: 99,
          }}
        >
          <NavLink
            to="/cars"
            end
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            Home
          </NavLink>
          <NavLink
            to="/cars/about"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            About Us
          </NavLink>
          <NavLink
            to="/cars/search"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            Vehicles
          </NavLink>
          <NavLink
            to="/cars/services"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            Services
          </NavLink>
          <NavLink
            to="/cars/gallery"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            Gallery
          </NavLink>
          <NavLink
            to="/cars/drivers"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            Drivers
          </NavLink>
          <NavLink
            to="/cars/faq"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            FAQ
          </NavLink>
          <NavLink
            to="/cars/contact"
            onClick={() => setMobileOpen(false)}
            style={{ textDecoration: 'none', color: 'var(--cars-dark)', fontWeight: 800, fontSize: 14, textTransform: 'uppercase' }}
          >
            Contact Us
          </NavLink>
        </div>
      )}
    </header>
  );
}
