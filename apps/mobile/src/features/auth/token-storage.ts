import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The refresh token lives in the phone's secure storage (Keychain / Keystore).
 * Web has no secure store, so development builds on web use localStorage.
 */
const KEY = 'hms.refresh_token';

export async function loadRefreshToken(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
  return SecureStore.getItemAsync(KEY);
}

export async function saveRefreshToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(KEY, token);
    return;
  }
  await SecureStore.setItemAsync(KEY, token);
}

export async function clearRefreshToken(): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(KEY);
    return;
  }
  await SecureStore.deleteItemAsync(KEY);
}
