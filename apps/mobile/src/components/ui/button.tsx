import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, gradients, shadows } from '@/theme/tokens';

import { PressableScale } from './pressable-scale';
import { Text } from './text';

export type ButtonVariant = 'primary' | 'secondary' | 'assistant' | 'ghost' | 'inverse';
type Size = 'md' | 'lg';

type Props = {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: Size;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
};

const textColor: Record<ButtonVariant, string> = {
  primary: '#FFFFFF',
  secondary: colors.ink,
  assistant: '#FFFFFF',
  ghost: colors.ink,
  inverse: colors.urgent,
};

const HEIGHT: Record<Size, number> = { md: 44, lg: 54 };

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityHint,
  testID,
}: Props) {
  const inactive = disabled || loading;
  const height = HEIGHT[size];

  const surface: StyleProp<ViewStyle> = [
    styles.base,
    // minHeight (not height) so the label can grow with large system text without clipping.
    { minHeight: height, borderRadius: height / 2, paddingHorizontal: size === 'lg' ? 24 : 18, paddingVertical: 6 },
    variant === 'primary' && [{ backgroundColor: colors.ink }, shadows.raised],
    variant === 'secondary' && { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line },
    variant === 'inverse' && [{ backgroundColor: '#FFFFFF' }, shadows.raised],
    variant === 'assistant' && shadows.violet,
    fullWidth && { alignSelf: 'stretch' },
    inactive && { opacity: 0.5 },
  ];

  const content = (
    <View style={styles.row}>
      {loading ? <ActivityIndicator color={textColor[variant]} /> : icon}
      <Text
        variant="bodyMedium"
        color={textColor[variant]}
        maxFontSizeMultiplier={1.6}
        style={{ fontFamily: fonts.semibold, fontSize: size === 'lg' ? 16 : 14, flexShrink: 1, textAlign: 'center' }}
      >
        {title}
      </Text>
    </View>
  );

  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      testID={testID}
      style={[surface, style]}
    >
      {variant === 'assistant' ? (
        <LinearGradient
          colors={gradients.assistantInk}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: height / 2 }]}
        />
      ) : null}
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
});
