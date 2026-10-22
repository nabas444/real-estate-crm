import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import { Card, CardHead, Button, Avatar, Tabs, Badge, PageLoading } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useAuth, can } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { label as fmtLabel } from '../format.js';
import ReviewModerationTab from '../components/ReviewModerationTab.jsx';
import PartnersTab from '../components/PartnersTab.jsx';
import NotificationsTab from '../components/NotificationsTab.jsx';

export default function Settings() {
  const toast = useToast();
  const { user, setUser, logout } = useAuth();
  const isManager = can(user, 'admin', 'manager');
  const [tab, setTab] = useState('profile');

  // Profile
  const [profile, setProfile] = useState({ name: user?.name || '', phone: user?.phone || '', title: user?.title || '' });
  // Password
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  // Agency settings
  const [settings, setSettings] = useState(null);

  useEffect(() => { setProfile({ name: user?.name || '', phone: user?.phone || '', title: user?.title || '' }); }, [user]);
  useEffect(() => { if (isManager) api.get('/settings').then(setSettings); }, [isManager]);

  const saveProfile = async () => {
    if (!profile.name.trim()) return toast.error('Name is required');
    try {
      const updated = await api.put('/auth/me', profile);
      setUser((prev) => ({ ...prev, ...updated }));
      toast.success('Profile saved');
    } catch (e) { toast.error(e.message); }
  };

  const onAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const updated = await api.upload('/files/avatar', fd);
      setUser((prev) => ({ ...prev, ...updated }));
      toast.success('Photo updated');
    } catch (err) { toast.error(err.message); }
  };

  const savePassword = async () => {
    if (pw.new_password.length < 10) return toast.error('New password must be at least 10 characters');
    if (pw.new_password !== pw.confirm) return toast.error('Passwords do not match');
    try {
      await api.put('/auth/password', { current_password: pw.current_password, new_password: pw.new_password });
      setPw({ current_password: '', new_password: '', confirm: '' });
      toast.success('Password updated');
    } catch (e) { toast.error(e.message); }
  };

  const handleLogoutAllDevices = async () => {
    if (!window.confirm('Are you sure you want to log out of all active sessions across all devices?')) return;
    try {
      await api.post('/auth/logout-all');
      toast.success('All sessions revoked. Redirecting to login...');
      setTimeout(() => logout(), 800);
    } catch (e) {
      toast.error(e.message || 'Failed to revoke sessions');
    }
  };

  const tabs = [
    { value: 'profile', label: 'Profile' },
    { value: 'security', label: 'Security' },
    { value: 'notifications', label: 'Notifications' },
    ...(isManager
      ? [
          { value: 'agency', label: 'Agency' },
          { value: 'landing', label: 'Landing Page' },
          { value: 'reviews', label: 'Reviews & Moderation' },
          { value: 'partners', label: 'Partners' },
        ]
      : []),
  ];

  return (
    <Layout title="Settings">
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'profile' && (
        <Card style={{ maxWidth: 720 }}>
          <CardHead title="Your Profile" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
            <Avatar src={user?.avatar_url} name={user?.name} size={72} />
            <div>
              <label className="btn ghost sm" style={{ cursor: 'pointer' }}>
                <Icon name="camera" size={14} /> Change photo
                <input type="file" accept="image/*" hidden onChange={onAvatar} />
              </label>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>JPG or PNG, square works best.</div>
            </div>
          </div>
          <div className="form-grid">
            <div className="field"><label>Full name</label><input value={profile.name} onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))} /></div>
            <div className="field"><label>Email</label><input value={user?.email || ''} disabled /></div>
            <div className="field"><label>Phone</label><input value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} /></div>
            <div className="field"><label>Job title</label><input value={profile.title} onChange={(e) => setProfile((p) => ({ ...p, title: e.target.value }))} /></div>
            <div className="field"><label>Role</label><div style={{ paddingTop: 6 }}><Badge status={user?.role === 'admin' ? 'negotiation' : 'viewing'}>{fmtLabel(user?.role)}</Badge></div></div>
          </div>
          <div style={{ marginTop: 18 }}><Button variant="primary" icon="check" onClick={saveProfile}>Save changes</Button></div>
        </Card>
      )}

      {tab === 'security' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 560 }}>
          <Card>
            <CardHead title="Change Password" />
            <div className="form-grid">
              <div className="field full"><label>Current password</label><input type="password" value={pw.current_password} onChange={(e) => setPw((p) => ({ ...p, current_password: e.target.value }))} /></div>
              <div className="field"><label>New password</label><input type="password" value={pw.new_password} onChange={(e) => setPw((p) => ({ ...p, new_password: e.target.value }))} /></div>
              <div className="field"><label>Confirm new password</label><input type="password" value={pw.confirm} onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} /></div>
            </div>
            <div style={{ marginTop: 18 }}><Button variant="primary" icon="key" onClick={savePassword}>Update password</Button></div>
          </Card>

          <Card>
            <CardHead title="Active Sessions & Devices" />
            <p style={{ fontSize: 13.5, color: 'var(--muted, #64748b)', margin: '0 0 16px', lineHeight: 1.5 }}>
              If you suspect unapproved access or lost a device, you can instantly revoke all active logins across all browsers and phones.
            </p>
            <Button
              variant="outline"
              icon="logout"
              onClick={handleLogoutAllDevices}
              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
            >
              Log Out All Devices
            </Button>
          </Card>
        </div>
      )}

      {tab === 'notifications' && <NotificationsTab />}

      {tab === 'agency' && (!settings ? <PageLoading /> : (
        <AgencyForm settings={settings} onSaved={(s) => setSettings(s)} />
      ))}

      {tab === 'landing' && (!settings ? <PageLoading /> : (
        <LandingPageConfigForm settings={settings} onSaved={(s) => setSettings(s)} />
      ))}

      {tab === 'reviews' && <ReviewModerationTab />}

      {tab === 'partners' && <PartnersTab />}
    </Layout>

  );
}

