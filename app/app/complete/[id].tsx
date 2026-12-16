// Cooking completion: matches design/stitch/cooking_completion.html
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Button,
  DoneChip,
  PlaceholderImage,
  StatusPill,
  TextField,
  Txt,
} from '@/components/ds';
import { techniqueNames } from '@/lib/catalog';
import { rateLastCook, toggleFavorite, useProfile } from '@/lib/profile';
import { dishPhoto } from '@/lib/dishPhotos';
import { findRecipe, Recipe, store } from '@/lib/recipes';
import { color, radius, shadow, space } from '@/theme';
import { Icon } from '@/theme/Icon';

export default function Complete() {
  const { id, min } = useLocalSearchParams<{ id: string; min?: string }>();
  const profile = useProfile();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [saved, setSaved] = useState(false);
  const [rating, setRating] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    findRecipe(id).then(setRecipe);
    store.get(id).then((r) => setSaved(!!r));
  }, [id]);

  const isLibrary = recipe?.source.type === 'library';
  const inLibrary = isLibrary ? !!profile?.favorites.includes(id) : saved;

  async function rate(n: number) {
    setRating(n);
    await rateLastCook(id, n, note || undefined);
  }

  async function saveToLibrary() {
    if (!recipe) return;
    if (isLibrary) {
      if (!profile?.favorites.includes(id)) await toggleFavorite(id);
    } else {
      await store.save(recipe);
      setSaved(true);
    }
  }

  async function done() {
    if (rating || note) await rateLastCook(id, rating || 0, note || undefined);
    router.dismissTo('/');
  }

  const techniques = recipe ? techniqueNames(recipe) : [];
  const name = profile?.name ? `, ${profile.name}` : '';

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.main}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.photo, shadow.sm]}>
          <PlaceholderImage
            seed={id}
            photo={dishPhoto({ id, title: recipe?.title })}
            width="100%"
            height={224}
            rounded={radius.xxl}
          />
        </View>

        <View style={{ gap: space.sm }}>
          <StatusPill label={`${min ?? '?'} mins · Session complete`} />
          <Txt v="displayLgMobile">Nicely done{name}!</Txt>
          <Txt v="bodyLg" c={color.textMuted}>
            How did the {recipe?.title.toLowerCase() ?? 'dish'} turn out? Tap a
            rating below.
          </Txt>
        </View>

        <View style={[styles.rateCard, shadow.sm]}>
          <View style={styles.row}>
            <Icon name="chat_bubble" size={18} color={color.secondary} />
            <Txt v="labelMd" c={color.secondary}>
              {rating
                ? 'Thanks! Saved to your cooking history.'
                : 'Your rating helps your assistant next time'}
            </Txt>
          </View>
          <View
            style={styles.stars}
            accessibilityRole="radiogroup"
            accessibilityLabel="Rate this meal"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => rate(n)}
                hitSlop={6}
                accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
                style={{ padding: 4 }}
              >
                <Icon
                  name="star"
                  size={28}
                  color={n <= rating ? color.star : color.divider}
                  filled={n <= rating}
                />
              </Pressable>
            ))}
          </View>
          {rating > 0 && (
            <View style={{ alignSelf: 'stretch' }}>
              <TextField
                placeholder="Add a note for next time (optional)"
                value={note}
                onChangeText={setNote}
                onEndEditing={() => rateLastCook(id, rating, note)}
              />
            </View>
          )}
        </View>

        {techniques.length > 0 && (
          <View style={{ gap: space.sm }}>
            <Txt v="titleMd">Techniques practiced</Txt>
            <View style={styles.wrap}>
              {techniques.map((t) => (
                <DoneChip key={t.name} label={t.name} />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Button title="Back to home" full onPress={done} />
        {!inLibrary && (
          <Button
            title="Save to library"
            variant="secondary"
            full
            onPress={saveToLibrary}
          />
        )}
        {inLibrary && (
          <View
            style={[
              styles.row,
              { justifyContent: 'center', paddingVertical: 14 },
            ]}
          >
            <Icon name="check_circle" size={18} color={color.tertiary} filled />
            <Txt v="labelLg" c={color.tertiary}>
              In your library
            </Txt>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: color.background,
    paddingHorizontal: space.page,
  },
  main: { gap: space.section, paddingTop: space.xl, paddingBottom: space.lg },
  photo: { borderRadius: radius.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rateCard: {
    backgroundColor: color.card,
    borderRadius: radius.xxl,
    padding: space.xl,
    gap: space.md,
    alignItems: 'center',
  },
  stars: { flexDirection: 'row', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: { gap: space.md, paddingTop: space.section, paddingBottom: space.sm },
});
