// Saved progress of the cook in progress (one at a time), kept on the phone so
// a dropped connection, an assistant restart or the app closing never loses
// your place: recipe, current step, running timers, when the cook started.
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import type { CameraSetup } from './profile';
import { cancelAllTimerAlerts } from './timerAlerts';

export type SavedTimer = { id: string; label: string; ends_at_ms: number };

export type CookProgress = {
  recipeId: string;
  recipeTitle: string;
  stepIndex: number; // 0 = gathering ingredients
  stepTotal: number;
  stepTitle: string;
  timers: SavedTimer[];
  startedAt: number; // when the user said go (ms)
  camera?: CameraSetup;
  updatedAt: number;
};

/** Offer "Pick up where you left off" for this long. */
export const RESUME_WINDOW_MS = 12 * 60 * 60 * 1000;

const file = () => new File(Paths.document, 'cook-progress.json');
let cache: CookProgress | null | undefined; // undefined = not loaded yet
const listeners = new Set<(p: CookProgress | null) => void>();

export async function loadCookProgress(): Promise<CookProgress | null> {
  if (cache !== undefined) return cache;
  try {
    const f = file();
    cache = f.exists ? (JSON.parse(await f.text()) as CookProgress) : null;
  } catch {
    cache = null;
  }
  return cache;
}

export async function saveCookProgress(p: Omit<CookProgress, 'updatedAt'>): Promise<void> {
  const next = { ...p, updatedAt: Date.now() };
  const prev = cache ? JSON.stringify({ ...cache, updatedAt: 0 }) : '';
  cache = next;
  if (prev === JSON.stringify({ ...next, updatedAt: 0 })) return; // nothing changed
  try {
    const f = file();
    if (!f.exists) f.create({ intermediates: true });
    await f.write(JSON.stringify(next));
  } catch (e) {
    console.warn('could not save cook progress', e);
  }
  listeners.forEach((l) => l(next));
}

export async function clearCookProgress(): Promise<void> {
  cache = null;
  cancelAllTimerAlerts();
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
  listeners.forEach((l) => l(null));
}

/** Progress worth offering to resume (recent enough), or null. */
export function resumable(p: CookProgress | null): CookProgress | null {
  return p && Date.now() - p.updatedAt < RESUME_WINDOW_MS ? p : null;
}

export function useCookProgress(): CookProgress | null {
  const [p, setP] = useState<CookProgress | null>(cache ?? null);
  useEffect(() => {
    loadCookProgress().then(setP);
    listeners.add(setP);
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}
