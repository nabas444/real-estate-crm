import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import en from './locales/en.json';
import am from './locales/am.json';
import om from './locales/om.json';
import ar from './locales/ar.json';
import fr from './locales/fr.json';

const LOCALES = { en, am, om, ar, fr };

export const LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', flag: '🇬🇧' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ', dir: 'ltr', flag: '🇪🇹' },
  { code: 'om', name: 'Afaan Oromoo', nativeName: 'Afaan Oromoo', dir: 'ltr', flag: '🇪🇹' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', flag: '🇸🇦' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr', flag: '🇫🇷' },
];

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem('natstone_language');
      if (saved && LOCALES[saved]) return saved;
      // Auto-detect browser language if supported
      const navLang = navigator.language?.slice(0, 2);
      if (navLang && LOCALES[navLang]) return navLang;
    } catch (_) {}
    return 'en';
  });

  const isRtl = language === 'ar';

  // Apply RTL and language attribute to DOM
  useEffect(() => {
    try {
      localStorage.setItem('natstone_language', language);
    } catch (_) {}

    document.documentElement.lang = language;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    if (isRtl) {
      document.body.classList.add('is-rtl');
    } else {
      document.body.classList.remove('is-rtl');
    }
  }, [language, isRtl]);

  const setLanguage = useCallback((newLang) => {
    if (LOCALES[newLang]) {
      setLanguageState(newLang);
    }
  }, []);

  /**
   * Translate key with interpolation and fallback.
   * Never renders raw dot-notation keys like "common.save" if missing.
   */
  const t = useCallback((key, params = {}, defaultText = '') => {
    if (!key) return '';

    const parts = key.split('.');
    
    // 1. Check current locale
    let text = parts.reduce((obj, k) => (obj && obj[k] !== undefined ? obj[k] : null), LOCALES[language]);

    // 2. Fallback to English
    if (!text && language !== 'en') {
      text = parts.reduce((obj, k) => (obj && obj[k] !== undefined ? obj[k] : null), LOCALES.en);
    }

    // 3. Fallback to defaultText or humanized key suffix
    if (!text) {
      if (defaultText) {
        text = defaultText;
      } else {
        // Humanize last segment: e.g. "hero_title" -> "Hero Title"
        const last = parts[parts.length - 1];
        text = last.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }

    // 4. Interpolate {param} or {{param}}
    if (params && typeof params === 'object') {
      for (const [pKey, pVal] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{\\{?\\s*${pKey}\\s*\\}?}`, 'g'), pVal);
      }
    }

    return text;
  }, [language]);

  const value = {
    language,
    setLanguage,
    t,
    isRtl,
    languages: LANGUAGES,
    currentLangMeta: LANGUAGES.find((l) => l.code === language) || LANGUAGES[0],
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    // Graceful fallback if outside provider
    return {
      language: 'en',
      setLanguage: () => {},
      t: (key, _, def) => def || key.split('.').pop().replace(/_/g, ' '),
      isRtl: false,
      languages: LANGUAGES,
      currentLangMeta: LANGUAGES[0],
    };
  }
  return ctx;
}
