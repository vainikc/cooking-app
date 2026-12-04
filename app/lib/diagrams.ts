// Diagram storage on the phone: each recipe's generated Diagram Specs and the
// quality-gate results are saved next to the recipe ("sidecar" file).
// Core diagrams ship inside the app (shared/library/diagrams).
import { Directory, File, Paths } from 'expo-file-system';
import { CORE_DIAGRAMS } from '@shared/library/diagrams';
import type { DiagramSpec } from '@shared/types/diagram';
import { findRecipe, Recipe, store } from './recipes';

export type GateCheck = { name: string; ok: boolean; detail?: string };
export type GateResult = {
  diagram_id: string | null; // null when it failed and was dropped
  kind: 'technique' | 'reference';
  target: string; // technique name / core id, or step id for reference cards
  source: 'core' | 'generated';
  passed: boolean;
  attempts: number;
  checks: GateCheck[];
  spec?: DiagramSpec; // included for failed ones too, so the gallery can show them
};

export type RecipeDiagrams = { specs: DiagramSpec[]; gate_results: GateResult[] };

function dir() {
  const d = new Directory(Paths.document, 'diagrams');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}
const fileFor = (recipeId: string) => new File(dir(), `${recipeId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

// Unsaved uploads keep their diagrams in memory until the recipe is saved.
const pending = new Map<string, RecipeDiagrams>();

export function putPendingDiagrams(recipeId: string, d: RecipeDiagrams) {
  pending.set(recipeId, d);
}

export async function saveRecipeDiagrams(recipeId: string, d?: RecipeDiagrams) {
  const data = d ?? pending.get(recipeId);
  if (!data) return;
  const f = fileFor(recipeId);
  if (!f.exists) f.create({ intermediates: true });
  await f.write(JSON.stringify(data));
  pending.delete(recipeId);
}

export async function loadRecipeDiagrams(recipeId: string): Promise<RecipeDiagrams> {
  const p = pending.get(recipeId);
  if (p) return p;
  const f = fileFor(recipeId);
  if (!f.exists) return { specs: [], gate_results: [] };
  try {
    return JSON.parse(await f.text());
  } catch {
    return { specs: [], gate_results: [] };
  }
}

/** Add one diagram (e.g. sketched mid-cook) to a saved recipe. */
export async function appendRecipeDiagram(recipeId: string, spec: DiagramSpec, gate: GateResult) {
  const d = await loadRecipeDiagrams(recipeId);
  d.specs = [...d.specs.filter((s) => s.id !== spec.id), spec];
  d.gate_results = [...d.gate_results, gate];
  await saveRecipeDiagrams(recipeId, d);
}

/** Every diagram a recipe can show during a cook (core + generated, passed only). */
export async function diagramsForRecipe(recipe: Recipe): Promise<DiagramSpec[]> {
  const out = new Map<string, DiagramSpec>();
  const coreIds = new Set(recipe.steps.flatMap((s) => s.techniques.map((t) => t.core_id).filter(Boolean)) as string[]);
  for (const d of CORE_DIAGRAMS) if (coreIds.has(d.id.replace('core_', ''))) out.set(d.id, d);
  const saved = await loadRecipeDiagrams(recipe.id);
  for (const s of saved.specs) out.set(s.id, s);
  return [...out.values()];
}

// ---- gallery ------------------------------------------------------------------
export type GalleryGroup = {
  recipeId: string;
  recipeTitle: string;
  items: { spec?: DiagramSpec; gate: GateResult }[];
};

export async function loadGalleryGroups(): Promise<GalleryGroup[]> {
  const groups: GalleryGroup[] = [];
  for (const entry of dir().list()) {
    if (!(entry instanceof File) || !entry.name.endsWith('.json')) continue;
    const recipeId = entry.name.replace(/\.json$/, '');
    let data: RecipeDiagrams;
    try {
      data = JSON.parse(await entry.text());
    } catch {
      continue;
    }
    const recipe = (await findRecipe(recipeId)) ?? (await store.get(recipeId));
    const byId = new Map(data.specs.map((s) => [s.id, s]));
    groups.push({
      recipeId,
      recipeTitle: recipe?.title ?? recipeId,
      items: data.gate_results.map((g) => ({
        spec: g.spec ?? (g.diagram_id ? (byId.get(g.diagram_id) ?? CORE_DIAGRAMS.find((c) => c.id === g.diagram_id)) : undefined),
        gate: g,
      })),
    });
  }
  return groups;
}
