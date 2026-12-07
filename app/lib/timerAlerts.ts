// Cooking timers that always ring: each running timer gets a local
// notification with sound at its end time, so it goes off even when the app
// is in the background or the phone is locked. Local only: no server, no account.
import * as Notifications from 'expo-notifications';

import type { SavedTimer } from './cookProgress';

// Show + play sound even while the app is open (that's the in-app ring too).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const PREFIX = 'cook-timer-';
let permission: 'unknown' | 'granted' | 'denied' = 'unknown';
const scheduled = new Map<string, number>(); // timer id -> ends_at_ms

async function ensurePermission(): Promise<boolean> {
  if (permission !== 'unknown') return permission === 'granted';
  try {
    const cur = await Notifications.getPermissionsAsync();
    const res = cur.granted
      ? cur
      : await Notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true, allowBadge: false },
        });
    permission = res.granted ? 'granted' : 'denied';
  } catch (e) {
    console.warn('notification permission failed', e);
    permission = 'denied';
  }
  return permission === 'granted';
}

/** Make the scheduled alerts match the running timers (adds new, cancels removed). */
export async function syncTimerAlerts(timers: SavedTimer[], recipeTitle: string): Promise<void> {
  const now = Date.now();
  const wanted = new Map(timers.filter((t) => t.ends_at_ms > now + 1000).map((t) => [t.id, t]));
  for (const [id] of scheduled) {
    if (!wanted.has(id)) {
      scheduled.delete(id);
      Notifications.cancelScheduledNotificationAsync(PREFIX + id).catch(() => {});
    }
  }
  const toAdd = [...wanted.values()].filter((t) => scheduled.get(t.id) !== t.ends_at_ms);
  if (!toAdd.length || !(await ensurePermission())) return;
  for (const t of toAdd) {
    scheduled.set(t.id, t.ends_at_ms);
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: PREFIX + t.id,
        content: {
          title: `${t.label} timer is done`,
          body: recipeTitle ? `${recipeTitle}: open the app to keep going.` : 'Open the app to keep going.',
          sound: 'default',
          interruptionLevel: 'timeSensitive',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(t.ends_at_ms),
        },
      });
    } catch (e) {
      console.warn('could not schedule timer alert', e);
      scheduled.delete(t.id);
    }
  }
}

/** Cook finished or ended: no more timer alerts. */
export async function cancelAllTimerAlerts(): Promise<void> {
  scheduled.clear();
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      all
        .filter((n) => n.identifier.startsWith(PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
    );
  } catch {
    // ignore
  }
}
