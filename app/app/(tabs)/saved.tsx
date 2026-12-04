// Saved recipe library: your uploads, hearted recipes, recently cooked.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  EmptyState,
  IconButton,
  Screen,
  SectionHeader,
  Txt,
} from '@/components/ds';
import { useProfile } from '@/lib/profile';
import { libraryRecipes, Recipe, store } from '@/lib/recipes';
import { color, space } from '@/theme';
import { RecipeListItem } from '@/components/RecipeListItem';

export default function Saved() {
  const profile = useProfile();
  const [mine, setMine] = useState<Recipe[]>([]);
  useFocusEffect(
    useCallback(() => {
      store
        .list()
        .then(setMine)
        .catch(() => setMine([]));
    }, [])
  );

  const hearted = useMemo(
    () => libraryRecipes().filter((r) => profile?.favorites.includes(r.id)),
    [profile]
  );
  const recent = useMemo(() => {
    const all = [...mine, ...libraryRecipes()];
    const seen = new Set<string>();
    return (profile?.history ?? [])
      .filter((h) => !seen.has(h.recipeId) && seen.add(h.recipeId))
      .map((h) => all.find((r) => r.id === h.recipeId))
      .filter(Boolean)
      .slice(0, 5) as Recipe[];
  }, [profile, mine]);
  const rating = (id: string) =>
    profile?.history.find((h) => h.recipeId === id)?.rating;
  const empty = !mine.length && !hearted.length && !recent.length;

  return (
    <Screen>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
      >
        <View style={{ flex: 1, gap: space.xs }}>
          <Txt v="labelMd" c={color.textMuted}>
            Your library
          </Txt>
          <Txt v="displayLgMobile">Saved</Txt>
        </View>
        <IconButton
          icon="add"
          label="Add a recipe"
          onPress={() => router.push('/add')}
        />
      </View>

      {empty && (
        <EmptyState
          icon="bookmark"
          title="Nothing saved yet"
          body="Heart a recipe, or add your own from a link, PDF, photo or video."
          action={
            <Button
              title="Add your own recipe"
              icon="add"
              onPress={() => router.push('/add')}
            />
          }
        />
      )}

      {mine.length > 0 && (
        <View style={{ gap: space.md }}>
          <SectionHeader title="My recipes" />
          {mine.map((r) => (
            <RecipeListItem key={r.id} recipe={r} rating={rating(r.id)} />
          ))}
        </View>
      )}

      {hearted.length > 0 && (
        <View style={{ gap: space.md }}>
          <SectionHeader title="Favorites" />
          {hearted.map((r) => (
            <RecipeListItem key={r.id} recipe={r} rating={rating(r.id)} />
          ))}
        </View>
      )}

      {recent.length > 0 && (
        <View style={{ gap: space.md }}>
          <SectionHeader title="Cooked recently" />
          {recent.map((r) => (
            <RecipeListItem
              key={`recent-${r.id}`}
              recipe={r}
              rating={rating(r.id)}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}
