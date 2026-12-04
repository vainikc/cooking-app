// Welcome & onboarding (extended from the Stitch style): 3 intro cards → your
// name → preferences. Shown once, on first launch.
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, IconBadge, TextField, Txt } from '@/components/ds';
import { updateProfile } from '@/lib/profile';
import { color, radius, shadow, space } from '@/theme';
import { IconName } from '@/theme/Icon';

const SLIDES: {
  icon: IconName;
  tone: string;
  fg: string;
  title: string;
  body: string;
}[] = [
  {
    icon: 'videocam',
    tone: color.tertiaryContainer,
    fg: color.onTertiaryContainer,
    title: 'Cook with a teacher beside you',
    body: 'Prop up your phone. Your assistant sees your board, hears you, and walks you through every step, hands-free.',
  },
  {
    icon: 'view_in_ar',
    tone: color.secondaryContainer,
    fg: color.onSecondaryContainer,
    title: 'See exactly how it’s done',
    body: 'Simple animated diagrams pop up when you need them: how to hold the knife, what “simmer” looks like, when to flip.',
  },
  {
    icon: 'kitchen',
    tone: color.tagCarb,
    fg: color.text,
    title: 'Any recipe, or what’s in your fridge',
    body: 'Pick from our kitchen, add any recipe from a link, photo or video, or show your ingredients and get ideas.',
  },
];

export default function Onboarding() {
  const [i, setI] = useState(0);
  const [name, setName] = useState('');
  const onName = i === SLIDES.length;

  async function next() {
    if (!onName) return setI(i + 1);
    await updateProfile({ name: name.trim() });
    router.replace('/preferences?onboarding=1');
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <View style={styles.top}>
          <View style={styles.dots}>
            {[...SLIDES, null].map((_, k) => (
              <View key={k} style={[styles.dot, k === i && styles.dotOn]} />
            ))}
          </View>
        </View>

        <View style={styles.body}>
          {onName ? (
            <View style={{ gap: space.lg }}>
              <IconBadge
                icon="person"
                bg={color.tile}
                fg={color.text}
                sizePx={64}
              />
              <Txt v="displayLgMobile">What should I call you?</Txt>
              <Txt v="bodyLg" c={color.textMuted}>
                Your assistant will use it while you cook.
              </Txt>
              <TextField
                placeholder="Your first name"
                value={name}
                onChangeText={setName}
                autoFocus
                autoCapitalize="words"
                returnKeyType="next"
                onSubmitEditing={next}
              />
            </View>
          ) : (
            <View style={[styles.slide, shadow.sm]}>
              <View style={[styles.art, { backgroundColor: SLIDES[i].tone }]}>
                <IconBadge
                  icon={SLIDES[i].icon}
                  bg={color.card}
                  fg={SLIDES[i].fg}
                  sizePx={88}
                />
              </View>
              <View style={{ gap: space.sm, padding: space.xl }}>
                <Txt v="headlineLg">{SLIDES[i].title}</Txt>
                <Txt v="bodyLg" c={color.textMuted}>
                  {SLIDES[i].body}
                </Txt>
              </View>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Button
            title={
              onName
                ? 'Continue'
                : i === SLIDES.length - 1
                  ? 'Get started'
                  : 'Next'
            }
            full
            onPress={next}
            disabled={onName && !name.trim()}
          />
          {onName && (
            <Button
              title="Skip for now"
              variant="secondary"
              full
              onPress={async () => {
                await updateProfile({ name: '' });
                router.replace('/preferences?onboarding=1');
              }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.background },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.page,
    paddingTop: space.lg,
  },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.divider },
  dotOn: { width: 24, backgroundColor: color.primary },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: space.page },
  slide: {
    backgroundColor: color.card,
    borderRadius: radius.xxl,
    overflow: 'hidden',
  },
  art: { height: 260, alignItems: 'center', justifyContent: 'center' },
  footer: {
    paddingHorizontal: space.page,
    paddingBottom: space.lg,
    gap: space.md,
  },
});
