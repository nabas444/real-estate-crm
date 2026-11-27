// Formatting helpers shared across pages.
import { globalCurrencyConfig, CURRENCIES, FALLBACK_RATES } from './context/CurrencyContext.jsx';

export function money(n, options = {}) {
  const opts = typeof options === 'boolean' ? { compact: options } : (options || {});
  const {
    compact = false,
    currency = null,
    fromCurrency = null,
    useNative = false,
    showOriginal = false,
  } = opts;

  const v = Number(n);
  if (isNaN(v)) return '—';

  const targetCurr = (currency || globalCurrencyConfig?.activeCurrency || 'ETB').toUpperCase();
  const sourceCurr = (fromCurrency || targetCurr).toUpperCase();

  // Convert if source and target differ
  let finalVal = v;
  if (sourceCurr !== targetCurr) {
    const rates = globalCurrencyConfig?.rates || FALLBACK_RATES;
    const fromRate = rates[sourceCurr] || FALLBACK_RATES[sourceCurr] || 1.0;
    const toRate = rates[targetCurr] || FALLBACK_RATES[targetCurr] || 1.0;
    finalVal = (v / fromRate) * toRate;
  }

  const meta = CURRENCIES.find((c) => c.code === targetCurr) || {
    symbol: targetCurr,
    symbolNative: targetCurr,
    formatTemplate: '{symbol}{amount}',
  };

  const symbol = useNative ? meta.symbolNative : meta.symbol;

  let formattedNum;
  if (compact && Math.abs(finalVal) >= 1000) {
    if (Math.abs(finalVal) >= 1_000_000) {
      formattedNum = `${(finalVal / 1_000_000).toFixed(finalVal % 1_000_000 === 0 ? 0 : 1)}M`;
    } else {
      formattedNum = `${(finalVal / 1000).toFixed(finalVal % 1000 === 0 ? 0 : 1)}k`;
    }
  } else {
    formattedNum = Math.round(finalVal).toLocaleString('en-US');
  }

  let formattedStr = meta.formatTemplate
    ? meta.formatTemplate.replace('{symbol}', symbol).replace('{amount}', formattedNum)
    : `${symbol} ${formattedNum}`;

  if (showOriginal && sourceCurr !== targetCurr) {
    const origMeta = CURRENCIES.find((c) => c.code === sourceCurr) || { symbol: sourceCurr };
    formattedStr += ` (${origMeta.symbol} ${Math.round(v).toLocaleString('en-US')})`;
  }

  return formattedStr;
}

export function num(n) {
  return (Number(n) || 0).toLocaleString('en-US');
}

export function dateShort(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt)) return '—';
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function dateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt)) return '—';
  return dt.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function timeOnly(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return '';
  return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function fromNow(d) {
  if (!d) return '';
  const diff = Date.now() - new Date(d).getTime();
  const abs = Math.abs(diff);
  const past = diff >= 0;
  const mins = Math.round(abs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return past ? `${mins}m ago` : `in ${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return past ? `${hrs}h ago` : `in ${hrs}h`;
  const days = Math.round(hrs / 24);
  if (days < 30) return past ? `${days}d ago` : `in ${days}d`;
  const months = Math.round(days / 30);
  return past ? `${months}mo ago` : `in ${months}mo`;
}

export function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/** Turn a snake_case / lowercase status into a Title Case label. */
export function label(s = '') {
  const custom = {
    suv: 'SUV',
    cvt: 'CVT',
    ev: 'EV',
    fwd: 'FWD',
    rwd: 'RWD',
    awd: 'AWD',
    '4wd': '4WD',
    vin: 'VIN',
  };
  const key = String(s).toLowerCase().trim();
  if (custom[key]) return custom[key];
  return String(s)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function toInputDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return '';
  return dt.toISOString().slice(0, 10);
}

export function toInputDateTime(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return '';
  const off = dt.getTimezoneOffset();
  return new Date(dt.getTime() - off * 60000).toISOString().slice(0, 16);
}

export const formatCurrency = money;
export const formatDate = dateShort;

