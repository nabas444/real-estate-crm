import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../api.js';

export const CURRENCIES = [
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'ETB', symbolNative: 'ብር', decimals: 0, flag: '🇪🇹', formatTemplate: '{amount} {symbol}' },
  { code: 'USD', name: 'US Dollar', symbol: '$', symbolNative: '$', decimals: 0, flag: '🇺🇸', formatTemplate: '{symbol}{amount}' },
  { code: 'EUR', name: 'Euro', symbol: '€', symbolNative: '€', decimals: 0, flag: '🇪🇺', formatTemplate: '{symbol}{amount}' },
  { code: 'GBP', name: 'British Pound', symbol: '£', symbolNative: '£', decimals: 0, flag: '🇬🇧', formatTemplate: '{symbol}{amount}' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', symbolNative: 'د.إ', decimals: 0, flag: '🇦🇪', formatTemplate: '{symbol} {amount}' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', symbolNative: '﷼', decimals: 0, flag: '🇸🇦', formatTemplate: '{symbol} {amount}' },
];

export const FALLBACK_RATES = {
  USD: 1.0,
  ETB: 125.50,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.6725,
  SAR: 3.75,
};

// Global reference for standalone helpers in format.js
export let globalCurrencyConfig = {
  activeCurrency: 'ETB',
  rates: { ...FALLBACK_RATES },
};

const CurrencyContext = createContext(null);

export function CurrencyProvider({ children }) {
  const [activeCurrency, setActiveCurrencyState] = useState(() => {
    try {
      const saved = localStorage.getItem('natstone_currency');
      if (saved && CURRENCIES.some((c) => c.code === saved)) return saved;
    } catch (_) {}
    return 'ETB';
  });

  const [rates, setRates] = useState(FALLBACK_RATES);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  // Sync to global ref
  useEffect(() => {
    globalCurrencyConfig.activeCurrency = activeCurrency;
    globalCurrencyConfig.rates = rates;
  }, [activeCurrency, rates]);

  // Fetch live exchange rates from backend
  const fetchRates = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get('/currency/rates');
      if (data && data.rates) {
        setRates((prev) => ({ ...prev, ...data.rates }));
        setLastUpdated(data.lastUpdated || new Date().toISOString());
      }
    } catch (err) {
      console.warn('Using fallback exchange rates:', err.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  const setActiveCurrency = useCallback((code) => {
    const valid = CURRENCIES.find((c) => c.code === code);
    if (valid) {
      setActiveCurrencyState(valid.code);
      try {
        localStorage.setItem('natstone_currency', valid.code);
      } catch (_) {}
    }
  }, []);

  /**
   * Convert amount between any two currencies using base USD rates.
   */
  const convert = useCallback((amount, from = 'ETB', to = activeCurrency) => {
    const num = parseFloat(amount);
    if (isNaN(num) || num === 0) return 0;

    const fromCurr = (from || 'ETB').toUpperCase();
    const toCurr = (to || activeCurrency).toUpperCase();

    if (fromCurr === toCurr) return num;

    const fromRate = rates[fromCurr] || FALLBACK_RATES[fromCurr] || 1.0;
    const toRate = rates[toCurr] || FALLBACK_RATES[toCurr] || 1.0;

    // USD = num / fromRate
    // Target = USD * toRate
    const converted = (num / fromRate) * toRate;
    return Math.round(converted * 100) / 100;
  }, [rates, activeCurrency]);

  /**
   * Format money into localized display string with symbol and optional conversion.
   */
  const formatMoney = useCallback((amount, options = {}) => {
    const {
      fromCurrency = null,
      toCurrency = activeCurrency,
      compact = false,
      useNative = false,
      showOriginal = false,
    } = options;

    const num = parseFloat(amount);
    if (isNaN(num)) return '—';

    const sourceCurr = (fromCurrency || toCurrency || 'ETB').toUpperCase();
    const targetCurr = (toCurrency || activeCurrency).toUpperCase();

    const finalAmount = sourceCurr !== targetCurr ? convert(num, sourceCurr, targetCurr) : num;

    const meta = CURRENCIES.find((c) => c.code === targetCurr) || {
      symbol: targetCurr,
      symbolNative: targetCurr,
      formatTemplate: '{symbol}{amount}',
    };

    const symbol = useNative ? meta.symbolNative : meta.symbol;

    let formattedNum;
    if (compact && Math.abs(finalAmount) >= 1000) {
      if (Math.abs(finalAmount) >= 1_000_000) {
        formattedNum = `${(finalAmount / 1_000_000).toFixed(finalAmount % 1_000_000 === 0 ? 0 : 1)}M`;
      } else {
        formattedNum = `${(finalAmount / 1000).toFixed(finalAmount % 1000 === 0 ? 0 : 1)}k`;
      }
    } else {
      formattedNum = finalAmount.toLocaleString('en-US', {
        maximumFractionDigits: meta.decimals ?? 0,
      });
    }

    let result = meta.formatTemplate
      ? meta.formatTemplate.replace('{symbol}', symbol).replace('{amount}', formattedNum)
      : `${symbol} ${formattedNum}`;

    if (showOriginal && sourceCurr !== targetCurr) {
      const origMeta = CURRENCIES.find((c) => c.code === sourceCurr) || { symbol: sourceCurr };
      const origFormatted = num.toLocaleString('en-US', { maximumFractionDigits: 0 });
      result += ` (${origMeta.symbol} ${origFormatted})`;
    }

    return result;
  }, [activeCurrency, convert]);

  const value = {
    activeCurrency,
    setActiveCurrency,
    currencies: CURRENCIES,
    rates,
    lastUpdated,
    isLoading,
    refreshRates: fetchRates,
    convert,
    formatMoney,
    activeMeta: CURRENCIES.find((c) => c.code === activeCurrency) || CURRENCIES[0],
  };

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    return {
      activeCurrency: globalCurrencyConfig.activeCurrency || 'ETB',
      setActiveCurrency: () => {},
      currencies: CURRENCIES,
      rates: globalCurrencyConfig.rates || FALLBACK_RATES,
      convert: (amt) => parseFloat(amt) || 0,
      formatMoney: (amt, { compact } = {}) => {
        const v = parseFloat(amt) || 0;
        return `ETB ${v.toLocaleString('en-US')}`;
      },
      activeMeta: CURRENCIES[0],
    };
  }
  return ctx;
}
