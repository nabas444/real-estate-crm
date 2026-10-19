import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Badge, Button, Modal, PageLoading, EmptyState } from '../components/ui.jsx';
import SEO from '../components/SEO.jsx';
import { publicApi, assetUrl, isValidUrl } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { money, num } from '../format.js';
import AnimatedCounter from '../components/AnimatedCounter.jsx';
import LocaleSelector from '../components/LocaleSelector.jsx';

export default function AgencyPublicPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [agencyData, setAgencyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [properties, setProperties] = useState([]);
  const [projects, setProjects] = useState([]);
  const [agents, setAgents] = useState([]);
  const [partners, setPartners] = useState([]);

  // Property Filters
  const [listingType, setListingType] = useState('all'); // 'all' | 'sale' | 'rent'
  const [propSearch, setPropSearch] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Inquiry Modal state
  const [inquiryModalProp, setInquiryModalProp] = useState(null);
  const [inquiryForm, setInquiryForm] = useState({ name: '', phone: '', email: '', message: '' });
  const [submittingInquiry, setSubmittingInquiry] = useState(false);

  // Property Detail Modal state
  const [selectedProperty, setSelectedProperty] = useState(null);

  const loadAgency = async () => {
    try {
      setLoading(true);
      const [res, cfgRes] = await Promise.all([
        publicApi.get(`/agencies/${slug}`),
        publicApi.get(`/config?agency=${slug}`).catch(() => null)
      ]);
      setAgencyData({ ...res, config: cfgRes });

      // Concurrently load this agency's scoped resources
      const [propsRes, projRes, agentsRes, partnersRes] = await Promise.all([
        publicApi.get(`/properties?agency=${slug}&limit=50`),
        publicApi.get(`/projects?agency=${slug}&limit=20`),
        publicApi.get(`/agents?agency=${slug}`),
        publicApi.get(`/partners?agency=${slug}`)
      ]);

      setProperties(propsRes.items || []);
      setProjects(projRes.items || []);
      setAgents(agentsRes.items || []);
      setPartners(partnersRes.items || []);
    } catch (err) {
      console.error('Failed to load agency page:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgency();
  }, [slug]);

  const agency = agencyData?.agency;
  const config = agencyData?.config || {};
  const branding = agencyData?.branding || {};
  const stats = agencyData?.stats || {};
  const primaryColor = config?.theme?.primary_color || branding.primaryColor || '#0066ff';

  const filteredProperties = useMemo(() => {
    return properties.filter((p) => {
      if (listingType !== 'all' && p.listing_type !== listingType) return false;
      if (selectedType !== 'all' && p.type !== selectedType) return false;
      if (propSearch.trim()) {
        const q = propSearch.toLowerCase();
        return (
          p.title?.toLowerCase().includes(q) ||
          p.location?.toLowerCase().includes(q) ||
          p.address?.toLowerCase().includes(q) ||
          p.neighborhood?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [properties, listingType, selectedType, propSearch]);

  const handleInquirySubmit = async (e) => {
    e.preventDefault();
    if (!inquiryForm.name.trim() || (!inquiryForm.phone && !inquiryForm.email)) {
      return toast.error('Please provide your name and phone or email.');
    }

    try {
      setSubmittingInquiry(true);
      const res = await publicApi.post('/inquiries', {
        ...inquiryForm,
        agency: slug,
        tenant_id: agency?.id,
        property_id: inquiryModalProp?.id || null,
        agent_id: inquiryModalProp?.agent_id || null,
        intent: inquiryModalProp?.listing_type === 'rent' ? 'rent' : 'buy',
      });
      toast.success(res.message || `Inquiry submitted to ${agency?.name}!`);
      setInquiryModalProp(null);
      setInquiryForm({ name: '', phone: '', email: '', message: '' });
    } catch (err) {
      toast.error(err.message || 'Failed to submit inquiry');
    } finally {
      setSubmittingInquiry(false);
    }
  };

  if (loading) return <PageLoading />;

  if (!agency) {
    return (
      <div style={{ padding: '100px 20px', textAlign: 'center', background: '#f8f7fc', minHeight: '100vh' }}>
        <EmptyState
          icon="alertTriangle"
          title="Agency Not Found"
          message={`We couldn't find an active real estate agency with the handle "${slug}".`}
          action={<Button variant="primary" onClick={() => navigate('/agencies')}>Back to Agency Directory</Button>}
        />
      </div>
    );
  }

  return (
    <div style={{ background: '#f8f7fc', minHeight: '100vh', fontFamily: "'Manrope', system-ui, sans-serif" }}>
      <SEO
        title={`${agency.name} — Real Estate Brokerage & Property Advisory`}
        description={branding.aboutText || `Browse verified real estate listings and development projects from ${agency.name}.`}
      />

      {/* ── Per-Agency Public Header ───────────────────────────── */}
      <header
        className="agency-public-header"
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          position: 'sticky',
          top: 0,
          zIndex: 40,
          boxShadow: '0 2px 10px rgba(0,0,0,0.03)'
        }}
      >
        <div
          className="agency-header-inner"
          style={{
            maxWidth: 1240,
            margin: '0 auto',
            padding: '12px clamp(12px, 3vw, 24px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            boxSizing: 'border-box',
            width: '100%'
          }}
        >
          {/* Agency Logo & Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
            <a href={`/agency/${agency.slug}`} style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', minWidth: 0 }}>
              {agency.logo_url && isValidUrl(agency.logo_url) ? (
                <img
                  src={assetUrl(agency.logo_url)}
                  alt={agency.name}
                  width="40"
                  height="40"
                  decoding="async"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  style={{ height: 40, width: 40, objectFit: 'cover', borderRadius: 10, border: '1px solid #e2e8f0', flexShrink: 0 }}
                />
              ) : (
                <div
                  style={{
                    height: 40,
                    width: 40,
                    borderRadius: 10,
                    background: primaryColor,
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 18,
                    fontWeight: 900,
                    flexShrink: 0
                  }}
                >
                  {agency.name.charAt(0)}
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 'clamp(14px, 2.5vw, 17.5px)', color: '#0f172a', letterSpacing: '-0.02em', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {agency.name}
                </div>
                <div style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <span>{agency.city || 'Verified Partner'}</span>
                  {agency.is_featured && <span style={{ color: '#0284c7', fontWeight: 800 }}>★ Verified</span>}
                </div>
              </div>
            </a>
          </div>

          {/* Navigation links (desktop) */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: 18 }} className="agency-desktop-nav">
            <a href="#properties" style={{ fontSize: 13, fontWeight: 700, color: '#334155', textDecoration: 'none' }}>Properties ({properties.length})</a>
            {projects.length > 0 && (
              <a href="#projects" style={{ fontSize: 13, fontWeight: 700, color: '#334155', textDecoration: 'none' }}>Projects ({projects.length})</a>
            )}
            {agents.length > 0 && (
              <a href="#agents" style={{ fontSize: 13, fontWeight: 700, color: '#334155', textDecoration: 'none' }}>Specialists ({agents.length})</a>
            )}
            <a href="#contact" style={{ fontSize: 13, fontWeight: 700, color: '#334155', textDecoration: 'none' }}>Contact</a>
          </nav>

          {/* Desktop Actions */}
          <div className="agency-desktop-actions" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <LocaleSelector compact={true} />
            <button
              type="button"
              onClick={() => {
                setInquiryModalProp({ title: `Contact ${agency.name}`, ref_code: agency.slug });
              }}
              style={{
                background: primaryColor,
                color: '#ffffff',
                border: 'none',
                padding: '8px 16px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap'
              }}
            >
              <Icon name="mail" size={14} /> Contact Agency
            </button>
            <a
              href="/agencies"
              style={{
                fontSize: 12,
                color: '#64748b',
                textDecoration: 'none',
                padding: '7px 11px',
                borderRadius: 6,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                fontWeight: 600,
                whiteSpace: 'nowrap'
              }}
            >
              ← All Agencies
            </a>
          </div>

          {/* Mobile hamburger button */}
          <button
            type="button"
            className="agency-mobile-hamburger"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              width: 38,
              height: 38,
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#334155',
              flexShrink: 0
            }}
          >
            <Icon name={mobileMenuOpen ? 'x' : 'menu'} size={20} />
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              {agency.logo_url && isValidUrl(agency.logo_url) ? (
                <img
                  src={assetUrl(agency.logo_url)}
                  alt={agency.name}
                  width="32"
                  height="32"
                  decoding="async"
                  style={{ height: 32, width: 32, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0', flexShrink: 0 }}
                />
              ) : (
                <div
                  style={{
                    height: 32,
                    width: 32,
                    borderRadius: 8,
                    background: primaryColor,
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 14,
                    fontWeight: 900,
                    flexShrink: 0
                  }}
                >
                  {agency.name.charAt(0)}
                </div>
              )}
              <span style={{ fontWeight: 800, fontSize: 15, color: '#1e1b2e', letterSpacing: '-0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {agency.name}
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
            <a href="#properties" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="home" size={18} /> Properties ({properties.length})
            </a>
            {projects.length > 0 && (
              <a href="#projects" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
                <Icon name="layers" size={18} /> Developments ({projects.length})
              </a>
            )}
            {agents.length > 0 && (
              <a href="#agents" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
                <Icon name="users" size={18} /> Specialists ({agents.length})
              </a>
            )}
            <a href="#contact" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="mail" size={18} /> Contact &amp; Inquiry
            </a>
            <div style={{ height: 1, background: '#f1f5f9', margin: '8px 0' }} />
            <a href="/agencies" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="building" size={18} /> Agency Directory
            </a>
            <a href="/" className="portal-mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
              <Icon name="compass" size={18} /> NATSTONE Marketplace
            </a>
          </nav>

          <div className="portal-mobile-drawer-actions" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setInquiryModalProp({ title: `Contact ${agency.name}`, ref_code: agency.slug });
              }}
              style={{
                width: '100%',
                background: primaryColor,
                color: '#ffffff',
                border: 'none',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8
              }}
            >
              <Icon name="mail" size={16} /> Contact Agency
            </button>
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 6 }}>
              <LocaleSelector compact={false} />
            </div>
          </div>
        </div>
      </header>

      {/* ── Branded Agency Hero Banner ─────────────────────────── */}
      <section
        style={{
          background: config?.hero?.background_image_url
            ? `linear-gradient(rgba(255,255,255,0.85), rgba(255,255,255,0.85)), url('${config.hero.background_image_url}') center/cover no-repeat`
            : `linear-gradient(135deg, ${primaryColor}15 0%, #ffffff 100%)`,
          borderBottom: '1px solid #e2e8f0',
          padding: 'clamp(28px, 6vw, 60px) clamp(12px, 3vw, 24px) clamp(24px, 5vw, 50px)'
        }}
      >
        <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ maxWidth: 680, minWidth: 0, flex: '1 1 300px' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 999,
                padding: '5px 14px',
                fontSize: 12,
                fontWeight: 800,
                color: primaryColor,
                marginBottom: 16
              }}
            >
              <span>🏢</span>
              <span>{branding.tagline || 'Certified Real Estate Brokerage'}</span>
            </div>

            <h1 style={{ fontSize: 'clamp(26px, 4.5vw, 50px)', fontWeight: 900, color: '#0f172a', lineHeight: 1.15, margin: '0 0 16px', letterSpacing: '-0.025em' }}>
              {config?.hero?.headline || config?.hero?.heading || `Find Your Next Property with ${agency.name}`}
            </h1>

            <p style={{ fontSize: 'clamp(14px, 2vw, 16.5px)', color: '#475569', lineHeight: 1.65, margin: '0 0 28px' }}>
              {config?.hero?.subheadline || config?.hero?.description || branding.aboutText || `${agency.name} is a premier brokerage offering verified residential listings, commercial spaces, and off-plan investment opportunities in ${agency.city || 'prime markets'}.`}
            </p>

            {/* Contact quick links */}
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: '#334155' }}>
              {agency.phone && (
                <a href={`tel:${agency.phone}`} style={{ display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
                  <Icon name="phone" size={15} style={{ color: primaryColor }} />
                  <strong>{agency.phone}</strong>
                </a>
              )}
              {agency.email && (
                <a href={`mailto:${agency.email}`} style={{ display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
                  <Icon name="mail" size={15} style={{ color: primaryColor }} />
                  <span>{agency.email}</span>
                </a>
              )}
              {agency.address && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="mapPin" size={15} style={{ color: primaryColor }} />
                  <span>{agency.address}</span>
                </div>
              )}
            </div>
          </div>

          {/* Quick Metrics Tile */}
          <div
            className="agency-hero-metrics"
            style={{
              background: '#ffffff',
              borderRadius: 20,
              padding: 'clamp(16px, 3vw, 28px) clamp(16px, 3vw, 32px)',
              boxShadow: '0 16px 40px -10px rgba(15, 23, 42, 0.08)',
              border: '1px solid #e2e8f0',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 110px), 1fr))',
              gap: 16,
              width: '100%',
              maxWidth: 380,
              boxSizing: 'border-box'
            }}
          >
            <div>
              <div style={{ fontSize: 'clamp(24px, 4vw, 32px)', fontWeight: 900, color: primaryColor }}>
                <AnimatedCounter value={properties.length} suffix="+" />
              </div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Active Listings</div>
            </div>
            <div>
              <div style={{ fontSize: 'clamp(24px, 4vw, 32px)', fontWeight: 900, color: '#0f172a' }}>
                <AnimatedCounter value={projects.length} />
              </div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Developments</div>
            </div>
            <div>
              <div style={{ fontSize: 'clamp(24px, 4vw, 32px)', fontWeight: 900, color: '#0f172a' }}>
                <AnimatedCounter value={agents.length} />
              </div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Specialist Agents</div>
            </div>
            <div>
              <div style={{ fontSize: 'clamp(24px, 4vw, 32px)', fontWeight: 900, color: '#16a34a' }}>
                98%
              </div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Satisfaction</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Agency Properties Showcase ─────────────────────────── */}
      {config?.properties_directory?.enabled !== false && (
        <section id="properties" style={{ maxWidth: 1240, margin: 'clamp(32px, 6vw, 60px) auto', padding: '0 clamp(12px, 3vw, 24px)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 14 }}>
            <div style={{ minWidth: 0, flex: '1 1 240px' }}>
              <h2 style={{ fontSize: 'clamp(20px, 3.5vw, 26px)', fontWeight: 900, color: '#0f172a', margin: '0 0 6px' }}>
                {config?.properties_directory?.heading || `Properties by ${agency.name}`}
              </h2>
              <p style={{ color: '#64748b', fontSize: 13.5, margin: 0 }}>
                Showing {filteredProperties.length} active residential and commercial opportunities
              </p>
            </div>

            {/* Filter Pills + Search */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', width: '100%', maxWidth: 520 }}>
              <div style={{ background: '#ffffff', borderRadius: 10, padding: '4px', border: '1px solid #e2e8f0', display: 'flex', gap: 4, flexShrink: 0 }}>
                {[
                  { key: 'all', label: 'All' },
                  { key: 'sale', label: 'For Sale' },
                  { key: 'rent', label: 'For Rent' }
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setListingType(t.key)}
                    style={{
                      background: listingType === t.key ? primaryColor : 'transparent',
                      color: listingType === t.key ? '#ffffff' : '#475569',
                      border: 'none',
                      padding: '6px 12px',
                      borderRadius: 7,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div style={{ position: 'relative', flex: '1 1 180px', minWidth: 0, width: '100%' }}>
                <input
                  type="text"
                  placeholder="Search listings…"
                  value={propSearch}
                  onChange={(e) => setPropSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    fontSize: 13,
                    outline: 'none',
                    background: '#ffffff',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>
          </div>

          {filteredProperties.length === 0 ? (
            <div style={{ background: '#ffffff', borderRadius: 16, padding: '60px 20px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
              <EmptyState
                icon="home"
                title="No properties found"
                message={`No active listings currently match your filter criteria for ${agency.name}.`}
              />
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                gap: 20,
              }}
            >
              {filteredProperties.map((prop) => (
                <div
                  key={prop.id}
                  style={{
                    background: '#ffffff',
                    borderRadius: 16,
                    border: '1px solid #e2e8f0',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 4px 18px -4px rgba(15, 23, 42, 0.06)',
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                    cursor: 'pointer'
                  }}
                  onClick={() => setSelectedProperty(prop)}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-3px)';
                    e.currentTarget.style.boxShadow = '0 14px 30px -8px rgba(15, 23, 42, 0.12)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = '0 4px 18px -4px rgba(15, 23, 42, 0.06)';
                  }}
                >
                  {/* Image Cover */}
                  <div style={{ height: 210, position: 'relative', background: '#e2e8f0' }}>
                    <img
                      src={assetUrl(prop.cover_thumbnail || prop.cover) || '/hero-building-bg.webp'}
                      alt={prop.title}
                      width="380"
                      height="210"
                      loading="lazy"
                      decoding="async"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '380/210' }}
                    />
                    <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', gap: 6 }}>
                      <span
                        style={{
                          background: prop.listing_type === 'rent' ? '#0284c7' : '#16a34a',
                          color: '#ffffff',
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '4px 9px',
                          borderRadius: 6,
                          textTransform: 'uppercase'
                        }}
                      >
                        {prop.listing_type === 'rent' ? 'For Rent' : 'For Sale'}
                      </span>
                      {prop.featured && (
                        <span style={{ background: '#f59e0b', color: '#ffffff', fontSize: 11, fontWeight: 800, padding: '4px 9px', borderRadius: 6 }}>
                          ⭐ Featured
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 12,
                        right: 12,
                        background: 'rgba(15, 23, 42, 0.85)',
                        backdropFilter: 'blur(4px)',
                        color: '#ffffff',
                        fontSize: 16,
                        fontWeight: 800,
                        padding: '5px 12px',
                        borderRadius: 8
                      }}
                    >
                      {money(prop.price, { fromCurrency: prop.currency, showOriginal: true })}
                      {prop.listing_type === 'rent' && <span style={{ fontSize: 11, fontWeight: 500 }}> /mo</span>}
                    </div>
                  </div>

                  {/* Content */}
                  <div style={{ padding: 20, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: primaryColor, textTransform: 'uppercase', marginBottom: 4 }}>
                        {prop.type} • {prop.ref_code}
                      </div>
                      <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 8px', lineHeight: 1.3 }}>
                        {prop.title}
                      </h3>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#64748b', fontSize: 13, marginBottom: 14 }}>
                        <Icon name="mapPin" size={13} />
                        <span>{prop.location || prop.neighborhood || 'Prime Location'}</span>
                      </div>

                      {/* Specs */}
                      <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: '#475569', borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                        {prop.bedrooms && <div>🛏 <strong>{prop.bedrooms}</strong> Beds</div>}
                        {prop.bathrooms && <div>🚿 <strong>{prop.bathrooms}</strong> Baths</div>}
                        {prop.size_sqft && <div>📐 <strong>{num(prop.size_sqft)}</strong> sqft</div>}
                      </div>
                    </div>

                    <div style={{ marginTop: 18, display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInquiryModalProp(prop);
                        }}
                        style={{
                          flex: 1,
                          background: primaryColor,
                          color: '#ffffff',
                          border: 'none',
                          padding: '8px 12px',
                          borderRadius: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Inquire Now
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedProperty(prop);
                        }}
                        style={{
                          flex: 1,
                          background: '#f1f5f9',
                          color: '#334155',
                          border: 'none',
                          padding: '8px 12px',
                          borderRadius: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Agency Development Projects ────────────────────────── */}
      {config?.developments?.enabled !== false && projects.length > 0 && (
        <section id="projects" style={{ background: '#ffffff', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', padding: 'clamp(32px, 6vw, 60px) clamp(14px, 4vw, 24px)' }}>
          <div style={{ maxWidth: 1240, margin: '0 auto' }}>
            <div style={{ marginBottom: 28 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: primaryColor, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                OFF-PLAN &amp; DEVELOPMENTS
              </div>
              <h2 style={{ fontSize: 'clamp(20px, 4vw, 26px)', fontWeight: 900, color: '#0f172a', margin: 0 }}>
                Exclusive Projects Managed by {agency.name}
              </h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 24 }}>
              {projects.map((proj) => (
                <div
                  key={proj.id}
                  style={{
                    borderRadius: 16,
                    border: '1px solid #e2e8f0',
                    overflow: 'hidden',
                    background: '#f8fafc',
                    boxShadow: '0 4px 18px -4px rgba(15, 23, 42, 0.05)'
                  }}
                >
                  <div style={{ height: 180, position: 'relative' }}>
                    <img
                      src={assetUrl(proj.cover_image) || '/hero-building-bg.webp'}
                      alt={proj.name}
                      width="360"
                      height="180"
                      loading="lazy"
                      decoding="async"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '360/180' }}
                    />
                    <div style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(15,23,42,0.85)', color: '#fff', padding: '4px 10px', borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                      Starting {money(proj.starting_price)}
                    </div>
                  </div>
                  <div style={{ padding: 20 }}>
                    <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>{proj.name}</h3>
                    <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>📍 {proj.location}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#475569', marginBottom: 16 }}>
                      <span>Progress: <strong>{proj.construction_progress || 0}%</strong></span>
                      <span>Units Available: <strong>{proj.available_units_count || 0}</strong></span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInquiryModalProp({ title: `Project Inquiry: ${proj.name}`, ref_code: proj.slug })}
                      style={{
                        width: '100%',
                        background: primaryColor,
                        color: '#ffffff',
                        border: 'none',
                        padding: '9px 14px',
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Request Project Prospectus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Agency Team & Specialist Agents ─────────────────────── */}
      {config?.agents_section?.enabled !== false && agents.length > 0 && (
        <section id="agents" style={{ maxWidth: 1240, margin: '40px auto', padding: '0 clamp(14px, 4vw, 24px)' }}>
          <div style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: primaryColor, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
              LICENSED SPECIALISTS
            </div>
            <h2 style={{ fontSize: 'clamp(20px, 4vw, 26px)', fontWeight: 900, color: '#0f172a', margin: 0 }}>
              Meet Our Advisory Team
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))', gap: 20 }}>
            {agents.map((agent) => (
              <div
                key={agent.id}
                style={{
                  background: '#ffffff',
                  borderRadius: 14,
                  border: '1px solid #e2e8f0',
                  padding: 20,
                  textAlign: 'center'
                }}
              >
                {agent.avatar_url ? (
                  <img
                    src={assetUrl(agent.avatar_url)}
                    alt={agent.name}
                    style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover', margin: '0 auto 12px' }}
                  />
                ) : (
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: '50%',
                      background: '#eff6ff',
                      color: primaryColor,
                      fontSize: 24,
                      fontWeight: 900,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 12px'
                    }}
                  >
                    {agent.name.charAt(0)}
                  </div>
                )}
                <h4 style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', margin: '0 0 4px' }}>{agent.name}</h4>
                <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 10 }}>{agent.title || 'Property Consultant'}</div>
                <div style={{ fontSize: 12, color: primaryColor, fontWeight: 700, marginBottom: 12 }}>
                  {agent.active_listings || 0} active listings
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInquiryModalProp({
                      title: `Contact Specialist: ${agent.name}`,
                      ref_code: agency.slug,
                      agent_id: agent.id
                    });
                  }}
                  style={{
                    width: '100%',
                    background: '#eff6ff',
                    color: primaryColor,
                    border: '1px solid #bfdbfe',
                    borderRadius: 8,
                    padding: '7px 12px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = primaryColor;
                    e.currentTarget.style.color = '#ffffff';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = '#eff6ff';
                    e.currentTarget.style.color = primaryColor;
                  }}
                >
                  <Icon name="mail" size={13} />
                  <span>Contact Specialist</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Contact & Location Section ─────────────────────────── */}
      {config?.contact_section?.enabled !== false && (
        <section id="contact" style={{ background: '#ffffff', borderTop: '1px solid #e2e8f0', padding: 'clamp(32px, 6vw, 60px) clamp(14px, 4vw, 24px)' }}>
          <div style={{ maxWidth: 1000, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 'clamp(20px, 4vw, 40px)' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: primaryColor, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                DIRECT COMMUNICATION
              </div>
              <h2 style={{ fontSize: 'clamp(22px, 4.5vw, 28px)', fontWeight: 900, color: '#0f172a', margin: '0 0 16px' }}>
                Connect with {agency.name}
              </h2>
              <p style={{ color: '#475569', fontSize: 15, lineHeight: 1.6, marginBottom: 24 }}>
                Whether you are looking to purchase, lease, or consult on a development project, our licensed advisors are ready to assist you.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14, color: '#334155' }}>
                {agency.address && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>📍</span>
                    <div>
                      <strong>Headquarters:</strong>
                      <div style={{ color: '#64748b' }}>{agency.address}, {agency.city}</div>
                    </div>
                  </div>
                )}
                {agency.phone && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>📞</span>
                    <div>
                      <strong>Phone:</strong>
                      <div style={{ color: '#64748b' }}>{agency.phone}</div>
                    </div>
                  </div>
                )}
                {agency.email && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>✉️</span>
                    <div>
                      <strong>Email:</strong>
                      <div style={{ color: '#64748b' }}>{agency.email}</div>
                    </div>
                  </div>
                )}
                {agency.website && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 18 }}>🌐</span>
                    <div>
                      <strong>Official Website:</strong>
                      <div><a href={agency.website} target="_blank" rel="noreferrer" style={{ color: primaryColor }}>{agency.website}</a></div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Direct Lead Form */}
            <div style={{ background: '#f8fafc', borderRadius: 16, padding: 28, border: '1px solid #e2e8f0' }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: '0 0 16px' }}>
                Send a Direct Message
              </h3>
              <form onSubmit={handleInquirySubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="lbl">Your Name *</label>
                  <input
                    required
                    placeholder="Full name"
                    value={inquiryForm.name}
                    onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                  />
                </div>
                <div className="form-grid">
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="lbl">Phone</label>
                    <input
                      placeholder="Phone number"
                      value={inquiryForm.phone}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="lbl">Email</label>
                    <input
                      type="email"
                      placeholder="Email address"
                      value={inquiryForm.email}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                    />
                  </div>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="lbl">Message / Inquiry Details</label>
                  <textarea
                    rows={3}
                    placeholder={`I am interested in learning more about your property services at ${agency.name}…`}
                    value={inquiryForm.message}
                    onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })}
                  />
                </div>
                <Button type="submit" variant="primary" disabled={submittingInquiry} style={{ background: primaryColor, marginTop: 4 }}>
                  {submittingInquiry ? 'Sending…' : 'Submit Inquiry'}
                </Button>
              </form>
            </div>
          </div>
        </section>
      )}

      {/* ── Footer ─────────────────────────────────────────────── */}
      <footer
        style={{
          background: config?.footer?.background_image_url
            ? `linear-gradient(rgba(15,23,42,0.92), rgba(15,23,42,0.92)), url('${config.footer.background_image_url}') center/cover no-repeat`
            : (config?.footer?.background_color || '#0f172a'),
          color: '#94a3b8',
          padding: '36px 24px',
          textAlign: 'center',
          fontSize: 13,
        }}
      >
        <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
          <div>
            {config?.footer?.copyright_text || `© ${new Date().getFullYear()} ${agency.name}. All rights reserved.`}
          </div>
          <div style={{ display: 'flex', gap: 16 }}>
            <a href="/agencies" style={{ color: '#cbd5e1' }}>Agency Marketplace</a>
            <a href="/" style={{ color: '#cbd5e1' }}>NATSTONE HOMES Platform</a>
          </div>
        </div>
      </footer>

      {/* ── Inquiry Modal ──────────────────────────────────────── */}
      {inquiryModalProp && (
        <Modal
          title={`Inquire with ${agency.name}`}
          onClose={() => setInquiryModalProp(null)}
        >
          <form onSubmit={handleInquirySubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: '#eff6ff', padding: '10px 14px', borderRadius: 8, fontSize: 13, color: '#1e40af', border: '1px solid #bfdbfe' }}>
              <strong>Regarding:</strong> {inquiryModalProp.title}
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="lbl">Your Name *</label>
              <input
                required
                placeholder="Full name"
                value={inquiryForm.name}
                onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
              />
            </div>
            <div className="form-grid">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Phone Number</label>
                <input
                  placeholder="Phone"
                  value={inquiryForm.phone}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="lbl">Email Address</label>
                <input
                  type="email"
                  placeholder="Email"
                  value={inquiryForm.email}
                  onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                />
              </div>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="lbl">Message</label>
              <textarea
                rows={3}
                placeholder="I would like to schedule a viewing or request further details…"
                value={inquiryForm.message}
                onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })}
              />
            </div>
            <div className="modal-foot" style={{ margin: '14px -24px -24px -24px', padding: '14px 24px' }}>
              <Button type="button" variant="outline" onClick={() => setInquiryModalProp(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submittingInquiry} style={{ background: primaryColor }}>
                {submittingInquiry ? 'Sending…' : 'Submit'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Quick Property Detail Modal ─────────────────────────── */}
      {selectedProperty && (
        <Modal
          title={selectedProperty.title}
          onClose={() => setSelectedProperty(null)}
        >
          <div>
            <div style={{ height: 260, borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
              <img
                src={assetUrl(selectedProperty.cover) || '/hero-building-bg.webp'}
                alt={selectedProperty.title}
                width="600"
                height="260"
                loading="lazy"
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover', aspectRatio: '600/260' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 22, fontWeight: 900, color: primaryColor }}>
                {money(selectedProperty.price, { fromCurrency: selectedProperty.currency, showOriginal: true })}
                {selectedProperty.listing_type === 'rent' && <span style={{ fontSize: 13, fontWeight: 500 }}> /mo</span>}
              </div>
              <Badge status={selectedProperty.listing_type === 'rent' ? 'rent' : 'sale'}>
                {selectedProperty.listing_type === 'rent' ? 'For Rent' : 'For Sale'}
              </Badge>
            </div>
            <div style={{ fontSize: 13.5, color: '#64748b', marginBottom: 14 }}>
              📍 {selectedProperty.location || selectedProperty.address}
            </div>
            <p style={{ fontSize: 14, color: '#334155', lineHeight: 1.6, marginBottom: 20 }}>
              {selectedProperty.description || 'Exclusive property offered with verified title and advisor consultation.'}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <Button
                variant="primary"
                style={{ flex: 1, background: primaryColor }}
                onClick={() => {
                  const p = selectedProperty;
                  setSelectedProperty(null);
                  setInquiryModalProp(p);
                }}
              >
                Inquire on this Listing
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
