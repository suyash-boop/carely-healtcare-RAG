import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from '@/components/icons/icon';
import { colors, shadows } from '@/theme/tokens';

import { PressableScale } from './pressable-scale';

type Variant = 'surface' | 'dark' | 'soft' | 'outline' | 'plain';

type Props = {
  icon: IconName;
  /** Required: icon-only buttons need a spoken name. */
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: number;
  iconSize?: number;
  badge?: boolean;
  /** Said after the label when what the button does isn't obvious from its name. */
  hint?: string;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

const bg: Record<Variant, string> = {
  surface: 'rgba(255,255,255,0.9)',
  dark: colors.ink,
  soft: '#F2F4F7',
  outline: '#FFFFFF',
  plain: 'transparent',
};

export function IconButton({ icon, label, onPress, variant = 'surface', size = 48, iconSize, badge, hint, disabled, testID, style }: Props) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={disabled ? { disabled: true } : undefined}
      testID={testID}
      hitSlop={size < 44 ? (44 - size) / 2 : undefined}
      pressedScale={0.92}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: bg[variant],
        },
        variant === 'surface' && shadows.soft,
        variant === 'dark' && shadows.raised,
        variant === 'outline' && { borderWidth: 1, borderColor: colors.line },
        style,
      ]}
    >
      <Icon
        name={icon}
        size={iconSize ?? Math.round(size * 0.42)}
        color={variant === 'dark' ? '#FFFFFF' : colors.ink}
        strokeWidth={variant === 'dark' ? 2.2 : 1.9}
      />
      {badge ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: size * 0.25,
            right: size * 0.27,
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: colors.pink,
            borderWidth: 1.5,
            borderColor: '#FFFFFF',
          }}
        />
      ) : null}
    </PressableScale>
  );
}
