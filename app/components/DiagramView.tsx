// Draws any Diagram Spec with the ONE shared renderer (shared/diagram).
// The spec controls content + motion; the look comes from the renderer.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useAnimatedValue } from '@/lib/useAnimatedValue';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import type { DiagramSpec } from '@shared/types/diagram';
import { evaluate } from '@shared/diagram/evaluate';
import { STYLE } from '@shared/diagram/style';
import { alpha, color, shadow, type } from '@/theme';
import { Icon } from '@/theme/Icon';

/** Animation clock: ms since start, scaled by speed. ~30 fps is plenty for line art. */
function useClock(running: boolean, speed: number) {
  const [t, setT] = useState(0);
  const last = useRef<number | null>(null);
  const acc = useRef(0);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      if (last.current !== null) acc.current += (now - last.current) * speed;
      last.current = now;
      if (now - lastPaint > 33) {
        lastPaint = now;
        setT(acc.current);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      last.current = null;
    };
  }, [running, speed]);
  return t;
}

export function DiagramView({
  spec,
  width,
  speed = 1,
  running = true,
  onLoop,
}: {
  spec: DiagramSpec;
  width: number;
  speed?: number;
  running?: boolean;
  onLoop?: (count: number) => void;
}) {
  const t = useClock(running, speed);
  const frame = useMemo(() => evaluate(spec, t), [spec, t]);
  const loops = Math.floor(t / spec.duration_ms);
  const reported = useRef(0);
  useEffect(() => {
    if (loops > reported.current) {
      reported.current = loops;
      onLoop?.(loops);
    }
  }, [loops, onLoop]);

  const height = (width * frame.height) / frame.width;
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${frame.width} ${frame.height}`}
    >
      <Rect width={frame.width} height={frame.height} fill={frame.background} />
      {frame.ops.map((op, i) =>
        op.kind === 'text' ? (
          <SvgText
            key={i}
            x={op.x}
            y={op.y}
            textAnchor={op.anchor}
            fontSize={STYLE.labelSize}
            fontWeight={STYLE.labelWeight}
            fill={op.color}
            opacity={op.opacity}
          >
            {op.text}
          </SvgText>
        ) : (
          <Path
            key={i}
            d={op.d}
            fill={op.fill ?? 'none'}
            stroke={op.stroke ?? 'none'}
            strokeWidth={frame.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={op.opacity}
            strokeDasharray={op.dash ? [op.dash[0], op.dash[1]] : undefined}
          />
        )
      )}
    </Svg>
  );
}

/**
 * A diagram card that floats over the live camera: fades in, plays the loop
 * twice (or until dismissed), then fades away. Camera stays visible around it.
 */
export function DiagramCard({
  spec,
  speed = 1,
  loopsToShow = 2,
  onDone,
  style,
}: {
  spec: DiagramSpec;
  speed?: number;
  loopsToShow?: number;
  onDone?: () => void;
  style?: ViewStyle;
}) {
  const opacity = useAnimatedValue(0);
  const [w, setW] = useState(0);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [opacity, spec.id]);

  const handleLoop = (count: number) => {
    if (count >= loopsToShow) {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }).start(() => onDone?.());
    }
  };

  return (
    <Animated.View
      style={[styles.card, { opacity }, style]}
      onLayout={(e) => setW(e.nativeEvent.layout.width - 24)}
    >
      <Text style={styles.title}>{spec.title}</Text>
      {w > 0 && (
        <DiagramView
          key={`${spec.id}-${speed}`}
          spec={spec}
          width={w}
          speed={speed}
          onLoop={handleLoop}
        />
      )}
      {speed !== 1 && (
        <Text style={styles.speed}>{speed < 1 ? 'Slower' : 'Faster'}</Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    paddingTop: 10,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1C1C1E',
    marginBottom: 4,
    marginLeft: 2,
  },
  speed: {
    position: 'absolute',
    right: 14,
    top: 10,
    fontSize: 12,
    color: '#6E6E73',
  },
});

/**
 * Live-session diagram card (Stitch "Floating Holographic Demonstration"):
 * dark holo frame, mint border, 240 wide, bottom-right over the camera. The
 * diagram itself keeps the renderer's fixed white-canvas line style.
 */
export function HoloDiagramCard({
  spec,
  speed = 1,
  loopsToShow = 2,
  onDone,
  width = 240,
}: {
  spec: DiagramSpec;
  speed?: number;
  loopsToShow?: number;
  onDone?: () => void;
  width?: number;
}) {
  const opacity = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 280,
      useNativeDriver: true,
    }).start();
  }, [opacity, spec.id]);
  const handleLoop = (count: number) => {
    if (count >= loopsToShow) {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => onDone?.());
    }
  };
  const speedLabel = speed === 1 ? '1x' : `${speed}x`;
  return (
    <Animated.View style={[holo.card, { width, opacity }]}>
      <View style={holo.head}>
        <View style={holo.headLeft}>
          <Icon name="view_in_ar" size={15} color={color.holoGlow} />
          <Text
            style={[type.labelSm, { color: color.holoGlow, flexShrink: 1 }]}
            numberOfLines={1}
          >
            {spec.title} · {speedLabel}
          </Text>
        </View>
        <Text style={[type.labelSm, { color: alpha(color.white, 0.7) }]}>
          Looping
        </Text>
      </View>
      <View style={holo.body}>
        <DiagramView
          key={`${spec.id}-${speed}`}
          spec={spec}
          width={192} // fits the mockup's 144pt-high window (4:3 drawing)
          speed={speed}
          onLoop={handleLoop}
        />
      </View>
      <View style={holo.foot}>
        <Text style={[type.labelSm, { color: alpha(color.holoGlow, 0.9) }]}>
          Say &quot;slower&quot; or &quot;show me again&quot; anytime
        </Text>
      </View>
    </Animated.View>
  );
}

const holo = StyleSheet.create({
  card: {
    borderRadius: 24,
    backgroundColor: alpha(color.holoBackdrop, 0.9),
    borderWidth: 1,
    borderColor: alpha(color.holoMint, 0.6),
    overflow: 'hidden',
    ...shadow.lg,
  },
  head: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: alpha(color.holoMint, 0.25),
  },
  headLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  body: {
    backgroundColor: '#FFFFFF',
    height: 144,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foot: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: color.holoBackdrop,
  },
});
