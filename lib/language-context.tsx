'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import translations from './translations';

type Lang = 'en' | 'th';

interface LanguageContextValue {
  lang: Lang;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  toggleLang: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('en');

  useEffect(() => {
    const stored = localStorage.getItem('rk-lang');
    if (stored === 'en' || stored === 'th') setLang(stored);
  }, []);

  const toggleLang = () => {
    setLang(current => {
      const next = current === 'en' ? 'th' : 'en';
      localStorage.setItem('rk-lang', next);
      return next;
    });
  };

  return (
    <LanguageContext.Provider value={{ lang, toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useT() {
  const { lang } = useContext(LanguageContext);
  return translations[lang];
}

/** Translated label for an engagement / campaign / submission status. */
export function useStatusText() {
  const t = useT();
  return (status: string) =>
    t.statusText[status] ?? status.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

/** Thai baht, no decimals unless needed. */
export function formatBaht(amount: number) {
  return `฿${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

/** Category values are stored in English; this shows them in the current language. */
export function useCategoryLabel() {
  const t = useT();
  return (category: string) => t.categoryNames[category] ?? category;
}
