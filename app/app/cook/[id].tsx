/**
 * The cooking screen. From "Start cooking" to "Finish" this stays one
 * continuous live view: no screen switches, no spinners.
 *
 * Everything here is drawn by the phone (camera feed, step label, timers,
 * caption), so it stays live even while the AI is idle.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Vibration, View } from 'react-native';
import {
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import {
  AudioSession,
  useIOSAudioManagement,
  useLocalParticipant,
  useRoomContext,
  VideoTrack,
} from '@livekit/react-native';
import { TrackReference, useConnectionState } from '@livekit/components-react';
import {
  ConnectionState,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from 'livekit-client';
import { useConnection } from '@/hooks/useConnection';
import { useChefCaption } from '@/hooks/useChefCaption';
import { findRecipe, Recipe } from '@/lib/recipes';
import { LiveOverlay } from '@/components/cook/LiveOverlay';
import { stepLocation, techniqueNames } from '@/lib/catalog';
import {
  addCookRecord,
  CameraSetup,
  updateProfile,
  useProfile,
} from '@/lib/profile';
import { ResumeInfo, useCookAssistant } from '@/hooks/useCookAssistant';
import {
  clearCookProgress,
  CookProgress,
  loadCookProgress,
  saveCookProgress,
} from '@/lib/cookProgress';
import { syncTimerAlerts } from '@/lib/timerAlerts';
import { color } from '@/theme';

export default function CookScreen() {
  useKeepAwake(); // the phone sits propped up for 45 minutes; never let it sleep
  const { id, resume } = useLocalSearchParams<{
    id: string;
    resume?: string;
  }>();
  const connection = useConnection();
  // "Pick up where you left off": the saved progress for this recipe.
  const [saved, setSaved] = useState<CookProgress | null | undefined>(
    resume ? undefined : null
  );
  useEffect(() => {
    if (!resume) return;
    loadCookProgress().then((p) => setSaved(p && p.recipeId === id ? p : null));
  }, [id, resume]);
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

  if (saved === undefined) return <View style={styles.root} />; // loading saved progress
  return (
    <CookView
      recipe={recipe}
      saved={saved}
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
  saved,
  missing,
  onRetryLookup,
}: {
  recipe: Recipe | null;
  saved: CookProgress | null; // resuming a cook from earlier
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
  const facingRef = useRef(facing);
  const micWanted = useRef(true);

  // Turn on mic + back camera as soon as we're connected.
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;
    localParticipant
      .setMicrophoneEnabled(micWanted.current)
      // The chef must come out of the main loudspeaker, never the earpiece:
      // iOS can switch the call mode to the earpiece route once echo
      // cancellation starts, so force the speaker after the mic is on.
      .then(() => AudioSession.selectAudioOutput('force_speaker'))
      .catch(console.warn);
    localParticipant
      // One 720p stream (no simulcast): the chef always gets a sharp enough
      // image to read labels, instead of LiveKit's small 360p layer.
      .setCameraEnabled(
        true,
        {
          facingMode: facingRef.current,
          resolution: VideoPresets.h720.resolution,
        },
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
  // Latest saved progress + whether this screen already started the cook;
  // read when a (new) assistant session asks for the recipe.
  const progressRef = useRef<CookProgress | null>(saved);
  const hasStartedRef = useRef(false);
  const assistant = useCookAssistant(room, recipe, (): ResumeInfo | null => {
    const p = progressRef.current;
    if (!p) return null;
    return {
      step_index: p.stepIndex,
      timers: p.timers,
      started_at: p.startedAt,
      camera: p.camera,
      skip_setup: hasStartedRef.current, // reconnect mid-cook vs. reopening later
    };
  });
  const now = useNow();
  const firedTimers = useRef(new Set<string>());
  // Timers that finished while no assistant was there to hear it: told later.
  const pendingDone = useRef(new Map<string, number>()); // id -> when it finished

  useEffect(() => {
    if (!cookState) return;
    for (const t of cookState.timers) {
      if (t.ends_at_ms <= now && !firedTimers.current.has(t.id)) {
        firedTimers.current.add(t.id);
        Vibration.vibrate([0, 400, 200, 400]);
        pendingDone.current.set(t.id, t.ends_at_ms);
      }
    }
    if (!chefIdentity || !pendingDone.current.size) return;
    for (const [id, endedAt] of pendingDone.current) {
      pendingDone.current.delete(id);
      localParticipant
        .performRpc({
          destinationIdentity: chefIdentity,
          method: 'timer_done',
          payload: JSON.stringify({
            id,
            ago_s: Math.max(0, Math.round((Date.now() - endedAt) / 1000)),
          }),
        })
        .catch((e) => {
          console.warn('timer_done RPC failed; will retry', e);
          pendingDone.current.set(id, endedAt);
        });
    }
  }, [now, cookState, chefIdentity, localParticipant]);

  // ---- caption: the chef's latest words, fading out after a few seconds ---
  const lastChefLine = useChefCaption(room);

  // ---- controls (available, never required) --------------------------------
  const toggleMic = useCallback(() => {
    const wanted = !isMicrophoneEnabled;
    localParticipant
      .setMicrophoneEnabled(wanted)
      .then(() => {
        micWanted.current = wanted;
      })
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
      facingRef.current = next;
      setFacing(next);
    } catch (e) {
      console.warn('camera flip failed', e);
    }
  }, [facing, cameraTrack]);

  // ---- setup state (Stitch "Cooking preparation"): same live view. The
  // assistant is connected but silent until you tap "I'm set up" or say
  // "ready"; it then marks the cook as started and greets you.
  // Once started, stay in the live view even while a new assistant session
  // reconnects (it briefly reports started=false before resuming).
  const [hasStarted, setHasStarted] = useState(false);
  const agentStarted = !!cookState?.started;
  if (agentStarted && !hasStarted) setHasStarted(true); // latch (state adjusted during render)
  const started = hasStarted || agentStarted;
  useEffect(() => {
    hasStartedRef.current = started;
  }, [started]);
  const prep = !started;
  const [startRequested, setStartRequested] = useState(false);
  const agentIdentity = assistant.agentIdentity;
  const [repeating, setRepeating] = useState(false);
  const repeatStep = useCallback(async () => {
    if (
      !started ||
      !agentIdentity ||
      repeating ||
      connectionState !== ConnectionState.Connected
    )
      return;
    setRepeating(true);
    try {
      const status = await localParticipant.performRpc({
        destinationIdentity: agentIdentity,
        method: 'repeat_step',
        payload: '',
        responseTimeout: 3000,
      });
      if (status === 'not_ready')
        Alert.alert('Chef isn’t ready', 'Try repeating the step in a moment.');
    } catch {
      Alert.alert(
        'Couldn’t repeat the step',
        'Try again once the chef reconnects.'
      );
    } finally {
      setRepeating(false);
    }
  }, [started, agentIdentity, repeating, localParticipant, connectionState]);

  // The step informs the framing illustration only. The cook chooses the angle.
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
    if (
      !startRequested ||
      started ||
      !agentIdentity ||
      connectionState !== ConnectionState.Connected
    )
      return;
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
          if (cancelled) return;
          if (attempt < 5)
            setTimeout(() => !cancelled && tryStart(attempt + 1), 1000);
          else setStartRequested(false);
        });
    };
    tryStart(1);
    return () => {
      cancelled = true;
    };
  }, [
    startRequested,
    started,
    agentIdentity,
    localParticipant,
    camera,
    connectionState,
  ]);

  // Cook duration counts from when the cook actually started (the start
  // trigger), or from the original start when resuming.
  const startedAt = useRef<number | null>(saved?.startedAt ?? null);
  useEffect(() => {
    if (started && startedAt.current === null) startedAt.current = Date.now();
  }, [started]);

  // Save progress on every change, so nothing is lost if the connection
  // drops, the assistant restarts or the app closes.
  useEffect(() => {
    if (!started || !recipe || !cookState || !agentStarted) return;
    const p = {
      recipeId: recipe.id,
      recipeTitle: recipe.title,
      stepIndex: cookState.step_index,
      stepTotal: cookState.step_total,
      stepTitle: cookState.step_title,
      timers: cookState.timers,
      startedAt: startedAt.current ?? Date.now(),
      camera,
    };
    progressRef.current = { ...p, updatedAt: Date.now() };
    saveCookProgress(p);
    // Timers ring even with the app in the background or the phone locked.
    syncTimerAlerts(cookState.timers, recipe.title);
  }, [started, agentStarted, recipe, cookState, camera]);

  // ---- connection health: banner + automatic recovery --------------------
  const leavingRef = useRef(false);
  const hadRoom = useRef(false);
  const retryCount = useRef(0);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const { connect, disconnect, connectionError } = connection;
  const agentHere = !!agentIdentity;
  const restartCall = useCallback(() => {
    disconnect();
    connect(); // waits for the previous room to close
  }, [connect, disconnect]);
  const retryCall = useCallback(() => {
    retryCount.current = 0;
    setRecoveryFailed(false);
    setStartRequested(false);
    restartCall();
  }, [restartCall]);
  const reconnecting =
    started &&
    (connectionState === ConnectionState.Reconnecting ||
      connectionState === ConnectionState.SignalReconnecting ||
      connectionState === ConnectionState.Disconnected ||
      !agentHere);
  const [backBanner, setBackBanner] = useState(false);
  const wasReconnecting = useRef(false);
  useEffect(() => {
    if (reconnecting) {
      wasReconnecting.current = true;
      return;
    }
    if (!wasReconnecting.current) return;
    wasReconnecting.current = false;
    setBackBanner(true);
    const t = setTimeout(() => setBackBanner(false), 2500);
    return () => clearTimeout(t);
  }, [reconnecting]);
  // Recovered (connected with the assistant back): clear the failure state.
  if (
    recoveryFailed &&
    connectionState === ConnectionState.Connected &&
    agentHere
  )
    setRecoveryFailed(false);
  // The room is gone, or the assistant left and didn't come back: start a
  // fresh session (a new assistant joins and resumes from saved progress).
  useEffect(() => {
    if (connectionState === ConnectionState.Connected) {
      hadRoom.current = true;
      if (agentHere) retryCount.current = 0;
    }
    if ((!started && !hadRoom.current) || leavingRef.current || recoveryFailed)
      return;
    const roomGone = connectionState === ConnectionState.Disconnected;
    const agentGone =
      connectionState === ConnectionState.Connected && !agentHere;
    if (!roomGone && !agentGone) return;
    const t = setTimeout(
      () => {
        if (leavingRef.current) return;
        // The SDK may have changed state before React cleaned up this timer.
        // Don't tear down an active reconnect or a room that has already recovered.
        if (roomGone && room.state !== ConnectionState.Disconnected) return;
        if (
          agentGone &&
          (room.state !== ConnectionState.Connected ||
            [...room.remoteParticipants.values()].some(
              (participant) => participant.attributes?.ready === '1'
            ))
        )
          return;
        if (retryCount.current >= 3) {
          setRecoveryFailed(true);
          return;
        }
        retryCount.current++;
        console.warn(
          'cook: reconnecting',
          roomGone ? '(room lost)' : '(assistant left)'
        );
        restartCall();
      },
      roomGone ? 1500 : 8000
    );
    return () => clearTimeout(t);
  }, [
    started,
    connectionState,
    agentHere,
    connectionError,
    recoveryFailed,
    restartCall,
    room,
  ]);

  // Navigating away on purpose (Finish): turn off the "End this cook?"
  // question first, then navigate once that has rendered.
  const [leaving, setLeaving] = useState(false);
  const pendingNav = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (leaving && pendingNav.current) {
      const go = pendingNav.current;
      pendingNav.current = null;
      go();
    }
  }, [leaving]);

  const finish = useCallback(() => {
    leavingRef.current = true;
    clearCookProgress();
    connection.disconnect();
    const minutes = Math.max(
      1,
      Math.round((Date.now() - (startedAt.current ?? Date.now())) / 60000)
    );
    if (recipe) {
      addCookRecord({
        recipeId: recipe.id,
        recipeTitle: recipe.title,
        startedAt: startedAt.current ?? Date.now(),
        minutes,
        techniques: techniqueNames(recipe).map((t) => t.name),
      }).catch(() => {});
      const to = `/complete/${recipe.id}?min=${minutes}` as const;
      pendingNav.current = () => router.replace(to);
    } else {
      pendingNav.current = () => router.back();
    }
    setLeaving(true);
  }, [connection, router, recipe]);

  // Finish is one big button near messy hands: confirm before ending the cook.
  const confirmFinish = useCallback(() => {
    if (!started) return finish();
    Alert.alert('Finish cooking?', 'This ends the session with your chef.', [
      { text: 'Keep cooking', style: 'cancel' },
      { text: 'Finish', style: 'destructive', onPress: finish },
    ]);
  }, [started, finish]);

  // Leaving (back button or swipe) mid-cook asks first.
  const navigation = useNavigation();
  usePreventRemove(started && !leaving, ({ data }) => {
    Alert.alert(
      'End this cook?',
      'You can also come back later and pick up where you left off.',
      [
        { text: 'Keep cooking', style: 'cancel' },
        {
          text: 'Come back later',
          onPress: () => {
            leavingRef.current = true;
            connection.disconnect();
            navigation.dispatch(data.action);
          },
        },
        {
          text: 'End cook',
          style: 'destructive',
          onPress: () => {
            leavingRef.current = true;
            clearCookProgress();
            connection.disconnect();
            navigation.dispatch(data.action);
          },
        },
      ]
    );
  });
  const leave = useCallback(() => {
    if (!started) {
      leavingRef.current = true;
      connection.disconnect();
    }
    router.back(); // mid-cook this triggers the "End this cook?" question
  }, [connection, router, started]);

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
        measurement={assistant.measurement}
        onRepeatStep={repeatStep}
        repeating={repeating}
        canRepeat={
          started &&
          !!agentIdentity &&
          connectionState === ConnectionState.Connected
        }
        heard={assistant.heard}
        wakeHint={assistant.wakeHint}
        connection={
          recoveryFailed
            ? 'failed'
            : reconnecting
              ? 'reconnecting'
              : backBanner
                ? 'back'
                : null
        }
        onReconnect={retryCall}
        resumeStep={!started && saved ? saved.stepIndex : null}
        diagram={assistant.shown}
        micOn={isMicrophoneEnabled}
        onToggleMic={toggleMic}
        onFlip={flipCamera}
        onFinish={confirmFinish}
        starting={startRequested && !started}
        error={
          missing
            ? {
                message: 'This recipe isn’t saved on your phone anymore.',
                detail: '',
              }
            : !started && (connectionError || recoveryFailed)
              ? {
                  message:
                    connectionError ?? "Couldn't reconnect to your chef.",
                  detail: '',
                }
              : assistant.error
        }
        onRetry={
          missing
            ? onRetryLookup
            : connectionError || recoveryFailed
              ? retryCall
              : assistant.retry
        }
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
  root: { flex: 1, backgroundColor: color.ink },
  noVideo: { backgroundColor: color.ink },
});
