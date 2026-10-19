import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Badge, Button, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import SEO from '../components/SEO.jsx';
import { publicApi, assetUrl } from '../api.js';
import { money } from '../format.js';
import { useToast } from '../components/Toast.jsx';
import { useAuth } from '../auth.jsx';

export default function AgencyDirectory() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth() || {};

  const [agencies, setAgencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCity, setSelectedCity] = useState('all');

  // Application Modal state (Solo vs Agency onboarding)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [applyStep, setApplyStep] = useState('choose'); // 'choose' | 'form'
  const [publicPlans, setPublicPlans] = useState([]);
  const [applying, setApplying] = useState(false);
  const [applySuccess, setApplySuccess] = useState(null);
  const [applyForm, setApplyForm] = useState({
    account_type: 'individual',
    plan_id: '',
    agency_name: '',
    email: '',
    phone: '',
    city: '',
    address: '',
    website: '',
    admin_name: '',
    admin_password: '',
    notes: ''
  });

  const loadAgencies = async () => {
    try {
      setLoading(true);
      const [agenciesRes, plansRes] = await Promise.all([
        publicApi.get('/agencies'),
        publicApi.get('/plans').catch(() => [])
      ]);
      setAgencies(agenciesRes.items || []);
      setPublicPlans(plansRes || []);
    } catch (err) {
      console.error('Failed to load agencies:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgencies();
  }, []);

  const cities = useMemo(() => {
    const set = new Set();
    agencies.forEach((a) => {
      if (a.city && a.city.trim()) set.add(a.city.trim());
    });
    return Array.from(set).sort();
  }, [agencies]);

  const filtered = useMemo(() => {
    return agencies.filter((a) => {
      if (selectedCity !== 'all' && a.city !== selectedCity) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          a.name?.toLowerCase().includes(q) ||
          a.city?.toLowerCase().includes(q) ||
          a.address?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [agencies, search, selectedCity]);

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    if (!applyForm.agency_name.trim() || !applyForm.email.trim()) {
      return toast.error(
        applyForm.account_type === 'individual'
          ? 'Please enter your name/brand and primary email'
          : 'Please enter agency name and primary email'
      );
    }
    if (applyForm.admin_password && applyForm.admin_password.length < 10) {
      return toast.error('Login password must be at least 10 characters');
    }

    try {
      setApplying(true);
      const res = await publicApi.post('/agencies/apply', {
        ...applyForm,
        plan_id: applyForm.plan_id ? parseInt(applyForm.plan_id, 10) : undefined,
      });
      setApplySuccess(res);
      toast.success('Application submitted successfully!');
    } catch (err) {
      toast.error(err.message || 'Failed to submit application');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div style={{ background: '#f8f7fc', minHeight: '100vh', fontFamily: "'Manrope', system-ui, sans-serif" }}>
      <SEO
        title="Real Estate Agency Directory & Marketplace"
        description="Browse certified real estate agencies and brokerages powered by the NATSTONE HOMES multi-tenant platform."
      />

      {/* ── Top Header ────────────────────────────────────────── */}
      <header className="portal-header">
        <div className="portal-header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
              <img src="/logo.webp" alt="NATSTONE HOMES" width="38" height="38" decoding="async" style={{ height: 38, width: 38, objectFit: 'contain' }} />
              <span style={{ fontWeight: 800, fontSize: 18.5, color: '#1e1b2e', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
                NATSTONE HOMES
              </span>
            </a>
          </div>

          <nav className="portal-desktop-nav">
            <a href="/" className="portal-nav-link">Home</a>
            <a href="/agencies" className="portal-nav-link" style={{ color: '#0066ff', fontWeight: 800 }}>Agency Directory</a>
            <a href="/#properties" className="portal-nav-link">Properties</a>
            <a href="/#developments" className="portal-nav-link">Developments</a>
            <a href="/#contact" className="portal-nav-link">Contact</a>
          </nav>

          <div className="portal-desktop-actions">
            <button
              type="button"
              onClick={() => { setApplySuccess(null); setApplyStep('choose'); setShowApplyModal(true); }}
              style={{
                background: '#0066ff',
                color: '#ffffff',
                border: 'none',
                padding: '10px 20px',
                borderRadius: 6,
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                whiteSpace: 'nowrap'
              }}
            >
              <Icon name="plus" size={15} /> Join as Agent or Agency
            </button>
            {user ? (
              <a
                href={user.role === 'super_admin' ? '/admin' : '/dashboard'}
                style={{
                  background: 'var(--purple)',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: 'none',
                  padding: '9px 18px',
                  borderRadius: 6,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap'
                }}
              >
                <Icon name="home" size={14} /> CRM Dashboard →
              </a>
            ) : (
              <a
                href="/login"
                style={{
                  color: '#64748b',
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: 'none',
                  marginLeft: 4,
                  whiteSpace: 'nowrap'
                }}
              >
                Staff Login
              </a>
            )}
          </div>

          {/* Mobile Hamburger Toggle Button */}
          <button
            type="button"
            className="portal-mobile-hamburger"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            title="Toggle navigation"
          >
            <Icon name={mobileMenuOpen ? 'x' : 'menu'} size={24} />
          </button>
        </div>

        {/* Mobile Collapsible Navigation Drawer */}
        <div
          className={`portal-mobile-backdrop ${mobileMenuOpen ? 'open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
        <div className={`portal-mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
          <div className="portal-mobile-drawer-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, minWidth: 'max-content' }}>
              <img
                src="/logo.webp"
                alt="NATSTONE HOMES"
                width="32"
                height="32"
                decoding="async"
                style={{ height: 32, width: 32, objectFit: 'contain', flexShrink: 0 }}
              />
              <span style={{ fontWeight: 800, fontSize: 16.5, color: '#1e1b2e', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
                NATSTONE HOMES
              </span>
            </div>
            <button
              type="button"
              className="portal-mobile-close-btn"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
            >
              <Icon name="x" size={20} />
            </button>
          </div>

          <nav className="portal-mobile-nav-links">
            <a href="/" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="home" size={18} /> Home
            </a>
            <a href="/agencies" className="portal-mobile-nav-item active" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="building" size={18} /> Agency Directory
            </a>
            <a href="/#properties" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="search" size={18} /> Properties
            </a>
            <a href="/#developments" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="layers" size={18} /> Developments
            </a>
            <a href="/#contact" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="mail" size={18} /> Contact
            </a>
          </nav>

          <div className="portal-mobile-drawer-actions" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setApplySuccess(null);
                setApplyStep('choose');
                setShowApplyModal(true);
              }}
              style={{
                width: '100%',
                background: '#0066ff',
                color: '#ffffff',
                border: 'none',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                whiteSpace: 'nowrap'
              }}
            >
              <Icon name="plus" size={16} /> Join as Agent or Agency
            </button>
            {user ? (
              <a
                href={user.role === 'super_admin' ? '/admin' : '/dashboard'}
                style={{
                  width: '100%',
                  background: 'var(--purple)',
                  color: '#ffffff',
                  fontSize: 14,
                  fontWeight: 700,
                  textDecoration: 'none',
                  padding: '12px 16px',
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxSizing: 'border-box',
                  whiteSpace: 'nowrap'
                }}
              >
                <Icon name="home" size={16} /> CRM Dashboard →
              </a>
            ) : (
              <a
                href="/login"
                style={{
                  width: '100%',
                  background: '#f1f5f9',
                  color: '#334155',
                  fontSize: 14,
                  fontWeight: 700,
                  textDecoration: 'none',
                  padding: '12px 16px',
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxSizing: 'border-box',
                  whiteSpace: 'nowrap'
                }}
              >
                <Icon name="log-in" size={16} /> Staff Login
              </a>
            )}
          </div>
        </div>
      </header>

      {/* ── Hero Banner ────────────────────────────────────────── */}
      <section
        style={{
          background: 'radial-gradient(circle at 80% 20%, rgba(219, 234, 254, 0.7) 0%, rgba(240, 246, 255, 0) 60%), #f8faff',
          borderBottom: '1px solid #e2e8f0',
          padding: '60px 24px 50px',
          textAlign: 'center'
        }}
      >
        <div style={{ maxWidth: 880, margin: '0 auto' }}>
          <div
            style={{
              display: 'inline-block',
              background: '#e0f2fe',
              color: '#0284c7',
              border: '1px solid #bae6fd',
              borderRadius: 999,
              padding: '5px 16px',
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              marginBottom: 16
            }}
          >
            NATSTONE HOMES PARTNER NETWORK
          </div>
          <h1
            style={{
              fontSize: 'clamp(30px, 4vw, 46px)',
              fontWeight: 900,
              color: '#0f172a',
              letterSpacing: '-0.025em',
              margin: '0 0 16px',
              lineHeight: 1.18
            }}
          >
            Explore Real Estate Agencies &amp; Brokerages
          </h1>
          <p
            style={{
              fontSize: 'clamp(15px, 2vw, 17.5px)',
              color: '#475569',
              lineHeight: 1.6,
              maxWidth: 680,
              margin: '0 auto 32px'
            }}
          >
            Connect directly with verified independent brokerages and specialized development advisory teams. Each agency operates a dedicated portal with exclusive listings.
          </p>

          {/* Search & Filter Bar */}
          <div
            style={{
              maxWidth: 700,
              margin: '0 auto',
              background: '#ffffff',
              padding: '8px 12px',
              borderRadius: 12,
              boxShadow: '0 12px 30px -8px rgba(15, 23, 42, 0.1)',
              display: 'flex',
              gap: 12,
              alignItems: 'center',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 180px', minWidth: 0, paddingLeft: 8 }}>
              <Icon name="search" size={18} style={{ color: '#94a3b8', flexShrink: 0 }} />
              <input
                type="text"
                placeholder="Search agencies by name or location…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  border: 'none',
                  outline: 'none',
                  fontSize: 14.5,
                  width: '100%',
                  color: '#1e293b'
                }}
              />
            </div>

            {cities.length > 0 && (
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontSize: 13.5,
                  color: '#334155',
                  background: '#f8fafc',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                <option value="all">All Cities</option>
                {cities.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => { setApplySuccess(null); setShowApplyModal(true); }}
              style={{
                background: '#0066ff',
                color: '#ffffff',
                border: 'none',
                padding: '9px 18px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Join Directory
            </button>
          </div>
        </div>
      </section>

      {/* ── Main Directory Content ─────────────────────────────── */}
      <main style={{ maxWidth: 1240, margin: '40px auto 80px', padding: '0 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', margin: '0 0 4px' }}>
              Active Brokerages ({filtered.length})
            </h2>
            <div style={{ fontSize: 13.5, color: '#64748b' }}>
              Select an agency to view their active residential, commercial, and development portfolios
            </div>
          </div>

          <button
            type="button"
            className="btn outline sm"
            onClick={() => { setApplySuccess(null); setShowApplyModal(true); }}
          >
            <Icon name="plus" size={14} /> Register Agency
          </button>
        </div>

        {loading ? (
          <PageLoading />
        ) : filtered.length === 0 ? (
          <div style={{ background: '#ffffff', borderRadius: 16, padding: '60px 20px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
            <EmptyState
              icon="building"
              title="No agencies match your search"
              message="Try adjusting your keywords or selected city filter to browse other partner brokerages."
            />
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
              gap: 24,
            }}
          >
            {filtered.map((agency) => {
              const isFlagship = agency.id === 1 || agency.slug === 'natstone-flagship';
              return (
                <div
                  key={agency.id}
                  style={{
                    background: '#ffffff',
                    borderRadius: 16,
                    border: agency.is_featured ? '2px solid #3b82f6' : '1px solid #e2e8f0',
                    padding: 24,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: agency.is_featured
                      ? '0 14px 30px -10px rgba(59, 130, 246, 0.22)'
                      : '0 4px 20px -6px rgba(15, 23, 42, 0.05)',
                    position: 'relative',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-3px)';
                    e.currentTarget.style.boxShadow = '0 18px 36px -10px rgba(15, 23, 42, 0.12)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = agency.is_featured
                      ? '0 14px 30px -10px rgba(59, 130, 246, 0.22)'
                      : '0 4px 20px -6px rgba(15, 23, 42, 0.05)';
                  }}
                >
                  {/* Top Bar inside Card */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        {agency.logo_url ? (
                          <img
                            src={assetUrl(agency.logo_url)}
                            alt={agency.name}
                            width="52"
                            height="52"
                            loading="lazy"
                            decoding="async"
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 12,
                              objectFit: 'cover',
                              border: '1px solid #e2e8f0',
                              background: '#f8fafc'
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 12,
                              background: isFlagship ? 'linear-gradient(135deg, #4f46e5, #0066ff)' : '#f1f5f9',
                              color: isFlagship ? '#ffffff' : '#0f172a',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 20,
                              fontWeight: 900,
                              border: '1px solid #e2e8f0'
                            }}
                          >
                            {agency.name.charAt(0)}
                          </div>
                        )}
                        <div>
                          <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: '0 0 3px' }}>
                            {agency.name}
                          </h3>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: '#64748b' }}>
                            <Icon name="mapPin" size={13} />
                            <span>{agency.city || agency.address || 'Global Coverage'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Featured / Flagship Badge */}
                      {agency.is_featured ? (
                        <span
                          style={{
                            background: 'linear-gradient(135deg, #eff6ff, #dbeafe)',
                            color: '#1d4ed8',
                            border: '1px solid #93c5fd',
                            padding: '4px 10px',
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          ⭐ Featured
                        </span>
                      ) : isFlagship ? (
                        <span
                          style={{
                            background: '#f5f3ff',
                            color: '#6d28d9',
                            border: '1px solid #ddd6fe',
                            padding: '4px 10px',
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 800
                          }}
                        >
                          ★ Flagship
                        </span>
                      ) : null}
                    </div>

                    {/* Agency Metrics Bar */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: 10,
                        background: '#f8fafc',
                        padding: '12px 10px',
                        borderRadius: 10,
                        marginBottom: 18,
                        textAlign: 'center'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                          {agency.active_listings ?? 0}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Properties</div>
                      </div>
                      <div style={{ borderLeft: '1px solid #e2e8f0', borderRight: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                          {agency.active_projects ?? 0}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Projects</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                          {agency.agents_count ?? 1}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Agents</div>
                      </div>
                    </div>

                    {/* Contact details preview */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: '#475569', marginBottom: 20 }}>
                      {agency.phone && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Icon name="phone" size={13} style={{ color: '#94a3b8' }} />
                          <span>{agency.phone}</span>
                        </div>
                      )}
                      {agency.email && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Icon name="mail" size={13} style={{ color: '#94a3b8' }} />
                          <span>{agency.email}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Action */}
                  <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 16, display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => navigate(`/agency/${agency.slug}`)}
                      style={{
                        flex: 1,
                        background: '#0066ff',
                        color: '#ffffff',
                        border: 'none',
                        padding: '10px 14px',
                        borderRadius: 8,
                        fontSize: 13.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6
                      }}
                    >
                      Visit Agency Portal <Icon name="arrowRight" size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Network Join CTA Box ─────────────────────────────── */}
        <div
          style={{
            marginTop: 64,
            background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)',
            borderRadius: 20,
            padding: '48px 36px',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 28
          }}
        >
          <div style={{ maxWidth: 600 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#a5b4fc', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 10 }}>
              POWER YOUR BROKERAGE
            </div>
            <h2 style={{ fontSize: 'clamp(24px, 3vw, 32px)', fontWeight: 900, margin: '0 0 12px', color: '#ffffff' }}>
              Want Your Real Estate Agency Featured Here?
            </h2>
            <p style={{ color: '#c7d2fe', fontSize: 15.5, lineHeight: 1.6, margin: 0 }}>
              Get your own multi-tenant CRM workspace, branded public marketplace page, agent management hub, and lead generation pipeline in minutes.
            </p>
          </div>

          <button
            type="button"
            onClick={() => { setApplySuccess(null); setApplyStep('choose'); setShowApplyModal(true); }}
            style={{
              background: '#ffffff',
              color: '#312e81',
              padding: '14px 28px',
              borderRadius: 10,
              fontWeight: 800,
              fontSize: 15,
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: '0 10px 25px -4px rgba(0, 0, 0, 0.3)'
            }}
          >
            Apply to Join Network →
          </button>
        </div>
      </main>

      {/* ── Agency / Solo Application Modal ──────────────────── */}
      {showApplyModal && (
        <Modal
          title={
            applySuccess
              ? 'Application Received'
              : applyStep === 'choose'
              ? 'Join the NATSTONE Network'
              : applyForm.account_type === 'individual'
              ? 'Register as an Independent Solo Agent'
              : 'Register Your Real Estate Agency'
          }
          size={applyStep === 'choose' ? 'lg' : 'md'}
          onClose={() => setShowApplyModal(false)}
        >
          {applySuccess ? (
            <div style={{ textAlign: 'center', padding: '24px 12px' }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  background: '#dcfce7',
                  color: '#16a34a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px'
                }}
              >
                <Icon name="checkCircle" size={32} />
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                Application Submitted Successfully!
              </h3>
              <p style={{ color: '#475569', fontSize: 14.5, lineHeight: 1.6, maxWidth: 440, margin: '0 auto 20px' }}>
                Thank you for applying to join the NATSTONE HOMES platform. Your application for{' '}
                <strong>{applySuccess.agency?.name}</strong> (
                {applySuccess.agency?.account_type === 'individual' ? 'Solo Agent' : 'Agency'} account)
                has been received with status <Badge status="pending">Pending Approval</Badge>.
              </p>
              <div style={{ background: '#f8fafc', borderRadius: 10, padding: 16, fontSize: 13, color: '#64748b', textAlign: 'left', marginBottom: 24 }}>
                <div>🏢 <strong>Assigned Identifier:</strong> /{applySuccess.agency?.slug}</div>
                <div style={{ marginTop: 4 }}>📋 <strong>Review Time:</strong> Typically reviewed within 1-2 business days.</div>
              </div>
              <Button variant="primary" onClick={() => setShowApplyModal(false)}>
                Done
              </Button>
            </div>
          ) : applyStep === 'choose' ? (
            <div style={{ padding: '8px 4px 16px' }}>
              <div style={{ textAlign: 'center', marginBottom: 22 }}>
                <h3 style={{ fontSize: 19, fontWeight: 800, color: '#0f172a', margin: '0 0 8px' }}>
                  Select Your Account Structure
                </h3>
                <p style={{ color: '#64748b', fontSize: 14, margin: 0 }}>
                  Choose whether you are an individual agent or managing a team/agency brokerage.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16 }}>
                {/* Option A: Independent Solo Agent */}
                <div
                  onClick={() => {
                    const soloPlan = publicPlans.find((p) => p.code === 'solo' || p.audience === 'individual');
                    setApplyForm((prev) => ({
                      ...prev,
                      account_type: 'individual',
                      plan_id: soloPlan?.id || '',
                    }));
                    setApplyStep('form');
                  }}
                  style={{
                    border: '2px solid #e2e8f0',
                    borderRadius: 14,
                    padding: '24px 20px',
                    cursor: 'pointer',
                    background: '#ffffff',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#2563eb';
                    e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(37, 99, 235, 0.15)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = '#e2e8f0';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        background: '#eff6ff',
                        color: '#2563eb',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <Icon name="user" size={24} />
                    </div>
                    <span style={{ fontSize: 11.5, fontWeight: 800, color: '#1e40af', background: '#dbeafe', padding: '3px 8px', borderRadius: 6 }}>
                      SOLO AGENT
                    </span>
                  </div>

                  <h4 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 8px' }}>
                    Independent Agent
                  </h4>
                  <p style={{ fontSize: 13.5, color: '#64748b', lineHeight: 1.5, margin: '0 0 16px', flex: 1 }}>
                    I work alone and just need my own account. Manage personal listings, direct leads, commission splits, and CRM deals with zero team overhead.
                  </p>

                  <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 14, marginTop: 'auto' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#2563eb', marginBottom: 12 }}>
                      Solo Agent Plan • $29/mo (1 User Seat)
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ width: '100%', background: '#2563eb', color: '#ffffff', border: 'none', fontWeight: 700 }}
                    >
                      Continue as Solo Agent →
                    </button>
                  </div>
                </div>

                {/* Option B: Team or Agency */}
                <div
                  onClick={() => {
                    const starterPlan = publicPlans.find((p) => p.code === 'starter' || p.audience === 'agency' || p.audience === 'both');
                    setApplyForm((prev) => ({
                      ...prev,
                      account_type: 'agency',
                      plan_id: starterPlan?.id || '',
                    }));
                    setApplyStep('form');
                  }}
                  style={{
                    border: '2px solid #e2e8f0',
                    borderRadius: 14,
                    padding: '24px 20px',
                    cursor: 'pointer',
                    background: '#ffffff',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#7c3aed';
                    e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(124, 58, 237, 0.15)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = '#e2e8f0';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        background: '#f5f3ff',
                        color: '#7c3aed',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <Icon name="users" size={24} />
                    </div>
                    <span style={{ fontSize: 11.5, fontWeight: 800, color: '#5b21b6', background: '#ede9fe', padding: '3px 8px', borderRadius: 6 }}>
                      MULTI-USER
                    </span>
                  </div>

                  <h4 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 8px' }}>
                    Team or Agency
                  </h4>
                  <p style={{ fontSize: 13.5, color: '#64748b', lineHeight: 1.5, margin: '0 0 16px', flex: 1 }}>
                    I have (or will have) other agents and staff. Includes multi-seat management, custom roles, shared listings, and team lead routing.
                  </p>

                  <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 14, marginTop: 'auto' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#7c3aed', marginBottom: 12 }}>
                      Agency Plans • from $99/mo (5+ Seats)
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ width: '100%', background: '#7c3aed', color: '#ffffff', border: 'none', fontWeight: 700 }}
                    >
                      Continue as Team / Agency →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleApplySubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Account type switch banner */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '11px 16px',
                  background: applyForm.account_type === 'individual' ? '#eff6ff' : '#f5f3ff',
                  borderRadius: 10,
                  border: `1px solid ${applyForm.account_type === 'individual' ? '#bfdbfe' : '#ddd6fe'}`,
                  fontSize: 13,
                  fontWeight: 600,
                  color: applyForm.account_type === 'individual' ? '#1e40af' : '#5b21b6',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name={applyForm.account_type === 'individual' ? 'user' : 'users'} size={16} />
                  <span>
                    Account Type: <strong>{applyForm.account_type === 'individual' ? 'Independent Solo Agent' : 'Team / Agency'}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setApplyStep('choose')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: applyForm.account_type === 'individual' ? '#2563eb' : '#7c3aed',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 700
                  }}
                >
                  Change
                </button>
              </div>

              {/* Plan selection */}
              {publicPlans.length > 0 && (
                <div className="form-group">
                  <label className="lbl">Selected Subscription Plan *</label>
                  <select
                    value={applyForm.plan_id}
                    onChange={(e) => setApplyForm({ ...applyForm, plan_id: e.target.value })}
                  >
                    {publicPlans
                      .filter((p) => !p.audience || p.audience === 'both' || p.audience === applyForm.account_type)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code === 'custom'
                            ? `${p.name} (Custom / Negotiable — Bespoke Enterprise Quota)`
                            : `${p.name} (${money(p.price_monthly, { fromCurrency: 'USD' })}/mo) — ${p.max_users} user seat${p.max_users > 1 ? 's' : ''}, ${p.max_properties} listings`
                          }
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="form-group">
                <label className="lbl">
                  {applyForm.account_type === 'individual' ? 'Your Name / Professional Brand *' : 'Agency / Brokerage Name *'}
                </label>
                <input
                  required
                  placeholder={applyForm.account_type === 'individual' ? 'e.g. Sarah Connor Real Estate' : 'e.g. Apex Realty Group'}
                  value={applyForm.agency_name}
                  onChange={(e) => setApplyForm({ ...applyForm, agency_name: e.target.value })}
                />
              </div>

              <div className="form-grid">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="lbl">Primary Email *</label>
                  <input
                    required
                    type="email"
                    placeholder="contact@agency.com"
                    value={applyForm.email}
                    onChange={(e) => setApplyForm({ ...applyForm, email: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="lbl">Phone Number</label>
                  <input
                    placeholder="+1 (555) 000-0000"
                    value={applyForm.phone}
                    onChange={(e) => setApplyForm({ ...applyForm, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-grid">
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="lbl">City / Operating Market</label>
                  <input
                    placeholder="e.g. Los Angeles, CA"
                    value={applyForm.city}
                    onChange={(e) => setApplyForm({ ...applyForm, city: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="lbl">Website (Optional)</label>
                  <input
                    placeholder="https://yourwebsite.com"
                    value={applyForm.website}
                    onChange={(e) => setApplyForm({ ...applyForm, website: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="lbl">Office Address</label>
                <input
                  placeholder="Street address, Suite / Floor"
                  value={applyForm.address}
                  onChange={(e) => setApplyForm({ ...applyForm, address: e.target.value })}
                />
              </div>

              <div style={{ marginTop: 6 }}>
                <div className="form-section-title">
                  {applyForm.account_type === 'individual' ? 'Account Credentials' : 'Principal / Admin Account Credentials'}
                </div>
                <div className="form-grid">
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="lbl">Full Name</label>
                    <input
                      placeholder="e.g. Sarah Connor"
                      value={applyForm.admin_name}
                      onChange={(e) => setApplyForm({ ...applyForm, admin_name: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="lbl">Login Password</label>
                    <input
                      type="password"
                      placeholder="Minimum 10 characters"
                      value={applyForm.admin_password}
                      onChange={(e) => setApplyForm({ ...applyForm, admin_password: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="form-group" style={{ marginTop: 4 }}>
                <label className="lbl">
                  {applyForm.account_type === 'individual' ? 'About Your Real Estate Business' : 'About Your Agency & Fleet'}
                </label>
                <textarea
                  rows={3}
                  placeholder={
                    applyForm.account_type === 'individual'
                      ? 'Years in business, focus property categories, active areas…'
                      : 'Number of agents, key operating areas, active listings count…'
                  }
                  value={applyForm.notes}
                  onChange={(e) => setApplyForm({ ...applyForm, notes: e.target.value })}
                />
              </div>

              <div className="modal-foot" style={{ margin: '10px -24px -24px -24px', padding: '16px 24px' }}>
                <Button type="button" variant="outline" onClick={() => setApplyStep('choose')}>
                  ← Back
                </Button>
                <div style={{ display: 'flex', gap: 10 }}>
                  <Button type="button" variant="ghost" onClick={() => setShowApplyModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" disabled={applying}>
                    {applying ? 'Submitting…' : 'Submit Application'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
