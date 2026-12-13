import '../../global.css';
import '@/lib/i18n';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { LogBox } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { restoreSession } from '@/features/auth/use-auth';
import { useApplyLanguage, useLanguage } from '@/lib/i18n/language';
import { queryClient } from '@/lib/query-client';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

// The app never uses ImageBackground (remote images go through expo-image). This warning comes
// from NativeWind's react-native-css-interop, which reads ImageBackground off 'react-native'
// to register its className support, and that getter warns in RN 0.88. Hide it from the
// on-screen LogBox until NativeWind stops touching it; it still prints once to the console.
LogBox.ignoreLogs(['ImageBackground is deprecated']);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    Promise.all([restoreSession(), useLanguage.getState().restore()]).finally(() => setSessionReady(true));
  }, []);
  useApplyLanguage();

  const ready = (fontsLoaded || fontError) && sessionReady;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        {/* Edge-to-edge Android no longer resizes the app for the keyboard; this lets
            screens move inputs above it themselves (see components/layout/keyboard). */}
        <KeyboardProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}
          />
        </KeyboardProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
