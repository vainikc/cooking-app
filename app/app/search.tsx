// Recipe search: instant results over titles, ingredients and techniques.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  EmptyState,
  FilterChip,
  Screen,
  SearchBar,
  Txt,
} from '@/components/ds';
import { searchRecipes } from '@/lib/catalog';
import { useProfile } from '@/lib/profile';
import { libraryRecipes, Recipe, store } from '@/lib/recipes';
import { color, space } from '@/theme';
import { RecipeListItem } from '@/components/RecipeListItem';

const SUGGESTIONS = [
  'garlic',
  'pasta',
  'eggs',
  'one pan',
  'dice',
  'vegetarian',
  'quick',
];

export default function Search() {
  const profile = useProfile();
  const [q, setQ] = useState('');
  const [mine, setMine] = useState<Recipe[]>([]);
  useEffect(() => {
    store
      .list()
      .then(setMine)
      .catch(() => setMine([]));
  }, []);
  const all = useMemo(() => [...mine, ...libraryRecipes()], [mine]);
  const results = useMemo(
    () => (q.trim() ? searchRecipes(all, q.replace('one pan', 'one_pan')) : []),
    [all, q]
  );

  return (
    <Screen>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <SearchBar value={q} onChangeText={setQ} autoFocus />
        </View>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Txt v="labelLg" c={color.textMuted}>
            Cancel
          </Txt>
        </Pressable>
      </View>

      {!q.trim() ? (
        <View style={{ gap: space.md }}>
          <Txt v="titleMd">Try searching for</Txt>
          <View style={styles.wrap}>
            {SUGGESTIONS.map((s) => (
              <FilterChip key={s} label={s} onPress={() => setQ(s)} />
            ))}
          </View>
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          <Txt v="labelMd" c={color.textMuted}>
            {results.length} {results.length === 1 ? 'recipe' : 'recipes'}
          </Txt>
          {results.map((r) => (
            <RecipeListItem
              key={r.id}
              recipe={r}
              rating={profile?.history.find((h) => h.recipeId === r.id)?.rating}
            />
          ))}
          {results.length === 0 && (
            <EmptyState
              icon="search"
              title="No matches"
              body="Try an ingredient, or add the recipe yourself from a link, photo or video."
            />
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
