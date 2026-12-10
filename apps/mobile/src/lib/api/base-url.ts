import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives.
 *
 * - EXPO_PUBLIC_API_URL wins if set (staging, production, or a custom setup).
 * - In development on a phone, the Expo dev server's host is your computer's LAN IP,
 *   so we call Caddy on that same machine at port 8080. No configuration needed.
 * - Android emulators reach the host machine at 10.0.2.2.
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (devHost && devHost !== 'localhost' && devHost !== '127.0.0.1') return `http://${devHost}:8080`;

  if (Platform.OS === 'android') return 'http://10.0.2.2:8080';
  return 'http://localhost:8080';
}

export const apiBaseUrl = resolveBaseUrl();
