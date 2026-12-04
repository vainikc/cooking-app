// Profile & settings: you, your preferences, cooking history, app status.
import { router, useFocusEffect } from 'expo-router';
import { ReactNode, useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import {
  Card,
  IconBadge,
  Screen,
  SectionHeader,
  TextField,
  Txt,
} from '@/components/ds';
import { apiConfigured, getHealth } from '@/lib/api';
import { updateProfile, useProfile, VOICES } from '@/lib/profile';
import { color, radius, shadow, space } from '@/theme';
import { Icon, IconName } from '@/theme/Icon';

function Row({
  icon,
  title,
  sub,
  onPress,
  right,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  onPress?: () => void;
  right?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: color.tile },
      ]}
    >
      <Icon name={icon} size={22} color={color.text} />
      <View style={{ flex: 1 }}>
        <Txt v="titleMd">{title}</Txt>
        {sub ? (
          <Txt v="bodyMd" c={color.textMuted} numberOfLines={2}>
            {sub}
          </Txt>
        ) : null}
      </View>
      {right ??
        (onPress ? (
          <Icon name="chevron_right" size={20} color={color.textMuted} />
        ) : null)}
    </Pressable>
  );
}

export default function ProfileScreen() {
  const p = useProfile();
  const [server, setServer] = useState<'checking' | 'ok' | 'down'>('checking');
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState('');

  useFocusEffect(
    useCallback(() => {
      setServer('checking');
      getHealth()
        .then((ok) => setServer(ok ? 'ok' : 'down'))
        .catch(() => setServer('down'));
    }, [])
  );

  if (!p) return null;
  const cooks = p.history.length;
  const minutes = p.history.reduce((a, h) => a + h.minutes, 0);
  const techniques = new Set(p.history.flatMap((h) => h.techniques)).size;
  const prefs = [
    p.skill === 'beginner'
      ? 'Beginner'
      : p.skill === 'some'
        ? 'Some experience'
        : 'Confident',
    ...p.diets,
    ...p.allergies.map((a) => `no ${a}`),
  ].join(' · ');

  return (
    <Screen>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}
      >
        <IconBadge
          icon="person"
          bg={color.tertiaryContainer}
          fg={color.onTertiaryContainer}
          sizePx={64}
        />
        <View style={{ flex: 1, gap: 2 }}>
          {editingName ? (
            <TextField
              value={name}
              onChangeText={setName}
              autoFocus
              placeholder="Your first name"
              onSubmitEditing={async () => {
                await updateProfile({ name: name.trim() });
                setEditingName(false);
              }}
              onBlur={() => setEditingName(false)}
            />
          ) : (
            <Pressable
              onPress={() => {
                setName(p.name);
                setEditingName(true);
              }}
            >
              <Txt v="headlineLg">{p.name || 'Add your name'}</Txt>
              <Txt v="labelMd" c={color.textMuted}>
                Tap to edit
              </Txt>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.stats}>
        {[
          { v: String(cooks), l: cooks === 1 ? 'Cook' : 'Cooks' },
          { v: String(minutes), l: 'Minutes' },
          { v: String(techniques), l: 'Techniques' },
        ].map((s) => (
          <View key={s.l} style={styles.stat}>
            <Txt v="headlineLg">{s.v}</Txt>
            <Txt v="labelMd" c={color.textMuted}>
              {s.l}
            </Txt>
          </View>
        ))}
      </View>

      <View style={{ gap: space.md }}>
        <SectionHeader title="Cooking" />
        <Card style={styles.group}>
          <Row
            icon="tune"
            title="Dietary preferences"
            sub={prefs || 'Not set'}
            onPress={() => router.push('/preferences')}
          />
          <Row
            icon="record_voice_over"
            title="Assistant voice"
            sub={VOICES.find((v) => v.id === p.voice)?.note ?? p.voice}
            onPress={() => router.push('/preferences')}
          />
        </Card>
      </View>

      {p.history.length > 0 && (
        <View style={{ gap: space.md }}>
          <SectionHeader title="Cooking history" />
          <Card style={styles.group}>
            {p.history.slice(0, 8).map((h, i) => (
              <Row
                key={`${h.recipeId}-${i}`}
                icon="history"
                title={h.recipeTitle}
                sub={`${new Date(h.startedAt).toLocaleDateString()} · ${h.minutes} min${h.rating ? ` · ${'★'.repeat(h.rating)}` : ''}${h.note ? ` · ${h.note}` : ''}`}
                onPress={() => router.push(`/recipe/${h.recipeId}`)}
              />
            ))}
          </Card>
        </View>
      )}

      <View style={{ gap: space.md }}>
        <SectionHeader title="App" />
        <Card style={styles.group}>
          <Row
            icon="wifi"
            title="Recipe server"
            sub={
              !apiConfigured()
                ? 'Not set up'
                : server === 'checking'
                  ? 'Checking…'
                  : server === 'ok'
                    ? 'Connected'
                    : 'Not reachable. Is it running on your Mac, on the same Wi-Fi?'
            }
            right={
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      server === 'ok'
                        ? color.tertiary
                        : server === 'down'
                          ? color.error
                          : color.divider,
                  },
                ]}
              />
            }
          />
          <Row
            icon="code"
            title="Developer gallery"
            sub="Diagrams, quality checks and costs"
            onPress={() => router.push('/dev')}
          />
          <Row
            icon="replay"
            title="Show welcome again"
            onPress={() =>
              updateProfile({ onboarded: false }).then(() =>
                router.replace('/onboarding')
              )
            }
          />
          <Row
            icon="delete"
            title="Clear cooking history"
            onPress={() =>
              Alert.alert(
                'Clear cooking history?',
                'Ratings and notes will be removed.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Clear',
                    style: 'destructive',
                    onPress: () => updateProfile({ history: [] }),
                  },
                ]
              )
            }
          />
        </Card>
        <Txt v="labelSm" c={color.textMuted} center>
          AI Cooking Teacher · test build
        </Txt>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: space.md },
  stat: {
    flex: 1,
    backgroundColor: color.card,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: 2,
    ...shadow.sm,
  },
  group: { padding: 0, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.divider,
  },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
});
