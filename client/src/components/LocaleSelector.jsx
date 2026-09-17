import React from 'react';
import LanguageSelector from './LanguageSelector.jsx';
import CurrencySelector from './CurrencySelector.jsx';

export default function LocaleSelector({ compact = false, showLabels = true }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
        verticalAlign: 'middle',
      }}
    >
      <LanguageSelector compact={compact} showLabel={showLabels} />
      <CurrencySelector compact={compact} />
    </div>
  );
}
