import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * Choices that belong to this phone rather than the account (kept like the app language):
 * whether the care assistant reads every answer aloud, and whether the doctor's copilot
 * summarises a patient as soon as their screen opens.
 */
const KEY = 'hms.device_preferences';

export type DevicePreferences = {
  /** Patients: read every assistant answer aloud, not only answers to spoken questions. */
  readAloud: boolean;
  /** Doctors: ask the copilot for a summary when a patient's screen opens. */
  autoSummary: boolean;
};

const DEFAULTS: DevicePreferences = { readAloud: false, autoSummary: false };

async function load(): Promise<Partial<DevicePreferences>> {
  const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') return {};
  const out: Partial<DevicePreferences> = {};
  for (const k of Object.keys(DEFAULTS) as (keyof DevicePreferences)[]) {
    const v = (parsed as Record<string, unknown>)[k];
    if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

async function save(prefs: DevicePreferences): Promise<void> {
  const raw = JSON.stringify(prefs);
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, raw);
  else await SecureStore.setItemAsync(KEY, raw);
}

type State = DevicePreferences & {
  loaded: boolean;
  set: <K extends keyof DevicePreferences>(key: K, value: DevicePreferences[K]) => void;
};

export const useDevicePreferences = create<State>((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  set: (key, value) => {
    const patch = { [key]: value } as Pick<DevicePreferences, typeof key>;
    set(patch);
    // Saved only once the stored choices are read, so this never overwrites the others.
    void restoreDevicePreferences().then(() => {
      set(patch);
      const { readAloud, autoSummary } = get();
      return save({ readAloud, autoSummary }).catch(() => undefined);
    });
  },
}));

let loading: Promise<void> | null = null;

/** Reads the saved choices once per app run. Safe to call from many screens. */
export function restoreDevicePreferences(): Promise<void> {
  loading ??= load()
    .catch(() => ({}))
    .then((saved) => useDevicePreferences.setState({ ...saved, loaded: true }));
  return loading;
}

/** One device preference, read from storage the first time any screen asks. */
export function useDevicePreference<K extends keyof DevicePreferences>(key: K): DevicePreferences[K] {
  useEffect(() => {
    void restoreDevicePreferences();
  }, []);
  return useDevicePreferences((s) => s[key]);
}
