import React, { useState, useEffect } from 'react';
import { useCurrency, CURRENCIES } from '../context/CurrencyContext.jsx';
import { Card, CardHead } from './ui.jsx';
import Icon from './Icon.jsx';

export default function CurrencyConverterWidget({ amount = 0, baseCurrency = 'ETB' }) {
  const { activeCurrency, convert, rates, formatMoney } = useCurrency();
  const [sourceAmount, setSourceAmount] = useState(amount || 0);
  const [sourceCurr, setSourceCurr] = useState(baseCurrency || 'ETB');
  const [targetCurr, setTargetCurr] = useState(activeCurrency || 'USD');

  // Sync if base property changes
  useEffect(() => {
    if (amount) setSourceAmount(amount);
    if (baseCurrency) setSourceCurr(baseCurrency);
  }, [amount, baseCurrency]);

  const convertedValue = convert(sourceAmount, sourceCurr, targetCurr);

  const swapCurrencies = () => {
    setSourceCurr(targetCurr);
    setTargetCurr(sourceCurr);
    setSourceAmount(convertedValue);
  };

  const targetMeta = CURRENCIES.find((c) => c.code === targetCurr) || CURRENCIES[0];
  const sourceMeta = CURRENCIES.find((c) => c.code === sourceCurr) || CURRENCIES[0];

  return (
    <Card className="currency-converter-card" style={{ background: 'linear-gradient(145deg, #ffffff, #fbfaff)', border: '1px solid #e2dfec' }}>
      <CardHead
        title="Currency Converter"
        action={
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--purple)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <Icon name="sparkles" size={12} /> Live Rates
          </span>
        }
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Source Amount & Currency */}
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
              Original Amount
            </label>
            <input
              type="number"
              value={sourceAmount}
              onChange={(e) => setSourceAmount(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--line)',
                fontSize: 13,
                fontWeight: 700,
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div style={{ width: 95 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
              Currency
            </label>
            <select
              value={sourceCurr}
              onChange={(e) => setSourceCurr(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 6px',
                borderRadius: 8,
                border: '1px solid var(--line)',
                fontSize: 12,
                fontWeight: 700,
                background: '#fff',
                boxSizing: 'border-box',
              }}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Swap Button */}
        <div style={{ display: 'flex', justifyContent: 'center', margin: '-4px 0' }}>
          <button
            type="button"
            onClick={swapCurrencies}
            title="Swap currencies"
            style={{
              border: '1px solid var(--line)',
              background: '#fff',
              borderRadius: '50%',
              width: 28,
              height: 28,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--purple)',
              boxShadow: '0 2px 5px rgba(0,0,0,0.04)',
            }}
          >
            <Icon name="arrowRightLeft" size={13} />
          </button>
        </div>

        {/* Target Currency & Result */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>
              Converted Value ({targetCurr})
            </label>
            <select
              value={targetCurr}
              onChange={(e) => setTargetCurr(e.target.value)}
              style={{
                padding: '3px 6px',
                borderRadius: 6,
                border: '1px solid var(--line)',
                fontSize: 11,
                fontWeight: 700,
                background: '#fff',
              }}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbolNative})
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'linear-gradient(135deg, #f5f3ff, #ede9fe)',
              border: '1px solid #ddd6fe',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <span style={{ fontSize: 20, fontWeight: 900, color: '#5b21b6' }}>
                {targetMeta.symbol} {convertedValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#6d28d9', background: '#fff', padding: '2px 8px', borderRadius: 12 }}>
              {targetCurr}
            </span>
          </div>
        </div>

        {/* Rate info footnote */}
        <div style={{ fontSize: 10.5, color: 'var(--muted)', textAlign: 'center', marginTop: 2 }}>
          1 {sourceCurr} ≈ {(convert(1, sourceCurr, targetCurr) || 0).toFixed(4)} {targetCurr}
        </div>
      </div>
    </Card>
  );
}
