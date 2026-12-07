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
import {
  clearCookProgress,
  resumable,
  useCookProgress,
} from '@/lib/cookProgress';
import { Icon } from '@/theme/Icon';
import { greeting, useProfile } from '@/lib/profile';
import { libraryRecipes, Recipe, store } from '@/lib/recipes';
import { color, space } from '@/theme';

export default function Home() {
  const profile = useProfile();
  const resume = resumable(useCookProgress());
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

      {/* A cook that was interrupted (app closed, came back later) */}
      {resume && (
        <Card style={styles.resumeCard}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt v="labelMd" c={color.tertiary}>
                Pick up where you left off
              </Txt>
              <Txt v="headlineMd" numberOfLines={1}>
                {resume.recipeTitle}
              </Txt>
              <Txt v="bodyMd" c={color.textMuted} numberOfLines={1}>
                {resume.stepIndex > 0
                  ? `Step ${resume.stepIndex} of ${resume.stepTotal}`
                  : 'Gathering ingredients'}
                {' · '}
                {timeAgo(resume.updatedAt)}
              </Txt>
            </View>
            <Pressable
              onPress={() => clearCookProgress()}
              accessibilityLabel="Dismiss"
              hitSlop={12}
            >
              <Icon name="close" size={20} color={color.textMuted} />
            </Pressable>
          </View>
          <Button
            title="Continue cooking"
            icon="play_arrow"
            compact
            style={{ alignSelf: 'flex-start' }}
            onPress={() => router.push(`/cook/${resume.recipeId}?resume=1`)}
          />
        </Card>
      )}

      {/* Cook with what I have */}
      <Card style={{ gap: space.md }}>
        <View style={styles.cardHead}>
          <View style={{ flex: 1, gap: space.xs }}>
            <Txt v="headlineMd">Cook with what I have</Txt>
            <Txt v="bodyMd" c={color.textMuted}>
              Show me your ingredients or fridge and get recipes you can make
              right now.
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

function timeAgo(ms: number) {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return `${h} hour${h > 1 ? 's' : ''} ago`;
}

const styles = StyleSheet.create({
  resumeCard: {
    gap: space.md,
    borderWidth: 1,
    borderColor: color.tertiaryContainer,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  chipScroll: { marginHorizontal: -space.page },
  chips: { gap: space.sm, paddingHorizontal: space.page, paddingBottom: 4 },
});
