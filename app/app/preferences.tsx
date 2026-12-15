// Dietary preferences + cooking level + assistant voice (extended style).
// Used by recipe suggestions, upload analysis and the cooking assistant.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  BackButton,
  Button,
  FilterChip,
  Screen,
  StickyFooter,
  TextField,
  Txt,
} from '@/components/ds';
import {
  ALLERGIES,
  DIETS,
  loadProfile,
  Profile,
  Skill,
  updateProfile,
  VOICES,
} from '@/lib/profile';
import { color, radius, shadow, space } from '@/theme';
import { Icon } from '@/theme/Icon';

const SKILLS: { id: Skill; title: string; body: string }[] = [
  {
    id: 'beginner',
    title: 'Just starting',
    body: 'Explain everything, one small step at a time.',
  },
  {
    id: 'some',
    title: 'I can follow a recipe',
    body: 'Keep it clear, skip the very basics.',
  },
  {
    id: 'confident',
    title: 'Confident cook',
    body: 'Bigger steps, focus on technique and timing.',
  },
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Preferences() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const first = onboarding === '1';
  const [p, setP] = useState<Profile | null>(null);

  useEffect(() => {
    loadProfile().then(setP);
  }, []);
  if (!p) return null;

  const toggle = (key: 'diets' | 'allergies', v: string) =>
    setP({
      ...p,
      [key]: p[key].includes(v)
        ? p[key].filter((x) => x !== v)
        : [...p[key], v],
    });

  async function save() {
    if (!p) return;
    await updateProfile({
      diets: p.diets,
      allergies: p.allergies,
      dislikes: p.dislikes,
      skill: p.skill,
      voice: p.voice,
      onboarded: true,
    });
    if (first) router.replace('/');
    else router.back();
  }

  return (
    <Screen
      footer={
        <StickyFooter>
          <Button
            title={first ? 'Start cooking' : 'Save preferences'}
            full
            onPress={save}
          />
        </StickyFooter>
      }
    >
      {!first && <BackButton />}
      <View style={{ gap: space.xs }}>
        <Txt v="labelMd" c={color.textMuted}>
          {first ? 'Last step' : 'Profile'}
        </Txt>
        <Txt v="displayLgMobile">Your kitchen, your way</Txt>
        <Txt v="bodyMd" c={color.textMuted}>
          Your assistant uses this to pick recipes, suggest swaps and explain at
          the right level. Change it anytime.
        </Txt>
      </View>

      <View style={{ gap: space.md }}>
        <Txt v="headlineMd">How comfortable are you cooking?</Txt>
        {SKILLS.map((s) => {
          const on = p.skill === s.id;
          return (
            <Pressable
              key={s.id}
              onPress={() => setP({ ...p, skill: s.id })}
              style={[styles.option, shadow.sm, on && styles.optionOn]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="titleMd">{s.title}</Txt>
                <Txt v="bodyMd" c={color.textMuted}>
                  {s.body}
                </Txt>
              </View>
              <Icon
                name="check_circle"
                size={22}
                color={on ? color.tertiary : color.divider}
                filled={on}
              />
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: space.md }}>
        <Txt v="headlineMd">Diet</Txt>
        <View style={styles.wrap}>
          {DIETS.map((d) => (
            <FilterChip
              key={d}
              label={cap(d)}
              active={p.diets.includes(d)}
              onPress={() => toggle('diets', d)}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: space.md }}>
        <Txt v="headlineMd">Allergies</Txt>
        <View style={styles.wrap}>
          {ALLERGIES.map((a) => (
            <FilterChip
              key={a}
              label={cap(a)}
              active={p.allergies.includes(a)}
              onPress={() => toggle('allergies', a)}
            />
          ))}
        </View>
      </View>

      <TextField
        label="Anything you don't like?"
        placeholder="e.g. cilantro, mushrooms"
        value={p.dislikes}
        onChangeText={(t) => setP({ ...p, dislikes: t })}
      />

      <View style={{ gap: space.md }}>
        <Txt v="headlineMd">Assistant voice</Txt>
        <Txt v="bodyMd" c={color.textMuted}>
          Your voice choice applies to the next cook. Try asking each voice for
          an amount, then use Repeat last step to hear how clearly it reads the
          numbers.
        </Txt>
        {VOICES.map((v) => {
          const on = p.voice === v.id;
          return (
            <Pressable
              key={v.id}
              onPress={() => setP({ ...p, voice: v.id })}
              style={[styles.option, shadow.sm, on && styles.optionOn]}
            >
              <Icon
                name="record_voice_over"
                size={20}
                color={on ? color.tertiary : color.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Txt v="titleMd">{v.label}</Txt>
                <Txt v="bodyMd" c={color.textMuted}>
                  {v.note}
                </Txt>
              </View>
              <Icon
                name="check_circle"
                size={22}
                color={on ? color.tertiary : color.divider}
                filled={on}
              />
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: color.card,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  optionOn: { borderColor: color.tertiary },
});
