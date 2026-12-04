import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { ConnectionProvider } from '@/hooks/useConnection';
import { colors } from '@/lib/theme';

export default function RootLayout() {
  return (
    <ConnectionProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="add" />
        <Stack.Screen
          name="processing/[job]"
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen name="recipe/[id]" />
        <Stack.Screen
          name="cook/[id]"
          options={{
            gestureEnabled: false,
            contentStyle: { backgroundColor: '#000' },
          }}
        />
        <Stack.Screen name="dev" />
      </Stack>
      <StatusBar style="dark" />
    </ConnectionProvider>
  );
}
