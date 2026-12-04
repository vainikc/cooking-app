// Recipe storage. Library recipes ship inside the app; your recipes are saved
// on this phone. Everything goes through the RecipeStore interface so we can
// swap the local implementation for a cloud database later without touching
// the screens.
import { Directory, File, Paths } from 'expo-file-system';
import type { Recipe } from '@shared/types/recipe';

export type { Recipe };
export type Step = Recipe['steps'][number];
export type Ingredient = Recipe['ingredients'][number];

// ---- Library (bundled, read-only) -----------------------------------------
const LIBRARY: Recipe[] = [
  require('@shared/library/recipes/creamy-tomato-rigatoni.json'),
  require('@shared/library/recipes/garlic-herb-salmon.json'),
  require('@shared/library/recipes/wild-mushroom-risotto.json'),
  require('@shared/library/recipes/french-herb-omelette.json'),
  require('@shared/library/recipes/garlic-tomato-pasta.json'),
  require('@shared/library/recipes/chicken-stir-fry.json'),
  require('@shared/library/recipes/soft-scrambled-eggs.json'),
  require('@shared/library/recipes/fluffy-pancakes.json'),
  require('@shared/library/recipes/classic-guacamole.json'),
  require('@shared/library/recipes/greek-salad.json'),
  require('@shared/library/recipes/roasted-tomato-soup.json'),
  require('@shared/library/recipes/sheet-pan-chickpeas-veg.json'),
];

export function libraryRecipes(): Recipe[] {
  return LIBRARY;
}

// ---- Store interface --------------------------------------------------------
export interface RecipeStore {
  list(): Promise<Recipe[]>;
  get(id: string): Promise<Recipe | null>;
  save(recipe: Recipe): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Saves each recipe (with its diagrams later) as one JSON file on the phone. */
class LocalRecipeStore implements RecipeStore {
  private dir() {
    const d = new Directory(Paths.document, 'recipes');
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    return d;
  }

  private file(id: string) {
    return new File(this.dir(), `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
  }

  async list(): Promise<Recipe[]> {
    const out: Recipe[] = [];
    for (const entry of this.dir().list()) {
      if (entry instanceof File && entry.name.endsWith('.json')) {
        try {
          out.push(JSON.parse(await entry.text()));
        } catch {
          // skip unreadable file
        }
      }
    }
    return out.sort((a, b) => a.title.localeCompare(b.title));
  }

  async get(id: string): Promise<Recipe | null> {
    const f = this.file(id);
    if (!f.exists) return null;
    return JSON.parse(await f.text());
  }

  async save(recipe: Recipe): Promise<void> {
    const f = this.file(recipe.id);
    if (!f.exists) f.create({ intermediates: true });
    await f.write(JSON.stringify(recipe));
  }

  async remove(id: string): Promise<void> {
    const f = this.file(id);
    if (f.exists) f.delete();
  }
}

export const store: RecipeStore = new LocalRecipeStore();

// ---- Drafts: a parsed upload waiting on the Review screen (not saved yet) ----
const drafts = new Map<string, Recipe>();
export const draftStore = {
  put(recipe: Recipe) {
    drafts.set(recipe.id, recipe);
  },
  get(id: string) {
    return drafts.get(id) ?? null;
  },
  remove(id: string) {
    drafts.delete(id);
  },
};

/** Find a recipe anywhere: library, saved, or an unsaved draft. */
export async function findRecipe(id: string): Promise<Recipe | null> {
  return LIBRARY.find((r) => r.id === id) ?? draftStore.get(id) ?? (await store.get(id));
}

export function formatQuantity(i: Ingredient): string {
  if (i.quantity === undefined) return i.unit ?? '';
  const q = Number.isInteger(i.quantity) ? String(i.quantity) : String(Math.round(i.quantity * 100) / 100);
  return [q, i.unit].filter(Boolean).join(' ');
}
