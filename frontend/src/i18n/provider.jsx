import { createContext, useContext, useLayoutEffect, useState } from 'react';
import en from './en.json' with { type: 'json' };
import ar from './ar.json' with { type: 'json' };

const messages = { en, ar };
const LocaleContext = createContext(null);

export function LocaleProvider({ children }) {
  const [language, selectLanguage] = useState(() => localStorage.getItem('learning-language') === 'ar' ? 'ar' : 'en');
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.title = messages[language].brand;
    localStorage.setItem('learning-language', language);
  }, [language]);
  const translate = (key) => Object.hasOwn(messages[language], key)
    ? messages[language][key] : messages[language].unexpectedError;
  return <LocaleContext.Provider value={{ language, translate, selectLanguage }}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  if (!locale) throw new Error('LocaleProvider is missing.');
  return locale;
}
