// Everything drawn over the live camera, in the Stitch style:
// - prep state  = design/stitch/cooking_preparation.html
// - live state  = design/stitch/live_ai_cooking_session.html
// Pure presentation: the cooking screen passes in state + callbacks, so the
// same overlay can be previewed with sample data (simulator has no camera).
import { useEffect } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import ReAnimated, { SlideInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DiagramSpec } from '@shared/types/diagram';
import { useAnimatedValue } from '@/lib/useAnimatedValue';

import { ChefwiseMark } from '@/components/brand/ChefwiseMark';
import { HoloDiagramCard } from '@/components/DiagramView';
import {
  PROP_OPTIONS,
  SetupDiagram,
  StepLocation,
} from '@/components/cook/SetupDiagram';
import type { CameraSetup } from '@/lib/profile';
import {
  BackButton,
  Button,
  CaptionCard,
  HeardPill,
  LiveControl,
  TimerChip,
  Txt,
} from '@/components/ds';
import { alpha, color, radius, shadow, space } from '@/theme';
import { Icon } from '@/theme/Icon';

export type OverlayTimer = { id: string; label: string; remainingMs: number };
export type OverlayStep = { index: number; total: number; title: string };

export function formatRemaining(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Soft dark gradient (Stitch: holo-backdrop/75 → transparent → /85), kept to the edges. */
export function LiveOverlay(props: {
  recipeTitle: string;
  prep: boolean; // show the camera preview before starting
  starting?: boolean; // "I'm set up" tapped, waiting for the assistant
  error?: { message: string; detail: string } | null; // recipe couldn't be loaded
  onRetry?: () => void;
  setupLocation?: StepLocation; // illustration only; no prescribed camera spot
  camera?: CameraSetup; // how the phone is propped (remembered)
  onCameraChange?: (c: CameraSetup) => void;
  connected: boolean;
  step: OverlayStep | null;
  timers: OverlayTimer[];
  caption: string;
  measurement?: {
    ingredient: string;
    amount: string;
    servings: number;
    status: 'exact' | 'suggested';
  } | null;
  onRepeatStep?: () => void;
  repeating?: boolean;
  canRepeat?: boolean;
  heard?: 'listening' | 'thinking' | null; // chef heard you / is thinking
  connection?: 'reconnecting' | 'back' | 'failed' | null; // connection banner
  onReconnect?: () => void;
  wakeHint?: string | null; // e.g. "Hey Chef" while the chef isn't listening
  resumeStep?: number | null; // setup screen when picking up an earlier cook
  diagram: { spec: DiagramSpec; speed: number; nonce: string } | null;
  micOn: boolean;
  onToggleMic: () => void;
  onFlip: () => void;
  onFinish: () => void;
  onEnterLive: () => void;
  onBack: () => void;
  onDiagramDone: () => void;
}) {
  // Caption fades out 7s after the assistant stops adding words.
  const captionOpacity = useAnimatedValue(0);
  useEffect(() => {
    if (!props.caption) return;
    captionOpacity.setValue(1);
    const fade = Animated.timing(captionOpacity, {
      toValue: 0,
      duration: 800,
      delay: 7000,
      useNativeDriver: true,
    });
    fade.start();
    return () => fade.stop();
  }, [props.caption, captionOpacity]);

  const location: StepLocation = props.setupLocation ?? 'board';
  const camera: CameraSetup = props.camera ?? 'stand';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <SafeAreaView style={styles.safe} pointerEvents="box-none">
        {props.prep ? (
          <>
            {/* Prep header: back + status pill */}
            <View style={styles.headerPrep}>
              <BackButton onPress={props.onBack} />
              <View style={styles.statusPill}>
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: props.connected
                        ? color.accent
                        : color.onDarkMuted,
                    },
                  ]}
                />
                <Txt v="labelMd" c={color.white}>
                  {props.connected
                    ? 'Camera & mic active'
                    : 'Starting camera & mic…'}
                </Txt>
              </View>
            </View>

            {/* Framing guide (not needed when they'll hold the phone) */}
            <View style={styles.frameWrap} pointerEvents="none">
              {camera !== 'hold' && (
                <View style={styles.frame}>
                  <View style={styles.frameLabel}>
                    <Txt v="labelMd" c={color.holoGlow}>
                      Keep your work in view
                    </Txt>
                  </View>
                </View>
              )}
            </View>

            {/* Recipe couldn't be loaded: never cook something else */}
            {props.error ? (
              <View style={styles.footer}>
                <View style={[styles.promptCard, shadow.md]}>
                  <View style={styles.row}>
                    <Icon name="warning" size={18} color={color.error} />
                    <Txt v="labelMd" c={color.error}>
                      Couldn&apos;t load this recipe into your assistant
                    </Txt>
                  </View>
                  <Txt v="headlineMd">{props.error.message}</Txt>
                  {/* technical detail goes to the logs (useCookAssistant), not the cook */}
                  <Txt v="bodyMd" c={color.textMuted}>
                    Nothing will start until it loads properly.
                  </Txt>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Button
                    title="Retry"
                    icon="refresh"
                    style={{ alignSelf: 'center' }}
                    onPress={props.onRetry}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.footer}>
                <View style={[styles.promptCard, shadow.md]}>
                  <View style={styles.row}>
                    <Icon name="graphic_eq" size={18} color={color.tertiary} />
                    <Txt v="labelMd" c={color.tertiary}>
                      Ready when you are
                    </Txt>
                  </View>
                  <View style={styles.setupRow}>
                    <SetupDiagram location={location} prop={camera} />
                    <View style={{ flex: 1, gap: 2 }}>
                      {props.resumeStep != null && (
                        <Txt v="labelSm" c={color.tertiary}>
                          {props.resumeStep > 0
                            ? `PICKING UP AT STEP ${props.resumeStep}`
                            : 'PICKING UP WHERE YOU LEFT OFF'}
                        </Txt>
                      )}
                      <Txt v="labelSm" c={color.textMuted}>
                        {camera === 'hold'
                          ? 'SHOW ME AS YOU GO'
                          : 'ANY CLEAR ANGLE WORKS'}
                      </Txt>
                      <Txt v="heading">
                        {camera === 'hold'
                          ? 'Hold me up when you want to show me something'
                          : 'Prop your phone up so I can see your counter'}
                      </Txt>
                    </View>
                  </View>
                  <View style={styles.propRow}>
                    {PROP_OPTIONS.map((o) => (
                      <Pressable
                        key={o.id}
                        onPress={() => props.onCameraChange?.(o.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: camera === o.id }}
                        style={[
                          styles.propChip,
                          camera === o.id && styles.propChipOn,
                        ]}
                      >
                        <Txt
                          v="labelMd"
                          c={camera === o.id ? color.onDark : color.primary}
                        >
                          {o.label}
                        </Txt>
                      </Pressable>
                    ))}
                  </View>
                  <Txt v="bodyMd" c={color.textMuted}>
                    {camera === 'hold'
                      ? 'You can set the phone down when you need both hands. '
                      : 'Keep the phone wherever you have a clear view. '}
                    Say &quot;I&apos;m ready&quot; or tap below to start{' '}
                    {props.recipeTitle
                      ? `the ${props.recipeTitle.toLowerCase()}`
                      : 'cooking'}
                    .
                  </Txt>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Button
                    title={props.starting ? 'Starting…' : 'Start cooking'}
                    style={{ alignSelf: 'center' }}
                    icon="play_arrow"
                    loading={props.starting}
                    disabled={props.starting}
                    onPress={props.onEnterLive}
                  />
                </View>
              </View>
            )}
          </>
        ) : (
          <>
            {/* Top bar: mark, recipe name, live indicator; timers below */}
            <View style={styles.topBar} pointerEvents="none">
              <ChefwiseMark size={28} variant="onDark" />
              <Txt
                v="bodyStrong"
                c={color.onDark}
                numberOfLines={1}
                style={{ flex: 1 }}
              >
                {props.recipeTitle}
              </Txt>
              <View style={styles.livePill}>
                <View style={styles.liveDot} />
                <Txt v="caption" c={color.onDark}>
                  Live
                </Txt>
              </View>
            </View>
            {props.timers.length > 0 && (
              <View style={styles.timers} pointerEvents="none">
                {props.timers.map((t) => (
                  <TimerChip
                    key={t.id}
                    label={props.timers.length > 1 ? t.label : undefined}
                    time={
                      t.remainingMs <= 0
                        ? 'Done'
                        : formatRemaining(t.remainingMs)
                    }
                    done={t.remainingMs <= 0}
                    urgent={t.remainingMs > 0 && t.remainingMs < 10_000}
                  />
                ))}
              </View>
            )}

            {props.connection === 'failed' ? (
              <View style={styles.connWrap} pointerEvents="box-none">
                <Button
                  variant="onDark"
                  title="Connection lost · Retry"
                  icon="refresh"
                  onPress={props.onReconnect}
                />
              </View>
            ) : (
              props.connection && (
                <View style={styles.connWrap} pointerEvents="none">
                  <View
                    style={[
                      styles.connPill,
                      shadow.sm,
                      props.connection === 'back' && {
                        backgroundColor: color.tertiaryContainer,
                      },
                    ]}
                    accessibilityLiveRegion="assertive"
                  >
                    {props.connection === 'reconnecting' ? (
                      <ActivityIndicator size="small" color={color.white} />
                    ) : (
                      <Icon
                        name="check_circle"
                        size={16}
                        color={color.tertiary}
                        filled
                      />
                    )}
                    <Txt
                      v="labelLg"
                      c={
                        props.connection === 'back'
                          ? color.onTertiaryContainer
                          : color.white
                      }
                    >
                      {props.connection === 'reconnecting'
                        ? 'Reconnecting… your timers keep running'
                        : 'Back! Picking up where we were'}
                    </Txt>
                  </View>
                </View>
              )
            )}

            <View style={{ flex: 1 }} pointerEvents="none" />

            {/* Floating diagram, bottom-right, separate from the workspace */}
            {props.diagram && (
              <View style={styles.diagramWrap} pointerEvents="box-none">
                <HoloDiagramCard
                  key={props.diagram.nonce}
                  spec={props.diagram.spec}
                  speed={props.diagram.speed}
                  loopsToShow={2}
                  onDone={props.onDiagramDone}
                />
              </View>
            )}

            {/* Caption + current step + controls */}
            <View style={styles.footerLive}>
              {props.step && (
                <ReAnimated.View
                  key={props.step.index}
                  entering={SlideInDown.duration(280)}
                  style={styles.stepCard}
                  pointerEvents="none"
                >
                  <View style={styles.stepNum}>
                    <Txt v="bodyStrong" c={color.onAccent}>
                      {props.step.index > 0 ? props.step.index : '•'}
                    </Txt>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt v="caption" c={color.inkMuted}>
                      {props.step.index > 0
                        ? `Step ${props.step.index} of ${props.step.total}`
                        : 'Before you start'}
                    </Txt>
                    <Txt v="bodyStrong" numberOfLines={2}>
                      {props.step.title}
                    </Txt>
                  </View>
                </ReAnimated.View>
              )}
              {props.heard ? (
                <HeardPill state={props.heard} />
              ) : props.wakeHint ? (
                <View style={styles.wakeHint}>
                  <Icon name="graphic_eq" size={14} color={color.holoGlow} />
                  <Txt v="labelMd" c={alpha(color.white, 0.85)}>
                    Say “{props.wakeHint}” to speak
                  </Txt>
                </View>
              ) : null}
              <Animated.View
                style={{ opacity: captionOpacity }}
                pointerEvents="none"
              >
                {!!props.caption && <CaptionCard text={props.caption} />}
              </Animated.View>
              {!!props.measurement && (
                <View
                  style={styles.measurement}
                  accessibilityLiveRegion="polite"
                >
                  <Txt v="labelSm" c={color.textMuted}>
                    {props.measurement.status === 'suggested'
                      ? 'Suggested amount'
                      : 'Recipe amount'}{' '}
                    · {props.measurement.servings}{' '}
                    {props.measurement.servings === 1 ? 'serving' : 'servings'}
                  </Txt>
                  <Txt v="titleMd">
                    {props.measurement.amount} {props.measurement.ingredient}
                  </Txt>
                </View>
              )}
              {props.onRepeatStep && (
                <Button
                  title="Repeat last step"
                  variant="onDark"
                  compact
                  onPress={props.onRepeatStep}
                  loading={props.repeating}
                  disabled={!props.canRepeat}
                />
              )}
              <View style={styles.controls}>
                <LiveControl
                  icon={props.micOn ? 'mic' : 'mic_off'}
                  active={!props.micOn}
                  onPress={props.onToggleMic}
                  label={props.micOn ? 'Mute microphone' : 'Unmute microphone'}
                />
                <LiveControl
                  icon="cameraswitch"
                  onPress={props.onFlip}
                  label="Flip camera"
                />
                <Pressable
                  onPress={props.onFinish}
                  accessibilityRole="button"
                  accessibilityLabel="End cook"
                  style={({ pressed }) => [
                    styles.endBtn,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Icon
                    name="call_end"
                    size={26}
                    color={color.onError}
                    filled
                  />
                </Pressable>
              </View>
            </View>
          </>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  measurement: {
    alignSelf: 'center',
    backgroundColor: color.card,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  safe: { flex: 1 },
  shade: { position: 'absolute', left: 0, right: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headerPrep: {
    paddingHorizontal: space.page,
    paddingTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: alpha(color.holoBackdrop, 0.8),
    borderWidth: 1,
    borderColor: alpha(color.holoMint, 0.4),
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  frameWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 32 },
  frame: {
    aspectRatio: 4 / 3,
    borderRadius: radius.xxl,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: alpha(color.holoGlow, 0.8),
    backgroundColor: alpha(color.holoBackdrop, 0.15),
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: space.lg,
  },
  frameLabel: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: alpha(color.holoBackdrop, 0.8),
  },
  footer: {
    paddingHorizontal: space.page,
    paddingBottom: space.sm,
    gap: space.md,
  },
  wakeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: alpha(color.holoBackdrop, 0.55),
  },
  connWrap: { alignItems: 'center', marginTop: space.sm },
  connPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: alpha(color.holoBackdrop, 0.9),
  },
  setupRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  propRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  propChip: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: color.tint,
  },
  propChipOn: { backgroundColor: color.primary },
  promptCard: {
    backgroundColor: color.card,
    borderRadius: radius.xxl,
    padding: space.xl,
    gap: space.sm,
  },
  topBar: {
    marginHorizontal: space.lg,
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.sm,
    paddingRight: space.md,
    minHeight: 48,
    borderRadius: radius.full,
    backgroundColor: color.scrim,
  },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: color.accent,
  },
  timers: {
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xxl,
    backgroundColor: color.surface,
  },
  stepNum: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.danger,
    ...shadow.float,
  },
  diagramWrap: {
    paddingHorizontal: space.lg,
    alignItems: 'flex-end',
    marginBottom: space.md,
  },
  footerLive: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    gap: space.md,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
    paddingTop: 4,
  },
});
