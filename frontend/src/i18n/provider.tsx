import { createContext, useContext, useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import en from './en.json' with { type: 'json' };
import ar from './ar.json' with { type: 'json' };

export type MessageKey = keyof typeof en;
type Language = 'en' | 'ar';
const messages: Record<Language, Record<MessageKey, string>> = { en, ar };
type Locale = { language: Language; translate: (key: string) => string; selectLanguage: (language: Language) => void };
const LocaleContext = createContext<Locale | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, selectLanguage] = useState<Language>(() => localStorage.getItem('learning-language') === 'ar' ? 'ar' : 'en');
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.title = messages[language].brand;
    localStorage.setItem('learning-language', language);
  }, [language]);
  const translate = (key: string) => Object.hasOwn(messages[language], key)
    ? messages[language][key as MessageKey] : messages[language].unexpectedError;
  return <LocaleContext.Provider value={{ language, translate, selectLanguage }}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  if (!locale) throw new Error('LocaleProvider is missing.');
  return locale;
}
