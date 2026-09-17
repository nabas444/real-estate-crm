import { query } from '../db.js';
import config from '../config.js';

// Default fallback exchange rates relative to 1 USD
export const FALLBACK_RATES = {
  USD: 1.0,
  ETB: 125.50,    // Ethiopian Birr
  EUR: 0.92,      // Euro
  GBP: 0.79,      // British Pound
  AED: 3.6725,    // UAE Dirham
  SAR: 3.75,      // Saudi Riyal
};

export const SUPPORTED_CURRENCIES = [
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'ETB', symbolNative: 'ብር', decimalDigits: 2, flag: '🇪🇹', formatTemplate: '{amount} {symbol}' },
  { code: 'USD', name: 'US Dollar', symbol: '$', symbolNative: '$', decimalDigits: 2, flag: '🇺🇸', formatTemplate: '{symbol}{amount}' },
  { code: 'EUR', name: 'Euro', symbol: '€', symbolNative: '€', decimalDigits: 2, flag: '🇪🇺', formatTemplate: '{symbol}{amount}' },
  { code: 'GBP', name: 'British Pound', symbol: '£', symbolNative: '£', decimalDigits: 2, flag: '🇬🇧', formatTemplate: '{symbol}{amount}' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', symbolNative: 'د.إ', decimalDigits: 2, flag: '🇦🇪', formatTemplate: '{symbol} {amount}' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', symbolNative: '﷼', decimalDigits: 2, flag: '🇸🇦', formatTemplate: '{symbol} {amount}' },
];

class ExchangeRateService {
  constructor() {
    this.memoryRates = { ...FALLBACK_RATES };
    this.lastFetchedAt = null;
    this.fetchPromise = null;
  }

  /**
   * Determine the ExchangeRate-API endpoint from configuration.
   * Supports:
   *  - Full URL: https://v6.exchangerate-api.com/v6/{KEY}/latest/USD
   *  - Base URL: https://v6.exchangerate-api.com/v6/{KEY}
   *  - Raw API Key: {KEY} via EXCHANGE_RATE_API_KEY or URL
   */
  getApiEndpoint(base = 'USD') {
    const rawUrl = config.exchangeRateApiUrl?.trim();
    const rawKey = config.exchangeRateApiKey?.trim();

    if (rawUrl) {
      // If user put just a bare key in URL (no slash or protocol)
      if (!rawUrl.includes('/') && !rawUrl.startsWith('http')) {
        return `https://v6.exchangerate-api.com/v6/${rawUrl}/latest/${base}`;
      }

      // If it already specifies /latest/
      if (rawUrl.includes('/latest/')) {
        return rawUrl;
      }

      // Clean trailing slashes
      const clean = rawUrl.replace(/\/+$/, '');
      if (clean.endsWith('/latest')) {
        return `${clean}/${base}`;
      }

      // Standard v6 path: https://v6.exchangerate-api.com/v6/{KEY} -> append /latest/{base}
      return `${clean}/latest/${base}`;
    }

    if (rawKey) {
      return `https://v6.exchangerate-api.com/v6/${rawKey}/latest/${base}`;
    }

    return null;
  }

  /**
   * Fetch exchange rates from DB first; if stale (>12h) or empty, attempt live API refresh.
   */
  async getRates() {
    try {
      // 1. Read from DB
      const { rows } = await query(
        `SELECT target_currency, rate, source, last_updated_at FROM exchange_rates WHERE base_currency = 'USD'`
      );

      if (rows && rows.length > 0) {
        let isStale = false;
        const now = Date.now();
        const hasApiConfigured = Boolean(this.getApiEndpoint());

        for (const row of rows) {
          this.memoryRates[row.target_currency] = parseFloat(row.rate);
          const age = now - new Date(row.last_updated_at).getTime();
          // Stale if older than 12 hours
          if (age > 12 * 60 * 60 * 1000) {
            isStale = true;
          }
          // If rates are only seed fallbacks and an API is now configured, trigger refresh
          if (hasApiConfigured && (row.source === 'seed_fallback' || row.source === 'frankfurter_merged')) {
            isStale = true;
          }
        }

        // Trigger background refresh if stale
        if (isStale && !this.fetchPromise) {
          this.refreshFromApi().catch((err) =>
            console.warn('[ExchangeRate] Stale refresh error:', err.message)
          );
        }

        return {
          base: 'USD',
          rates: { ...this.memoryRates },
          lastUpdated: rows[0]?.last_updated_at || new Date().toISOString(),
          source: rows[0]?.source || 'database',
        };
      }

      // 2. DB empty: refresh from API or fall back
      await this.refreshFromApi();
      return {
        base: 'USD',
        rates: { ...this.memoryRates },
        lastUpdated: new Date().toISOString(),
        source: 'api',
      };
    } catch (err) {
      console.warn('[ExchangeRate] DB read error, using fallback rates:', err.message);
      return {
        base: 'USD',
        rates: { ...this.memoryRates },
        lastUpdated: new Date().toISOString(),
        source: 'fallback',
      };
    }
  }

