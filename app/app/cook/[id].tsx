/**
 * The cooking screen. From "Start cooking" to "Finish" this stays one
 * continuous live view: no screen switches, no spinners.
 *
 * Everything here is drawn by the phone (camera feed, step label, timers,
 * caption), so it stays live even while the AI is idle.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Vibration, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import {
  AudioSession,
  useIOSAudioManagement,
  useLocalParticipant,
  useRoomContext,
  VideoTrack,
} from '@livekit/react-native';
import {
  TrackReference,
  useConnectionState,
  useSessionMessages,
} from '@livekit/components-react';
import {
  ConnectionState,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from 'livekit-client';
import { useConnection } from '@/hooks/useConnection';
import { findRecipe, Recipe } from '@/lib/recipes';
import { LiveOverlay } from '@/components/cook/LiveOverlay';
import { stepLocation, techniqueNames } from '@/lib/catalog';
import {
  addCookRecord,
  CameraSetup,
  updateProfile,
  useProfile,
} from '@/lib/profile';
import { useCookAssistant } from '@/hooks/useCookAssistant';

export default function CookScreen() {
  useKeepAwake(); // the phone sits propped up for 45 minutes; never let it sleep
  const { id } = useLocalSearchParams<{ id: string }>();
  const connection = useConnection();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [missing, setMissing] = useState(false);
  const [lookups, setLookups] = useState(0);

  useEffect(() => {
    findRecipe(id).then((r) => {
      setRecipe(r);
      setMissing(!r);
      if (!r) console.warn('cook: recipe not found on this phone', id);
    });
  }, [id, lookups]);

  // Start the audio session, then start cooking (join the live session).
  useEffect(() => {
    AudioSession.startAudioSession();
    connection.connect();
    return () => {
      connection.disconnect();
      AudioSession.stopAudioSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <CookView
      recipe={recipe}
      missing={missing}
      onRetryLookup={() => setLookups((n) => n + 1)}
    />
  );
}

// ---------------------------------------------------------------------------
// State pushed by the chef (agent/chef.py -> CookState) via participant attributes
// ---------------------------------------------------------------------------
type Timer = { id: string; label: string; ends_at_ms: number };
type CookState = {
  recipe: string;
  step_index: number;
  step_total: number;
  step_title: string;
  timers: Timer[];
  started?: boolean; // false while on the setup screen; true once the user says go
};

function useCookState(room: Room) {
  const [cookState, setCookState] = useState<CookState | null>(null);
  const [chefIdentity, setChefIdentity] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      for (const p of room.remoteParticipants.values()) {
        const raw = p.attributes?.cook_state;
        if (raw) {
          try {
            setCookState(JSON.parse(raw));
            setChefIdentity(p.identity);
          } catch {
            // ignore malformed update
          }
          return;
        }
      }
    };
    read();
    room.on(RoomEvent.ParticipantAttributesChanged, read);
    room.on(RoomEvent.ParticipantConnected, read);
    return () => {
      room.off(RoomEvent.ParticipantAttributesChanged, read);
      room.off(RoomEvent.ParticipantConnected, read);
    };
  }, [room]);

  return { cookState, chefIdentity };
}

/** Ticks once per second. Timers live on the phone, so they work while the AI idles. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// ---------------------------------------------------------------------------

const CookView = ({
  recipe,
  missing,
  onRetryLookup,
}: {
  recipe: Recipe | null;
  missing: boolean;
  onRetryLookup: () => void;
}) => {
  const router = useRouter();
  const connection = useConnection();
  const room = useRoomContext();
  const connectionState = useConnectionState(room);
  useIOSAudioManagement(room, true);

  const { localParticipant, cameraTrack, isMicrophoneEnabled } =
    useLocalParticipant();
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');

  // Turn on mic + back camera as soon as we're connected.
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;
    localParticipant.setMicrophoneEnabled(true).catch(console.warn);
    localParticipant
      // One 720p stream (no simulcast): the chef always gets a sharp enough
      // image to read labels, instead of LiveKit's small 360p layer.
      .setCameraEnabled(
        true,
        { facingMode: 'environment', resolution: VideoPresets.h720.resolution },
        { simulcast: false, videoEncoding: VideoPresets.h720.encoding }
      )
      .catch(console.warn);
  }, [connectionState, localParticipant]);

  const cameraRef: TrackReference | null = cameraTrack
    ? {
        participant: localParticipant,
        publication: cameraTrack,
        source: Track.Source.Camera,
      }
    : null;

  // ---- chef state, timers --------------------------------------------------
  const { cookState, chefIdentity } = useCookState(room);
  const assistant = useCookAssistant(room, recipe);
  const now = useNow();
  const firedTimers = useRef(new Set<string>());

  useEffect(() => {
    if (!cookState || !chefIdentity) return;
    for (const t of cookState.timers) {
      if (t.ends_at_ms <= now && !firedTimers.current.has(t.id)) {
        firedTimers.current.add(t.id);
        Vibration.vibrate([0, 400, 200, 400]);
        localParticipant
          .performRpc({
            destinationIdentity: chefIdentity,
            method: 'timer_done',
            payload: JSON.stringify({ id: t.id }),
          })
          .catch((e) => console.warn('timer_done RPC failed', e));
      }
    }
  }, [now, cookState, chefIdentity, localParticipant]);

  // ---- caption: the chef's latest words, fading out after a few seconds ---
  const { messages } = useSessionMessages();
  const lastChefLine = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].from !== localParticipant) return messages[i].message;
    }
    return '';
  }, [messages, localParticipant]);

  // ---- controls (available, never required) --------------------------------
  const toggleMic = useCallback(() => {
    localParticipant
      .setMicrophoneEnabled(!isMicrophoneEnabled)
      .catch(console.warn);
  }, [localParticipant, isMicrophoneEnabled]);

  const flipCamera = useCallback(async () => {
    const next = facing === 'environment' ? 'user' : 'environment';
    const track = cameraTrack?.track as LocalVideoTrack | undefined;
    try {
      await track?.restartTrack({
        facingMode: next,
        resolution: VideoPresets.h720.resolution,
      });
      setFacing(next);
    } catch (e) {
      console.warn('camera flip failed', e);
    }
  }, [facing, cameraTrack]);

  // ---- setup state (Stitch "Cooking preparation"): same live view. The
  // assistant is connected but silent until you tap "I'm set up" or say
  // "ready"; it then marks the cook as started and greets you.
  const started = !!cookState?.started;
  const prep = !started;
  const [startRequested, setStartRequested] = useState(false);
  const agentIdentity = assistant.agentIdentity;

  // Camera setup: suggested spot from step 1, prop choice remembered in the profile.
  const profile = useProfile();
  const [cameraChoice, setCameraChoice] = useState<CameraSetup | null>(null);
  const camera: CameraSetup = cameraChoice ?? profile?.cameraSetup ?? 'stand';
  const setupLocation = recipe?.steps[0]
    ? stepLocation(recipe.steps[0])
    : 'board';
  const changeCamera = useCallback(
    (c: CameraSetup) => {
      setCameraChoice(c);
      updateProfile({ cameraSetup: c }).catch(() => {});
      if (agentIdentity) {
        localParticipant
          .performRpc({
            destinationIdentity: agentIdentity,
            method: 'set_setup',
            payload: JSON.stringify({ camera: c }),
          })
          .catch((e) => console.warn('set_setup failed', e));
      }
    },
    [agentIdentity, localParticipant]
  );
  useEffect(() => {
    if (!startRequested || started || !agentIdentity) return;
    let cancelled = false;
    const tryStart = (attempt: number) => {
      localParticipant
        .performRpc({
          destinationIdentity: agentIdentity,
          method: 'begin_cook',
          payload: JSON.stringify({ camera }),
        })
        .catch((e) => {
          console.warn('begin_cook failed', e);
          if (!cancelled && attempt < 5)
            setTimeout(() => tryStart(attempt + 1), 1000);
        });
    };
    tryStart(1);
    return () => {
      cancelled = true;
    };
  }, [startRequested, started, agentIdentity, localParticipant, camera]);

  const [startedAtMs] = useState(() => Date.now());
  const startedAt = useRef(startedAtMs);
  const finish = useCallback(() => {
    connection.disconnect();
    const minutes = Math.max(
      1,
      Math.round((Date.now() - startedAt.current) / 60000)
    );
    if (recipe) {
      addCookRecord({
        recipeId: recipe.id,
        recipeTitle: recipe.title,
        startedAt: startedAt.current,
        minutes,
        techniques: techniqueNames(recipe).map((t) => t.name),
      }).catch(() => {});
      router.replace(`/complete/${recipe.id}?min=${minutes}`);
    } else {
      router.back();
    }
  }, [connection, router, recipe]);

  const leave = useCallback(() => {
    connection.disconnect();
    router.back();
  }, [connection, router]);

  return (
    <View style={styles.root}>
      {/* Full-screen live camera feed */}
      {cameraRef ? (
        <VideoTrack
          trackRef={cameraRef}
          style={StyleSheet.absoluteFill}
          objectFit="cover"
          mirror={facing === 'user'}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noVideo]} />
      )}

      <LiveOverlay
        recipeTitle={recipe?.title ?? ''}
        prep={prep}
        connected={connectionState === ConnectionState.Connected && !!cameraRef}
        step={
          cookState
            ? {
                index: cookState.step_index,
                total: cookState.step_total,
                title: cookState.step_title,
              }
            : null
        }
        timers={(cookState?.timers ?? []).map((t) => ({
          id: t.id,
          label: t.label,
          remainingMs: t.ends_at_ms - now,
        }))}
        caption={lastChefLine}
        heard={assistant.heard}
        diagram={assistant.shown}
        micOn={isMicrophoneEnabled}
        onToggleMic={toggleMic}
        onFlip={flipCamera}
        onFinish={finish}
        starting={startRequested && !started}
        error={
          missing
            ? {
                message: 'This recipe isn’t saved on your phone anymore.',
                detail: '',
              }
            : assistant.error
        }
        onRetry={missing ? onRetryLookup : assistant.retry}
        setupLocation={setupLocation}
        camera={camera}
        onCameraChange={changeCamera}
        onEnterLive={() => setStartRequested(true)}
        onBack={leave}
        onDiagramDone={assistant.dismiss}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F1E1A' },
  noVideo: { backgroundColor: '#0F1E1A' },
});
