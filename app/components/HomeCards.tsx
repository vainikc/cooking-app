// Home building blocks (Chefwise): RecipeCard (photo on top, radius 20, title,
// time · difficulty), the larger "Tonight's pick" card, sideways rows of cards,
// and the orange "Add a recipe" card. Flat: no shadows, no gradients.
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PlaceholderImage, SectionHeader, Txt } from '@/components/ds';
import { dishPhoto } from '@/lib/dishPhotos';
import type { Recipe } from '@/lib/recipes';
import { color, font, radius, space } from '@/theme';
import { Icon, IconName } from '@/theme/Icon';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const metaText = (r: Recipe) =>
  `${r.total_time_min} mins · ${cap(r.difficulty)}`;

/** Card with the dish photo on top, title and "25 mins · Easy" below. */
export function RecipeCard({
  recipe,
  width,
  imageHeight,
}: {
  recipe: Recipe;
  width: number;
  imageHeight?: number;
}) {
  return (
    <Pressable
      onPress={() => router.push(`/recipe/${recipe.id}`)}
      style={({ pressed }) => [
        { width, gap: space.sm },
        pressed && { opacity: 0.85 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${recipe.title}, ${metaText(recipe)}`}
    >
      <PlaceholderImage
        seed={recipe.id}
        photo={dishPhoto(recipe)}
        width={width}
        height={imageHeight ?? Math.round(width * 0.78)}
        rounded={radius.xl}
      />
      <View style={{ gap: 2 }}>
        <Txt v="heading" numberOfLines={2}>
          {recipe.title}
        </Txt>
        <Txt v="caption" c={color.inkMuted}>
          {metaText(recipe)}
        </Txt>
      </View>
    </Pressable>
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
    <View style={{ gap: space.md }}>
      <SectionHeader title={label} />
      <Pressable
        onPress={open}
        style={({ pressed }) => [styles.hero, pressed && { opacity: 0.92 }]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${recipe.title}`}
      >
        <PlaceholderImage
          seed={recipe.id}
          photo={dishPhoto(recipe)}
          width="100%"
          height={230}
          rounded={radius.xl}
        />
        <View style={styles.heroBody}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt v="title" numberOfLines={2}>
              {recipe.title}
            </Txt>
            <Txt v="caption" c={color.inkMuted}>
              {metaText(recipe)}
            </Txt>
          </View>
          {/* looks like the primary button; the whole card is the tap target */}
          <View style={styles.cookPill}>
            <Icon name="play_arrow" size={20} color={color.onAccent} />
            <Txt v="bodyStrong" c={color.onAccent}>
              Cook
            </Txt>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const TILE_W = 172;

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
          <RecipeCard key={r.id} recipe={r} width={TILE_W} />
        ))}
      </ScrollView>
    </View>
  );
}

const SOURCES: { icon: IconName; label: string }[] = [
  { icon: 'link', label: 'Link' },
  { icon: 'picture_as_pdf', label: 'PDF' },
  { icon: 'photo_camera', label: 'Photo' },
  { icon: 'movie', label: 'Video' },
];

/** "Add a recipe" card: plain white like the other cards, orange + green accents. */
export function AddRecipeCard() {
  const go = () => router.push('/add');
  return (
    <Pressable
      onPress={go}
      style={({ pressed }) => [styles.add, pressed && { opacity: 0.92 }]}
      accessibilityRole="button"
      accessibilityLabel="Add a recipe from a link, PDF, photo or video"
    >
      <View style={styles.addHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="heading">Add a recipe</Txt>
          <Txt v="caption" c={color.inkMuted}>
            From a link, PDF, photo or video
          </Txt>
        </View>
        <View style={styles.addPlus}>
          <Icon name="add" size={24} color={color.onAccent} />
        </View>
      </View>
      <View style={styles.sources}>
        {SOURCES.map((s) => (
          <View key={s.label} style={styles.source}>
            <Icon name={s.icon} size={22} color={color.primary} />
            <Txt
              v="caption"
              c={color.primary}
              style={{ fontFamily: font.semibold }}
            >
              {s.label}
            </Txt>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: color.surface,
    borderRadius: radius.xxl,
    padding: space.md,
    gap: space.md,
  },
  heroBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xs,
    paddingBottom: space.xs,
  },
  cookPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: radius.full,
    backgroundColor: color.accent,
  },
  railScroll: { marginHorizontal: -space.page },
  rail: { gap: space.lg, paddingHorizontal: space.page },
  add: {
    backgroundColor: color.surface,
    borderRadius: radius.xxl,
    padding: space.xl,
    gap: space.lg,
  },
  addHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sources: { flexDirection: 'row', gap: space.sm },
  source: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: color.tint,
  },
  addPlus: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accent,
  },
});
