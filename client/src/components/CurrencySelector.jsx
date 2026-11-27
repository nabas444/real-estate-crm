import React, { useState, useRef, useEffect } from 'react';
import { useCurrency, CURRENCIES } from '../context/CurrencyContext.jsx';
import Icon from './Icon.jsx';

export default function CurrencySelector({ compact = false }) {
  const { activeCurrency, setActiveCurrency, activeMeta } = useCurrency();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const timerRef = useRef(null);

  const handleMouseEnter = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsOpen(true);
  };

  const handleMouseLeave = () => {
    timerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 200);
  };

  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div
      className="relative inline-block text-left"
      ref={dropdownRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{ position: 'relative', display: 'inline-block', flexShrink: 0 }}
    >
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 10px',
          fontSize: 12.5,
          fontWeight: 700,
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          background: '#ffffff',
          color: '#1e293b',
          cursor: 'pointer',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}
        title="Change Currency"
        aria-label="Change Currency"
      >
        <Icon name="coins" size={14} style={{ color: '#059669' }} />
        <span>
          {compact ? activeMeta.code : `${activeMeta.code} (${activeMeta.symbol})`}
        </span>
        <Icon name="chevronDown" size={12} style={{ color: '#94a3b8', transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
      </button>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 6px)',
            width: 210,
            borderRadius: 12,
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.05)',
            padding: '6px 0',
            zIndex: 9999,
          }}
        >
          <div style={{ padding: '6px 14px', fontSize: 11, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid #f1f5f9' }}>
            Display Currency
          </div>
          {CURRENCIES.map((curr) => {
            const isSelected = curr.code === activeCurrency;
            return (
              <button
                key={curr.code}
                type="button"
                onClick={() => {
                  setActiveCurrency(curr.code);
                  setIsOpen(false);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 14px',
                  fontSize: 13,
                  border: 'none',
                  background: isSelected ? '#ecfdf5' : 'transparent',
                  color: isSelected ? '#059669' : '#334155',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontWeight: isSelected ? 800 : 500,
                }}
              >
                <div className="flex flex-col">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <span>{curr.code}</span>
                    <span style={{ color: '#94a3b8', fontSize: 11 }}>({curr.symbolNative})</span>
                  </div>
                  <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{curr.name}</div>
                </div>
                {isSelected && <Icon name="check" size={14} style={{ color: '#059669' }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
