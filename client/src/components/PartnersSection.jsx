import { useEffect, useState, useRef } from 'react';
import { publicApi } from '../api.js';
import Icon from './Icon.jsx';

export default function PartnersSection({ config = {} }) {
  const partnersConfig = config?.partners_section || {};
  if (partnersConfig.enabled === false) return null;

  const label = partnersConfig.label || 'OUR PARTNERS';
  const heading = partnersConfig.heading || 'Trusted Partners & Agencies';

  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const trackRef = useRef(null);

  useEffect(() => {
    publicApi
      .get('/partners')
      .then((res) => {
        if (res.items && res.items.length > 0) {
          setPartners(res.items);
        } else {
          // Fallback defaults
          setPartners([
            { id: 1, name: 'Stonegate Architecture & Design', category: 'Architecture & Design' },
            { id: 2, name: 'Apex Property Title & Escrow', category: 'Title & Escrow' },
            { id: 3, name: 'Horizon Mortgage & Capital', category: 'Financing & Lending' },
            { id: 4, name: 'Metropolitan Legal Advisory', category: 'Real Estate Law' },
            { id: 5, name: 'Vanguard Property Inspections', category: 'Certified Inspections' },
            { id: 6, name: 'Terra Construction & Development', category: 'Development & Build' },
            { id: 7, name: 'BlueSky Aerial & Virtual Tours', category: '3D Imaging & Media' },
            { id: 8, name: 'Beacon Land Surveyors', category: 'Surveying & Planning' },
          ]);
        }
      })
      .catch(() => {
        setPartners([
          { id: 1, name: 'Stonegate Architecture & Design', category: 'Architecture & Design' },
          { id: 2, name: 'Apex Property Title & Escrow', category: 'Title & Escrow' },
          { id: 3, name: 'Horizon Mortgage & Capital', category: 'Financing & Lending' },
          { id: 4, name: 'Metropolitan Legal Advisory', category: 'Real Estate Law' },
          { id: 5, name: 'Vanguard Property Inspections', category: 'Certified Inspections' },
          { id: 6, name: 'Terra Construction & Development', category: 'Development & Build' },
          { id: 7, name: 'BlueSky Aerial & Virtual Tours', category: '3D Imaging & Media' },
          { id: 8, name: 'Beacon Land Surveyors', category: 'Surveying & Planning' },
        ]);
      })
      .finally(() => setLoading(false));
  }, []);

  const getPartnerIcon = (category) => {
    const cat = (category || '').toLowerCase();
    if (cat.includes('arch')) return 'home';
    if (cat.includes('title') || cat.includes('legal')) return 'shield';
    if (cat.includes('mortgage') || cat.includes('financ')) return 'dollar';
    if (cat.includes('inspect')) return 'check';
    if (cat.includes('media') || cat.includes('aerial')) return 'camera';
    if (cat.includes('survey')) return 'map';
    return 'briefcase';
  };

  // Nudge marquee left or right on arrow button click
  const nudgeScroll = (direction) => {
    if (!trackRef.current) return;
    const container = trackRef.current.parentElement;
    if (container) {
      container.scrollBy({ left: direction * 280, behavior: 'smooth' });
    }
  };

  // Double list for seamless continuous infinite marquee
  const marqueeList = [...partners, ...partners];

  return (
    <section
      id="partners"
      style={{
        background: partnersConfig.background_image_url
          ? `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.92)), url('${partnersConfig.background_image_url}') center/cover no-repeat`
          : '#ffffff',
        padding: '96px 24px 84px',
        textAlign: 'center',
        position: 'relative',
      }}
    >
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        {/* Label & Heading with exact reference minimalism */}
        <span className="portal-blue-label">{label}</span>
        <h2 className="portal-blue-heading" style={{ margin: '0 auto 40px', maxWidth: 700 }}>
          {heading}
        </h2>

        {/* Continuous infinite auto-scroll carousel wrapper */}
        <div style={{ position: 'relative', margin: '0 auto' }}>
          {/* Subtle side navigation arrows */}
          <button
            type="button"
            onClick={() => nudgeScroll(-1)}
            aria-label="Scroll left"
            style={{
              position: 'absolute',
              left: -12,
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 10,
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#334155',
            }}
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => nudgeScroll(1)}
            aria-label="Scroll right"
            style={{
              position: 'absolute',
              right: -12,
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 10,
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#334155',
            }}
          >
            →
          </button>

          {/* Marquee Track */}
          <div className="portal-marquee-container" style={{ padding: '8px 0' }}>
            <div ref={trackRef} className="portal-marquee-track">
              {marqueeList.map((partner, index) => (
                <div
                  key={`${partner.id}-${index}`}
                  className="partner-logo-item"
                  onClick={() => partner.website_url && window.open(partner.website_url, '_blank')}
                  title={partner.website_url ? `Visit ${partner.name}` : partner.name}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: '#eff6ff',
                      color: '#2563eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon name={getPartnerIcon(partner.category)} size={18} />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5, color: '#0f172a', letterSpacing: '-0.01em' }}>
                      {partner.name}
                    </div>
                    {partner.category && (
                      <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{partner.category}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
