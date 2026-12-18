import React, { createContext, useContext, useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { type LanguageCode, SUPPORTED_LANGUAGES, TRANSLATIONS } from './translations.ts';

interface I18nContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string) => string;
}

const STORAGE_KEY = 'finchain_forge_language';

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  setLanguage: () => {},
  t: (key) => TRANSLATIONS.en[key] ?? key,
});

function getInitialLanguage(): LanguageCode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
    if (saved && saved in TRANSLATIONS) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(getInitialLanguage);

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage access errors
    }
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = (key: string): string => {
    return TRANSLATIONS[language]?.[key] ?? TRANSLATIONS.en[key] ?? key;
  };

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export const LanguageSelector: React.FC<{
  compact?: boolean;
}> = ({ compact = false }) => {
  const { language, setLanguage, t } = useI18n();

  return (
    <div className="inline-flex items-center gap-1.5">
      <Globe className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
      {!compact && (
        <label htmlFor="finchain-lang-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
          {t('lang.label')}:
        </label>
      )}
      <select
        id="finchain-lang-select"
        aria-label={t('lang.label')}
        value={language}
        onChange={(e) => setLanguage(e.target.value as LanguageCode)}
        className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:border-teal-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 cursor-pointer"
      >
        {SUPPORTED_LANGUAGES.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {opt.nativeName} ({opt.englishName})
          </option>
        ))}
      </select>
    </div>
  );
};
