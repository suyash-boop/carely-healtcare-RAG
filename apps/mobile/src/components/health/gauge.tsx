import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/ui/text';
import { useSvgId } from '@/lib/svg-id';
import { colors } from '@/theme/tokens';

import { gaugeFillLength } from './gauge-math';

type Props = {
  value: number;
  max: number;
  label: string;
  /** Width in points; height follows the 300:158 artwork. */
  width?: number;
};

const R = 118;
const ARC = `M32 138A${R} ${R} 0 0 1 268 138`;

/**
 * Semicircle gauge: soft lime fill over a hatched remainder, as in the design.
 * The number sits inside the arc; screen readers hear "label: value of max".
 */
export function Gauge({ value, max, label, width = 300 }: Props) {
  const { t } = useTranslation('home');
  const id = useSvgId('gauge');
  const height = (width * 158) / 300;
  const fill = gaugeFillLength(value, max, R);

  return (
    <View
      style={{ width, height, alignSelf: 'center' }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('gaugeA11y', { label, value, max })}
      accessibilityValue={{ min: 0, max, now: value }}
    >
      <Svg width={width} height={height} viewBox="0 0 300 158">
        <Defs>
          <Pattern id={`${id}-hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <Rect width="7" height="7" fill="#FFFFFF" />
            <Line x1="0" y1="0" x2="0" y2="7" stroke="#B9BFC9" strokeWidth={1.6} />
          </Pattern>
          <LinearGradient id={`${id}-fill`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor="#E4F4C8" />
            <Stop offset="0.6" stopColor="#D2EEA9" />
            <Stop offset="1" stopColor="#C3E890" />
          </LinearGradient>
        </Defs>
        <Path d={ARC} fill="none" stroke="#EDEFF3" strokeWidth={26} strokeLinecap="round" />
        <Path d={ARC} fill="none" stroke={`url(#${id}-hatch)`} strokeWidth={22} strokeLinecap="round" />
        {fill > 0 ? (
          <Path
            d={ARC}
            fill="none"
            stroke={`url(#${id}-fill)`}
            strokeWidth={24}
            strokeLinecap="round"
            strokeDasharray={`${fill} 1000`}
          />
        ) : null}
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: height * 0.06, alignItems: 'center', gap: 2 }}>
        <Text variant="label" color={colors.muted} style={{ fontSize: 14 }}>
          {label}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
          <Text variant="bigNumber">{value}</Text>
          <Text variant="bodyMedium" color={colors.muted} style={{ fontSize: 17 }}>
            /{max}
          </Text>
        </View>
      </View>
    </View>
  );
}
