import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useSvgId } from '@/lib/svg-id';

type Props = {
  /** Width in points; height follows the 150:120 artwork. */
  size?: number;
  /** Gentle float. Turned off automatically when the user prefers reduced motion. */
  animated?: boolean;
};

/**
 * The care assistant: a rounded bot with an iridescent rim, a dark glossy face,
 * glowing cyan eyes, an antenna light and a heartbeat badge.
 * Glows are radial gradients (not blur filters), so it renders the same on every platform.
 */
export function CareMascot({ size = 150, animated = true }: Props) {
  const id = useSvgId('mascot');
  const reduceMotion = useReducedMotion();
  const lift = useSharedValue(0);

  useEffect(() => {
    if (!animated || reduceMotion) {
      lift.set(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    lift.set(
      withRepeat(
        withSequence(withTiming(-7, { duration: 2250, easing: ease }), withTiming(0, { duration: 2250, easing: ease })),
        -1,
      ),
    );
  }, [animated, reduceMotion, lift]);

  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  const height = (size * 120) / 150;

  return (
    <View style={{ width: size, height }} importantForAccessibility="no-hide-descendants" aria-hidden>
      <Animated.View style={floatStyle}>
        <Svg width={size} height={height} viewBox="0 0 150 120">
          <Defs>
            <LinearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#7FE7FF" />
              <Stop offset="0.45" stopColor="#7C6CF2" />
              <Stop offset="1" stopColor="#FF8FCF" />
            </LinearGradient>
            <RadialGradient id={`${id}-face`} cx="0.4" cy="0.3" r="0.9">
              <Stop offset="0" stopColor="#2C3557" />
              <Stop offset="0.6" stopColor="#121833" />
              <Stop offset="1" stopColor="#070A18" />
            </RadialGradient>
            <LinearGradient id={`${id}-eye`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#D9FDFF" />
              <Stop offset="1" stopColor="#5FE3F5" />
            </LinearGradient>
            <RadialGradient id={`${id}-eyeGlow`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor="#6FEAF8" stopOpacity={0.75} />
              <Stop offset="1" stopColor="#6FEAF8" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`${id}-halo`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor="#8FB6FF" stopOpacity={0.6} />
              <Stop offset="1" stopColor="#8FB6FF" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`${id}-orb`} cx="0.35" cy="0.3" r="0.8">
              <Stop offset="0" stopColor="#FFFFFF" />
              <Stop offset="0.35" stopColor="#C4FFE9" />
              <Stop offset="1" stopColor="#2FC79A" />
            </RadialGradient>
          </Defs>

          <Ellipse cx="75" cy="64" rx="74" ry="56" fill={`url(#${id}-halo)`} />
          <Ellipse cx="75" cy="112" rx="34" ry="4.5" fill="#3B4A7A" opacity={0.12} />
          <Line x1="75" y1="20" x2="75" y2="11" stroke="#8C9AC4" strokeWidth={2.4} strokeLinecap="round" />
          <Circle cx="75" cy="9" r="6" fill={`url(#${id}-orb)`} />

          <Rect x="31" y="20" width="88" height="78" rx="32" fill={`url(#${id}-rim)`} />
          <Rect x="31" y="20" width="88" height="78" rx="32" fill="none" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={1.2} />
          <Rect x="38" y="27" width="74" height="64" rx="26" fill={`url(#${id}-face)`} />
          <Path d="M50 36c8-5 30-6 44-1" fill="none" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={5} strokeLinecap="round" />

          <Ellipse cx="61.5" cy="61" rx="12" ry="18" fill={`url(#${id}-eyeGlow)`} />
          <Ellipse cx="88.5" cy="61" rx="12" ry="18" fill={`url(#${id}-eyeGlow)`} />
          <Rect x="57" y="51" width="9" height="20" rx="4.5" fill={`url(#${id}-eye)`} />
          <Rect x="84" y="51" width="9" height="20" rx="4.5" fill={`url(#${id}-eye)`} />

          <Path d="M38 33c2-4 6-6.5 10-7.5" fill="none" stroke="#FFFFFF" strokeOpacity={0.8} strokeWidth={2.2} strokeLinecap="round" />

          <Circle cx="122" cy="26" r="13" fill="#FFFFFF" />
          <Circle cx="122" cy="26" r="10" fill="#EFFBF6" />
          <Path d="M114.5 26.5h3.5l2-4.5 3.5 8 2-3.5h2.5" fill="none" stroke="#1FB585" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Small version for the assistant's avatar in chat. */
export function MiniMascot({ size = 34 }: { size?: number }) {
  const id = useSvgId('mini');
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#7C6CF2',
        shadowOpacity: 0.18,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
      }}
    >
      <Svg width={size * 0.76} height={size * 0.65} viewBox="0 0 26 22">
        <Defs>
          <LinearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#7FE7FF" />
            <Stop offset="0.45" stopColor="#7C6CF2" />
            <Stop offset="1" stopColor="#FF8FCF" />
          </LinearGradient>
          <RadialGradient id={`${id}-face`} cx="0.4" cy="0.3" r="0.9">
            <Stop offset="0" stopColor="#2C3557" />
            <Stop offset="1" stopColor="#070A18" />
          </RadialGradient>
        </Defs>
        <Rect x="1" y="1" width="24" height="20" rx="9" fill={`url(#${id}-rim)`} />
        <Rect x="3" y="3" width="20" height="16" rx="7" fill={`url(#${id}-face)`} />
        <Rect x="8.2" y="7" width="3" height="7" rx="1.5" fill="#7FEFFC" />
        <Rect x="14.8" y="7" width="3" height="7" rx="1.5" fill="#7FEFFC" />
      </Svg>
    </View>
  );
}
