// Home (Chefwise): logo header, big title, orange Add-a-recipe card, Tonight's
// pick, then sideways rows of recipe cards by category.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  IconBadge,
  IconButton,
  PlaceholderImage,
  Screen,
  SearchBar,
  Txt,
} from '@/components/ds';
import { ChefwiseLogo } from '@/components/brand/ChefwiseLogo';
import {
  AddRecipeCard,
  HeroRecipeCard,
  RecipeRail,
} from '@/components/HomeCards';
import { dishPhoto } from '@/lib/dishPhotos';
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

  useFocusEffect(
    useCallback(() => {
      store
        .list()
        .then(setMine)
        .catch(() => setMine([]));
    }, [])
  );

  const all = useMemo(() => [...mine, ...libraryRecipes()], [mine]);
  const [day] = useState(() => Math.floor(Date.now() / 86_400_000));
  // Tonight's pick: a dish with a photo you haven't cooked yet, changes daily.
  const pick = useMemo(() => {
    const cooked = new Set(profile?.history.map((h) => h.recipeId) ?? []);
    const withPhoto = all.filter((r) => dishPhoto(r));
    const fresh = withPhoto.filter((r) => !cooked.has(r.id));
    const pool = fresh.length ? fresh : withPhoto.length ? withPhoto : all;
    return pool.length ? pool[day % pool.length] : null;
  }, [all, profile?.history, day]);
  // Each dish shows up in one row only (first row it fits), so rows don't repeat.
  const rails = useMemo(() => {
    const used = new Set<string>(pick ? [pick.id] : []);
    const out: { id: string; label: string; recipes: Recipe[] }[] = [];
    for (const c of CATEGORIES) {
      const recipes = all.filter((r) => c.match(r) && !used.has(r.id));
      if (recipes.length < 2) continue;
      recipes.forEach((r) => used.add(r.id));
      out.push({ id: c.id, label: c.label, recipes });
    }
    const rest = all.filter((r) => !used.has(r.id) && !mine.includes(r));
    if (rest.length)
      out.push({ id: 'more', label: 'More to try', recipes: rest });
    return out;
  }, [all, pick, mine]);

  return (
    <Screen>
      {/* Header: logo + profile */}
      <View style={styles.header}>
        <ChefwiseLogo size={22} />
        <IconButton
          icon="person"
          label="Profile"
          onPress={() => router.push('/profile')}
        />
      </View>

      <Pressable
        style={{ gap: space.xs }}
        onLongPress={() => router.push('/dev')}
        delayLongPress={900}
      >
        <Txt v="caption" c={color.inkMuted}>
          {greeting(profile?.name ?? '')}
        </Txt>
        <Txt v="display">What are we cooking?</Txt>
      </Pressable>

      {/* Search */}
      <SearchBar editable={false} onPressIn={() => router.push('/search')} />

      {/* A cook that was interrupted (app closed, came back later) */}
      {resume && (
        <Card style={styles.resumeCard}>
          <View style={styles.cardHead}>
            <PlaceholderImage
              seed={resume.recipeId}
              photo={dishPhoto({
                id: resume.recipeId,
                title: resume.recipeTitle,
              })}
              height={64}
            />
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

      <AddRecipeCard />

      {pick && <HeroRecipeCard recipe={pick} label="Tonight's pick" />}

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
          variant="secondary"
          icon="videocam"
          compact
          onPress={() => router.push('/pantry')}
        />
      </Card>

      {/* Your own recipes first, then sideways rows by category */}
      <RecipeRail
        title="Your recipes"
        recipes={mine}
        onSeeAll={() => router.push('/saved')}
      />
      {rails.map((c) => (
        <RecipeRail
          key={c.id}
          title={c.label}
          recipes={c.recipes}
          onSeeAll={() => router.push('/discover')}
        />
      ))}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
});
