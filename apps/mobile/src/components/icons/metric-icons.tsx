import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Mask, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useSvgId } from '@/lib/svg-id';

/**
 * Glossy duotone icons for health metrics: a gradient glyph with a white highlight,
 * on a softly shaded circle. Sized for metric tiles (30px) but scale cleanly.
 */
type Props = { size?: number };

function Base({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <>
      <Defs>
        <RadialGradient id={`${id}-bg`} cx="0.35" cy="0.3" r="0.8">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </RadialGradient>
      </Defs>
      <Circle cx="15" cy="15" r="15" fill={`url(#${id}-bg)`} />
    </>
  );
}

export function HeartMetricIcon({ size = 30 }: Props) {
  const id = useSvgId('heart');
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Base id={id} from="#FFEDF1" to="#FFC9D4" />
      <Defs>
        <LinearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FF8AA4" />
          <Stop offset="1" stopColor="#F0507A" />
        </LinearGradient>
      </Defs>
      <Path d="M15 22.2s-7-4.3-7-9.3a3.9 3.9 0 0 1 7-2.4 3.9 3.9 0 0 1 7 2.4c0 5-7 9.3-7 9.3z" fill={`url(#${id}-g)`} />
      <Path d="M9.6 14.6h2.6l1.4-2.4 2 4.2 1.3-1.8h3.4" fill="none" stroke="#FFFFFF" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Ellipse cx="11.6" cy="11.6" rx="1.6" ry="1" fill="#FFFFFF" opacity={0.7} transform="rotate(-35 11.6 11.6)" />
    </Svg>
  );
}

export function SleepMetricIcon({ size = 30 }: Props) {
  const id = useSvgId('sleep');
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Base id={id} from="#F1EEFF" to="#D6CFFF" />
      <Defs>
        <LinearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#A79AFF" />
          <Stop offset="1" stopColor="#6A55F0" />
        </LinearGradient>
        <Mask id={`${id}-cut`}>
          <Rect width="30" height="30" fill="#FFFFFF" />
          <Circle cx="18.6" cy="11.4" r="5.4" fill="#000000" />
        </Mask>
      </Defs>
      <G mask={`url(#${id}-cut)`}>
        <Circle cx="14" cy="15.6" r="7.4" fill={`url(#${id}-g)`} />
      </G>
      <Path d="M9.3 14.4a5 5 0 0 1 2-3.6" fill="none" stroke="#FFFFFF" strokeOpacity={0.75} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M20.5 8.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill="#6A55F0" />
    </Svg>
  );
}

export function SugarMetricIcon({ size = 30 }: Props) {
  const id = useSvgId('sugar');
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Base id={id} from="#E9FBF3" to="#C2EEDA" />
      <Defs>
        <LinearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#6FE3BC" />
          <Stop offset="1" stopColor="#1FAE80" />
        </LinearGradient>
      </Defs>
      <Path d="M15 7.2s5.4 5.8 5.4 9.8a5.4 5.4 0 0 1-10.8 0c0-4 5.4-9.8 5.4-9.8z" fill={`url(#${id}-g)`} />
      <Path d="M12.6 16.6a2.6 2.6 0 0 0 1.4 2.5" fill="none" stroke="#FFFFFF" strokeOpacity={0.85} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

export function PressureMetricIcon({ size = 30 }: Props) {
  const id = useSvgId('bp');
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Base id={id} from="#FFF4DD" to="#FFE1A8" />
      <Defs>
        <LinearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFC15A" />
          <Stop offset="1" stopColor="#E8890F" />
        </LinearGradient>
      </Defs>
      <Circle cx="15" cy="16" r="7" fill={`url(#${id}-g)`} />
      <Path d="M15 16l3-3.2" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx="15" cy="16" r="1.3" fill="#FFFFFF" />
      <Path d="M10.6 13.4a5 5 0 0 1 2.4-2.4" fill="none" stroke="#FFFFFF" strokeOpacity={0.75} strokeWidth={1.2} strokeLinecap="round" />
    </Svg>
  );
}
