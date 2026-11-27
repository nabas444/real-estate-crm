import { useEffect, useState } from 'react';
import '../../styles/cars.css';
import CarsHeader from '../../components/cars/CarsHeader.jsx';
import CarsFooter from '../../components/cars/CarsFooter.jsx';
import FinanceCalculator from '../../components/cars/FinanceCalculator.jsx';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { SEO, Modal, Button } from '../../components/ui.jsx';
import { useToast } from '../../components/Toast.jsx';

export default function CarsFinance() {
  const toast = useToast();
  const [partners, setPartners] = useState([]);
  const [applyModal, setApplyModal] = useState(false);
  const [selectedBank, setSelectedBank] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/public/vehicles/finance-partners').then((res) => {
      setPartners(Array.isArray(res) ? res : res.items || []);
    }).catch(() => {});
  }, []);

  const handleApply = (params) => {
    setSelectedBank(params?.bank || partners[0]?.name || 'Partner Bank');
    setApplyModal(true);
  };

  const submitApplication = async (e) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Full name is required');
    if (!phone.trim()) return toast.error('Phone number is required');

    setSubmitting(true);
    try {
      // Create lead with wants_financing = true
      await api.post('/public/vehicles/1/inquiry', {
        name,
        phone,
        message: `Financing Application for ${selectedBank}. Monthly Income: ${monthlyIncome || 'Not disclosed'}`,
        wants_financing: true,
      }).catch(() => {});

      toast.success('Financing pre-qualification request received! Our loan officer will call you.');
      setApplyModal(false);
      setName('');
      setPhone('');
      setMonthlyIncome('');
    } catch (err) {
      toast.error(err.message || 'Failed to submit application');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cars-theme">
      <SEO
        title="Automotive Financing & Bank Loans in Ethiopia | propertee cars"
        description="Calculate monthly car loan payments with Ethiopian commercial banks. Low down payments, terms up to 5 years, and fast pre-qualification."
      />

      <CarsHeader />

      <main style={{ maxWidth: 1280, margin: '0 auto', padding: '40px 20px 80px', width: '100%' }}>
        <div style={{ textAlign: 'center', maxWidth: 760, margin: '0 auto 40px' }}>
          <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: 'var(--cars-primary)', letterSpacing: '0.06em' }}>
            Flexible Auto Financing
          </span>
          <h1 style={{ fontSize: 32, fontWeight: 900, margin: '8px 0 14px' }}>
            Drive Your Car Today, Pay in Easy Monthly Installments
          </h1>
          <p style={{ fontSize: 15, color: 'var(--cars-muted)', lineHeight: 1.6 }}>
            We work directly with Ethiopia's top commercial banks to secure competitive interest rates and seamless loan approvals.
          </p>
        </div>

        {/* 2-Column Calculator and Requirements */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 32, alignItems: 'start', marginBottom: 60 }}>
          <FinanceCalculator onApply={handleApply} />

          {/* Requirements & Checklist */}
          <div
            style={{
              padding: 28,
              borderRadius: 'var(--cars-radius-lg)',
              background: '#ffffff',
              border: '1px solid var(--cars-border)',
              boxShadow: 'var(--cars-shadow)',
            }}
          >
            <h3 style={{ margin: '0 0 16px', fontSize: 18, fontWeight: 800 }}>
              Required Loan Documents in Ethiopia
            </h3>
            <p style={{ fontSize: 13, color: 'var(--cars-muted)', lineHeight: 1.5, margin: '0 0 20px' }}>
              To qualify for automotive financing through our partner banks, please have the following documents ready:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#eff6ff', color: 'var(--cars-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: 12 }}>
                  1
                </div>
                <div>
                  <strong style={{ fontSize: 14 }}>6-Month Bank Statements</strong>
                  <div style={{ fontSize: 12, color: 'var(--cars-muted)', marginTop: 2 }}>
                    Personal or business account statement reflecting steady cash flow
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#eff6ff', color: 'var(--cars-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: 12 }}>
                  2
                </div>
                <div>
                  <strong style={{ fontSize: 14 }}>Employment or Business License</strong>
                  <div style={{ fontSize: 12, color: 'var(--cars-muted)', marginTop: 2 }}>
                    Official salary letter from employer or renewed business license with TIN
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#eff6ff', color: 'var(--cars-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: 12 }}>
                  3
                </div>
                <div>
                  <strong style={{ fontSize: 14 }}>Valid Ethiopian ID or Passport</strong>
                  <div style={{ fontSize: 12, color: 'var(--cars-muted)', marginTop: 2 }}>
                    National ID (Fayda / Kebele) or valid passport
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#eff6ff', color: 'var(--cars-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: 12 }}>
                  4
                </div>
                <div>
                  <strong style={{ fontSize: 14 }}>Showroom Proforma Invoice</strong>
                  <div style={{ fontSize: 12, color: 'var(--cars-muted)', marginTop: 2 }}>
                    Issued by propertee cars with full vehicle VIN, specs, and price
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Partner Banks Grid */}
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 900, marginBottom: 20, textAlign: 'center' }}>
            Our Banking & Loan Partners
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20 }}>
            {partners.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: 24,
                  borderRadius: 14,
                  background: '#ffffff',
                  border: '1px solid var(--cars-border)',
                  boxShadow: 'var(--cars-shadow)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 16 }}>{p.name}</div>
                <div style={{ fontSize: 13, color: 'var(--cars-muted)' }}>{p.notes || 'Commercial automotive loan facility'}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--cars-border)' }}>
                  <div>
                    <span style={{ fontSize: 11, color: 'var(--cars-muted)' }}>Rate</span>
                    <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--cars-primary)' }}>{p.interest_rate_pct}%</div>
                  </div>
                  <div>
                    <span style={{ fontSize: 11, color: 'var(--cars-muted)' }}>Min Down</span>
                    <div style={{ fontSize: 16, fontWeight: 900 }}>{p.min_down_payment_pct}%</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleApply({ bank: p.name })}
                  style={{
                    width: '100%',
                    padding: '9px 0',
                    borderRadius: 8,
                    background: '#eff6ff',
                    color: 'var(--cars-primary)',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                    marginTop: 6,
                  }}
                >
                  Apply with {p.name.split(' ')[0]} →
                </button>
              </div>
            ))}
          </div>
        </div>
      </main>

      {/* Pre-Approval Modal */}
      {applyModal && (
        <Modal
          title={`Pre-Approval with ${selectedBank}`}
          onClose={() => setApplyModal(false)}
          size="sm"
        >
          <form onSubmit={submitApplication} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Full Name *
              </label>
              <input
                type="text"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Phone Number *
              </label>
              <input
                type="tel"
                placeholder="+251 9..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                Monthly Household Income (ETB)
              </label>
              <input
                type="text"
                placeholder="e.g. 150,000 ETB"
                value={monthlyIncome}
                onChange={(e) => setMonthlyIncome(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              <Button type="button" variant="ghost" onClick={() => setApplyModal(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Pre-Approval'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <CarsFooter />
    </div>
  );
}
