import { Platform } from 'react-native';

import { absoluteUrl } from '@/features/clinical/api';

/**
 * An image source for expo-image. Our own paths get the API's address in front; pictures
 * published on Wikimedia Commons load straight from there, and on phones the request says
 * which app it comes from, as Wikimedia asks of apps (browsers send their own).
 */
export function remoteImage(url: string | null | undefined) {
  const uri = absoluteUrl(url);
  if (!uri) return null;
  if (Platform.OS !== 'web' && /^https:\/\/[a-z]+\.wikimedia\.org\//.test(uri)) {
    return { uri, headers: { 'User-Agent': 'Carely/1.0 (hospital app; images from Wikimedia Commons)' } };
  }
  return { uri };
}