function AgencyForm({ settings, onSaved }) {
  const toast = useToast();
  const [company, setCompany] = useState({ name: '', office: '', email: '', phone: '', address: '', ...(settings.company || {}) });
  const [currency, setCurrency] = useState({ code: 'USD', symbol: '$', ...(settings.currency || {}) });
  const setC = (k, v) => setCompany((c) => ({ ...c, [k]: v }));

  const save = async () => {
    try {
      await api.put('/settings/company', { value: company });
      await api.put('/settings/currency', { value: currency });
      toast.success('Agency settings saved');
      onSaved({ ...settings, company, currency });
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Card style={{ maxWidth: 720 }}>
      <CardHead title="Agency Details" sub="Shown across the CRM and on documents" />
      <div className="form-grid">
        <div className="field"><label>Company name</label><input value={company.name} onChange={(e) => setC('name', e.target.value)} /></div>
        <div className="field"><label>Office</label><input value={company.office} onChange={(e) => setC('office', e.target.value)} /></div>
        <div className="field"><label>Email</label><input value={company.email} onChange={(e) => setC('email', e.target.value)} /></div>
        <div className="field"><label>Phone</label><input value={company.phone} onChange={(e) => setC('phone', e.target.value)} /></div>
        <div className="field full"><label>Address</label><input value={company.address} onChange={(e) => setC('address', e.target.value)} /></div>
        <div className="field"><label>Currency code</label><input value={currency.code} onChange={(e) => setCurrency((c) => ({ ...c, code: e.target.value }))} /></div>
        <div className="field"><label>Currency symbol</label><input value={currency.symbol} onChange={(e) => setCurrency((c) => ({ ...c, symbol: e.target.value }))} /></div>
      </div>
      <div style={{ marginTop: 18 }}><Button variant="primary" icon="check" onClick={save}>Save settings</Button></div>
    </Card>
  );
}

function LandingPageConfigForm({ settings, onSaved }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const getInitialState = () => {
    const initialLanding = settings.landing_page || {};
    let initialSocial = initialLanding.social || settings.social;
    if (initialSocial && !Array.isArray(initialSocial) && typeof initialSocial === 'object') {
      const vals = Object.values(initialSocial);
      if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null) {
        initialSocial = vals;
      }
    }
    if (!Array.isArray(initialSocial) || initialSocial.length === 0) {
      initialSocial = [
        { platform: 'facebook', name: 'Facebook', url: 'https://facebook.com/natstonehomes', visible: true, order: 1 },
        { platform: 'linkedin', name: 'LinkedIn', url: 'https://linkedin.com/company/natstonehomes', visible: true, order: 2 },
        { platform: 'tiktok', name: 'TikTok', url: 'https://tiktok.com/@natstonehomes', visible: true, order: 3 },
        { platform: 'instagram', name: 'Instagram', url: 'https://instagram.com/natstonehomes', visible: true, order: 4 },
        { platform: 'telegram', name: 'Telegram', url: 'https://t.me/natstonehomes', visible: true, order: 5 },
        { platform: 'youtube', name: 'YouTube', url: 'https://youtube.com/@natstonehomes', visible: true, order: 6 },
      ];
    }

    return {
      hero: {
        badge: initialLanding.hero?.badge ?? '★ Verified Residential & Commercial Properties',
        heading: initialLanding.hero?.heading ?? "Find a Place You'll Love with NATSTONE HOMES",
        description: initialLanding.hero?.description ?? 'Browse vetted homes, luxury apartments, commercial developments, and investment properties with full transparency and expert advisor guidance.',
        cta_text: initialLanding.hero?.cta_text ?? 'Explore Properties',
        cta_link: initialLanding.hero?.cta_link ?? '#properties',
        show_analytics: initialLanding.hero?.show_analytics ?? true,
      },
      stats: Array.isArray(initialLanding.stats) && initialLanding.stats.length > 0 ? initialLanding.stats : [
        { id: 'curated_listings', title: 'Curated Listings', source: 'active_listings', prefix: '', suffix: '+', custom_val: '', visible: true, animate: true },
        { id: 'client_satisfaction', title: 'Client Satisfaction', source: 'client_satisfaction', prefix: '', suffix: '%', custom_val: 98, visible: true, animate: true },
        { id: 'specialist_agents', title: 'Specialist Agents', source: 'active_agents', prefix: '', suffix: '', custom_val: '', visible: true, animate: true },
        { id: 'transactions_closed', title: 'Transactions Closed', source: 'transacted_value', prefix: '$', suffix: '+', custom_val: '', visible: true, animate: true },
      ],
      analytics: {
        enabled: initialLanding.analytics?.enabled ?? true,
        show_map: initialLanding.analytics?.show_map ?? true,
        show_chart: initialLanding.analytics?.show_chart ?? true,
        default_range: initialLanding.analytics?.default_range ?? '30d',
        default_metric: initialLanding.analytics?.default_metric ?? 'inquiries',
        show_density: initialLanding.analytics?.show_density ?? true,
      },
      social: initialSocial,
      agencyLocation: {
        name: initialLanding.agency_location?.name ?? 'NATSTONE HOMES Agency Location',
        address: initialLanding.agency_location?.address ?? (settings.company?.address || '100 Downtown Plaza, Suite 400'),
        latitude: initialLanding.agency_location?.latitude ?? 38.9072,
        longitude: initialLanding.agency_location?.longitude ?? -77.0369,
        show_map: initialLanding.agency_location?.show_map ?? true,
      },
      multiTenant: {
        enabled: initialLanding.multi_tenant?.enabled ?? true,
        label: initialLanding.multi_tenant?.label ?? 'MULTI-TENANT SOLUTION',
        heading: initialLanding.multi_tenant?.heading ?? 'Manage Your Own Real Estate Agency',
        description:
          initialLanding.multi_tenant?.description ??
          'Run your properties, manage your agents and staff, track your clients, and control your entire real-estate operation from one powerful platform. NATSTONE HOMES provides a dedicated multi-tenant environment designed around your agency.',
        cta_text: initialLanding.multi_tenant?.cta_text ?? 'Contact Us for Agency Setup',
        cta_link: initialLanding.multi_tenant?.cta_link ?? '#contact',
        show_illustration: initialLanding.multi_tenant?.show_illustration ?? true,
      },
      partnersSection: {
        enabled: initialLanding.partners_section?.enabled ?? true,
        label: initialLanding.partners_section?.label ?? 'OUR PARTNERS',
        heading: initialLanding.partners_section?.heading ?? 'Trusted Partners & Agencies',
        auto_scroll: initialLanding.partners_section?.auto_scroll ?? true,
        speed_seconds: initialLanding.partners_section?.speed_seconds ?? 35,
      },
      testimonialsSection: {
        enabled: initialLanding.testimonials_section?.enabled ?? true,
        label: initialLanding.testimonials_section?.label ?? 'TESTIMONIALS',
        heading: initialLanding.testimonials_section?.heading ?? 'What Our Clients Say',
        auto_rotate: initialLanding.testimonials_section?.auto_rotate ?? true,
        rotation_interval_ms: initialLanding.testimonials_section?.rotation_interval_ms ?? 6000,
        allow_public_submission: initialLanding.testimonials_section?.allow_public_submission ?? true,
      },
    };
  };

  const [form, setForm] = useState(getInitialState);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);

  const setFormWithHistory = (updater) => {
    setPast((p) => [...p.slice(-40), form]);
    setFuture([]);
    setForm(updater);
  };

  const undo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [form, ...f]);
    setForm(previous);
    toast.info('Undo: reverted previous modification');
  };

  const redo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, form]);
    setForm(next);
    toast.info('Redo: re-applied modification');
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [past, future, form]);

  const updateField = (section, field, val) => {
    setFormWithHistory((prev) => ({
      ...prev,
      [section]: { ...prev[section], [field]: val },
    }));
  };

  const updateStat = (index, field, val) => {
    setFormWithHistory((prev) => {
      const nextStats = prev.stats.map((s, idx) => (idx === index ? { ...s, [field]: val } : s));
      return { ...prev, stats: nextStats };
    });
  };

  const updateSocial = (index, field, val) => {
    setFormWithHistory((prev) => {
      const nextSocial = prev.social.map((s, idx) => (idx === index ? { ...s, [field]: val } : s));
      return { ...prev, social: nextSocial };
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        hero: form.hero,
        stats: form.stats,
        analytics: form.analytics,
        social: form.social,
        agency_location: form.agencyLocation,
        multi_tenant: form.multiTenant,
        partners_section: form.partnersSection,
        testimonials_section: form.testimonialsSection,
      };
      await api.put('/settings/landing_page', { value: payload });
      await api.put('/settings/social', { value: form.social });
      toast.success('Landing page configuration saved!');
      onSaved({ ...settings, landing_page: payload, social: form.social });
    } catch (e) {
      toast.error(e.message || 'Failed to save landing page settings');
    } finally {
      setSaving(false);
    }
  };

  const { hero, stats, analytics, social, agencyLocation, multiTenant, partnersSection, testimonialsSection } = form;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 880, width: '100%' }}>
      {/* Sticky Top Action Bar for Undo / Redo / Save */}
      <div className="settings-sticky-top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 800, fontSize: 14, color: '#1e293b' }}>
            Portal Configuration
          </span>
          {past.length > 0 && (
            <span
              style={{
                fontSize: 11.5,
                background: '#eff6ff',
                color: '#2563eb',
                padding: '2px 8px',
                borderRadius: 12,
                fontWeight: 600,
              }}
            >
              {past.length} edit{past.length > 1 ? 's' : ''} in history
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button
            variant="outline"
            size="sm"
            icon="undo"
            onClick={undo}
            disabled={past.length === 0}
            title="Undo last change (Ctrl+Z)"
          >
            Undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon="redo"
            onClick={redo}
            disabled={future.length === 0}
            title="Redo change (Ctrl+Y)"
          >
            Redo
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon="check"
            disabled={saving}
            onClick={save}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </div>
      </div>

      {/* Hero Section Card */}
      <Card>
        <CardHead title="Hero Section Configuration" sub="Customize hero text, headline, and live visual layer" />
        <div className="form-grid">
          <div className="field full">
            <label>Badge Announcement</label>
            <input value={hero.badge} onChange={(e) => updateField('hero', 'badge', e.target.value)} />
          </div>
          <div className="field full">
            <label>Main Heading</label>
            <input value={hero.heading} onChange={(e) => updateField('hero', 'heading', e.target.value)} />
          </div>
          <div className="field full">
            <label>Subtitle / Description</label>
            <textarea rows={2} value={hero.description} onChange={(e) => updateField('hero', 'description', e.target.value)} />
          </div>
          <div className="field">
            <label>CTA Button Text</label>
            <input value={hero.cta_text} onChange={(e) => updateField('hero', 'cta_text', e.target.value)} />
          </div>
          <div className="field">
            <label>CTA Button Target Link</label>
            <input value={hero.cta_link} onChange={(e) => updateField('hero', 'cta_link', e.target.value)} />
          </div>
          <div className="field full">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={hero.show_analytics}
                onChange={(e) => updateField('hero', 'show_analytics', e.target.checked)}
              />
              <span>Integrate Live Market Analytics / Visual Map into the Hero</span>
            </label>
          </div>
        </div>
      </Card>

      {/* Dynamic Statistics Card */}
      <Card>
        <CardHead
          title="Dynamic Landing Page Statistics"
          sub="Configured stats connect to genuine database data and trigger animated counters"
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {stats.map((s, idx) => (
            <div
              key={s.id || idx}
              className="settings-stat-row"
            >
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                  Stat Title
                </label>
                <input
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0dced', fontSize: 13 }}
                  value={s.title}
                  onChange={(e) => updateStat(idx, 'title', e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                  Data Source (Real DB)
                </label>
                <select
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0dced', fontSize: 13, background: '#fff' }}
                  value={s.source}
                  onChange={(e) => updateStat(idx, 'source', e.target.value)}
                >
                  <option value="active_listings">Active Listings (Published Available)</option>
                  <option value="total_listings">Total Listings (All Published)</option>
                  <option value="active_agents">Active Specialists / Agents</option>
                  <option value="transacted_value">Total Transacted Value (Closed Deals)</option>
                  <option value="properties_transacted">Transacted Properties (Sold/Rented)</option>
                  <option value="deals_closed">Deals Closed (Closed Won)</option>
                  <option value="happy_clients">Happy Clients (Clients in CRM)</option>
                  <option value="client_satisfaction">Client Satisfaction %</option>
                  <option value="custom">Custom Static Fallback</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                  Prefix
                </label>
                <input
                  placeholder="$"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0dced', fontSize: 13 }}
                  value={s.prefix || ''}
                  onChange={(e) => updateStat(idx, 'prefix', e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                  Suffix
                </label>
                <input
                  placeholder="+, %, M+"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0dced', fontSize: 13 }}
                  value={s.suffix || ''}
                  onChange={(e) => updateStat(idx, 'suffix', e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                  Rating / Custom Val
                </label>
                <input
                  placeholder="Optional"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0dced', fontSize: 13 }}
                  value={s.custom_val ?? ''}
                  onChange={(e) => updateStat(idx, 'custom_val', e.target.value)}
                />
              </div>

              <div className="stat-checks" style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 16 }}>
                <label className="checkbox" style={{ fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={s.visible !== false}
                    onChange={(e) => updateStat(idx, 'visible', e.target.checked)}
                  />
                  <span>Show</span>
                </label>
                <label className="checkbox" style={{ fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={s.animate !== false}
                    onChange={(e) => updateStat(idx, 'animate', e.target.checked)}
                  />
                  <span>Animate</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Market Analytics Settings */}
      <Card>
        <CardHead title="Market Analytics &amp; Map Settings" sub="Control the public analytics visualization and chart settings" />
        <div className="form-grid">
          <div className="field">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                type="checkbox"
                checked={analytics.enabled}
                onChange={(e) => updateField('analytics', 'enabled', e.target.checked)}
              />
              <span>Enable Analytics Section</span>
            </label>
          </div>
          <div className="field">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                type="checkbox"
                checked={analytics.show_map}
                onChange={(e) => updateField('analytics', 'show_map', e.target.checked)}
              />
              <span>Show Geographic Property Map</span>
            </label>
          </div>
          <div className="field">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={analytics.show_chart}
                onChange={(e) => updateField('analytics', 'show_chart', e.target.checked)}
              />
              <span>Show Market Activity Trend Chart</span>
            </label>
          </div>
          <div className="field">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={analytics.show_density}
                onChange={(e) => updateField('analytics', 'show_density', e.target.checked)}
              />
              <span>Show Market Activity / Density Badges</span>
            </label>
          </div>
          <div className="field">
            <label>Default Time Range</label>
            <select
              value={analytics.default_range}
              onChange={(e) => updateField('analytics', 'default_range', e.target.value)}
            >
              <option value="7d">7 Days</option>
              <option value="30d">30 Days</option>
              <option value="90d">90 Days</option>
              <option value="1y">1 Year</option>
            </select>
          </div>
          <div className="field">
            <label>Default Activity Metric</label>
            <select
              value={analytics.default_metric}
              onChange={(e) => updateField('analytics', 'default_metric', e.target.value)}
            >
              <option value="inquiries">Property Inquiries</option>
              <option value="new_listings">New Listings</option>
              <option value="transactions">Transactions</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Social Media Links */}
      <Card>
        <CardHead title="Social Media Footer Icons" sub="Configurable channels displayed with official brand micro-interactions" />
        <div className="settings-social-grid">
          {social.map((item, idx) => (
            <div
              key={item.platform}
              style={{
                background: '#faf9fd',
                border: '1px solid #eeebf8',
                borderRadius: 12,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 800, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Icon name={item.platform} size={15} /> {item.name}
                </span>
                <label className="checkbox" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={item.visible !== false}
                    onChange={(e) => updateSocial(idx, 'visible', e.target.checked)}
                  />
                  <span>Show</span>
                </label>
              </div>
              <input
                placeholder={`https://${item.platform}.com/...`}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e0dced', fontSize: 12.5 }}
                value={item.url || ''}
                onChange={(e) => updateSocial(idx, 'url', e.target.value)}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* Agency Location Map Settings */}
      <Card>
        <CardHead title="Agency Location in Footer" sub="Interactive map and address display in the public footer" />
        <div className="form-grid">
          <div className="field full">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={agencyLocation.show_map}
                onChange={(e) => updateField('agencyLocation', 'show_map', e.target.checked)}
              />
              <span>Show Agency Map in Footer</span>
            </label>
          </div>
          <div className="field full">
            <label>Marker Title / Office Name</label>
            <input
              value={agencyLocation.name}
              onChange={(e) => updateField('agencyLocation', 'name', e.target.value)}
            />
          </div>
          <div className="field full">
            <label>Physical Address</label>
            <input
              value={agencyLocation.address}
              onChange={(e) => updateField('agencyLocation', 'address', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Latitude (Coordinates)</label>
            <input
              type="number"
              step="any"
              value={agencyLocation.latitude}
              onChange={(e) => updateField('agencyLocation', 'latitude', parseFloat(e.target.value) || 0)}
            />
          </div>
          <div className="field">
            <label>Longitude (Coordinates)</label>
            <input
              type="number"
              step="any"
              value={agencyLocation.longitude}
              onChange={(e) => updateField('agencyLocation', 'longitude', parseFloat(e.target.value) || 0)}
            />
          </div>
        </div>
      </Card>

      {/* Multi-Tenant Real Estate Agency Solution Configuration */}
      <Card>
        <CardHead
          title="Multi-Tenant Agency Section"
          sub="Configure multi-agency CRM value proposition, heading, and call to action"
        />
        <div className="form-grid">
          <div className="field full">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={multiTenant.enabled}
                onChange={(e) => updateField('multiTenant', 'enabled', e.target.checked)}
              />
              <span>Enable Multi-Tenant Agency Solution Section</span>
            </label>
          </div>
          <div className="field">
            <label>Small Uppercase Label</label>
            <input
              value={multiTenant.label}
              onChange={(e) => updateField('multiTenant', 'label', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Section Heading</label>
            <input
              value={multiTenant.heading}
              onChange={(e) => updateField('multiTenant', 'heading', e.target.value)}
            />
          </div>
          <div className="field full">
            <label>Supporting Description</label>
            <textarea
              rows={3}
              value={multiTenant.description}
              onChange={(e) => updateField('multiTenant', 'description', e.target.value)}
            />
          </div>
          <div className="field">
            <label>CTA Button Text</label>
            <input
              value={multiTenant.cta_text}
              onChange={(e) => updateField('multiTenant', 'cta_text', e.target.value)}
            />
          </div>
          <div className="field">
            <label>CTA Target Link</label>
            <input
              value={multiTenant.cta_link}
              onChange={(e) => updateField('multiTenant', 'cta_link', e.target.value)}
            />
          </div>
        </div>
      </Card>

      {/* Partners Section Configuration */}
      <Card>
        <CardHead
          title="Partners & Agencies Section"
          sub="Configure the continuous infinite logo marquee presentation"
        />
        <div className="form-grid">
          <div className="field full">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={partnersSection.enabled}
                onChange={(e) => updateField('partnersSection', 'enabled', e.target.checked)}
              />
              <span>Enable Partners Section</span>
            </label>
          </div>
          <div className="field">
            <label>Small Uppercase Label</label>
            <input
              value={partnersSection.label}
              onChange={(e) => updateField('partnersSection', 'label', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Section Heading</label>
            <input
              value={partnersSection.heading}
              onChange={(e) => updateField('partnersSection', 'heading', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Auto-Scroll Marquee Speed (Seconds)</label>
            <input
              type="number"
              value={partnersSection.speed_seconds}
              onChange={(e) => updateField('partnersSection', 'speed_seconds', parseInt(e.target.value) || 35)}
            />
          </div>
        </div>
      </Card>

      {/* Testimonials Section Configuration */}
      <Card>
        <CardHead
          title="Testimonials & Review Carousel"
          sub="Configure client testimonial rotation, labels, and submission behavior"
        />
        <div className="form-grid">
          <div className="field full">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={testimonialsSection.enabled}
                onChange={(e) => updateField('testimonialsSection', 'enabled', e.target.checked)}
              />
              <span>Enable Testimonials Section</span>
            </label>
          </div>
          <div className="field">
            <label>Small Uppercase Label</label>
            <input
              value={testimonialsSection.label}
              onChange={(e) => updateField('testimonialsSection', 'label', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Section Heading</label>
            <input
              value={testimonialsSection.heading}
              onChange={(e) => updateField('testimonialsSection', 'heading', e.target.value)}
            />
          </div>
          <div className="field">
            <label>Auto-Rotation Interval (ms)</label>
            <input
              type="number"
              step="500"
              value={testimonialsSection.rotation_interval_ms}
              onChange={(e) => updateField('testimonialsSection', 'rotation_interval_ms', parseInt(e.target.value) || 6000)}
            />
          </div>
          <div className="field full">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={testimonialsSection.allow_public_submission}
                onChange={(e) => updateField('testimonialsSection', 'allow_public_submission', e.target.checked)}
              />
              <span>Allow Public Review Submission (All reviews require moderation)</span>
            </label>
          </div>
        </div>
      </Card>


      {/* Save Button */}
      <div className="settings-sticky-bottom-bar">
        <Button variant="primary" icon="check" onClick={save} disabled={saving} style={{ padding: '12px 32px', fontSize: 14 }}>
          {saving ? 'Saving Landing Page Settings…' : 'Save Landing Page Settings'}
        </Button>
      </div>
    </div>
  );
}

