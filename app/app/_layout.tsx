import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { SourceCodePro_600SemiBold } from '@expo-google-fonts/source-code-pro';
import {
  WixMadeforDisplay_600SemiBold,
  WixMadeforDisplay_700Bold,
} from '@expo-google-fonts/wix-madefor-display';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { DESIGN_TOUR, DesignTour } from '@/components/DesignTour';
import { ConnectionProvider } from '@/hooks/useConnection';
import { loadProfile } from '@/lib/profile';
import { color } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    WixMadeforDisplay_600SemiBold,
    WixMadeforDisplay_700Bold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
    SourceCodePro_600SemiBold,
  });

  useEffect(() => {
    loadProfile(); // warm the cache so the first screen knows your name / onboarding state
  }, []);
  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <ConnectionProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="onboarding"
          options={{ gestureEnabled: false, animation: 'fade' }}
        />
        <Stack.Screen name="preferences" />
        <Stack.Screen name="discover" />
        <Stack.Screen name="search" options={{ animation: 'fade' }} />
        <Stack.Screen name="add" />
        <Stack.Screen
          name="processing/[job]"
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen name="recipe/[id]" />
        <Stack.Screen
          name="pantry/index"
          options={{ contentStyle: { backgroundColor: color.holoBackdrop } }}
        />
        <Stack.Screen name="pantry/results" />
        <Stack.Screen
          name="cook/[id]"
          options={{
            gestureEnabled: false,
            contentStyle: { backgroundColor: color.holoBackdrop },
          }}
        />
        <Stack.Screen
          name="complete/[id]"
          options={{ gestureEnabled: false, animation: 'fade' }}
        />
        <Stack.Screen name="dev" />
        <Stack.Screen
          name="preview/[screen]"
          options={{ contentStyle: { backgroundColor: color.holoBackdrop } }}
        />
      </Stack>
      <StatusBar style="dark" />
      {DESIGN_TOUR && <DesignTour />}
    </ConnectionProvider>
  );
}
