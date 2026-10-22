import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, CardHead, Button, Avatar, Tabs, Badge, PageLoading } from '../components/ui.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';

export default function AgencySettings() {
  const toast = useToast();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('identity');
  const [saving, setSaving] = useState(false);

  // Profile data from organizations
  const [profile, setProfile] = useState({
    name: '',
    slug: '',
    email: '',
    phone: '',
    city: '',
    address: '',
    website: '',
    logo_url: '',
    featured_until: null,
    status: 'active',
  });

  // Branding settings from settings table (key: 'branding')
  const [branding, setBranding] = useState({
    primaryColor: '#0066ff',
    secondaryColor: '#5c6b8c',
    tagline: 'Premier Real Estate Brokerage',
    aboutText: '',
    metaDescription: '',
  });

  // Landing page overrides (key: 'landing_page')
  const [landing, setLanding] = useState({
    heroBadge: '★ Verified Brokerage',
    heroHeading: '',
    heroDescription: '',
    ctaText: 'Explore Properties',
    ctaLink: '#properties',
    showDevelopments: true,
    showTestimonials: true,
    showPartners: true,
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [profileRes, settingsRes] = await Promise.all([
        api.get('/tenant/profile'),
        api.get('/settings'),
      ]);

      if (profileRes) {
        setProfile({
          name: profileRes.name || '',
          slug: profileRes.slug || '',
          email: profileRes.email || '',
          phone: profileRes.phone || '',
          city: profileRes.city || '',
          address: profileRes.address || '',
          website: profileRes.website || '',
          logo_url: profileRes.logo_url || '',
          featured_until: profileRes.featured_until || null,
          status: profileRes.status || 'active',
        });
      }

      if (settingsRes?.branding) {
        setBranding((prev) => ({ ...prev, ...settingsRes.branding }));
      } else if (profileRes?.name) {
        setBranding((prev) => ({
          ...prev,
          aboutText: `${profileRes.name} is a leading real estate advisory and brokerage firm specializing in residential and commercial properties.`,
        }));
      }

      if (settingsRes?.landing_page) {
        const lp = settingsRes.landing_page;
        setLanding((prev) => ({
          ...prev,
          heroBadge: lp.hero?.badge || prev.heroBadge,
          heroHeading: lp.hero?.heading || (profileRes?.name ? `Find Your Next Home with ${profileRes.name}` : ''),
          heroDescription: lp.hero?.description || prev.heroDescription,
          ctaText: lp.hero?.cta_text || prev.ctaText,
          ctaLink: lp.hero?.cta_link || prev.ctaLink,
          showDevelopments: lp.developments?.enabled ?? true,
          showTestimonials: lp.testimonials_section?.enabled ?? true,
          showPartners: lp.partners_section?.enabled ?? true,
        }));
      }
    } catch (err) {
      toast.error('Failed to load agency settings: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const saveIdentity = async (e) => {
    if (e) e.preventDefault();
    if (!profile.name.trim()) return toast.error('Agency name is required');
    if (!profile.email.trim()) return toast.error('Agency email is required');

    try {
      setSaving(true);
      const updated = await api.put('/tenant/profile', {
        name: profile.name.trim(),
        phone: profile.phone.trim(),
        email: profile.email.trim(),
        city: profile.city.trim(),
        address: profile.address.trim(),
        website: profile.website.trim(),
        logo_url: profile.logo_url.trim(),
      });
      setProfile((prev) => ({ ...prev, ...updated }));
      toast.success('Agency identity saved successfully');
    } catch (err) {
      toast.error('Failed to update identity: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveBranding = async (e) => {
    if (e) e.preventDefault();
    try {
      setSaving(true);
      await api.put('/settings/branding', { value: branding });
      toast.success('Branding and theme saved successfully');
    } catch (err) {
      toast.error('Failed to update branding: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveLanding = async (e) => {
    if (e) e.preventDefault();
    try {
      setSaving(true);
      const payload = {
        hero: {
          badge: landing.heroBadge,
          heading: landing.heroHeading,
          description: landing.heroDescription,
          cta_text: landing.ctaText,
          cta_link: landing.ctaLink,
        },
        developments: { enabled: landing.showDevelopments },
        testimonials_section: { enabled: landing.showTestimonials },
        partners_section: { enabled: landing.showPartners },
      };
      await api.put('/settings/landing_page', { value: payload });
      toast.success('Landing page overrides saved successfully');
    } catch (err) {
      toast.error('Failed to update landing page: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading />;

  const isFeatured = Boolean(profile.featured_until && new Date(profile.featured_until) > new Date());
  const publicAgencyUrl = profile.slug ? `/agency/${profile.slug}` : null;

  const tabs = [
    { value: 'identity', label: 'Agency Identity' },
    { value: 'branding', label: 'Theme & Colors' },
    { value: 'landing', label: 'Public Portal Overrides' },
    { value: 'featured', label: 'Featured Boost Status' },
  ];

  return (
    <Layout
      title="Agency Branding & Public Presence"
      actions={
        publicAgencyUrl ? (
          <a
            href={publicAgencyUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-outline"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon name="externalLink" size={15} />
            <span>View Public Agency Page</span>
          </a>
        ) : null
      }
    >
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {/* ── TAB 1: IDENTITY & PROFILE ── */}
      {tab === 'identity' && (
        <div style={{ maxWidth: 840 }}>
          <Card>
            <CardHead
              title="Brokerage Identity & Contact Information"
              sub="These details appear on your public directory listing, client emails, and official documents"
            />
            <form onSubmit={saveIdentity}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 24, padding: '16px 20px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
                <Avatar src={profile.logo_url} name={profile.name} size={68} square />
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>Agency Logo</div>
                  <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>Enter the public image URL for your brokerage logo. Transparent PNG or SVG recommended.</div>
                  <input
                    type="url"
                    placeholder="https://example.com/logo.png"
                    value={profile.logo_url}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (/[\r\n\t]/.test(raw) || raw.length > 2048) {
                        toast.error('Invalid URL: Multi-line text or excessively long inputs are not supported.');
                        return;
                      }
                      setProfile({ ...profile, logo_url: raw.trim() });
                    }}
                    onPaste={(e) => {
                      const text = e.clipboardData?.getData('text') || '';
                      if (/[\r\n\t]/.test(text) || text.length > 2048) {
                        e.preventDefault();
                        toast.error('Invalid URL: Multi-line text cannot be pasted as an image URL.');
                      }
                    }}
                    style={{ maxWidth: 460, width: '100%' }}
                  />
                </div>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label>Agency Legal Name *</label>
                  <input
                    required
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    placeholder="e.g. Skyline Realty Partners"
                  />
                </div>
                <div className="field">
                  <label>Public URL Slug</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      disabled
                      value={profile.slug}
                      style={{ background: '#f1f5f9', cursor: 'not-allowed', fontFamily: 'monospace' }}
                    />
                  </div>
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>Slug is your unique marketplace path: /agency/{profile.slug}</div>
                </div>
                <div className="field">
                  <label>Official Brokerage Email *</label>
                  <input
                    type="email"
                    required
                    value={profile.email}
                    onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                    placeholder="contact@agency.com"
                  />
                </div>
                <div className="field">
                  <label>Primary Phone Number</label>
                  <input
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    placeholder="+1 (555) 234-5678"
                  />
                </div>
                <div className="field">
                  <label>City / Metropolitan Region</label>
                  <input
                    value={profile.city}
                    onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                    placeholder="e.g. San Francisco, CA"
                  />
                </div>
                <div className="field">
                  <label>Official Website</label>
                  <input
                    type="url"
                    value={profile.website}
                    onChange={(e) => setProfile({ ...profile, website: e.target.value })}
                    placeholder="https://agency.com"
                  />
                </div>
                <div className="field full">
                  <label>Headquarters Physical Address</label>
                  <input
                    value={profile.address}
                    onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                    placeholder="e.g. 500 Market Street, Suite 1200, San Francisco, CA 94105"
                  />
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Identity'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ── TAB 2: BRANDING & THEME ── */}
      {tab === 'branding' && (
        <div style={{ maxWidth: 880 }}>
          <Card>
            <CardHead
              title="Custom Theme & Color Palette"
              sub="Personalize the visual styling of your agency's dedicated public portal and directory badges"
            />
            <form onSubmit={saveBranding}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, marginBottom: 24 }}>
                <div className="field">
                  <label>Primary Brand Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="color"
                      value={branding.primaryColor || '#0066ff'}
                      onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })}
                      style={{ width: 48, height: 42, padding: 2, cursor: 'pointer', borderRadius: 8, border: '1px solid #cbd5e1' }}
                    />
                    <input
                      type="text"
                      value={branding.primaryColor || '#0066ff'}
                      onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })}
                      placeholder="#0066ff"
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Used for buttons, hero highlights, active badges, and links.</div>
                </div>

                <div className="field">
                  <label>Secondary Accent Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="color"
                      value={branding.secondaryColor || '#5c6b8c'}
                      onChange={(e) => setBranding({ ...branding, secondaryColor: e.target.value })}
                      style={{ width: 48, height: 42, padding: 2, cursor: 'pointer', borderRadius: 8, border: '1px solid #cbd5e1' }}
                    />
                    <input
                      type="text"
                      value={branding.secondaryColor || '#5c6b8c'}
                      onChange={(e) => setBranding({ ...branding, secondaryColor: e.target.value })}
                      placeholder="#5c6b8c"
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Used for subheadings, badges, and card borders.</div>
                </div>
              </div>

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Agency Tagline / Slogan</label>
                  <input
                    value={branding.tagline}
                    onChange={(e) => setBranding({ ...branding, tagline: e.target.value })}
                    placeholder="e.g. Elevating Residential & Commercial Real Estate Since 2012"
                  />
                </div>
                <div className="field full">
                  <label>About Us Overview (Public Biography)</label>
                  <textarea
                    rows={4}
                    value={branding.aboutText}
                    onChange={(e) => setBranding({ ...branding, aboutText: e.target.value })}
                    placeholder="Describe your firm's track record, specialties, regional coverage, and commitment to clients..."
                  />
                </div>
                <div className="field full">
                  <label>Search Engine (SEO) Meta Description</label>
                  <input
                    value={branding.metaDescription}
                    onChange={(e) => setBranding({ ...branding, metaDescription: e.target.value })}
                    placeholder="Short 150-160 character description used by Google and search engines..."
                  />
                </div>
              </div>

              {/* Live Preview Snippet */}
              <div style={{ marginTop: 24, padding: 20, background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: '#64748b', letterSpacing: '0.05em', marginBottom: 12 }}>
                  Live Color & Badge Preview
                </div>
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: 10,
                    padding: '18px 22px',
                    border: `1.5px solid ${branding.primaryColor || '#0066ff'}33`,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 8,
                        background: branding.primaryColor || '#0066ff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                      }}
                    >
                      <Icon name="building" size={22} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>{profile.name || 'Your Agency'}</div>
                      <div style={{ fontSize: 13, color: branding.secondaryColor || '#5c6b8c' }}>{branding.tagline || 'Premier Real Estate Brokerage'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <span
                      style={{
                        background: `${branding.primaryColor || '#0066ff'}15`,
                        color: branding.primaryColor || '#0066ff',
                        padding: '6px 14px',
                        borderRadius: 9999,
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      ★ Verified Broker
                    </span>
                    <button
                      type="button"
                      style={{
                        background: branding.primaryColor || '#0066ff',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '6px 16px',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'default',
                      }}
                    >
                      Contact Broker
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Theme & Branding'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ── TAB 3: LANDING PAGE OVERRIDES ── */}
      {tab === 'landing' && (
        <div style={{ maxWidth: 840 }}>
          <Card>
            <CardHead
              title="Public Portal Copy & Section Toggles"
              sub="Customize the hero banners, call-to-actions, and section visibility on your agency's public landing page"
            />
            <form onSubmit={saveLanding}>
              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Hero Badge Text</label>
                  <input
                    value={landing.heroBadge}
                    onChange={(e) => setLanding({ ...landing, heroBadge: e.target.value })}
                    placeholder="e.g. ★ Verified Agency Partner"
                  />
                </div>
                <div className="field full">
                  <label>Hero Main Headline</label>
                  <input
                    value={landing.heroHeading}
                    onChange={(e) => setLanding({ ...landing, heroHeading: e.target.value })}
                    placeholder={`e.g. Find Your Next Property with ${profile.name}`}
                  />
                </div>
                <div className="field full">
                  <label>Hero Subtitle / Description</label>
                  <textarea
                    rows={3}
                    value={landing.heroDescription}
                    onChange={(e) => setLanding({ ...landing, heroDescription: e.target.value })}
                    placeholder="Browse curated residential homes, prime commercial investments, and luxury developments with our certified advisors..."
                  />
                </div>
                <div className="field">
                  <label>Hero Action Button Text</label>
                  <input
                    value={landing.ctaText}
                    onChange={(e) => setLanding({ ...landing, ctaText: e.target.value })}
                    placeholder="e.g. Explore Our Properties"
                  />
                </div>
                <div className="field">
                  <label>Hero Action Button Link</label>
                  <input
                    value={landing.ctaLink}
                    onChange={(e) => setLanding({ ...landing, ctaLink: e.target.value })}
                    placeholder="#properties or #contact"
                  />
                </div>
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 14, marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
                Section Visibility Toggles
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={landing.showDevelopments}
                    onChange={(e) => setLanding({ ...landing, showDevelopments: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13 }}>Development Projects</strong>
                    <div className="muted" style={{ fontSize: 11 }}>Showcase off-plan & multi-unit projects</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={landing.showTestimonials}
                    onChange={(e) => setLanding({ ...landing, showTestimonials: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13 }}>Client Reviews</strong>
                    <div className="muted" style={{ fontSize: 11 }}>Display approved client feedback</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={landing.showPartners}
                    onChange={(e) => setLanding({ ...landing, showPartners: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13 }}>Partners Carousel</strong>
                    <div className="muted" style={{ fontSize: 11 }}>Display partner institutions</div>
                  </div>
                </label>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Portal Overrides'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ── TAB 4: FEATURED BOOST STATUS ── */}
      {tab === 'featured' && (
        <div style={{ maxWidth: 840 }}>
          <Card>
            <CardHead
              title="Marketplace Featured Placement"
              sub="Boost your agency's visibility across the platform directory and property listings"
            />
            <div
              style={{
                padding: '20px 22px',
                borderRadius: 12,
                background: isFeatured ? 'linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)' : '#f8fafc',
                border: isFeatured ? '1.5px solid #eab308' : '1px solid #e2e8f0',
                marginBottom: 24,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 20 }}>{isFeatured ? '⭐' : '⚪'}</span>
                  <strong style={{ fontSize: 18, color: isFeatured ? '#854d0e' : '#334155' }}>
                    {isFeatured ? 'Featured Agency Placement Active' : 'Standard Directory Listing'}
                  </strong>
                </div>
                <p style={{ margin: 0, fontSize: 14, color: isFeatured ? '#713f12' : '#64748b', maxWidth: 520 }}>
                  {isFeatured
                    ? `Your agency is boosted to the top of the Agencies Directory and highlighted across property cards until ${new Date(profile.featured_until).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}.`
                    : 'Upgrade to a Featured Placement to be pinned to the top of the public agencies marketplace, receive glowing gold badges, and maximize inbound client inquiries.'}
                </p>
              </div>
              <div>
                <Badge status={isFeatured ? 'active' : 'default'} style={{ padding: '6px 14px', fontSize: 13 }}>
                  {isFeatured ? 'BOOSTED' : 'STANDARD'}
                </Badge>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 16, marginBottom: 24 }}>
              <div style={{ padding: 16, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0066ff', fontWeight: 800, marginBottom: 6 }}>
                  <Icon name="trendUp" size={18} />
                  <span>Top Marketplace Ranking</span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Appears at the very top of the /agencies directory with priority search ranking.
                </div>
              </div>

              <div style={{ padding: 16, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#eab308', fontWeight: 800, marginBottom: 6 }}>
                  <Icon name="star" size={18} />
                  <span>Verified Gold Badge</span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Glowing "⭐ Featured Brokerage" trust badge on all property listings and profile cards.
                </div>
              </div>

              <div style={{ padding: 16, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#10b981', fontWeight: 800, marginBottom: 6 }}>
                  <Icon name="target" size={18} />
                  <span>Inquiry Surge</span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Featured agencies report up to 3.4x more direct buyer and seller contact submissions.
                </div>
              </div>
            </div>

            <div style={{ padding: 16, background: '#eff6ff', borderRadius: 10, border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <strong style={{ color: '#1e40af', fontSize: 14 }}>Need to extend or activate a Featured Placement?</strong>
                <div style={{ color: '#1d4ed8', fontSize: 13, marginTop: 2 }}>
                  Featured placements are managed via platform billing packages. Contact platform administration or request an invoice.
                </div>
              </div>
              <a href="/billing" className="btn btn-sm btn-primary" style={{ whiteSpace: 'nowrap' }}>
                Manage Subscription
              </a>
            </div>
          </Card>
        </div>
      )}
    </Layout>
  );
}
