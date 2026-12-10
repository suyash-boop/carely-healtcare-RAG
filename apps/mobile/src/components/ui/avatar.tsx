import { LinearGradient } from 'expo-linear-gradient';
import { Image, View } from 'react-native';

import { avatarTints, fonts } from '@/theme/tokens';

import { Text } from './text';

type Props = {
  name: string;
  uri?: string | null;
  size?: number;
  ring?: boolean;
};

/** "Vikram Nair" -> "VN"; "Dr Sana Qureshi" -> "SQ". Exported for tests. */
export function initialsOf(name: string): string {
  const words = name
    .replace(/^(dr|mr|mrs|ms|nurse)\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]![0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]![0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Same name, same colour, every time. */
export function tintFor(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return avatarTints[Math.abs(hash) % avatarTints.length]!;
}

export function Avatar({ name, uri, size = 44, ring = true }: Props) {
  const tint = tintFor(name);
  const radius = size / 2;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={name}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        borderWidth: ring ? Math.max(2, size * 0.055) : 0,
        borderColor: '#FFFFFF',
        overflow: 'hidden',
        shadowColor: '#1F2D46',
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} />
      ) : (
        <LinearGradient
          colors={[tint.from, tint.to]}
          start={{ x: 0.2, y: 0.1 }}
          end={{ x: 0.9, y: 1 }}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.32, color: tint.ink, letterSpacing: 0.2 }}>
            {initialsOf(name)}
          </Text>
        </LinearGradient>
      )}
    </View>
  );
}
