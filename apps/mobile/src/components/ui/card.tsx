import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radii, shadows } from '@/theme/tokens';

type CardProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  padding?: number;
};

/** Solid white card with the soft two-layer shadow. */
export function Card({ children, style, radius = radii.lg, padding = 16 }: CardProps) {
  return (
    <View
      style={[
        { borderRadius: radius, padding, backgroundColor: 'rgba(255,255,255,0.92)' },
        shadows.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * Frosted-glass card. The blur sits in an inner clipped layer, so the shadow on the outer layer
 * still shows on iOS. Android draws a slightly more opaque white instead of a live blur.
 */
export function GlassCard({ children, style, radius = radii.lg, padding = 16 }: CardProps) {
  const useBlur = Platform.OS !== 'android';
  return (
    <View style={[{ borderRadius: radius }, shadows.soft, style]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
        {useBlur ? <BlurView intensity={30} tint="light" style={StyleSheet.absoluteFill} /> : null}
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: useBlur ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.86)',
              borderRadius: radius,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.9)',
            },
          ]}
        />
      </View>
      <View style={{ padding }}>{children}</View>
    </View>
  );
}
