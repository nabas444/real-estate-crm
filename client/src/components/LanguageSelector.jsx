import React, { useState, useRef, useEffect } from 'react';
import { useI18n, LANGUAGES } from '../i18n/I18nContext.jsx';
import Icon from './Icon.jsx';

export default function LanguageSelector({ compact = false, showLabel = true }) {
  const { language, setLanguage, currentLangMeta } = useI18n();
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

  // Close when clicking outside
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
          fontWeight: 600,
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          background: '#ffffff',
          color: '#334155',
          cursor: 'pointer',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}
        title="Change Language"
        aria-label="Change Language"
      >
        <Icon name="globe" size={14} style={{ color: 'var(--purple)' }} />
        {showLabel && (
          <span style={{ fontWeight: 700 }}>
            {compact ? currentLangMeta.code.toUpperCase() : currentLangMeta.nativeName}
          </span>
        )}
        <Icon name="chevronDown" size={12} style={{ color: '#94a3b8', transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
      </button>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 6px)',
            width: 190,
            borderRadius: 12,
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.05)',
            padding: '6px 0',
            zIndex: 9999,
          }}
        >
          <div style={{ padding: '6px 14px', fontSize: 11, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid #f1f5f9' }}>
            Select Language
          </div>
          {LANGUAGES.map((lang) => {
            const isSelected = lang.code === language;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  setLanguage(lang.code);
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
                  background: isSelected ? '#f5f3ff' : 'transparent',
                  color: isSelected ? 'var(--purple)' : '#334155',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontWeight: isSelected ? 800 : 500,
                }}
              >
                <div>
                  <div>{lang.nativeName}</div>
                  <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{lang.name}</div>
                </div>
                {isSelected && <Icon name="check" size={14} style={{ color: 'var(--purple)' }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
