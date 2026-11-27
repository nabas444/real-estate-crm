import { useState, useEffect } from 'react';
import Icon from '../Icon.jsx';
import { money } from '../../format.js';
import { api } from '../../api.js';

export default function FinanceCalculator({ initialPrice = 2500000, onApply }) {
  const [price, setPrice] = useState(initialPrice);
  const [downPaymentPct, setDownPaymentPct] = useState(25);
  const [months, setMonths] = useState(60);
  const [partners, setPartners] = useState([]);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');

  useEffect(() => {
    api.get('/public/vehicles/finance-partners').then((res) => {
      const list = Array.isArray(res) ? res : res.items || [];
      setPartners(list);
      if (list.length > 0) {
        setSelectedPartnerId(list[0].id);
        if (list[0].min_down_payment_pct) {
          setDownPaymentPct(list[0].min_down_payment_pct);
        }
      }
    }).catch(() => {});
  }, []);

  const activePartner = partners.find((p) => String(p.id) === String(selectedPartnerId)) || {
    name: 'Standard Ethiopian Bank',
    interest_rate_pct: 16.5,
    min_down_payment_pct: 20,
    max_term_months: 60,
  };

  const downPaymentAmount = price * (downPaymentPct / 100);
  const loanPrincipal = price - downPaymentAmount;
  const annualRate = (activePartner.interest_rate_pct || 16.5) / 100;
  const monthlyRate = annualRate / 12;
  const monthlyPayment = loanPrincipal > 0 && monthlyRate > 0 && months > 0
    ? (loanPrincipal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months))
    : 0;

  const totalPaid = monthlyPayment * months;
  const totalInterest = Math.max(0, totalPaid - loanPrincipal);
  const principalPct = totalPaid > 0 ? Math.min(100, Math.max(0, (loanPrincipal / totalPaid) * 100)) : 100;

  return (
    <div
      style={{
        padding: 24,
        borderRadius: 'var(--cars-radius-lg)',
        background: '#ffffff',
        border: '1px solid var(--cars-border)',
        boxShadow: 'var(--cars-shadow)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: '#eff6ff',
            color: 'var(--cars-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="dollar" size={20} />
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Auto Loan & Financing Calculator</h3>
          <div style={{ fontSize: 12, color: 'var(--cars-muted)', marginTop: 2 }}>
            Estimate your monthly payment with Ethiopian partner banks
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Partner Bank Selector */}
        {partners.length > 0 && (
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
              Select Financing Bank
            </label>
            <select
              value={selectedPartnerId}
              onChange={(e) => {
                setSelectedPartnerId(e.target.value);
                const p = partners.find((x) => String(x.id) === String(e.target.value));
                if (p && p.min_down_payment_pct && downPaymentPct < p.min_down_payment_pct) {
                  setDownPaymentPct(p.min_down_payment_pct);
                }
              }}
              style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--cars-border)' }}
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.interest_rate_pct}% APR • Min {p.min_down_payment_pct}% Down)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Vehicle Price */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <label htmlFor="finance-price-range" style={{ fontSize: 12, fontWeight: 700 }}>Vehicle Price</label>
            <span style={{ fontWeight: 800, fontSize: 14 }}>{money(price, 'ETB')}</span>
          </div>
          <input
            id="finance-price-range"
            type="range"
            min="500000"
            max="15000000"
            step="50000"
            value={price}
            aria-label="Vehicle price"
            onChange={(e) => setPrice(parseFloat(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--cars-primary)' }}
          />
        </div>

        {/* Down Payment % */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <label htmlFor="finance-downpayment-range" style={{ fontSize: 12, fontWeight: 700 }}>
              Down Payment ({downPaymentPct}%)
            </label>
            <span style={{ fontWeight: 800, fontSize: 14 }}>{money(downPaymentAmount, 'ETB')}</span>
          </div>
          <input
            id="finance-downpayment-range"
            type="range"
            min={activePartner.min_down_payment_pct || 20}
            max="70"
            step="5"
            value={downPaymentPct}
            aria-label="Down payment percentage"
            onChange={(e) => setDownPaymentPct(parseInt(e.target.value, 10))}
            style={{ width: '100%', accentColor: 'var(--cars-primary)' }}
          />
        </div>

        {/* Loan Term */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <label htmlFor="finance-term-range" style={{ fontSize: 12, fontWeight: 700 }}>Loan Duration</label>
            <span style={{ fontWeight: 800, fontSize: 14 }}>{months} Months ({(months / 12).toFixed(1)} Years)</span>
          </div>
          <input
            id="finance-term-range"
            type="range"
            min="12"
            max={activePartner.max_term_months || 60}
            step="6"
            value={months}
            aria-label="Loan duration months"
            onChange={(e) => setMonths(parseInt(e.target.value, 10))}
            style={{ width: '100%', accentColor: 'var(--cars-primary)' }}
          />
        </div>

        {/* Payment Summary Box */}
        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
            border: '1px solid #bfdbfe',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--cars-primary)' }}>
            Estimated Monthly Payment
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#1e3a8a', marginTop: 4 }}>
            {money(monthlyPayment, 'ETB')} <span style={{ fontSize: 13, fontWeight: 600 }}>/ month</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--cars-muted)', marginTop: 4 }}>
            Principal: {money(loanPrincipal, 'ETB')} • Rate: {activePartner.interest_rate_pct}% APR
          </div>

          {/* Animated Amortization Distribution Bar */}
          <div style={{ marginTop: 14 }}>
            <div
              style={{
                height: 8,
                borderRadius: 4,
                background: '#e2e8f0',
                overflow: 'hidden',
                display: 'flex',
              }}
              role="progressbar"
              aria-valuenow={Math.round(principalPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Principal vs Interest ratio"
            >
              <div
                style={{
                  width: `${principalPct}%`,
                  background: 'var(--cars-primary)',
                  transition: 'width 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                title={`Principal: ${money(loanPrincipal, 'ETB')}`}
              />
              <div
                style={{
                  width: `${100 - principalPct}%`,
                  background: '#f59e0b',
                  transition: 'width 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                title={`Total Interest: ${money(totalInterest, 'ETB')}`}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--cars-muted)', marginTop: 6 }}>
              <span>
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--cars-primary)', marginRight: 4 }} />
                Principal ({Math.round(principalPct)}%)
              </span>
              <span>
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#f59e0b', marginRight: 4 }} />
                Interest ({Math.round(100 - principalPct)}%)
              </span>
            </div>
          </div>
        </div>

        {onApply && (
          <button
            type="button"
            onClick={() => onApply({ bank: activePartner.name, price, downPaymentAmount, monthlyPayment, months })}
            style={{
              padding: '12px 0',
              borderRadius: 10,
              background: 'var(--cars-primary)',
              color: '#ffffff',
              border: 'none',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Apply for Bank Pre-Approval
          </button>
        )}
      </div>
    </div>
  );
}
