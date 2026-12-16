// Recipe row used by Home, Discover, Search and Saved (Stitch "card-interactive").
import { router } from 'expo-router';

import { Dot, MetaItem, RecipeRow } from '@/components/ds';
import { dishPhoto } from '@/lib/dishPhotos';
import type { Recipe } from '@/lib/recipes';
import { color } from '@/theme';

export function RecipeListItem({
  recipe,
  rating,
}: {
  recipe: Recipe;
  rating?: number;
}) {
  const diff =
    recipe.difficulty.charAt(0).toUpperCase() + recipe.difficulty.slice(1);
  return (
    <RecipeRow
      title={recipe.title}
      seed={recipe.id}
      photo={dishPhoto(recipe)}
      onPress={() => router.push(`/recipe/${recipe.id}`)}
      meta={
        <>
          <MetaItem icon="schedule" text={`${recipe.total_time_min} mins`} />
          <Dot />
          {rating ? (
            <MetaItem
              icon="star"
              text={rating.toFixed(1)}
              iconColor={color.star}
              filled
            />
          ) : (
            <MetaItem icon="skillet" text={diff} />
          )}
        </>
      }
    />
  );
}
