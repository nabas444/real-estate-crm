import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import CurrencySelector from '../components/CurrencySelector.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';

export default function Legal({ tab = 'privacy' }) {
  const location = useLocation();
  const navigate = useNavigate();

  // Determine active tab based on prop or current path
  const getInitialTab = () => {
    if (location.pathname.includes('/terms')) return 'terms';
    if (location.pathname.includes('/fair-housing')) return 'fair-housing';
    if (location.pathname.includes('/privacy')) return 'privacy';
    return tab;
  };

  const [activeTab, setActiveTab] = useState(getInitialTab);

  useEffect(() => {
    setActiveTab(getInitialTab());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname, tab]);

  const handleTabChange = (key) => {
    setActiveTab(key);
    navigate(`/${key}`);
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a', fontFamily: "'Manrope', system-ui, sans-serif" }}>
      {/* Top Header Navigation */}
      <header
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          position: 'sticky',
          top: 0,
          zIndex: 50,
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          {/* Logo & Brand */}
          <Link
            to="/"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              textDecoration: 'none',
              color: '#0f172a',
            }}
          >
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: 18,
                boxShadow: '0 4px 12px rgba(124, 58, 237, 0.3)',
              }}
            >
              N
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                NATSTONE HOMES
              </div>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Legal & Compliance Portal
              </div>
            </div>
          </Link>

          {/* Quick Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <CurrencySelector compact />
            <LanguageSelector />
            <Link
              to="/"
              className="btn btn-outline"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 16px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 700,
                textDecoration: 'none',
                color: '#334155',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
              }}
            >
              <Icon name="arrowLeft" size={14} /> Back to Marketplace
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Banner with Title */}
      <section
        style={{
          background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4338ca 100%)',
          color: '#ffffff',
          padding: '52px 20px 48px',
          textAlign: 'center',
        }}
      >
        <div style={{ maxWidth: 860, margin: '0 auto' }}>
          <div
            style={{
              display: 'inline-block',
              background: 'rgba(255, 255, 255, 0.14)',
              backdropFilter: 'blur(8px)',
              padding: '6px 16px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              marginBottom: 16,
              color: '#e0e7ff',
            }}
          >
            Official Consumer & Client Disclosures
          </div>
          <h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 800, margin: '0 0 14px', letterSpacing: '-0.02em', color: '#ffffff' }}>
            {activeTab === 'privacy' && 'Privacy Policy & Data Protection'}
            {activeTab === 'terms' && 'Terms of Service & Advisory Representation'}
            {activeTab === 'fair-housing' && 'Equal Housing Opportunity & Fair Housing Pledge'}
          </h1>
          <p style={{ fontSize: 16, color: '#c7d2fe', maxWidth: 660, margin: '0 auto', lineHeight: 1.6 }}>
            Transparency, compliance, and client trust are the cornerstone of our multi-agency real estate marketplace.
          </p>
          <div style={{ marginTop: 14, fontSize: 13, color: '#a5b4fc' }}>
            Last Revised & Audited: October 2026 • Version 2.4
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div style={{ maxWidth: 1100, margin: '-24px auto 60px', padding: '0 20px' }}>
        {/* Navigation Tabs Pill Bar */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: 14,
            padding: 8,
            display: 'flex',
            gap: 8,
            boxShadow: '0 8px 30px rgba(15, 23, 42, 0.08)',
            border: '1px solid #e2e8f0',
            marginBottom: 28,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => handleTabChange('privacy')}
            style={{
              flex: '1 1 140px',
              minWidth: 0,
              padding: '12px 18px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              transition: 'all 0.15s ease',
              background: activeTab === 'privacy' ? 'var(--purple, #7c3aed)' : 'transparent',
              color: activeTab === 'privacy' ? '#ffffff' : '#475569',
              boxShadow: activeTab === 'privacy' ? '0 4px 12px rgba(124, 58, 237, 0.25)' : 'none',
            }}
          >
            <Icon name="shield" size={16} /> Privacy Policy
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('terms')}
            style={{
              flex: '1 1 140px',
              minWidth: 0,
              padding: '12px 18px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              transition: 'all 0.15s ease',
              background: activeTab === 'terms' ? 'var(--purple, #7c3aed)' : 'transparent',
              color: activeTab === 'terms' ? '#ffffff' : '#475569',
              boxShadow: activeTab === 'terms' ? '0 4px 12px rgba(124, 58, 237, 0.25)' : 'none',
            }}
          >
            <Icon name="fileText" size={16} /> Terms of Service
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('fair-housing')}
            style={{
              flex: '1 1 140px',
              minWidth: 0,
              padding: '12px 18px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              transition: 'all 0.15s ease',
              background: activeTab === 'fair-housing' ? 'var(--purple, #7c3aed)' : 'transparent',
              color: activeTab === 'fair-housing' ? '#ffffff' : '#475569',
              boxShadow: activeTab === 'fair-housing' ? '0 4px 12px rgba(124, 58, 237, 0.25)' : 'none',
            }}
          >
            <Icon name="home" size={16} /> Fair Housing Pledge
          </button>
        </div>

        {/* Legal Text Article Body */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: 16,
            padding: '48px 40px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
            lineHeight: 1.8,
            fontSize: 15,
            color: '#334155',
          }}
        >
          {activeTab === 'privacy' && (
            <article>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: '#ede9fe', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="shield" size={22} />
                </div>
                <div>
                  <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: '#0f172a' }}>
                    Commitment to Client Privacy &amp; Data Security
                  </h2>
                  <div style={{ fontSize: 13, color: '#64748b' }}>
                    Global data protection compliance including GDPR, CCPA, and regional Ethiopian privacy standards
                  </div>
                </div>
              </div>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  1. Information We Collect
                </h3>
                <p>
                  When you submit an inquiry, request a property walkthrough, schedule a valuation, or write a review on the <strong>NATSTONE HOMES Platform</strong>, we collect personal contact details such as your full name, email address, phone number, investment budget, desired property type, and transaction intent.
                </p>
                <p>
                  We also collect technical data including your IP address, browser user-agent, geolocation country/city, and device information to deliver responsive content, prevent fraudulent bots, and protect property owners.
                </p>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  2. Purpose &amp; Processing of Client Data
                </h3>
                <p>
                  Your information is processed strictly for legitimate real estate advisory purposes:
                </p>
                <ul style={{ paddingLeft: 22, margin: '8px 0 16px' }}>
                  <li>Connecting you directly with the licensed listing agent or brokerage representing the specific property.</li>
                  <li>Delivering verified digital brochures, floorplans, escrow transaction updates, and price change notifications.</li>
                  <li>Executing verified client identity checks required for anti-money laundering (AML) and institutional compliance.</li>
                  <li>Optimizing search relevance and multi-currency pricing estimates according to your regional locale.</li>
                </ul>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  3. Multi-Agency Data Isolation &amp; Zero Unauthorized Selling
                </h3>
                <p>
                  <strong>We do not sell, rent, or trade your personal data to third-party marketing brokers or predatory advertising networks.</strong> In our multi-tenant SaaS architecture, data entered for one agency or property is securely isolated using row-level security and strict database tenancy boundaries.
                </p>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  4. Data Retention, Encryption &amp; Your Rights
                </h3>
                <p>
                  All data in transit is encrypted using <strong>TLS 1.3 / AES-256</strong>. You maintain the right to inspect, update, or permanently delete your contact records from our active lead registry at any time by contacting our compliance officer at <a href="mailto:privacy@natstonehomes.com" style={{ color: '#7c3aed', fontWeight: 700 }}>privacy@natstonehomes.com</a>.
                </p>
              </section>
            </article>
          )}

          {activeTab === 'terms' && (
            <article>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: '#e0e7ff', color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="fileText" size={22} />
                </div>
                <div>
                  <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: '#0f172a' }}>
                    Platform Terms of Service &amp; Advisory Representation
                  </h2>
                  <div style={{ fontSize: 13, color: '#64748b' }}>
                    Legally binding terms governing marketplace access, property listings, and digital inquiries
                  </div>
                </div>
              </div>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  1. Acceptance of Marketplace Terms
                </h3>
                <p>
                  By accessing, browsing, or utilizing the <strong>NATSTONE HOMES Platform</strong>, digital client portal, or any agency microsite hosted on this domain, you agree to comply with and be bound by these Terms of Service, all applicable Ethiopian federal laws, and local municipal regulations.
                </p>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  2. Listing Accuracy &amp; Multi-Agency Verification
                </h3>
                <p>
                  All property listings, architectural renderings, square footage estimates, and pricing values are submitted by independent participating brokerages, developers, and platform advisors. While NATSTONE HOMES conducts rigorous verification:
                </p>
                <ul style={{ paddingLeft: 22, margin: '8px 0 16px' }}>
                  <li>Listings are subject to prior sale, rental, lease termination, withdrawal, or price changes without prior notice.</li>
                  <li>Multi-currency conversions (ETB, USD, EUR, GBP) are provided as dynamic market estimates based on prevailing central bank rates and should be confirmed at escrow closing.</li>
                  <li>Prospective buyers and tenants must conduct independent structural inspections, title deed verification, and legal due diligence before transferring earnest money.</li>
                </ul>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  3. Marketplace Promotion &amp; Placement Policy
                </h3>
                <p>
                  Registered agencies (solo brokers and agency teams) may request public marketplace placement for their properties. The platform owner reserves exclusive authority to approve placements, designate display sections (Featured, Available, Developments), and levy agreed placement and promotional fees.
                </p>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  4. Agency Representation &amp; Fiduciary Duties
                </h3>
                <p>
                  Submitting a contact form, requesting a site tour, or reviewing listing documents does not automatically create a dual agency relationship. Representation agreements must be formally signed with the respective licensed broker prior to executing binding deeds or contracts.
                </p>
              </section>
            </article>
          )}

          {activeTab === 'fair-housing' && (
            <article>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: '#fef3c7', color: '#b45309', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="home" size={22} />
                </div>
                <div>
                  <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: '#0f172a' }}>
                    Equal Housing Opportunity &amp; Fair Housing Pledge
                  </h2>
                  <div style={{ fontSize: 13, color: '#64748b' }}>
                    Uncompromising commitment to ethical, equal, and inclusive real estate practices
                  </div>
                </div>
              </div>

              <section style={{ marginBottom: 28 }}>
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    padding: '16px 20px',
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    marginBottom: 20,
                  }}
                >
                  <span style={{ fontSize: 32 }}>🏛️</span>
                  <div>
                    <div style={{ fontWeight: 800, color: '#92400e', fontSize: 15 }}>
                      Equal Opportunity Housing Platform
                    </div>
                    <div style={{ fontSize: 13.5, color: '#b45309' }}>
                      We conduct business in full accordance with all international and national Fair Housing standards and non-discrimination mandates.
                    </div>
                  </div>
                </div>

                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  1. Our Non-Discrimination Policy
                </h3>
                <p>
                  <strong>NATSTONE HOMES Platform and all affiliated brokerage partners are strictly committed to the pledge of Equal Housing Opportunity.</strong> We do not discriminate in the sale, rental, lease, advertising, or financing of residential or commercial properties based on:
                </p>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                    margin: '18px 0 24px',
                  }}
                >
                  {[
                    'Race, Color or Ethnicity',
                    'Religion or Creed',
                    'National Origin or Ancestry',
                    'Sex, Gender or Orientation',
                    'Familial Status or Children',
                    'Physical or Mental Disability',
                    'Source of Lawful Income',
                    'Age or Marital Status',
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: '#f8fafc',
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: '#1e293b',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span style={{ color: '#059669' }}>✓</span> {item}
                    </div>
                  ))}
                </div>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  2. Agency Accountability &amp; Zero Tolerance
                </h3>
                <p>
                  Every brokerage, solo broker, development team, and leasing agent operating on this platform is required to uphold these principles. Any property listing containing discriminatory preferences, exclusionary language, or illegal screening criteria will be permanently banned from the marketplace without refund.
                </p>
              </section>

              <section style={{ marginBottom: 28 }}>
                <h3 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 10px' }}>
                  3. Reporting Fair Housing Inquiries or Violations
                </h3>
                <p>
                  If you believe you have experienced discrimination or improper practices by any agency or advisor on our platform, please immediately contact our ethics resolution desk:
                </p>
                <div
                  style={{
                    background: '#f1f5f9',
                    padding: '16px 20px',
                    borderRadius: 10,
                    fontSize: 14,
                    color: '#334155',
                    marginTop: 10,
                  }}
                >
                  <div><strong>Ethics &amp; Fair Housing Ombudsman:</strong> Natstone Homes Platform Compliance</div>
                  <div><strong>Email:</strong> <a href="mailto:fairhousing@natstonehomes.com" style={{ color: '#7c3aed' }}>fairhousing@natstonehomes.com</a></div>
                  <div><strong>Direct Support Hotline:</strong> +251 (011) 555-0199 / +1 (202) 555-0100</div>
                </div>
              </section>
            </article>
          )}

          {/* Action Row */}
          <div
            style={{
              marginTop: 40,
              paddingTop: 24,
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 16px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Icon name="printer" size={14} /> Print Document
            </button>

            <div style={{ display: 'flex', gap: 12 }}>
              <Link
                to="/"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 20px',
                  borderRadius: 8,
                  background: 'var(--purple, #7c3aed)',
                  color: '#ffffff',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  boxShadow: '0 4px 12px rgba(124, 58, 237, 0.2)',
                }}
              >
                Return to Marketplace
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer
        style={{
          background: '#0f172a',
          color: '#94a3b8',
          padding: '36px 20px',
          borderTop: '1px solid #1e293b',
          textAlign: 'center',
          fontSize: 13,
        }}
      >
        <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link to="/privacy" style={{ color: activeTab === 'privacy' ? '#ffffff' : '#94a3b8', textDecoration: 'none', fontWeight: 600 }}>
              Privacy Policy
            </Link>
            <Link to="/terms" style={{ color: activeTab === 'terms' ? '#ffffff' : '#94a3b8', textDecoration: 'none', fontWeight: 600 }}>
              Terms of Service
            </Link>
            <Link to="/fair-housing" style={{ color: activeTab === 'fair-housing' ? '#ffffff' : '#94a3b8', textDecoration: 'none', fontWeight: 600 }}>
              Fair Housing Pledge
            </Link>
            <Link to="/agencies" style={{ color: '#94a3b8', textDecoration: 'none', fontWeight: 600 }}>
              Agencies
            </Link>
            <Link to="/login" style={{ color: '#94a3b8', textDecoration: 'none', fontWeight: 600 }}>
              Login
            </Link>
          </div>
          <div>
            &copy; {new Date().getFullYear()} NATSTONE HOMES Platform. All rights reserved. Equal Housing Opportunity.
          </div>
        </div>
      </footer>
    </div>
  );
}
