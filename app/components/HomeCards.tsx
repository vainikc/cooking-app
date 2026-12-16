// Home building blocks: the big "Tonight's pick" photo card and sideways rows
// of photo tiles. Photos come from lib/dishPhotos (placeholder tile if none).
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import {
  Button,
  Dot,
  MetaItem,
  PlaceholderImage,
  SectionHeader,
  Txt,
} from '@/components/ds';
import { dishPhoto } from '@/lib/dishPhotos';
import type { Recipe } from '@/lib/recipes';
import { color, radius, shadow, space } from '@/theme';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Dark fade at the bottom of a photo so white text on it stays readable. */
function BottomFade() {
  return (
    <Svg
      width="100%"
      height="100%"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.3" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.75" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
    </Svg>
  );
}

export function HeroRecipeCard({
  recipe,
  label,
}: {
  recipe: Recipe;
  label: string;
}) {
  const open = () => router.push(`/recipe/${recipe.id}`);
  return (
    <Pressable
      onPress={open}
      style={({ pressed }) => [
        styles.hero,
        shadow.sm,
        pressed && { opacity: 0.95 },
      ]}
      accessibilityLabel={`${label}: ${recipe.title}`}
    >
      <PlaceholderImage
        seed={recipe.id}
        photo={dishPhoto(recipe)}
        width="100%"
        height={300}
        rounded={radius.xxl}
      />
      <BottomFade />
      <View style={styles.heroText}>
        <Txt v="labelSm" c="rgba(255,255,255,0.85)">
          {label.toUpperCase()}
        </Txt>
        <Txt v="displayLgMobile" c={color.white} numberOfLines={2}>
          {recipe.title}
        </Txt>
        <View style={styles.heroRow}>
          <Txt v="labelMd" c="rgba(255,255,255,0.9)" style={{ flex: 1 }}>
            {recipe.total_time_min} mins · {cap(recipe.difficulty)}
          </Txt>
          <Button
            title="Let's cook"
            icon="play_arrow"
            variant="onDark"
            compact
            onPress={open}
          />
        </View>
      </View>
    </Pressable>
  );
}

const TILE_W = 172;

export function PhotoTile({ recipe }: { recipe: Recipe }) {
  return (
    <Pressable
      onPress={() => router.push(`/recipe/${recipe.id}`)}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
      accessibilityLabel={recipe.title}
    >
      <PlaceholderImage
        seed={recipe.id}
        photo={dishPhoto(recipe)}
        width={TILE_W}
        height={Math.round(TILE_W * 0.78)}
        rounded={radius.lg}
      />
      <Txt v="titleMd" numberOfLines={2}>
        {recipe.title}
      </Txt>
      <View style={styles.meta}>
        <MetaItem icon="schedule" text={`${recipe.total_time_min} mins`} />
        <Dot />
        <MetaItem icon="skillet" text={cap(recipe.difficulty)} />
      </View>
    </Pressable>
  );
}

export function RecipeRail({
  title,
  recipes,
  onSeeAll,
}: {
  title: string;
  recipes: Recipe[];
  onSeeAll?: () => void;
}) {
  if (!recipes.length) return null;
  return (
    <View style={{ gap: space.md }}>
      <SectionHeader
        title={title}
        action={onSeeAll ? 'See all' : undefined}
        onAction={onSeeAll}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.railScroll}
        contentContainerStyle={styles.rail}
      >
        {recipes.map((r) => (
          <PhotoTile key={r.id} recipe={r} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xxl, overflow: 'hidden' },
  heroText: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: space.lg,
    gap: space.xs,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.xs,
  },
  railScroll: { marginHorizontal: -space.page },
  rail: { gap: space.md, paddingHorizontal: space.page },
  tile: { width: TILE_W, gap: space.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
