// Design check helper (simulator only). When the app is built with
// EXPO_PUBLIC_DESIGN_TOUR=1 it walks through every screen on a timer so
// screenshots can be compared with the Stitch mockups without tapping.
// Normal builds never enable this.
import { router } from 'expo-router';
import { useEffect } from 'react';
import { updateProfile } from '@/lib/profile';

export const DESIGN_TOUR = process.env.EXPO_PUBLIC_DESIGN_TOUR === '1';

// [route, seconds on screen] — first stop waits for fonts/profile.
export const TOUR: [string, number][] = [
  ['/', 10],
  ['/recipe/lib_creamy_tomato_rigatoni', 8],
  ['/preview/prep', 8],
  ['/preview/live', 8],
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
