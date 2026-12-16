// Finds the bundled photo for a recipe (AI-generated in one house style, see
// agent/tools/gen_dish_photos.py). Built-in recipes match by id; any other
// recipe matches by its title when a photo exists for that dish
// ("Pad Thai" -> pad-thai). No match = the colored placeholder.
import type { ImageSourcePropType } from 'react-native';

import { DISH_PHOTO_FILES } from './dishPhotoFiles';

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function dishPhoto(recipe: {
  id: string;
  title?: string;
}): ImageSourcePropType | undefined {
  const byId = recipe.id.startsWith('lib_')
    ? recipe.id.slice(4).replace(/_/g, '-')
    : null;
  const key =
    (byId && DISH_PHOTO_FILES[byId] && byId) ||
    (recipe.title &&
      DISH_PHOTO_FILES[slug(recipe.title)] &&
      slug(recipe.title));
  return key ? DISH_PHOTO_FILES[key] : undefined;
}
