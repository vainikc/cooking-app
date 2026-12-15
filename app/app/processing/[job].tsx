// Import processing: the server's real stages (no fake timers), new style.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, IconBadge, Txt } from '@/components/ds';
import { getJob, JobStatus } from '@/lib/api';
import { putPendingDiagrams, RecipeDiagrams } from '@/lib/diagrams';
import { draftStore } from '@/lib/recipes';
import { forgetRecipePhoto, recipePhotoFor } from '@/lib/recipePhotoRetry';
import { color, space } from '@/theme';
import { Icon } from '@/theme/Icon';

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
          forgetRecipePhoto(job);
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

  const recreate = status?.kind === 'recreation';
  const canReusePhoto = status?.kind === 'photo' && !!recipePhotoFor(job);
  const stages = status?.stages ?? ['Preparing your upload'];
  const current = status?.stage ?? 0;

  if (status?.status === 'error') {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <IconBadge
            icon="warning"
            bg={color.errorContainer}
            fg={color.onErrorContainer}
            sizePx={64}
          />
          <Txt v="headlineLg" center>
            {recreate ? "We couldn't recreate that" : "We couldn't read that"}
          </Txt>
          <Txt v="bodyLg" c={color.textMuted} center>
            {status.error}
          </Txt>
        </View>
        <View style={styles.footer}>
          {canReusePhoto && (
            <Button
              title="Make something like this"
              icon="wand_stars"
              full
              onPress={() =>
                router.replace({
                  pathname: '/add',
                  params: { recreateFrom: job },
                })
              }
            />
          )}
          <Button
            title="Try another way"
            variant={canReusePhoto ? 'secondary' : 'primary'}
            full
            onPress={() => router.replace('/add')}
          />
          <Button
            title="Back to home"
            variant="secondary"
            full
            onPress={() => router.dismissTo('/')}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <IconBadge
          icon="wand_stars"
          bg={color.tertiaryContainer}
          fg={color.onTertiaryContainer}
          sizePx={64}
        />
        <Txt v="headlineLg" center>
          {recreate
            ? 'Creating your suggested recreation'
            : 'Preparing your recipe'}
        </Txt>
        <Card style={styles.card}>
          {stages.map((name, i) => {
            const state =
              i < current ? 'done' : i === current ? 'active' : 'todo';
            return (
              <View key={name} style={styles.stage}>
                <View style={styles.stageIcon}>
                  {state === 'done' && (
                    <Icon
                      name="check_circle"
                      size={22}
                      color={color.tertiary}
                      filled
                    />
                  )}
                  {state === 'active' && (
                    <ActivityIndicator color={color.tertiary} />
                  )}
                  {state === 'todo' && <View style={styles.dot} />}
                </View>
                <Txt
                  v="bodyLg"
                  c={state === 'todo' ? color.outline : color.text}
                >
                  {name}
                </Txt>
              </View>
            );
          })}
        </Card>
        {netError && (
          <Txt v="labelMd" c={color.secondary} center>
            {netError}
          </Txt>
        )}
        <Txt v="labelMd" c={color.textMuted} center>
          {recreate
            ? 'We’re using the photo as a visual reference.'
            : 'You can keep this screen open while your recipe is prepared.'}
        </Txt>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.background },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.page,
    gap: space.lg,
  },
  card: { alignSelf: 'stretch', gap: space.xs },
  stage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  stageIcon: { width: 26, alignItems: 'center' },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: color.divider,
  },
  footer: {
    paddingHorizontal: space.page,
    paddingBottom: space.lg,
    gap: space.md,
  },
});
