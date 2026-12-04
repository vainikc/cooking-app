import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui';
import { getJob, JobStatus } from '@/lib/api';
import { putPendingDiagrams, RecipeDiagrams } from '@/lib/diagrams';
import { draftStore } from '@/lib/recipes';
import { colors, space, type } from '@/lib/theme';

// Shows the server's real progress (no fake timers).
export default function Processing() {
  const { job } = useLocalSearchParams<{ job: string }>();
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const s = await getJob(job);
        if (!alive) return;
        setStatus(s);
        setNetError(null);
        if (s.status === 'done' && s.recipe && !done.current) {
          done.current = true;
          draftStore.put(s.recipe);
          putPendingDiagrams(s.recipe.id, {
            specs: s.diagrams,
            gate_results: s.gate_results,
          } as RecipeDiagrams);
          router.replace(`/recipe/${s.recipe.id}?draft=1`);
          return;
        }
        if (s.status === 'error') return;
      } catch {
        if (alive)
          setNetError('Lost connection to the recipe server. Retrying…');
      }
      if (alive) setTimeout(tick, 1500);
    };
    tick();
    return () => {
      alive = false;
    };
  }, [job]);

  const stages = status?.stages ?? ['Reading recipe'];
  const current = status?.stage ?? 0;

  if (status?.status === 'error') {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Ionicons
            name="alert-circle-outline"
            size={48}
            color={colors.accent}
          />
          <Text
            style={[type.title, { marginTop: space.md, textAlign: 'center' }]}
          >
            We couldn&apos;t read that
          </Text>
          <Text
            style={[type.callout, { marginTop: space.sm, textAlign: 'center' }]}
          >
            {status.error}
          </Text>
        </View>
        <PrimaryButton
          title="Try another way"
          onPress={() => router.replace('/add')}
          style={{ margin: space.lg }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <Text style={[type.title, { marginBottom: space.lg }]}>
          Preparing your recipe
        </Text>
        {stages.map((name, i) => {
          const state =
            i < current ? 'done' : i === current ? 'active' : 'todo';
          return (
            <View key={name} style={styles.stage}>
              <View style={styles.stageIcon}>
                {state === 'done' && (
                  <Ionicons
                    name="checkmark-circle"
                    size={24}
                    color={colors.accent}
                  />
                )}
                {state === 'active' && (
                  <ActivityIndicator color={colors.accent} />
                )}
                {state === 'todo' && <View style={styles.dot} />}
              </View>
              <Text
                style={[
                  type.body,
                  state === 'todo' && { color: colors.tertiary },
                ]}
              >
                {name}
              </Text>
            </View>
          );
        })}
        {netError && (
          <Text style={[type.footnote, { marginTop: space.lg }]}>
            {netError}
          </Text>
        )}
        <Text style={[type.footnote, { marginTop: space.xl }]}>
          Videos can take a minute or two.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xl },
  stage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  stageIcon: { width: 28, alignItems: 'center' },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.separator,
  },
});
