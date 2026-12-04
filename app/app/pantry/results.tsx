// Pantry suggestions: what the AI saw (editable) + 3 recipe ideas.
// Picking one builds the full recipe with the normal upload pipeline.
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import {
  BackButton,
  Button,
  Card,
  Dot,
  EmptyState,
  MetaItem,
  Screen,
  Tag,
  Txt,
} from '@/components/ds';
import {
  PantryIdea,
  PantryResult,
  pantrySuggest,
  startAnalysis,
} from '@/lib/api';
import { pantrySession } from '@/lib/pantry';
import { profileForAI, useProfile } from '@/lib/profile';
import { color, radius, shadow, space, type } from '@/theme';
import { Icon } from '@/theme/Icon';

export default function PantryResults() {
  const profile = useProfile();
  const [result, setResult] = useState<PantryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<string[]>([]);
  const [adding, setAdding] = useState('');
  const [starting, setStarting] = useState<string | null>(null);

  const run = useCallback(
    async (override?: string[]) => {
      setLoading(true);
      setError(null);
      try {
        const r = await pantrySuggest(
          override ? [] : pantrySession.get(),
          profileForAI(profile),
          override
        );
        setResult(r);
        setItems(r.ingredients);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [profile]
  );

  // First load: the screen starts in its loading state, so only set state
  // when the answer (or an error) comes back.
  const profileReady = !!profile;
  useEffect(() => {
    if (!profileReady) return;
    let alive = true;
    pantrySuggest(pantrySession.get(), profileForAI(profile))
      .then((r) => {
        if (!alive) return;
        setResult(r);
        setItems(r.ingredients);
      })
      .catch(
        (e) => alive && setError(e instanceof Error ? e.message : String(e))
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // run once, when the profile has loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileReady]);

  async function cook(idea: PantryIdea) {
    setStarting(idea.title);
    try {
      const text = JSON.stringify({ idea, ingredients_on_hand: items });
      const jobId = await startAnalysis('idea', {
        text,
        profile: profileForAI(profile),
      });
      router.replace(`/processing/${jobId}`);
    } catch (e) {
      Alert.alert("Couldn't start", e instanceof Error ? e.message : String(e));
      setStarting(null);
    }
  }

  return (
    <Screen>
      <BackButton />
      <View style={{ gap: space.xs }}>
        <Txt v="labelMd" c={color.textMuted}>
          Cook with what I have
        </Txt>
        <Txt v="displayLgMobile">
          {loading ? 'Looking at your kitchen…' : 'Here’s what you can make'}
        </Txt>
      </View>

      {loading && (
        <Card
          style={{ alignItems: 'center', gap: space.md, paddingVertical: 32 }}
        >
          <ActivityIndicator color={color.tertiary} />
          <Txt v="bodyMd" c={color.textMuted} center>
            Spotting ingredients and thinking of recipes. This takes a few
            seconds.
          </Txt>
        </Card>
      )}

      {error && !loading && (
        <EmptyState
          icon="warning"
          title="Something went wrong"
          body={error}
          action={
            <Button title="Try again" icon="refresh" onPress={() => run()} />
          }
        />
      )}

      {result && !loading && (
        <>
          <View style={{ gap: space.md }}>
            <Txt v="headlineMd">I can see</Txt>
            {result.unclear && (
              <Txt v="bodyMd" c={color.secondary}>
                {result.unclear}
              </Txt>
            )}
            <View style={styles.wrap}>
              {items.map((it) => (
                <Pressable
                  key={it}
                  onPress={() => setItems(items.filter((x) => x !== it))}
                  style={[styles.item, shadow.sm]}
                >
                  <Txt v="labelMd">{it}</Txt>
                  <Icon name="close" size={14} color={color.textMuted} />
                </Pressable>
              ))}
              <View style={[styles.item, styles.addItem]}>
                <Icon name="add" size={14} color={color.textMuted} />
                <TextInput
                  value={adding}
                  onChangeText={setAdding}
                  placeholder="Add"
                  placeholderTextColor={color.textMuted}
                  style={[
                    type.labelMd,
                    { minWidth: 60, color: color.text, padding: 0 },
                  ]}
                  onSubmitEditing={() => {
                    const v = adding.trim();
                    if (v && !items.includes(v)) setItems([...items, v]);
                    setAdding('');
                  }}
                  returnKeyType="done"
                />
              </View>
            </View>
            {items.join() !== result.ingredients.join() && (
              <Button
                title="Update ideas"
                icon="refresh"
                variant="secondary"
                compact
                onPress={() => run(items)}
              />
            )}
          </View>

          <View style={{ gap: space.md }}>
            <Txt v="headlineMd">Ideas for you</Txt>
            {result.ideas.map((idea) => (
              <Card key={idea.title} style={{ gap: space.md }}>
                <View style={{ gap: space.xs }}>
                  <Txt v="headlineMd">{idea.title}</Txt>
                  <Txt v="bodyMd" c={color.textMuted}>
                    {idea.why}
                  </Txt>
                </View>
                <View style={styles.meta}>
                  <MetaItem
                    icon="schedule"
                    text={`${idea.total_time_min} mins`}
                  />
                  <Dot />
                  <MetaItem
                    icon="skillet"
                    text={
                      idea.difficulty.charAt(0).toUpperCase() +
                      idea.difficulty.slice(1)
                    }
                  />
                </View>
                {idea.missing.length > 0 && (
                  <View style={styles.wrap}>
                    <Txt v="labelMd" c={color.textMuted}>
                      You&apos;ll also need:
                    </Txt>
                    {idea.missing.map((m) => (
                      <Tag key={m} label={m} bg={color.tagFat} />
                    ))}
                  </View>
                )}
                <Button
                  title={starting === idea.title ? 'Preparing…' : 'Cook this'}
                  icon="videocam"
                  compact
                  loading={starting === idea.title}
                  disabled={!!starting}
                  onPress={() => cook(idea)}
                />
              </Card>
            ))}
            {result.ideas.length === 0 && (
              <EmptyState
                icon="kitchen"
                title="No ideas yet"
                body="Try another photo with the ingredients clearly in view."
              />
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    alignItems: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: color.card,
  },
  addItem: {
    borderWidth: 1,
    borderColor: color.divider,
    borderStyle: 'dashed',
    backgroundColor: 'transparent',
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
