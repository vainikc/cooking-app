// Design check helper (simulator only). When the app is built with
// EXPO_PUBLIC_DESIGN_TOUR=1 it walks through every screen on a timer so
// screenshots can be compared with the Stitch mockups without tapping.
// Normal builds never enable this.
import { router } from 'expo-router';
import { useEffect } from 'react';
import { saveCookProgress } from '@/lib/cookProgress';
import { updateProfile } from '@/lib/profile';

export const DESIGN_TOUR = process.env.EXPO_PUBLIC_DESIGN_TOUR === '1';

// [route, seconds on screen] — first stop waits for fonts/profile.
export const TOUR: [string, number][] = [
  ['/', 10],
  ['/recipe/lib_creamy_tomato_rigatoni', 8],
  ['/preview/prep', 8],
  ['/preview/live', 8],
  ['/preview/thinking', 6],
  ['/preview/reconnecting', 6],
  ['/preview/error', 6],
  ['/preview/hold', 6],
  ['/complete/lib_creamy_tomato_rigatoni?min=24', 8],
  ['/onboarding', 8],
  ['/preferences', 8],
  ['/discover', 8],
  ['/saved', 8],
  ['/profile', 8],
  ['/add', 8],
  ['/pantry', 8],
  ['/dev', 8],
];

export function DesignTour() {
  useEffect(() => {
    if (!DESIGN_TOUR) return;
    let cancelled = false;
    (async () => {
      await updateProfile({ name: 'Maya', onboarded: true });
      // a cook that was interrupted -> Home shows "Pick up where you left off"
      await saveCookProgress({
        recipeId: 'lib_creamy_tomato_rigatoni',
        recipeTitle: 'Creamy tomato rigatoni',
        stepIndex: 3,
        stepTotal: 6,
        stepTitle: 'Warm the olive oil in the frying pan',
        timers: [],
        startedAt: Date.now() - 20 * 60000,
        camera: 'stand',
      });
      for (const [route, secs] of TOUR) {
        if (cancelled) return;
        router.replace(route as never);
        await new Promise((r) => setTimeout(r, secs * 1000));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
