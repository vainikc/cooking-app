// Recipe discovery ("See all"): every recipe, browsable by category.
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  BackButton,
  EmptyState,
  FilterChip,
  Screen,
  Txt,
} from '@/components/ds';
import { CATEGORIES } from '@/lib/catalog';
import { useProfile } from '@/lib/profile';
import { libraryRecipes, Recipe, store } from '@/lib/recipes';
import { color, space } from '@/theme';
import { RecipeListItem } from '@/components/RecipeListItem';

export default function Discover() {
  const profile = useProfile();
  const [mine, setMine] = useState<Recipe[]>([]);
  const [cat, setCat] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      store
        .list()
        .then(setMine)
        .catch(() => setMine([]));
    }, [])
  );
  const all = useMemo(() => [...mine, ...libraryRecipes()], [mine]);
  const shown = useMemo(() => {
    const c = CATEGORIES.find((x) => x.id === cat);
    return c ? all.filter(c.match) : all;
  }, [all, cat]);

  return (
    <Screen>
      <BackButton />
      <View style={{ gap: space.xs }}>
        <Txt v="labelMd" c={color.textMuted}>
          {all.length} recipes
        </Txt>
        <Txt v="displayLgMobile">Discover</Txt>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chips}
      >
        <FilterChip label="All" active={!cat} onPress={() => setCat(null)} />
        {CATEGORIES.map((c) => (
          <FilterChip
            key={c.id}
            label={c.label}
            active={cat === c.id}
            onPress={() => setCat(c.id)}
          />
        ))}
      </ScrollView>
      <View style={{ gap: space.md }}>
        {shown.map((r) => (
          <RecipeListItem
            key={r.id}
            recipe={r}
            rating={profile?.history.find((h) => h.recipeId === r.id)?.rating}
          />
        ))}
        {shown.length === 0 && (
          <EmptyState
            icon="restaurant"
            title="Nothing here yet"
            body="Try another category."
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipScroll: { marginHorizontal: -space.page },
  chips: { gap: space.sm, paddingHorizontal: space.page },
});
