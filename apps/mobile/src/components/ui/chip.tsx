import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { colors, fonts } from '@/theme/tokens';

import { PressableScale } from './pressable-scale';
import { Text } from './text';

export type ChipTone =
  | 'glass'
  | 'neutral'
  | 'ai'
  | 'verified'
  | 'urgent'
  | 'today'
  | 'week'
  | 'prescription'
  | 'otc';

const tones: Record<ChipTone, { bg: string; ink: string; border?: string }> = {
  glass: { bg: 'rgba(255,255,255,0.6)', ink: '#1C2333', border: 'rgba(255,255,255,0.9)' },
  neutral: { bg: '#F2F4F7', ink: colors['ink-soft'] },
  ai: { bg: colors['violet-soft'], ink: colors['violet-deep'] },
  verified: { bg: colors['mint-soft'], ink: colors['mint-deep'] },
  urgent: { bg: colors['urgent-soft'], ink: colors.urgent },
  today: { bg: colors['today-soft'], ink: colors.today },
  week: { bg: colors['week-soft'], ink: colors.week },
  prescription: { bg: colors['urgent-soft'], ink: colors.urgent },
  otc: { bg: colors['mint-soft'], ink: colors['mint-deep'] },
};

type Props = {
  label: string;
  tone?: ChipTone;
  icon?: ReactNode;
  /** Leading coloured dot (urgency chips). */
  dot?: boolean;
  /** Shows a check mark (verified answers). */
  check?: boolean;
  size?: 'sm' | 'md';
  onPress?: () => void;
  /** For chips that act as a filter or tab: read out as selected. */
  selected?: boolean;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** Chips are pills with a fixed height, so their text grows only so far with large system text. */
const MAX_FONT_SCALE = 1.4;

export function Chip({ label, tone = 'neutral', icon, dot, check, size = 'sm', onPress, selected, accessibilityHint, testID, style }: Props) {
  const t = tones[tone];
  const height = size === 'sm' ? 26 : 36;
  const body = (
    <>
      {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.ink }} /> : null}
      {check ? <Icon name="check" size={12} color={t.ink} strokeWidth={3} /> : null}
      {icon}
      <Text
        variant="label"
        color={t.ink}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={{ fontFamily: size === 'sm' ? fonts.semibold : fonts.medium, fontSize: size === 'sm' ? 12 : 13.5 }}
      >
        {label}
      </Text>
    </>
  );
  const chipStyle: StyleProp<ViewStyle> = [
    {
      minHeight: height,
      paddingHorizontal: size === 'sm' ? 10 : 14,
      borderRadius: height / 2,
      backgroundColor: t.bg,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
    },
    t.border ? { borderWidth: 1, borderColor: t.border } : null,
    style,
  ];

  if (onPress) {
    return (
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={selected === undefined ? undefined : { selected }}
        // Small chips stay small; the touch area reaches 44pt around them.
        hitSlop={{ top: (44 - height) / 2, bottom: (44 - height) / 2, left: 4, right: 4 }}
        testID={testID}
        style={chipStyle}
      >
        {body}
      </PressableScale>
    );
  }
  return (
    <View style={chipStyle} testID={testID}>
      {body}
    </View>
  );
}
