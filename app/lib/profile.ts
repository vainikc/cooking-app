// On-phone user data: profile + preferences, favorites, cooking history.
// Same pattern as RecipeStore (one JSON file), so it can move to a cloud
// account later without touching screens.
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';

export type Skill = 'beginner' | 'some' | 'confident';
export const DIETS = ['vegetarian', 'vegan', 'pescatarian', 'gluten-free', 'dairy-free', 'halal', 'kosher', 'low-carb'] as const;
export const ALLERGIES = ['nuts', 'peanuts', 'dairy', 'eggs', 'gluten', 'shellfish', 'fish', 'soy', 'sesame'] as const;
export const VOICES = [
  { id: 'Puck', label: 'Puck', note: 'Upbeat and friendly (default)' },
  { id: 'Kore', label: 'Kore', note: 'Calm and clear' },
  { id: 'Charon', label: 'Charon', note: 'Warm and steady' },
  { id: 'Aoede', label: 'Aoede', note: 'Bright and breezy' },
] as const;

export type CookRecord = {
  recipeId: string;
  recipeTitle: string;
  startedAt: number;
  minutes: number;
  rating?: number; // 1-5
  note?: string;
  techniques: string[];
};

/** How the phone sits during a cook (remembered for next time). */
export type CameraSetup = 'stand' | 'backsplash' | 'jar' | 'hold';

export type Profile = {
  name: string;
  onboarded: boolean;
  diets: string[];
  allergies: string[];
  dislikes: string;
  skill: Skill;
  voice: string;
  favorites: string[]; // recipe ids
  history: CookRecord[];
  cameraSetup?: CameraSetup;
};

const DEFAULT: Profile = {
  name: '',
  onboarded: false,
  diets: [],
  allergies: [],
  dislikes: '',
  skill: 'beginner',
  voice: 'Puck',
  favorites: [],
  history: [],
};

const file = () => new File(Paths.document, 'profile.json');
let cache: Profile | null = null;
const listeners = new Set<(p: Profile) => void>();

export async function loadProfile(): Promise<Profile> {
  if (cache) return cache;
  try {
    const f = file();
    cache = f.exists ? { ...DEFAULT, ...JSON.parse(await f.text()) } : { ...DEFAULT };
  } catch {
    cache = { ...DEFAULT };
  }
  return cache!;
}

export async function updateProfile(patch: Partial<Profile> | ((p: Profile) => Partial<Profile>)): Promise<Profile> {
  const cur = await loadProfile();
  const next = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) };
  cache = next;
  const f = file();
  if (!f.exists) f.create({ intermediates: true });
  await f.write(JSON.stringify(next));
  listeners.forEach((l) => l(next));
  return next;
}

/** Live profile in any screen; re-renders when it changes. */
export function useProfile(): Profile | null {
  const [p, setP] = useState<Profile | null>(cache);
  useEffect(() => {
    loadProfile().then(setP);
    listeners.add(setP);
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}

export async function toggleFavorite(recipeId: string): Promise<boolean> {
  const p = await updateProfile((cur) => ({
    favorites: cur.favorites.includes(recipeId) ? cur.favorites.filter((x) => x !== recipeId) : [recipeId, ...cur.favorites],
  }));
  return p.favorites.includes(recipeId);
}

export async function addCookRecord(r: CookRecord) {
  await updateProfile((cur) => ({ history: [r, ...cur.history].slice(0, 200) }));
}

export async function rateLastCook(recipeId: string, rating: number, note?: string) {
  await updateProfile((cur) => {
    const i = cur.history.findIndex((h) => h.recipeId === recipeId);
    if (i < 0) return {};
    const history = [...cur.history];
    history[i] = { ...history[i], rating, ...(note !== undefined ? { note } : {}) };
    return { history };
  });
}

/** What the assistant and the server get to know about you. */
export function profileForAI(p: Profile | null) {
  if (!p) return undefined;
  return {
    name: p.name,
    diets: p.diets,
    allergies: p.allergies,
    dislikes: p.dislikes,
    skill: p.skill,
    voice: p.voice,
    cameraSetup: p.cameraSetup,
  };
}

export function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}
