// Home: matches design/stitch/home_dashboard.html
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  FilterChip,
  IconBadge,
  IconButton,
  Screen,
  SearchBar,
  SectionHeader,
  Txt,
} from '@/components/ds';
import { RecipeListItem } from '@/components/RecipeListItem';
import { CATEGORIES } from '@/lib/catalog';
import { greeting, useProfile } from '@/lib/profile';
import { libraryRecipes, Recipe, store } from '@/lib/recipes';
import { color, space } from '@/theme';

export default function Home() {
  const profile = useProfile();
  const [mine, setMine] = useState<Recipe[]>([]);
  const [cat, setCat] = useState<string | null>(CATEGORIES[0].id);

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
    return (c ? all.filter(c.match) : all).slice(0, 6);
  }, [all, cat]);

  return (
    <Screen>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          style={{ flex: 1, gap: space.xs }}
          onLongPress={() => router.push('/dev')}
          delayLongPress={900}
        >
          <Txt v="labelMd" c={color.textMuted}>
            {greeting(profile?.name ?? '')}
          </Txt>
          <Txt v="displayLgMobile">What are we cooking?</Txt>
        </Pressable>
        <IconButton
          icon="add"
          label="Add a recipe"
          onPress={() => router.push('/add')}
        />
      </View>

      {/* Search */}
      <SearchBar editable={false} onPressIn={() => router.push('/search')} />

      {/* Cook with what I have */}
      <Card style={{ gap: space.md }}>
        <View style={styles.cardHead}>
          <View style={{ flex: 1, gap: space.xs }}>
            <Txt v="headlineMd">Cook with what I have</Txt>
            <Txt v="bodyMd" c={color.textMuted}>
              Show me your ingredients or open your fridge, and I&apos;ll
              suggest a few recipes you can make right now.
            </Txt>
          </View>
          <IconBadge icon="mic" />
        </View>
        <Button
          title="Open live kitchen"
          icon="videocam"
          compact
          onPress={() => router.push('/pantry')}
        />
      </Card>

      {/* Category chips + list */}
      <View style={{ gap: space.md }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          style={styles.chipScroll}
        >
          {CATEGORIES.map((c) => (
            <FilterChip
              key={c.id}
              label={c.label}
              active={cat === c.id}
              onPress={() => setCat(cat === c.id ? null : c.id)}
            />
          ))}
        </ScrollView>

        <View style={{ paddingTop: 4 }}>
          <SectionHeader
            title="Cook together"
            action="See all"
            onAction={() => router.push('/discover')}
          />
        </View>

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
              body="Try another category, or add your own recipe."
            />
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  chipScroll: { marginHorizontal: -space.page },
  chips: { gap: space.sm, paddingHorizontal: space.page, paddingBottom: 4 },
});
