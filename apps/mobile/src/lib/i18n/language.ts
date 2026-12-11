import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { useSession } from '@/features/auth/session-store';

import { i18n, type AppLanguage } from '.';

/**
 * The app's language. Patients choose English or Hindi (the phone's language until they
 * do). Doctor and admin screens are always in English.
 */
const KEY = 'hms.app_language';

async function load(): Promise<AppLanguage | null> {
  const v = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  return v === 'en' || v === 'hi' ? v : null;
}

async function save(v: AppLanguage): Promise<void> {
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, v);
  else await SecureStore.setItemAsync(KEY, v);
}

function phoneLanguage(): AppLanguage {
  return getLocales()[0]?.languageCode === 'hi' ? 'hi' : 'en';
}

type LanguageState = {
  /** What the patient picked, or null if they haven't. */
  choice: AppLanguage | null;
  loaded: boolean;
  restore: () => Promise<void>;
  choose: (v: AppLanguage) => void;
};

export const useLanguage = create<LanguageState>((set) => ({
  choice: null,
  loaded: false,
  restore: async () => {
    let choice: AppLanguage | null = null;
    try {
      choice = await load();
    } catch {
      // unreadable storage: use the phone's language
    }
    set({ choice, loaded: true });
  },
  choose: (v) => {
    set({ choice: v });
    void save(v);
  },
}));

/** The language the screens should be in right now. */
export function effectiveLanguage(choice: AppLanguage | null, role: string | null | undefined): AppLanguage {
  if (role && role !== 'patient') return 'en';
  return choice ?? phoneLanguage();
}

/** Keeps i18next in step with the patient's choice and who is signed in. */
export function useApplyLanguage(): void {
  const choice = useLanguage((s) => s.choice);
  const role = useSession((s) => s.user?.role);
  useEffect(() => {
    const lng = effectiveLanguage(choice, role);
    if (i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [choice, role]);
}
