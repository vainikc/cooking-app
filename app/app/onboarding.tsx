// Welcome & onboarding (Chefwise): a green welcome screen with the logo →
// your name → preferences. Shown once, on first launch.
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChefwiseLogo } from '@/components/brand/ChefwiseLogo';
import { Button, TextField, Txt } from '@/components/ds';
import { updateProfile } from '@/lib/profile';
import { color, space } from '@/theme';

export default function Onboarding() {
  const [step, setStep] = useState<'welcome' | 'name'>('welcome');
  const [name, setName] = useState('');

  async function finish(n: string) {
    await updateProfile({ name: n.trim() });
    router.replace('/preferences?onboarding=1');
  }

  if (step === 'welcome') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: color.primary }]}>
        <StatusBar style="light" />
        <View style={styles.welcome}>
          <ChefwiseLogo size={34} variant="onDark" />
          <Txt v="heading" c={color.onDark} style={styles.tagline}>
            Cook anything live, with a chef watching.
          </Txt>
        </View>
        <View style={styles.footer}>
          <Button title="Get started" full onPress={() => setStep('name')} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <View style={styles.body}>
          <View style={{ gap: space.lg }}>
            <Txt v="display">What should I call you?</Txt>
            <Txt v="body" c={color.inkMuted}>
              Your chef will use it while you cook.
            </Txt>
            <TextField
              placeholder="Your first name"
              value={name}
              onChangeText={setName}
              autoFocus
              autoCapitalize="words"
              returnKeyType="next"
              onSubmitEditing={() => name.trim() && finish(name)}
            />
          </View>
        </View>

        <View style={styles.footer}>
          <Button
            title="Continue"
            full
            onPress={() => finish(name)}
            disabled={!name.trim()}
          />
          <Button
            title="Skip for now"
            variant="ghost"
            full
            onPress={() => finish('')}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.bg },
  welcome: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
    paddingHorizontal: space.page,
  },
  tagline: { textAlign: 'center', maxWidth: 300 },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: space.page },
  footer: {
    paddingHorizontal: space.page,
    paddingBottom: space.lg,
    gap: space.sm,
  },
});
