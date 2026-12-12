import { Image } from 'expo-image';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useSvgId } from '@/lib/svg-id';
import { remoteImage } from '@/lib/remote-image';

/** Mixes a hex colour toward another: t=0 gives `a`, t=1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => {
    const x = h.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
  };
  const [ar, ag, ab] = p(a);
  const [br, bg, bb] = p(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t)
    .toString(16)
    .padStart(2, '0');
  return `#${c(ar!, br!)}${c(ag!, bg!)}${c(ab!, bb!)}`;
}

const FALLBACK = '#5B9BFF';

type Props = {
  form?: string | null;
  colour?: string | null;
  imageUrl?: string | null;
  size?: number;
  /** Spoken name; the art is decorative when omitted. */
  label?: string;
};

/**
 * A medicine's picture. Shows the pharmacy's product photo when there is one; otherwise draws
 * the pack for its form (blister strip, bottle, inhaler, pen, dropper, tube, sachet) in the
 * medicine's own colour, so every medicine is recognisable before it's photographed.
 */
export function MedicineArt({ form, colour, imageUrl, size = 56, label }: Props) {
  const id = useSvgId('med');
  const base = colour && /^#[0-9a-f]{6}$/i.test(colour) ? colour : FALLBACK;
  const tint = mix(base, '#FFFFFF', 0.86);
  const tint2 = mix(base, '#FFFFFF', 0.72);
  const deep = mix(base, '#0E1320', 0.18);
  const light = mix(base, '#FFFFFF', 0.35);
  const a11y = label
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label }
    : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };

  if (imageUrl) {
    return (
      <View {...a11y} style={{ width: size, height: size, borderRadius: size * 0.3, overflow: 'hidden', backgroundColor: tint }}>
        <Image
          source={remoteImage(imageUrl)}
          cachePolicy="memory-disk"
          transition={200}
          contentFit="cover"
          recyclingKey={imageUrl}
          style={{ width: '100%', height: '100%' }}
        />
      </View>
    );
  }

  const foil = `url(#${id}-foil)`;
  const body = `url(#${id}-body)`;

  let glyph: React.ReactNode;
  switch (form) {
    case 'capsule':
      glyph = (
        <G>
          <Rect x="12" y="15" width="40" height="34" rx="7" fill={foil} stroke="#D6DCE5" strokeWidth="1" />
          {[0, 1].map((r) =>
            [0, 1].map((c) => (
              <G key={`${r}${c}`} transform={`translate(${17 + c * 18} ${20 + r * 15}) rotate(-28 6 4)`}>
                <Rect x="0" y="0" width="14" height="8" rx="4" fill={light} />
                <Path d="M7 0h3a4 4 0 0 1 0 8H7z" fill={base} />
              </G>
            )),
          )}
        </G>
      );
      break;
    case 'syrup':
      glyph = (
        <G>
          <Rect x="25" y="9" width="14" height="7" rx="2" fill={deep} />
          <Path d="M24 16h16v4c5 2 8 6 8 11v18a5 5 0 0 1-5 5H21a5 5 0 0 1-5-5V31c0-5 3-9 8-11z" fill={body} />
          <Rect x="19" y="32" width="26" height="14" rx="3" fill="#FFFFFF" opacity={0.9} />
          <Rect x="23" y="36" width="12" height="2.4" rx="1.2" fill={base} />
          <Rect x="23" y="40.5" width="18" height="2" rx="1" fill={tint2} />
        </G>
      );
      break;
    case 'inhaler':
      glyph = (
        <G>
          <Rect x="22" y="8" width="16" height="30" rx="6" fill={body} />
          <Path d="M20 34h20v8a5 5 0 0 1-5 5H27l-7 0z" fill={deep} />
          <Path d="M20 40h-6a3 3 0 0 0-3 3v4a3 3 0 0 0 3 3h12v-10z" fill={light} />
          <Rect x="26" y="13" width="8" height="2.4" rx="1.2" fill="#FFFFFF" opacity={0.85} />
        </G>
      );
      break;
    case 'injection':
      glyph = (
        <G transform="rotate(-38 32 32)">
          <Rect x="10" y="26" width="36" height="12" rx="6" fill={body} />
          <Rect x="44" y="28" width="9" height="8" rx="2" fill={deep} />
          <Rect x="53" y="31" width="5" height="2" rx="1" fill="#94A3B8" />
          <Rect x="18" y="29.5" width="14" height="5" rx="2.5" fill="#FFFFFF" opacity={0.75} />
          <Rect x="6" y="28.5" width="6" height="7" rx="2" fill={light} />
        </G>
      );
      break;
    case 'drops':
      glyph = (
        <G>
          <Path d="M29 7h6l2 8H27z" fill={deep} />
          <Rect x="24" y="15" width="16" height="6" rx="2" fill={light} />
          <Rect x="21" y="21" width="22" height="31" rx="7" fill={body} />
          <Rect x="25" y="30" width="14" height="12" rx="3" fill="#FFFFFF" opacity={0.9} />
          <Path d="M32 33.5s3 3.2 3 5.1a3 3 0 0 1-6 0c0-1.9 3-5.1 3-5.1z" fill={base} />
        </G>
      );
      break;
    case 'cream':
      glyph = (
        <G transform="rotate(-20 32 32)">
          <Path d="M14 22h30l6 4v12l-6 4H14z" fill={body} />
          <Rect x="49" y="27" width="7" height="10" rx="2" fill={deep} />
          <Path d="M10 22h6v20h-6l-2-2V24z" fill={light} />
          <Rect x="20" y="28" width="18" height="2.6" rx="1.3" fill="#FFFFFF" opacity={0.85} />
          <Rect x="20" y="33" width="11" height="2.2" rx="1.1" fill="#FFFFFF" opacity={0.6} />
        </G>
      );
      break;
    case 'sachet':
      glyph = (
        <G>
          <Path
            d="M15 12h34v40H15z"
            fill={body}
          />
          <Path d="M15 12h34v4H15zM15 48h34v4H15z" fill={deep} opacity={0.55} />
          <Rect x="21" y="24" width="22" height="16" rx="4" fill="#FFFFFF" opacity={0.9} />
          <Circle cx="32" cy="32" r="4.5" fill={base} />
        </G>
      );
      break;
    default:
      // Tablets: a foil blister strip with a scored tablet in each pocket.
      glyph = (
        <G>
          <Rect x="10" y="14" width="44" height="36" rx="7" fill={foil} stroke="#D6DCE5" strokeWidth="1" />
          {[0, 1].map((r) =>
            [0, 1, 2].map((c) => (
              <G key={`${r}${c}`}>
                <Circle cx={19 + c * 13} cy={24 + r * 16} r="5.6" fill={tint2} />
                <Circle cx={19 + c * 13} cy={24 + r * 16} r="4.4" fill={base} />
                <Path d={`M${16.6 + c * 13} ${24 + r * 16}h4.8`} stroke={light} strokeWidth="1.1" strokeLinecap="round" />
              </G>
            )),
          )}
        </G>
      );
  }

  return (
    <View {...a11y} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={tint} />
            <Stop offset="1" stopColor={tint2} />
          </LinearGradient>
          <LinearGradient id={`${id}-foil`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="1" stopColor="#E7EBF1" />
          </LinearGradient>
          <LinearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={light} />
            <Stop offset="1" stopColor={base} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="64" height="64" rx="19" fill={`url(#${id}-bg)`} />
        {glyph}
      </Svg>
    </View>
  );
}
