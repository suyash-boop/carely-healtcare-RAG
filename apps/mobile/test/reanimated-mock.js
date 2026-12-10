// Minimal stand-in for react-native-reanimated under Jest.
// Reanimated 4.7's own mock still runs native setup code that isn't available in Jest,
// so this covers just the APIs the app uses: animations resolve instantly, styles are static.
const { View, Text, ScrollView } = require('react-native');

const identity = (value) => value;
const layoutAnimation = () => {
  const chain = new Proxy(() => chain, { get: () => () => chain });
  return chain;
};

const Animated = {
  View,
  Text,
  ScrollView,
  createAnimatedComponent: identity,
};

module.exports = {
  __esModule: true,
  default: Animated,
  ...Animated,
  useSharedValue: (initial) => {
    const shared = { value: initial };
    shared.get = () => shared.value;
    shared.set = (next) => {
      shared.value = next;
    };
    return shared;
  },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  withSpring: identity,
  withTiming: identity,
  withRepeat: identity,
  withSequence: (...steps) => steps[steps.length - 1],
  Easing: { inOut: identity, in: identity, out: identity, sin: identity, linear: identity },
  FadeIn: layoutAnimation(),
  FadeOut: layoutAnimation(),
  SlideInDown: layoutAnimation(),
  SlideOutDown: layoutAnimation(),
};