  /**
   * Fetch rates from ExchangeRate-API (with Frankfurter fallback) & persist to DB.
   */
  async refreshFromApi() {
    if (this.fetchPromise) return this.fetchPromise;

    this.fetchPromise = (async () => {
      let success = false;
      const apiUrl = this.getApiEndpoint('USD');

      // 1. Primary: ExchangeRate-API
      if (apiUrl) {
        try {
          const maskedUrl = apiUrl.replace(/\/v6\/([^/]+)/, (m, key) => `/v6/${key.slice(0, 4)}...${key.slice(-4)}`);
          console.log(`[ExchangeRate] Fetching latest rates from ExchangeRate-API (${maskedUrl})...`);

          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8000);

          const res = await fetch(apiUrl, { signal: controller.signal });
          clearTimeout(timeout);

          if (res.ok) {
            const data = await res.json();
            const rates = data.conversion_rates || data.rates;

            if ((data.result === 'success' || rates) && rates) {
              for (const curr of SUPPORTED_CURRENCIES) {
                if (rates[curr.code] !== undefined && !isNaN(rates[curr.code])) {
                  this.memoryRates[curr.code] = parseFloat(rates[curr.code]);
                }
              }

              // Persist to PostgreSQL database
              for (const [curr, r] of Object.entries(this.memoryRates)) {
                await query(
                  `INSERT INTO exchange_rates (base_currency, target_currency, rate, source, last_updated_at)
                   VALUES ('USD', $1, $2, 'exchangerate-api', NOW())
                   ON CONFLICT (base_currency, target_currency) DO UPDATE SET
                     rate = EXCLUDED.rate,
                     source = EXCLUDED.source,
                     last_updated_at = NOW()`,
                  [curr, r]
                );
              }

              this.lastFetchedAt = new Date();
              console.log('[ExchangeRate] ExchangeRate-API rates refreshed and persisted successfully:', this.memoryRates);
              success = true;
            } else {
              console.warn('[ExchangeRate] ExchangeRate-API returned unexpected response:', data);
            }
          } else {
            console.warn(`[ExchangeRate] ExchangeRate-API returned HTTP ${res.status}: ${res.statusText}`);
          }
        } catch (err) {
          console.warn('[ExchangeRate] ExchangeRate-API fetch failed:', err.message);
        }
      }

      // 2. Secondary Fallback: Frankfurter API
      if (!success) {
        try {
          console.log('[ExchangeRate] Falling back to Frankfurter API...');
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 5000);

          const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD', {
            signal: controller.signal,
          });
          clearTimeout(timeout);

          if (res.ok) {
            const data = await res.json();
            const apiRates = data.rates || {};

            if (apiRates.EUR) this.memoryRates.EUR = apiRates.EUR;
            if (apiRates.GBP) this.memoryRates.GBP = apiRates.GBP;

            for (const [curr, r] of Object.entries(this.memoryRates)) {
              await query(
                `INSERT INTO exchange_rates (base_currency, target_currency, rate, source, last_updated_at)
                 VALUES ('USD', $1, $2, 'frankfurter_merged', NOW())
                 ON CONFLICT (base_currency, target_currency) DO UPDATE SET
                   rate = EXCLUDED.rate,
                   source = EXCLUDED.source,
                   last_updated_at = NOW()`,
                [curr, r]
              );
            }
            this.lastFetchedAt = new Date();
            console.log('[ExchangeRate] Frankfurter fallback rates refreshed and saved.');
            success = true;
          }
        } catch (err) {
          console.warn('[ExchangeRate] Frankfurter fallback failed as well, keeping existing cached rates:', err.message);
        }
      }

      return {
        success,
        rates: { ...this.memoryRates },
        lastUpdated: this.lastFetchedAt || new Date().toISOString(),
      };
    })().finally(() => {
      this.fetchPromise = null;
    });

    return this.fetchPromise;
  }

  /**
   * Convert amount from one currency to another using safe financial math.
   * @param {number|string} amount
   * @param {string} fromCurrency
   * @param {string} toCurrency
   * @returns {{ amount: number, formatted: string, rate: number }}
   */
  convert(amount, fromCurrency = 'ETB', toCurrency = 'ETB') {
    const num = parseFloat(amount);
    if (isNaN(num)) {
      return { amount: 0, rate: 1, formatted: '0' };
    }

    const from = (fromCurrency || 'ETB').toUpperCase();
    const to = (toCurrency || 'ETB').toUpperCase();

    if (from === to) {
      return {
        amount: num,
        rate: 1.0,
        formatted: num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      };
    }

    const rates = this.memoryRates;
    const fromRate = rates[from] || FALLBACK_RATES[from] || 1.0;
    const toRate = rates[to] || FALLBACK_RATES[to] || 1.0;

    // Convert: (Amount / fromRate) * toRate
    // Amount in USD = num / fromRate
    // Target amount = (num / fromRate) * toRate
    const effectiveRate = toRate / fromRate;
    const converted = num * effectiveRate;
    const rounded = Math.round(converted * 100) / 100;

    return {
      amount: rounded,
      rate: effectiveRate,
      formatted: rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    };
  }

  /**
   * Format monetary amount with symbol and currency standard.
   */
  format(amount, currencyCode = 'ETB', locale = 'en') {
    const code = (currencyCode || 'ETB').toUpperCase();
    const meta = SUPPORTED_CURRENCIES.find((c) => c.code === code) || {
      symbol: code,
      decimalDigits: 2,
    };

    const num = parseFloat(amount) || 0;
    const formattedNum = num.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US', {
      minimumFractionDigits: meta.decimalDigits ?? 2,
      maximumFractionDigits: meta.decimalDigits ?? 2,
    });

    if (meta.formatTemplate) {
      return meta.formatTemplate.replace('{symbol}', meta.symbol).replace('{amount}', formattedNum);
    }
    return `${meta.symbol} ${formattedNum}`;
  }
}

export const exchangeRateService = new ExchangeRateService();
export default exchangeRateService;
