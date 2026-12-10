import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { colors, fonts } from '@/theme/tokens';

/**
 * Type scale from the prototype. Letter spacing is tight on large sizes (-0.04em at display),
 * as on iOS system type.
 */
const variants = StyleSheet.create({
  display: { fontFamily: fonts.semibold, fontSize: 34, lineHeight: 38, letterSpacing: -1.36 },
  title: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.9 },
  heading: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 24, letterSpacing: -0.38 },
  subheading: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, letterSpacing: -0.15 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, letterSpacing: -0.15 },
  label: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18, letterSpacing: -0.1 },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, letterSpacing: 0 },
  number: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 26, letterSpacing: -0.72 },
  bigNumber: { fontFamily: fonts.semibold, fontSize: 44, lineHeight: 46, letterSpacing: -1.76 },
});

export type TextVariant = keyof typeof variants;

const defaultColor: Record<TextVariant, string> = {
  display: colors.ink,
  title: colors.ink,
  heading: colors.ink,
  subheading: colors.ink,
  body: colors.ink,
  bodyMedium: colors.ink,
  label: colors['ink-soft'],
  caption: colors.muted,
  number: colors.ink,
  bigNumber: colors.ink,
};

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  color?: string;
  align?: TextStyle['textAlign'];
  className?: string;
};

export function Text({ variant = 'body', color, align, style, ...rest }: AppTextProps) {
  return (
    <RNText
      style={[variants[variant], { color: color ?? defaultColor[variant], textAlign: align }, style]}
      {...rest}
    />
  );
}
