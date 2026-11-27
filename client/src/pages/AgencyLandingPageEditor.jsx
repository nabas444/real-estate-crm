import { useEffect, useState, useRef } from 'react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { Card, CardHead, Button, Badge, PageLoading, Tabs } from '../components/ui.jsx';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { api, assetUrl, isValidUrl } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';

// ── Reusable Image Upload Field ─────────────────────────────────────────────
function ImageUploadField({ label, sub, value, onChange, category = 'section_background', entityId }) {
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState(null);
  const [previewError, setPreviewError] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setPreviewError(false);
  }, [value]);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('files', file);
      fd.append('entity_type', 'site_config');
      fd.append('entity_id', String(entityId || '1'));
      fd.append('category', category);

      const res = await api.upload('/files', fd);
      const uploadedUrl = Array.isArray(res) ? res[0]?.url : res?.url;
      if (uploadedUrl) {
        onChange(uploadedUrl);
        setPreviewError(false);
      }
    } catch (error) {
      setErr(error.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTextChange = (raw) => {
    if (!raw) {
      setErr(null);
      setPreviewError(false);
      onChange('');
      return;
    }

    // Check for multi-line pasted text (e.g., copied webpage content or prose)
    if (/[\r\n\t]/.test(raw) || raw.length > 2048) {
      setErr('Invalid URL: The input contains multiple lines or is too large. Please paste a direct image URL or use "Upload Image".');
      return;
    }

    const trimmed = raw.trim();
    if (!isValidUrl(trimmed)) {
      setErr('Please enter a valid URL (starting with http://, https://, or /uploads/...).');
    } else {
      setErr(null);
    }
    onChange(trimmed);
  };

  const handlePaste = (e) => {
    const text = e.clipboardData?.getData('text') || '';
    if (/[\r\n\t]/.test(text) || text.length > 2048) {
      e.preventDefault();
      setErr('Pasted content rejected: multi-line text or document content cannot be used as an image URL.');
    }
  };

  const hasValidUrl = value && typeof value === 'string' && isValidUrl(value) && !previewError;
  const safeSrc = hasValidUrl ? assetUrl(value) : '';

  return (
    <div className="field full" style={{ marginBottom: 18 }}>
      <label style={{ display: 'block', fontWeight: 700, marginBottom: 4 }}>{label}</label>
      {sub && <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>{sub}</div>}

      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        {hasValidUrl && safeSrc ? (
          <div style={{ position: 'relative', width: 140, height: 80, borderRadius: 8, overflow: 'hidden', border: '1px solid #cbd5e1', background: '#f1f5f9' }}>
            <img
              src={safeSrc}
              alt="Preview"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              onError={() => setPreviewError(true)}
            />
            <button
              type="button"
              onClick={() => { onChange(''); setErr(null); setPreviewError(false); }}
              style={{ position: 'absolute', top: 4, right: 4, background: 'rgba(0,0,0,0.65)', color: '#fff', border: 'none', borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}
              title="Remove image"
            >
              ×
            </button>
          </div>
        ) : (
          <div
            style={{
              width: 140,
              height: 80,
              borderRadius: 8,
              border: value ? '1px dashed #ef4444' : '2px dashed #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              color: value ? '#dc2626' : '#94a3b8',
              fontSize: 11,
              background: value ? '#fef2f2' : '#f8fafc',
              textAlign: 'center',
              padding: 6,
            }}
          >
            {value ? (
              <>
                <Icon name="alertTriangle" size={16} />
                <span style={{ marginTop: 2 }}>Invalid image URL</span>
              </>
            ) : (
              'No image'
            )}
          </div>
        )}

        <div style={{ flex: '1 1 200px', minWidth: 0, width: '100%' }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="https://... or click Upload Image"
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => handleTextChange(e.target.value)}
              onPaste={handlePaste}
              style={{ flex: 1, borderColor: err ? '#ef4444' : undefined }}
            />
            {value && (
              <button
                type="button"
                className="btn btn-outline sm"
                onClick={() => { onChange(''); setErr(null); setPreviewError(false); }}
                title="Clear field"
                style={{ color: '#64748b' }}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Icon name="upload" size={14} /> {uploading ? 'Uploading…' : 'Upload Image'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFile}
            />
          </div>
          {err && <div style={{ color: '#dc2626', fontSize: 12, marginTop: 4 }}>{err}</div>}
        </div>
      </div>
    </div>
  );
}

const CATEGORIES = [
  { id: 'all', label: 'All Sections' },
  { id: 'branding', label: 'Header & Brand' },
  { id: 'listings', label: 'Listings & Services' },
  { id: 'trust', label: 'About & Trust' },
  { id: 'contact', label: 'Contact & Footer' },
];

const TAB_CATEGORY_MAP = {
  nav: 'branding',
  theme: 'branding',
  social: 'branding',
  hero: 'listings',
  featured: 'listings',
  properties: 'listings',
  developments: 'listings',
  services: 'listings',
  cars_landing: 'listings',
  stats: 'trust',
  analytics: 'trust',
  agents: 'trust',
  about: 'trust',
  testimonials: 'trust',
  partners: 'trust',
  contact: 'contact',
  footer: 'contact',
};

export default function AgencyLandingPageEditor() {
  const toast = useToast();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [activeTab, setActiveTab] = useState('nav');
  const [tabCategory, setTabCategory] = useState('all');
  const [livePreviewOpen, setLivePreviewOpen] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);

  // Organization context
  const [org, setOrg] = useState(null);

  // Settings State Dict
  const [settings, setSettings] = useState({
    nav: {
      logo_url: '',
      brand_text: 'propertee',
      nav_links: [
        { label: 'Home', href: '/', order: 1 },
        { label: 'About', href: '#about', order: 2 },
        { label: 'Services', href: '#services', order: 3 },
        { label: 'Properties', href: '#properties', order: 4 },
        { label: 'Developments', href: '#developments', order: 5 },
        { label: 'Testimonials', href: '#testimonials', order: 6 },
        { label: 'Contact', href: '#contact', order: 7 },
      ],
      action_buttons: [
        { label: 'Contact Us', href: '#contact', style: 'secondary', order: 1 },
      ],
    },
    hero: {
      background_image_url: '',
      headline: "The Best Home for You & Your Family",
      subheadline: "Discover verified premium residences, luxury apartments, and prime investment properties with transparent pricing and dedicated real estate advisors.",
      search_bar_enabled: true,
      primary_cta: { label: 'Explore Properties', href: '#properties' },
      secondary_cta: { label: 'Contact Broker', href: '#contact' },
    },
    cars_landing: {
      headline: 'Find Your Next Drive in Ethiopia',
      subheadline: 'Certified pre-owned and brand-new vehicles with transparent pricing, verified documents, and flexible bank financing.',
      hero_image_url: '',
      showroom_address: 'Bole Sub-City, Addis Ababa, Ethiopia',
      showroom_phone: '+251 91 123 4567',
      showroom_whatsapp: '+251 91 123 4567',
      showroom_telegram: 'propertee_cars',
      opening_hours: 'Mon - Sat: 8:30 AM - 6:30 PM',
      show_promo_banner: true,
    },
    stats: {
      enabled: true,
      items: [
        { label: 'Curated Listings', source: 'auto', manual_value: '', prefix: '', suffix: '+' },
        { label: 'Client Satisfaction', source: 'auto', manual_value: 98, prefix: '', suffix: '%' },
        { label: 'Specialist Agents', source: 'auto', manual_value: '', prefix: '', suffix: '' },
        { label: 'Transactions Closed', source: 'auto', manual_value: '', prefix: '$', suffix: '+' },
      ],
    },
    analytics: {
      enabled: true,
      heading: 'Market Telemetry & Geographic Distribution',
      subheading: 'Real-time property density, pricing benchmarks, and buyer telemetry',
      background_image_url: '',
      default_range: '30d',
      default_metric: 'inquiries',
    },
    featured_listings: {
      enabled: true,
      heading: 'Featured Properties',
      subheading: 'Exclusive Selections',
      background_image_url: '',
    },
    properties_directory: {
      enabled: true,
      heading: 'Explore Available Properties',
      subheading: 'Verified Residential & Commercial Portfolio',
      background_image_url: '',
    },
    developments: {
      enabled: true,
      heading: 'Featured Off-Plan Developments',
      subheading: 'High-yield residential communities & architectural masterplans',
      background_image_url: '',
    },
    services: {
      enabled: true,
      heading: 'Comprehensive Real Estate Services',
      subheading: 'High-touch representation across residential sales, commercial leasing, off-plan developments, and asset management.',
      background_image_url: '',
      items: [
        { icon: 'home', title: 'Property Sales & Acquisitions', description: 'Strategic marketing, certified valuation, and expert negotiation to secure maximum value for buyers and sellers of prime properties.' },
        { icon: 'key', title: 'Residential Rentals & Leasing', description: 'Connecting vetted tenants with quality homes, backed by digital lease agreements, tenant screening, and deposit management.' },
        { icon: 'building', title: 'Commercial & Corporate Leasing', description: 'Prime corporate offices, retail spaces, and logistics warehouses tailored for expanding enterprises, businesses, and investors.' },
        { icon: 'layers', title: 'Developments & Off-Plan Advisory', description: 'Direct master-developer access with unit allocations, architectural plans, construction milestone tracking, and phased payment plans.' },
        { icon: 'briefcase', title: 'Property & Asset Management', description: 'End-to-end landlord representation: automated rent collection, preventive maintenance dispatch, routine inspections, and owner reports.' },
        { icon: 'globe', title: 'Diaspora & Cross-Border Advisory', description: 'Specialized concierge for diaspora and international buyers, offering transparent multi-currency transactions, legal escrow, and site tours.' },
      ],
    },
    agents_section: {
      enabled: true,
      heading: 'Meet Our Real Estate Team',
      subheading: 'Our licensed advisors bring deep neighborhood knowledge, unmatched integrity, and dedicated service.',
      background_image_url: '',
    },
    about: {
      enabled: true,
      heading: 'Dedicated to Building Long-Term Real Estate Value',
      body_text: 'We believe every property decision is an important milestone. Our firm combines local neighborhood expertise, cutting-edge market analytics, and customer-first advisory services to help you find, purchase, lease, or manage real estate smoothly.',
      image_url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=900&q=80',
      background_image_url: '',
    },
    testimonials_section: {
      enabled: true,
      label: 'TESTIMONIALS',
      heading: 'What Our Clients Say',
      background_image_url: '',
      auto_rotate: true,
      rotation_interval_ms: 6000,
    },
    partners_section: {
      enabled: true,
      label: 'OUR PARTNERS',
      heading: 'Trusted Partners & Agencies',
      background_image_url: '',
    },
    contact_section: {
      enabled: true,
      heading: 'Send Us a Message',
      subheading: 'Looking to buy, rent, or list your property? Complete the form below and an advisor will follow up today.',
      background_image_url: '',
      address: '1 Market Street, Downtown',
      phone: '+1 (202) 555-0100',
      email: 'contact@propertee.com',
      hours: 'Mon – Sat: 8:30 AM – 6:00 PM',
      latitude: 38.9072,
      longitude: -77.0369,
    },
    social: [
      { platform: 'facebook', name: 'Facebook', url: 'https://facebook.com/propertee', visible: true },
      { platform: 'linkedin', name: 'LinkedIn', url: 'https://linkedin.com/company/propertee', visible: true },
      { platform: 'tiktok', name: 'TikTok', url: 'https://tiktok.com/@propertee', visible: true },
      { platform: 'instagram', name: 'Instagram', url: 'https://instagram.com/propertee', visible: true },
      { platform: 'telegram', name: 'Telegram', url: 'https://t.me/propertee', visible: true },
      { platform: 'youtube', name: 'YouTube', url: 'https://youtube.com/@propertee', visible: true },
    ],
    footer: {
      logo_url: '',
      tagline: 'Premier real estate advisory and property management agency committed to transparent representation and long-term asset value.',
      copyright_text: `© ${new Date().getFullYear()} propertee. All rights reserved.`,
      background_color: '#181528',
      background_image_url: '',
      columns: [
        {
          heading: 'Quick Links',
          links: [
            { label: 'All Properties', href: '#properties' },
            { label: 'New Developments', href: '#developments' },
            { label: 'Featured Listings', href: '#featured' },
            { label: 'Our Services', href: '#services' },
            { label: 'Meet the Team', href: '#agents' },
            { label: 'About Us', href: '#about' },
          ],
        },
        {
          heading: 'Property Types',
          links: [
            { label: 'Houses & Estates', href: '#properties' },
            { label: 'Luxury Apartments', href: '#properties' },
            { label: 'Villas & Penthouses', href: '#properties' },
            { label: 'Commercial Spaces', href: '#properties' },
            { label: 'Land & Plots', href: '#properties' },
          ],
        },
      ],
    },
    theme: {
      primary_color: '#0066ff',
      secondary_color: '#5c6b8c',
      accent_color: '#16a34a',
      font_choice: "'Manrope', system-ui, sans-serif",
    },
  });

  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [settingsRes, profileRes] = await Promise.all([
        api.get('/settings'),
        api.get('/settings/agency-profile').catch(() => null),
      ]);

      if (profileRes) setOrg(profileRes);

      setSettings((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(settingsRes || {})) {
          if (v && typeof v === 'object') {
            if (k === 'social') {
              if (Array.isArray(v)) {
                next.social = v;
              } else {
                const vals = Object.values(v);
                if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null) {
                  next.social = vals;
                }
              }
            } else {
              next[k] = Array.isArray(v) ? v : { ...prev[k], ...v };
            }
          }
        }
        // Set default brand name if not configured
        if (profileRes?.name && !settingsRes?.nav?.brand_text) {
          next.nav = { ...next.nav, brand_text: profileRes.name };
        }
        return next;
      });
      setPast([]);
      setFuture([]);
    } catch (err) {
      toast.error('Failed to load settings: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Save single section setting
  const saveSection = async (key) => {
    try {
      setSavingKey(key);
      const value = settings[key];
      await api.put(`/settings/${key}`, { value });
      toast.success(`${key.replace(/_/g, ' ').toUpperCase()} section saved successfully!`);
      setPreviewKey((k) => k + 1);
    } catch (err) {
      toast.error(`Save failed: ${err.message}`);
    } finally {
      setSavingKey(null);
    }
  };

  const updateSection = (key, patch) => {
    setPast((p) => [...p.slice(-40), settings]);
    setFuture([]);
    setSettings((prev) => {
      let nextVal;
      if (typeof patch === 'function') {
        nextVal = patch(prev[key]);
      } else if (Array.isArray(patch)) {
        nextVal = [...patch];
      } else if (Array.isArray(prev[key])) {
        nextVal = patch;
      } else {
        nextVal = { ...prev[key], ...patch };
      }
      return {
        ...prev,
        [key]: nextVal,
      };
    });
  };

  const undo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [settings, ...f]);
    setSettings(previous);
    toast.info('Undo: reverted previous modification');
  };

  const redo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, settings]);
    setSettings(next);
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
  }, [past, future, settings]);

  if (loading) return <PageLoading />;

  const resolvedEntityId = 1;
  const publicPageUrl = org?.slug ? `/agency/${org.slug}` : '/portal';

  const tabs = [
    { value: 'nav', label: 'Navigation Bar' },
    { value: 'hero', label: 'Hero Banner' },
    { value: 'stats', label: 'Stats & Trust' },
    { value: 'analytics', label: 'Market Analytics' },
    { value: 'featured', label: 'Featured Listings' },
    { value: 'properties', label: 'Properties Catalog' },
    { value: 'developments', label: 'Developments' },
    { value: 'services', label: 'Services' },
    { value: 'agents', label: 'Agents Team' },
    { value: 'about', label: 'About Us' },
    { value: 'testimonials', label: 'Testimonials' },
    { value: 'partners', label: 'Partners' },
    { value: 'contact', label: 'Contact & Map' },
    { value: 'footer', label: 'Footer' },
    { value: 'social', label: 'Social Channels' },
    { value: 'theme', label: 'Theme Colors' },
    { value: 'cars_landing', label: 'Cars Showroom' },
  ];

  const visibleTabs = tabCategory === 'all'
    ? tabs
    : tabs.filter((t) => TAB_CATEGORY_MAP[t.value] === tabCategory);

  return (
    <Layout title="Website & Theme Editor">
      {/* Studio Top Control Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 14,
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: '10px 16px',
          marginBottom: 20,
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.03)',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontWeight: 800, fontSize: 13.5, color: '#1e293b' }}>
            Flagship Studio
          </span>
          <span
            style={{
              fontSize: 11,
              background: '#eff6ff',
              color: '#2563eb',
              padding: '2px 8px',
              borderRadius: 12,
              fontWeight: 700,
              border: '1px solid #bfdbfe',
            }}
          >
            {org?.name || 'propertee'}
          </span>
          {past.length > 0 && (
            <span
              style={{
                fontSize: 11,
                background: '#f8fafc',
                color: '#64748b',
                padding: '2px 8px',
                borderRadius: 12,
                fontWeight: 600,
                border: '1px solid #e2e8f0',
              }}
            >
              {past.length} edit{past.length > 1 ? 's' : ''} in history
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline sm"
            onClick={undo}
            disabled={past.length === 0}
            title="Undo last change (Ctrl+Z)"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, opacity: past.length === 0 ? 0.45 : 1 }}
          >
            <Icon name="undo" size={14} />
            <span>Undo</span>
          </button>
          <button
            type="button"
            className="btn btn-outline sm"
            onClick={redo}
            disabled={future.length === 0}
            title="Redo change (Ctrl+Y)"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, opacity: future.length === 0 ? 0.45 : 1 }}
          >
            <Icon name="redo" size={14} />
            <span>Redo</span>
          </button>
          <button
            type="button"
            className="btn btn-outline sm"
            onClick={() => setLivePreviewOpen((p) => !p)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Icon name="eye" size={14} />
            <span>{livePreviewOpen ? 'Hide Split Preview' : 'Split Screen Preview'}</span>
          </button>
          <a
            href={publicPageUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Icon name="externalLink" size={14} />
            <span>View Live Public Page</span>
          </a>
        </div>
      </div>

      <div className="editor-split-container" style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap', width: '100%' }}>
        {/* Editor Main Content Area */}
        <div className="editor-main-panel" style={{ flex: livePreviewOpen ? '1 1 520px' : '1 1 100%', minWidth: 0, maxWidth: livePreviewOpen ? '100%' : 920, width: '100%' }}>
          {/* Category Filter Pills */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 12, overflowX: 'auto', paddingBottom: 2, flexWrap: 'wrap' }}>
            {CATEGORIES.map((cat) => {
              const isSelected = tabCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setTabCategory(cat.id);
                    const inCat = cat.id === 'all' ? tabs : tabs.filter((t) => TAB_CATEGORY_MAP[t.value] === cat.id);
                    if (inCat.length > 0 && !inCat.some((t) => t.value === activeTab)) {
                      setActiveTab(inCat[0].value);
                    }
                  }}
                  style={{
                    border: isSelected ? 'none' : '1px solid #e2e8f0',
                    background: isSelected ? 'var(--purple)' : '#ffffff',
                    color: isSelected ? '#ffffff' : '#64748b',
                    padding: '6px 14px',
                    borderRadius: 20,
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: isSelected ? '0 2px 6px rgba(124, 58, 237, 0.25)' : '0 1px 3px rgba(0,0,0,0.05)',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <Tabs tabs={visibleTabs} active={activeTab} onChange={setActiveTab} />

          <ErrorBoundary compact title={`Editor Section (${activeTab})`}>
          {/* ── TAB: NAVIGATION ── */}
          {activeTab === 'nav' && (
            <Card>
              <CardHead
                title="Top Navigation Bar"
                sub="Customize your logo, brand typography, menu links, and primary action buttons"
              />
              <div className="form-grid mb-16">
                <div className="field">
                  <label>Brand / Logo Text</label>
                  <input
                    value={settings.nav.brand_text || ''}
                    onChange={(e) => updateSection('nav', { brand_text: e.target.value })}
                    placeholder="e.g. propertee"
                  />
                </div>
              </div>

              <ImageUploadField
                label="Custom Navigation Logo"
                sub="High-resolution PNG or SVG with transparent background recommended (38px height)"
                value={settings.nav.logo_url}
                onChange={(url) => updateSection('nav', { logo_url: url })}
                category="logo"
                entityId={resolvedEntityId}
              />

              {/* Nav Links Manager */}
              <div style={{ marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>Navigation Links</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Items displayed across the desktop menu and mobile drawer</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline sm"
                    onClick={() => {
                      const list = [...(settings.nav.nav_links || [])];
                      list.push({ label: 'New Link', href: '#', order: list.length + 1 });
                      updateSection('nav', { nav_links: list });
                    }}
                  >
                    + Add Link
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(settings.nav.nav_links || []).map((link, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'center',
                        background: '#f8fafc',
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        flexWrap: 'wrap'
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b', width: 26, flexShrink: 0 }}>
                        #{idx + 1}
                      </span>
                      <input
                        placeholder="Link Label (e.g. Properties)"
                        value={link.label}
                        onChange={(e) => {
                          const list = [...settings.nav.nav_links];
                          list[idx].label = e.target.value;
                          updateSection('nav', { nav_links: list });
                        }}
                        style={{ flex: '1 1 130px', minWidth: 0, width: '100%' }}
                      />
                      <input
                        placeholder="Target URL / Anchor (e.g. #properties or #contact)"
                        value={link.href}
                        onChange={(e) => {
                          const list = [...settings.nav.nav_links];
                          list[idx].href = e.target.value;
                          updateSection('nav', { nav_links: list });
                        }}
                        style={{ flex: '1.5 1 160px', minWidth: 0, width: '100%' }}
                      />
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0, marginLeft: 'auto' }}>
                        <button
                          type="button"
                          className="btn ghost sm btn-icon"
                          disabled={idx === 0}
                          onClick={() => {
                            const list = [...settings.nav.nav_links];
                            const [item] = list.splice(idx, 1);
                            list.splice(idx - 1, 0, item);
                            updateSection('nav', { nav_links: list });
                          }}
                          title="Move up"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm btn-icon"
                          disabled={idx === settings.nav.nav_links.length - 1}
                          onClick={() => {
                            const list = [...settings.nav.nav_links];
                            const [item] = list.splice(idx, 1);
                            list.splice(idx + 1, 0, item);
                            updateSection('nav', { nav_links: list });
                          }}
                          title="Move down"
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm btn-icon"
                          style={{ color: '#dc2626' }}
                          onClick={() => {
                            const list = settings.nav.nav_links.filter((_, i) => i !== idx);
                            updateSection('nav', { nav_links: list });
                          }}
                          title="Remove link"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons Manager */}
              <div style={{ marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>Call-to-Action Buttons</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Action buttons displayed in the right navigation header</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline sm"
                    onClick={() => {
                      const list = [...(settings.nav.action_buttons || [])];
                      list.push({ label: 'Contact Us', href: '#contact', style: 'secondary', order: list.length + 1 });
                      updateSection('nav', { action_buttons: list });
                    }}
                  >
                    + Add Button
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(settings.nav.action_buttons || []).map((btn, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'center',
                        background: '#f8fafc',
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        flexWrap: 'wrap'
                      }}
                    >
                      <input
                        placeholder="Button Label"
                        value={btn.label}
                        onChange={(e) => {
                          const list = [...settings.nav.action_buttons];
                          list[idx].label = e.target.value;
                          updateSection('nav', { action_buttons: list });
                        }}
                        style={{ flex: '1 1 120px', minWidth: 0, width: '100%' }}
                      />
                      <input
                        placeholder="Target URL (e.g. #contact)"
                        value={btn.href}
                        onChange={(e) => {
                          const list = [...settings.nav.action_buttons];
                          list[idx].href = e.target.value;
                          updateSection('nav', { action_buttons: list });
                        }}
                        style={{ flex: '1.5 1 150px', minWidth: 0, width: '100%' }}
                      />
                      <select
                        value={btn.style || 'secondary'}
                        onChange={(e) => {
                          const list = [...settings.nav.action_buttons];
                          list[idx].style = e.target.value;
                          updateSection('nav', { action_buttons: list });
                        }}
                        style={{ flex: '1 1 110px', minWidth: 0, width: '100%' }}
                      >
                        <option value="primary">Primary</option>
                        <option value="secondary">Secondary</option>
                        <option value="outline">Outline</option>
                      </select>
                      <button
                        type="button"
                        className="btn ghost sm btn-icon"
                        style={{ color: '#dc2626', flexShrink: 0, marginLeft: 'auto' }}
                        onClick={() => {
                          const list = settings.nav.action_buttons.filter((_, i) => i !== idx);
                          updateSection('nav', { action_buttons: list });
                        }}
                        title="Remove button"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'nav'} onClick={() => saveSection('nav')}>
                  {savingKey === 'nav' ? 'Saving…' : 'Save Navigation'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: HERO BANNER ── */}
          {activeTab === 'hero' && (
            <Card>
              <CardHead
                title="Hero Banner & Search Bar"
                sub="Configure the primary landing introduction, headline typography, and search filters"
              />
              <ImageUploadField
                label="Hero Background Building Image"
                sub="High-resolution architectural building image. Replaces the default /hero-building-bg.png"
                value={settings.hero.background_image_url}
                onChange={(url) => updateSection('hero', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Hero Main Headline</label>
                  <input
                    value={settings.hero.headline || ''}
                    onChange={(e) => updateSection('hero', { headline: e.target.value })}
                    placeholder="e.g. The Best Home for You & Your Family"
                  />
                </div>
                <div className="field full">
                  <label>Hero Subheadline & Description</label>
                  <textarea
                    rows={3}
                    value={settings.hero.subheadline || ''}
                    onChange={(e) => updateSection('hero', { subheadline: e.target.value })}
                    placeholder="Discover vetted residential homes, luxury apartments, and commercial investments..."
                  />
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.hero.search_bar_enabled !== false}
                    onChange={(e) => updateSection('hero', { search_bar_enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Enable Floating Property Search Bar</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Renders the Rent/Buy/Sell tabbed search filter box directly over the hero image</div>
                  </div>
                </label>
              </div>

              <div style={{ marginTop: 8, marginBottom: 18 }}>
                <div className="form-section-title">Primary Action Button (Hero CTA)</div>
                <div className="form-grid">
                  <div className="field" style={{ margin: 0 }}>
                    <label>Button Label</label>
                    <input
                      placeholder="e.g. Explore Properties"
                      value={settings.hero.primary_cta?.label || ''}
                      onChange={(e) => updateSection('hero', { primary_cta: { ...settings.hero.primary_cta, label: e.target.value } })}
                    />
                  </div>
                  <div className="field" style={{ margin: 0 }}>
                    <label>Target URL / Anchor</label>
                    <input
                      placeholder="e.g. #properties"
                      value={settings.hero.primary_cta?.href || ''}
                      onChange={(e) => updateSection('hero', { primary_cta: { ...settings.hero.primary_cta, href: e.target.value } })}
                    />
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: 18 }}>
                <div className="form-section-title">Secondary Action Button</div>
                <div className="form-grid">
                  <div className="field" style={{ margin: 0 }}>
                    <label>Button Label</label>
                    <input
                      placeholder="e.g. Contact Us"
                      value={settings.hero.secondary_cta?.label || ''}
                      onChange={(e) => updateSection('hero', { secondary_cta: { ...settings.hero.secondary_cta, label: e.target.value } })}
                    />
                  </div>
                  <div className="field" style={{ margin: 0 }}>
                    <label>Target URL / Anchor</label>
                    <input
                      placeholder="e.g. #contact"
                      value={settings.hero.secondary_cta?.href || ''}
                      onChange={(e) => updateSection('hero', { secondary_cta: { ...settings.hero.secondary_cta, href: e.target.value } })}
                    />
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'hero'} onClick={() => saveSection('hero')}>
                  {savingKey === 'hero' ? 'Saving…' : 'Save Hero Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: STATS & TRUST BAR ── */}
          {activeTab === 'stats' && (
            <Card>
              <CardHead
                title="Stats & Trust Telemetry Bar"
                sub="Display real database metrics (auto) or agency-entered manual statistics"
              />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.stats.enabled !== false}
                    onChange={(e) => updateSection('stats', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Enable Stats & Trust Bar</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Shows the 4-column metric showcase directly beneath the hero</div>
                  </div>
                </label>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(settings.stats.items || []).map((item, idx) => (
                  <div key={idx} style={{ background: '#f8fafc', padding: 14, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'center' }}>
                      <div className="field" style={{ margin: 0 }}>
                        <label style={{ fontSize: 11.5, textTransform: 'uppercase', color: '#64748b' }}>Metric Label</label>
                        <input
                          value={item.label}
                          onChange={(e) => {
                            const list = [...settings.stats.items];
                            list[idx].label = e.target.value;
                            updateSection('stats', { items: list });
                          }}
                        />
                      </div>
                      <div className="field" style={{ margin: 0 }}>
                        <label style={{ fontSize: 11.5, textTransform: 'uppercase', color: '#64748b' }}>Data Source</label>
                        <select
                          value={item.source || 'auto'}
                          onChange={(e) => {
                            const list = [...settings.stats.items];
                            list[idx].source = e.target.value;
                            updateSection('stats', { items: list });
                          }}
                        >
                          <option value="auto">Auto (Live Database)</option>
                          <option value="manual">Manual Override</option>
                        </select>
                      </div>
                      {item.source === 'manual' && (
                        <div className="field" style={{ margin: 0 }}>
                          <label style={{ fontSize: 11.5, textTransform: 'uppercase', color: '#64748b' }}>Manual Value</label>
                          <input
                            value={item.manual_value || ''}
                            onChange={(e) => {
                              const list = [...settings.stats.items];
                              list[idx].manual_value = e.target.value;
                              updateSection('stats', { items: list });
                            }}
                            placeholder="e.g. 1500"
                          />
                        </div>
                      )}
                      <div className="field" style={{ margin: 0 }}>
                        <label style={{ fontSize: 11.5, textTransform: 'uppercase', color: '#64748b' }}>Prefix / Suffix</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            placeholder="Prefix (e.g. $)"
                            value={item.prefix || ''}
                            onChange={(e) => {
                              const list = [...settings.stats.items];
                              list[idx].prefix = e.target.value;
                              updateSection('stats', { items: list });
                            }}
                            style={{ width: 70 }}
                          />
                          <input
                            placeholder="Suffix (e.g. + or %)"
                            value={item.suffix || ''}
                            onChange={(e) => {
                              const list = [...settings.stats.items];
                              list[idx].suffix = e.target.value;
                              updateSection('stats', { items: list });
                            }}
                            style={{ width: 70 }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'stats'} onClick={() => saveSection('stats')}>
                  {savingKey === 'stats' ? 'Saving…' : 'Save Stats Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: MARKET ANALYTICS ── */}
          {activeTab === 'analytics' && (
            <Card>
              <CardHead
                title="Market Analytics & Telemetry"
                sub="Interactive Leaflet geolocation heatmaps and listing price trend charts"
              />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.analytics.enabled !== false}
                    onChange={(e) => updateSection('analytics', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Enable Market Analytics Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Displays interactive property map pins and price telemetry chart</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Section Heading</label>
                  <input
                    value={settings.analytics.heading || ''}
                    onChange={(e) => updateSection('analytics', { heading: e.target.value })}
                  />
                </div>
                <div className="field full">
                  <label>Section Subheading</label>
                  <input
                    value={settings.analytics.subheading || ''}
                    onChange={(e) => updateSection('analytics', { subheading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Section Background Image (Optional)"
                value={settings.analytics.background_image_url}
                onChange={(url) => updateSection('analytics', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'analytics'} onClick={() => saveSection('analytics')}>
                  {savingKey === 'analytics' ? 'Saving…' : 'Save Analytics Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: FEATURED LISTINGS ── */}
          {activeTab === 'featured' && (
            <Card>
              <CardHead title="Featured Listings Section" sub="Curated showcase of highlighted agency properties" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.featured_listings.enabled !== false}
                    onChange={(e) => updateSection('featured_listings', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Featured Listings Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Toggles the visibility of the Featured Properties carousel / cards</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field">
                  <label>Heading</label>
                  <input
                    value={settings.featured_listings.heading || ''}
                    onChange={(e) => updateSection('featured_listings', { heading: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Subheading / Badge</label>
                  <input
                    value={settings.featured_listings.subheading || ''}
                    onChange={(e) => updateSection('featured_listings', { subheading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.featured_listings.background_image_url}
                onChange={(url) => updateSection('featured_listings', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'featured_listings'} onClick={() => saveSection('featured_listings')}>
                  {savingKey === 'featured_listings' ? 'Saving…' : 'Save Featured Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: PROPERTIES CATALOG ── */}
          {activeTab === 'properties' && (
            <Card>
              <CardHead title="Properties Directory Section" sub="Main public listing catalog with category filters" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.properties_directory.enabled !== false}
                    onChange={(e) => updateSection('properties_directory', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Properties Catalog Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Displays all published available properties with type and price sorting</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field">
                  <label>Heading</label>
                  <input
                    value={settings.properties_directory.heading || ''}
                    onChange={(e) => updateSection('properties_directory', { heading: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Subheading</label>
                  <input
                    value={settings.properties_directory.subheading || ''}
                    onChange={(e) => updateSection('properties_directory', { subheading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.properties_directory.background_image_url}
                onChange={(url) => updateSection('properties_directory', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'properties_directory'} onClick={() => saveSection('properties_directory')}>
                  {savingKey === 'properties_directory' ? 'Saving…' : 'Save Catalog Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: DEVELOPMENTS ── */}
          {activeTab === 'developments' && (
            <Card>
              <CardHead title="Off-Plan Developments Section" sub="Architectural masterplans, towers, and community developments" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.developments.enabled !== false}
                    onChange={(e) => updateSection('developments', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Developments Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Showcases multi-unit development projects</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field">
                  <label>Heading</label>
                  <input
                    value={settings.developments.heading || ''}
                    onChange={(e) => updateSection('developments', { heading: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Subheading</label>
                  <input
                    value={settings.developments.subheading || ''}
                    onChange={(e) => updateSection('developments', { subheading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.developments.background_image_url}
                onChange={(url) => updateSection('developments', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'developments'} onClick={() => saveSection('developments')}>
                  {savingKey === 'developments' ? 'Saving…' : 'Save Developments Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: SERVICES ── */}
          {activeTab === 'services' && (
            <Card>
              <CardHead title="Agency Services Section" sub="Author custom real estate advisory capabilities and service offerings" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.services.enabled !== false}
                    onChange={(e) => updateSection('services', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Services Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Displays your firm's professional services grid</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Heading</label>
                  <input
                    value={settings.services.heading || ''}
                    onChange={(e) => updateSection('services', { heading: e.target.value })}
                  />
                </div>
                <div className="field full">
                  <label>Subheading / Description</label>
                  <textarea
                    rows={2}
                    value={settings.services.subheading || ''}
                    onChange={(e) => updateSection('services', { subheading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.services.background_image_url}
                onChange={(url) => updateSection('services', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              {/* Services Items Manager */}
              <div style={{ marginTop: 20, borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <strong style={{ fontSize: 14 }}>Service Cards ({settings.services.items?.length || 0})</strong>
                  <button
                    type="button"
                    className="btn btn-outline sm"
                    onClick={() => {
                      const list = [...(settings.services.items || [])];
                      list.push({ icon: 'home', title: 'New Service', description: 'Describe this service here.' });
                      updateSection('services', { items: list });
                    }}
                  >
                    + Add Service
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(settings.services.items || []).map((srv, idx) => (
                    <div key={idx} style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'center' }}>
                        <select
                          value={srv.icon || 'home'}
                          onChange={(e) => {
                            const list = [...settings.services.items];
                            list[idx].icon = e.target.value;
                            updateSection('services', { items: list });
                          }}
                          style={{ width: 130 }}
                        >
                          <option value="home">Home (Sales)</option>
                          <option value="key">Key (Rentals)</option>
                          <option value="building">Building (Commercial)</option>
                          <option value="layers">Layers (Developments)</option>
                          <option value="briefcase">Briefcase (Management)</option>
                          <option value="globe">Globe (Diaspora & Global)</option>
                          <option value="target">Target (Advisory)</option>
                          <option value="shield">Shield (Legal & Title)</option>
                          <option value="dollar">Dollar (Finance)</option>
                        </select>
                        <input
                          placeholder="Service Title"
                          value={srv.title}
                          onChange={(e) => {
                            const list = [...settings.services.items];
                            list[idx].title = e.target.value;
                            updateSection('services', { items: list });
                          }}
                          style={{ flex: 1 }}
                        />
                        <button
                          type="button"
                          className="btn ghost sm btn-icon"
                          style={{ color: '#dc2626' }}
                          onClick={() => {
                            const list = settings.services.items.filter((_, i) => i !== idx);
                            updateSection('services', { items: list });
                          }}
                          title="Remove service"
                        >
                          ×
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Service Description"
                        value={srv.description}
                        onChange={(e) => {
                          const list = [...settings.services.items];
                          list[idx].description = e.target.value;
                          updateSection('services', { items: list });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'services'} onClick={() => saveSection('services')}>
                  {savingKey === 'services' ? 'Saving…' : 'Save Services Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: AGENTS TEAM ── */}
          {activeTab === 'agents' && (
            <Card>
              <CardHead title="Meet Our Agents Section" sub="Showcase certified agency specialists and advisors" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.agents_section.enabled !== false}
                    onChange={(e) => updateSection('agents_section', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Agents Team Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Displays active agents with contact info and direct inquiry triggers</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Heading</label>
                  <input
                    value={settings.agents_section.heading || ''}
                    onChange={(e) => updateSection('agents_section', { heading: e.target.value })}
                  />
                </div>
                <div className="field full">
                  <label>Subheading</label>
                  <input
                    value={settings.agents_section.subheading || ''}
                    onChange={(e) => updateSection('agents_section', { subheading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.agents_section.background_image_url}
                onChange={(url) => updateSection('agents_section', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'agents_section'} onClick={() => saveSection('agents_section')}>
                  {savingKey === 'agents_section' ? 'Saving…' : 'Save Agents Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: ABOUT US ── */}
          {activeTab === 'about' && (
            <Card>
              <CardHead title="About Us Section" sub="Share your brokerage philosophy, history, and commitment to clients" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.about.enabled !== false}
                    onChange={(e) => updateSection('about', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show About Us Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Renders the 2-column company profile and showcase image</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Headline</label>
                  <input
                    value={settings.about.heading || ''}
                    onChange={(e) => updateSection('about', { heading: e.target.value })}
                  />
                </div>
                <div className="field full">
                  <label>About Us Biography / Story</label>
                  <textarea
                    rows={5}
                    value={settings.about.body_text || ''}
                    onChange={(e) => updateSection('about', { body_text: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Showcase Photography"
                sub="High quality imagery of your office, flagship development, or advisory team"
                value={settings.about.image_url}
                onChange={(url) => updateSection('about', { image_url: url })}
                category="photo"
                entityId={resolvedEntityId}
              />

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.about.background_image_url}
                onChange={(url) => updateSection('about', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'about'} onClick={() => saveSection('about')}>
                  {savingKey === 'about' ? 'Saving…' : 'Save About Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: TESTIMONIALS ── */}
          {activeTab === 'testimonials' && (
            <Card>
              <CardHead title="Testimonials & Reviews Section" sub="Verified buyer and landlord feedback slider" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.testimonials_section.enabled !== false}
                    onChange={(e) => updateSection('testimonials_section', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Testimonials Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Displays approved client reviews and ratings</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field">
                  <label>Label</label>
                  <input
                    value={settings.testimonials_section.label || ''}
                    onChange={(e) => updateSection('testimonials_section', { label: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Heading</label>
                  <input
                    value={settings.testimonials_section.heading || ''}
                    onChange={(e) => updateSection('testimonials_section', { heading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.testimonials_section.background_image_url}
                onChange={(url) => updateSection('testimonials_section', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'testimonials_section'} onClick={() => saveSection('testimonials_section')}>
                  {savingKey === 'testimonials_section' ? 'Saving…' : 'Save Testimonials Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: PARTNERS ── */}
          {activeTab === 'partners' && (
            <Card>
              <CardHead title="Partners Section" sub="Infinite marquee carousel of trusted partner organizations" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.partners_section.enabled !== false}
                    onChange={(e) => updateSection('partners_section', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Partners Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Displays architecture, escrow, and financial partner logos</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field">
                  <label>Label</label>
                  <input
                    value={settings.partners_section.label || ''}
                    onChange={(e) => updateSection('partners_section', { label: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Heading</label>
                  <input
                    value={settings.partners_section.heading || ''}
                    onChange={(e) => updateSection('partners_section', { heading: e.target.value })}
                  />
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.partners_section.background_image_url}
                onChange={(url) => updateSection('partners_section', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'partners_section'} onClick={() => saveSection('partners_section')}>
                  {savingKey === 'partners_section' ? 'Saving…' : 'Save Partners Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: CONTACT & MAP ── */}
          {activeTab === 'contact' && (
            <Card>
              <CardHead title="Contact Form & Agency Headquarters" sub="Inquiry form, office address, and interactive map coordinates" />
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={settings.contact_section.enabled !== false}
                    onChange={(e) => updateSection('contact_section', { enabled: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Show Contact Section</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Enables direct client lead inquiries from the public portal</div>
                  </div>
                </label>
              </div>

              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Section Heading</label>
                  <input
                    value={settings.contact_section.heading || ''}
                    onChange={(e) => updateSection('contact_section', { heading: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Official Office Phone</label>
                  <input
                    value={settings.contact_section.phone || ''}
                    onChange={(e) => updateSection('contact_section', { phone: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Inquiry Email Address</label>
                  <input
                    value={settings.contact_section.email || ''}
                    onChange={(e) => updateSection('contact_section', { email: e.target.value })}
                  />
                </div>
                <div className="field full">
                  <label>Physical Address</label>
                  <input
                    value={settings.contact_section.address || ''}
                    onChange={(e) => updateSection('contact_section', { address: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Office Hours</label>
                  <input
                    value={settings.contact_section.hours || ''}
                    onChange={(e) => updateSection('contact_section', { hours: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Map Latitude & Longitude</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      placeholder="Lat (e.g. 38.9072)"
                      value={settings.contact_section.latitude || ''}
                      onChange={(e) => updateSection('contact_section', { latitude: parseFloat(e.target.value) || e.target.value })}
                    />
                    <input
                      placeholder="Lng (e.g. -77.0369)"
                      value={settings.contact_section.longitude || ''}
                      onChange={(e) => updateSection('contact_section', { longitude: parseFloat(e.target.value) || e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <ImageUploadField
                label="Background Image (Optional)"
                value={settings.contact_section.background_image_url}
                onChange={(url) => updateSection('contact_section', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'contact_section'} onClick={() => saveSection('contact_section')}>
                  {savingKey === 'contact_section' ? 'Saving…' : 'Save Contact Section'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: FOOTER ── */}
          {activeTab === 'footer' && (
            <Card>
              <CardHead title="Professional Footer" sub="Configure your bottom branding, multi-column links, and copyright" />
              <div className="form-grid mb-16">
                <div className="field full">
                  <label>Brokerage Tagline / Description</label>
                  <textarea
                    rows={3}
                    value={settings.footer.tagline || ''}
                    onChange={(e) => updateSection('footer', { tagline: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Copyright Text</label>
                  <input
                    value={settings.footer.copyright_text || ''}
                    onChange={(e) => updateSection('footer', { copyright_text: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Background Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      value={settings.footer.background_color || '#181528'}
                      onChange={(e) => updateSection('footer', { background_color: e.target.value })}
                      style={{ width: 44, height: 38, padding: 2, cursor: 'pointer' }}
                    />
                    <input
                      value={settings.footer.background_color || '#181528'}
                      onChange={(e) => updateSection('footer', { background_color: e.target.value })}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                </div>
              </div>

              <ImageUploadField
                label="Footer Logo (Optional)"
                value={settings.footer.logo_url}
                onChange={(url) => updateSection('footer', { logo_url: url })}
                category="logo"
                entityId={resolvedEntityId}
              />

              <ImageUploadField
                label="Footer Background Pattern / Image (Optional)"
                value={settings.footer.background_image_url}
                onChange={(url) => updateSection('footer', { background_image_url: url })}
                category="section_background"
                entityId={resolvedEntityId}
              />

              {/* Footer Columns Manager */}
              <div style={{ marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>Footer Link Columns ({settings.footer.columns?.length || 0})</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Structured navigation columns rendered in the footer</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline sm"
                    onClick={() => {
                      const cols = [...(settings.footer.columns || [])];
                      cols.push({ heading: 'New Column', links: [{ label: 'Example Link', href: '#' }] });
                      updateSection('footer', { columns: cols });
                    }}
                  >
                    + Add Column
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {(settings.footer.columns || []).map((col, cIdx) => (
                    <div key={cIdx} style={{ background: '#f8fafc', padding: 14, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                        <strong style={{ fontSize: 12.5, color: '#475569' }}>Column {cIdx + 1} Heading:</strong>
                        <input
                          value={col.heading}
                          onChange={(e) => {
                            const cols = [...settings.footer.columns];
                            cols[cIdx].heading = e.target.value;
                            updateSection('footer', { columns: cols });
                          }}
                          style={{ flex: 1 }}
                        />
                        <button
                          type="button"
                          className="btn btn-outline sm"
                          onClick={() => {
                            const cols = [...settings.footer.columns];
                            cols[cIdx].links.push({ label: 'New Link', href: '#' });
                            updateSection('footer', { columns: cols });
                          }}
                        >
                          + Add Link
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm btn-icon"
                          style={{ color: '#dc2626' }}
                          onClick={() => {
                            const cols = settings.footer.columns.filter((_, i) => i !== cIdx);
                            updateSection('footer', { columns: cols });
                          }}
                        >
                          ×
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 12 }}>
                        {(col.links || []).map((lnk, lIdx) => (
                          <div key={lIdx} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input
                              placeholder="Link Label"
                              value={lnk.label}
                              onChange={(e) => {
                                const cols = [...settings.footer.columns];
                                cols[cIdx].links[lIdx].label = e.target.value;
                                updateSection('footer', { columns: cols });
                              }}
                              style={{ flex: 1, height: 34 }}
                            />
                            <input
                              placeholder="URL (e.g. #properties)"
                              value={lnk.href}
                              onChange={(e) => {
                                const cols = [...settings.footer.columns];
                                cols[cIdx].links[lIdx].href = e.target.value;
                                updateSection('footer', { columns: cols });
                              }}
                              style={{ flex: 1.5, height: 34 }}
                            />
                            <button
                              type="button"
                              className="btn ghost sm btn-icon"
                              style={{ color: '#dc2626' }}
                              onClick={() => {
                                const cols = [...settings.footer.columns];
                                cols[cIdx].links = cols[cIdx].links.filter((_, i) => i !== lIdx);
                                updateSection('footer', { columns: cols });
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'footer'} onClick={() => saveSection('footer')}>
                  {savingKey === 'footer' ? 'Saving…' : 'Save Footer'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: SOCIAL CHANNELS ── */}
          {activeTab === 'social' && (
            <Card>
              <CardHead title="Social Media Channels" sub="Profile links displayed in header, footer, and inquiry widgets" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(Array.isArray(settings.social) ? settings.social : Object.values(settings.social || {})).map((soc, idx) => (
                  <div key={soc.platform || idx} style={{ display: 'flex', gap: 12, alignItems: 'center', background: '#f8fafc', padding: '10px 14px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                    <div style={{ width: 34, height: 34, borderRadius: 6, background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={soc.platform} size={18} />
                    </div>
                    <strong style={{ width: 100, fontSize: 13.5, textTransform: 'capitalize' }}>{soc.name || soc.platform}</strong>
                    <input
                      placeholder={`https://${soc.platform}.com/...`}
                      value={soc.url || ''}
                      onChange={(e) => {
                        const current = Array.isArray(settings.social) ? settings.social : Object.values(settings.social || {});
                        const list = current.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item));
                        updateSection('social', list);
                      }}
                      style={{ flex: 1 }}
                    />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={soc.visible !== false}
                        onChange={(e) => {
                          const current = Array.isArray(settings.social) ? settings.social : Object.values(settings.social || {});
                          const list = current.map((item, i) => (i === idx ? { ...item, visible: e.target.checked } : item));
                          updateSection('social', list);
                        }}
                      />
                      <span>Visible</span>
                    </label>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'social'} onClick={() => saveSection('social')}>
                  {savingKey === 'social' ? 'Saving…' : 'Save Social Channels'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: THEME COLORS ── */}
          {activeTab === 'theme' && (
            <Card>
              <CardHead title="Brand Palette & Theme" sub="Overridable color accents for buttons, badges, and highlights" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18, marginBottom: 20 }}>
                <div className="field">
                  <label>Primary Brand Accent</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      value={settings.theme.primary_color || '#0066ff'}
                      onChange={(e) => updateSection('theme', { primary_color: e.target.value })}
                      style={{ width: 44, height: 38, padding: 2, cursor: 'pointer' }}
                    />
                    <input
                      value={settings.theme.primary_color || '#0066ff'}
                      onChange={(e) => updateSection('theme', { primary_color: e.target.value })}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Secondary Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      value={settings.theme.secondary_color || '#5c6b8c'}
                      onChange={(e) => updateSection('theme', { secondary_color: e.target.value })}
                      style={{ width: 44, height: 38, padding: 2, cursor: 'pointer' }}
                    />
                    <input
                      value={settings.theme.secondary_color || '#5c6b8c'}
                      onChange={(e) => updateSection('theme', { secondary_color: e.target.value })}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Highlight Accent</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      value={settings.theme.accent_color || '#16a34a'}
                      onChange={(e) => updateSection('theme', { accent_color: e.target.value })}
                      style={{ width: 44, height: 38, padding: 2, cursor: 'pointer' }}
                    />
                    <input
                      value={settings.theme.accent_color || '#16a34a'}
                      onChange={(e) => updateSection('theme', { accent_color: e.target.value })}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" icon="check" disabled={savingKey === 'theme'} onClick={() => saveSection('theme')}>
                  {savingKey === 'theme' ? 'Saving…' : 'Save Theme Colors'}
                </Button>
              </div>
            </Card>
          )}

          {/* ── TAB: CARS SHOWROOM LANDING ── */}
          {activeTab === 'cars_landing' && (
            <Card>
              <CardHead
                title="Automotive Showroom Landing Page"
                sub="Customize the /cars marketplace hero banner, showroom contact information, and homepage promo"
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>Hero Headline</label>
                    <input
                      value={settings.cars_landing?.headline || ''}
                      onChange={(e) => updateSection('cars_landing', { headline: e.target.value })}
                      placeholder="Find Your Next Drive in Ethiopia"
                    />
                  </div>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>Hero Background Image URL</label>
                    <input
                      value={settings.cars_landing?.hero_image_url || ''}
                      onChange={(e) => updateSection('cars_landing', { hero_image_url: e.target.value })}
                      placeholder="https://... or /cars-hero.webp"
                    />
                  </div>
                </div>

                <div className="field">
                  <label style={{ fontWeight: 700, fontSize: 13 }}>Hero Subheadline</label>
                  <textarea
                    rows={3}
                    value={settings.cars_landing?.subheadline || ''}
                    onChange={(e) => updateSection('cars_landing', { subheadline: e.target.value })}
                    placeholder="Certified pre-owned and brand-new vehicles with transparent pricing..."
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>Showroom Address</label>
                    <input
                      value={settings.cars_landing?.showroom_address || ''}
                      onChange={(e) => updateSection('cars_landing', { showroom_address: e.target.value })}
                      placeholder="Bole Sub-City, Addis Ababa, Ethiopia"
                    />
                  </div>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>Opening Hours</label>
                    <input
                      value={settings.cars_landing?.opening_hours || ''}
                      onChange={(e) => updateSection('cars_landing', { opening_hours: e.target.value })}
                      placeholder="Mon - Sat: 8:30 AM - 6:30 PM"
                    />
                  </div>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>Showroom Phone</label>
                    <input
                      value={settings.cars_landing?.showroom_phone || ''}
                      onChange={(e) => updateSection('cars_landing', { showroom_phone: e.target.value })}
                      placeholder="+251 91 123 4567"
                    />
                  </div>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>WhatsApp Number</label>
                    <input
                      value={settings.cars_landing?.showroom_whatsapp || ''}
                      onChange={(e) => updateSection('cars_landing', { showroom_whatsapp: e.target.value })}
                      placeholder="+251 91 123 4567"
                    />
                  </div>
                  <div className="field">
                    <label style={{ fontWeight: 700, fontSize: 13 }}>Telegram Username</label>
                    <input
                      value={settings.cars_landing?.showroom_telegram || ''}
                      onChange={(e) => updateSection('cars_landing', { showroom_telegram: e.target.value })}
                      placeholder="propertee_cars"
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <input
                    type="checkbox"
                    id="show_promo_banner"
                    checked={settings.cars_landing?.show_promo_banner !== false}
                    onChange={(e) => updateSection('cars_landing', { show_promo_banner: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <label htmlFor="show_promo_banner" style={{ margin: 0, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>
                    Show &quot;Looking for vehicles?&quot; Announcement Band on Real Estate Homepage
                  </label>
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <a
                  href="/cars"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
                >
                  <Icon name="externalLink" size={14} /> Open Public Showroom
                </a>
                <Button variant="primary" icon="check" disabled={savingKey === 'cars_landing'} onClick={() => saveSection('cars_landing')}>
                  {savingKey === 'cars_landing' ? 'Saving…' : 'Save Showroom Settings'}
                </Button>
              </div>
            </Card>
          )}
          </ErrorBoundary>
        </div>

        {/* ── Split Screen Live Preview Iframe ── */}
        {livePreviewOpen && (
          <div
            className="editor-live-preview-panel"
            style={{
              flex: '1 1 45%',
              minWidth: 0,
              maxWidth: '100%',
              position: 'sticky',
              top: 20,
              height: 'calc(100vh - 120px)',
              background: '#fff',
              borderRadius: 12,
              border: '1px solid #cbd5e1',
              boxShadow: '0 10px 30px rgba(0,0,0,0.1)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#22c55e' }} />
                <strong style={{ fontSize: 13 }}>Live Preview: {publicPageUrl}</strong>
              </div>
              <button
                type="button"
                className="btn btn-outline sm"
                onClick={() => setPreviewKey((k) => k + 1)}
                style={{ fontSize: 11, padding: '3px 8px' }}
              >
                ↻ Refresh
              </button>
            </div>
            <ErrorBoundary
              compact
              title="Preview Frame Unavailable"
              fallback={
                <div style={{ padding: 32, textAlign: 'center' }}>
                  <p style={{ color: '#64748b', fontSize: 13, marginBottom: 12 }}>Unable to render live preview frame.</p>
                  <button type="button" className="btn btn-outline sm" onClick={() => setPreviewKey((k) => k + 1)}>
                    ↻ Retry Preview
                  </button>
                </div>
              }
            >
              <iframe
                key={previewKey}
                src={publicPageUrl}
                title="Live Landing Page Preview"
                style={{ width: '100%', height: '100%', border: 'none' }}
              />
            </ErrorBoundary>
          </div>
        )}
      </div>
    </Layout>
  );
}
