// Developer-only previews for design checks in the simulator (no camera or
// assistant there). Open with: aicookingteacher://preview/<screen>
//   setup → sample profile ("Maya", onboarded) then Home
//   prep  → cooking preparation overlay with sample data
//   live  → live session overlay with sample step, timer, caption, diagram
//   thinking → live overlay with the "Got it, thinking…" state
//   reconnecting → live overlay with the reconnect banner
//   error → setup screen with the "couldn't load this recipe" card
//   hold → setup screen with "I'll hold it up when needed" selected
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CORE_DIAGRAMS } from '@shared/library/diagrams';

import { LiveOverlay } from '@/components/cook/LiveOverlay';
import { CameraSetup, updateProfile } from '@/lib/profile';
import { color } from '@/theme';

export default function Preview() {
  const { screen } = useLocalSearchParams<{ screen: string }>();
  const [t0] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [camera, setCamera] = useState<CameraSetup>('stand');

  useEffect(() => {
    if (screen === 'setup') {
      updateProfile({ name: 'Maya', onboarded: true }).then(() =>
        router.replace('/')
      );
    }
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [screen]);

  if (screen === 'setup') return null;
  const claw = CORE_DIAGRAMS.find((d) => d.id === 'core_claw_grip')!;

  return (
    <View style={styles.root}>
      {/* stand-in for the camera feed */}
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: '#3B3A35' /* stand-in for the camera feed */ },
        ]}
      />
      <LiveOverlay
        recipeTitle="Creamy tomato rigatoni"
        prep={screen === 'prep' || screen === 'error' || screen === 'hold'}
        connected
        step={{ index: 2, total: 5, title: 'Fine dice shallots' }}
        timers={[{ id: 't', label: 'Pasta', remainingMs: 252000 - (now - t0) }]}
        caption="Curl your fingertips inward like the demo. Watch the blade angle, then keep going."
        heard={screen === 'thinking' ? 'thinking' : null}
        setupLocation="board"
        camera={screen === 'hold' ? 'hold' : camera}
        connection={screen === 'reconnecting' ? 'reconnecting' : null}
        error={
          screen === 'error'
            ? {
                message:
                  'This recipe has a problem, so I can’t cook it safely.',
                detail: "(root): 'steps' is a required property",
              }
            : null
        }
        onRetry={() => {}}
        onCameraChange={setCamera}
        diagram={{ spec: claw, speed: 0.75, nonce: 'preview' }}
        micOn
        onToggleMic={() => {}}
        onFlip={() => {}}
        onFinish={() =>
          router.push('/complete/lib_creamy_tomato_rigatoni?min=24')
        }
        onEnterLive={() => router.setParams({ screen: 'live' })}
        onBack={() => router.back()}
        onDiagramDone={() => {}}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.holoBackdrop },
});
