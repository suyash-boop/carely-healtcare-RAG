// Reanimated 4 runs animations on a worklet runtime that doesn't exist under Jest.
// See test/reanimated-mock.js for why the app uses its own small mock.
jest.mock('react-native-reanimated', () => require('./test/reanimated-mock'));
