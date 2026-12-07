// Browsing helpers: categories, search, allergen hints.
import type { Recipe } from './recipes';

export type Category = { id: string; label: string; match: (r: Recipe) => boolean };

const hasTag = (t: string) => (r: Recipe) => (r.tags ?? []).includes(t as never);

export const CATEGORIES: Category[] = [
  { id: 'quick', label: 'Quick meals', match: (r) => hasTag('quick')(r) || r.total_time_min <= 30 },
  { id: 'pasta', label: 'Pasta', match: hasTag('pasta') },
  { id: 'knife_skills', label: 'Knife skills', match: hasTag('knife_skills') },
  { id: 'one_pan', label: 'One-pan', match: hasTag('one_pan') },
  { id: 'breakfast', label: 'Breakfast', match: hasTag('breakfast') },
  { id: 'vegetarian', label: 'Vegetarian', match: (r) => hasTag('vegetarian')(r) || hasTag('vegan')(r) },
  { id: 'soup', label: 'Soups & salads', match: (r) => hasTag('soup')(r) || hasTag('salad')(r) },
];

export function searchRecipes(all: Recipe[], q: string): Recipe[] {
  const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return all;
  const text = (r: Recipe) =>
    [
      r.title,
      r.description ?? '',
      ...r.ingredients.map((i) => i.name),
      ...r.steps.flatMap((s) => s.techniques.map((t) => t.name)),
      ...(r.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
  return all
    .map((r) => ({ r, t: text(r) }))
    .filter(({ t }) => terms.every((term) => t.includes(term)))
    .map(({ r }) => r);
}

/** Readable technique names for chips (unique, max n). */
const LOW_PRIORITY = new Set(['heat_levels', 'boil_vs_simmer']);

export function techniqueNames(r: Recipe, n = 4): { name: string; coreId?: string }[] {
  const seen = new Set<string>();
  const out: { name: string; coreId?: string }[] = [];
  for (const s of r.steps)
    for (const t of s.techniques) {
      const key = t.core_id ?? t.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: t.name.charAt(0).toUpperCase() + t.name.slice(1), coreId: t.core_id });
    }
  // Show hands-on techniques first; heat settings only if there's room.
  out.sort((a, b) => Number(LOW_PRIORITY.has(a.coreId ?? '')) - Number(LOW_PRIORITY.has(b.coreId ?? '')));
  return out.slice(0, n);
}

const ALLERGEN_WORDS: Record<string, string[]> = {
  nuts: ['almond', 'walnut', 'pecan', 'cashew', 'hazelnut', 'pistachio', 'nut'],
  peanuts: ['peanut'],
  dairy: ['milk', 'butter', 'cream', 'cheese', 'parmesan', 'feta', 'yogurt', 'yoghurt'],
  eggs: ['egg'],
  gluten: ['flour', 'pasta', 'spaghetti', 'rigatoni', 'bread', 'toast', 'soy sauce', 'couscous'],
  shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'mussel', 'clam', 'scallop'],
  fish: ['salmon', 'tuna', 'cod', 'anchovy', 'fish'],
  soy: ['soy', 'tofu', 'edamame'],
  sesame: ['sesame', 'tahini'],
};

/** Allergens from your profile that this recipe's ingredients seem to contain. */
export function allergenHits(r: Recipe, allergies: string[]): string[] {
  const names = r.ingredients.map((i) => i.name.toLowerCase()).join(' | ');
  return allergies.filter((a) => (ALLERGEN_WORDS[a] ?? [a]).some((w) => names.includes(w)));
}

export const GROUP_TAG: Record<string, { label: string; bg: string }> = {
  base: { label: 'Base', bg: '#D6EFF2' },
  protein: { label: 'Protein', bg: '#E5F2C9' },
  vegetable: { label: 'Veg', bg: '#E5F2C9' },
  aromatics: { label: 'Aromatics', bg: '#E5F2C9' },
  sauce: { label: 'Sauce', bg: '#FCE4CC' },
  dairy: { label: 'Dairy', bg: '#D6EFF2' },
  seasoning: { label: 'Seasoning', bg: '#F1F1EE' },
  garnish: { label: 'Garnish', bg: '#D8F2E9' },
  other: { label: 'Other', bg: '#F1F1EE' },
};

export type StepLocation = 'board' | 'stove' | 'oven' | 'sink' | 'other';

/** Where a step happens. Uses the recipe's tag; older recipes get a best guess from the words. */
export function stepLocation(step: { instruction: string; location?: StepLocation }): StepLocation {
  if (step.location) return step.location;
  const t = step.instruction.toLowerCase();
  if (/\b(oven|bake|roast|broil)\b/.test(t)) return 'oven';
  if (/\b(pan|pot|skillet|wok|heat|simmer|boil|fry|saut|sear|melt|toast)\w*/.test(t)) return 'stove';
  if (/\b(rinse|wash|drain)\b/.test(t)) return 'sink';
  if (/\b(chop|dice|slice|mince|cut|peel|whisk|mix|stir together|mash|grate|season)\w*/.test(t)) return 'board';
  return 'other';
}
