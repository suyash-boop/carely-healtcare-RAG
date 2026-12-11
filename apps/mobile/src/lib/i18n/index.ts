import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import { resources as en } from './locales/en';
import { resources as hi } from './locales/hi';

export type AppLanguage = 'en' | 'hi';

export const APP_LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
];

const i18n = createInstance();

void i18n.use(initReactI18next).init({
  resources: { en, hi },
  lng: 'en',
  fallbackLng: 'en',
  defaultNS: 'common',
  ns: Object.keys(en),
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});

/** The locale for dates and numbers in the current language. */
export function dateLocale(): string {
  return i18n.language === 'hi' ? 'hi-IN' : 'en-GB';
}

export { i18n };
