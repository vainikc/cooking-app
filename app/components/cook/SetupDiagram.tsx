// Simple side-view line drawing for the camera setup card: where the phone
// goes (behind the board / beside the stove...), tilted down, and what holds it.
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import type { CameraSetup } from '@/lib/profile';
import { color } from '@/theme';

export type StepLocation = 'board' | 'stove' | 'oven' | 'sink' | 'other';

export function SetupDiagram({
  location,
  prop,
  width = 132,
}: {
  location: StepLocation;
  prop: CameraSetup;
  width?: number;
}) {
  const ink = color.text;
  const accent = color.tertiary;
  const h = (width * 84) / 132;

  // The thing on the counter the camera looks at (left), user side.
  const workspace =
    location === 'stove' ? (
      <G>
        {/* burner + pan */}
        <Rect
          x={14}
          y={66}
          width={50}
          height={4}
          rx={1}
          fill={ink}
          opacity={0.15}
        />
        <Path
          d="M18 66 h42 v-8 h-42 z"
          stroke={ink}
          strokeWidth={2}
          fill="none"
          strokeLinejoin="round"
        />
        <Line
          x1={60}
          y1={60}
          x2={74}
          y2={56}
          stroke={ink}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </G>
    ) : location === 'sink' ? (
      <Path d="M14 70 v-12 h50 v12" stroke={ink} strokeWidth={2} fill="none" />
    ) : location === 'oven' ? (
      <G>
        <Rect
          x={12}
          y={40}
          width={44}
          height={30}
          rx={3}
          stroke={ink}
          strokeWidth={2}
          fill="none"
        />
        <Line x1={18} y1={48} x2={50} y2={48} stroke={ink} strokeWidth={2} />
      </G>
    ) : (
      // cutting board + a little onion
      <G>
        <Rect
          x={12}
          y={63}
          width={56}
          height={7}
          rx={2}
          stroke={ink}
          strokeWidth={2}
          fill="none"
        />
        <Circle
          cx={34}
          cy={57}
          r={5}
          stroke={ink}
          strokeWidth={2}
          fill="none"
        />
      </G>
    );

  if (prop === 'hold') {
    // a hand holding the phone up toward the workspace
    return (
      <Svg width={width} height={h} viewBox="0 0 132 84">
        <Line
          x1={4}
          y1={72}
          x2={128}
          y2={72}
          stroke={ink}
          strokeWidth={2}
          strokeLinecap="round"
        />
        {workspace}
        <G transform="rotate(-25 96 30)">
          <Rect
            x={88}
            y={12}
            width={14}
            height={26}
            rx={3}
            stroke={ink}
            strokeWidth={2}
            fill="none"
          />
        </G>
        <Path
          d="M102 40 q8 4 10 14 l4 14"
          stroke={ink}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
        />
        <Path
          d="M88 28 L42 58 M90 40 L60 62"
          stroke={accent}
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />
      </Svg>
    );
  }

  return (
    <Svg width={width} height={h} viewBox="0 0 132 84">
      {/* counter */}
      <Line
        x1={4}
        y1={72}
        x2={128}
        y2={72}
        stroke={ink}
        strokeWidth={2}
        strokeLinecap="round"
      />
      {prop === 'backsplash' && (
        <Line
          x1={122}
          y1={10}
          x2={122}
          y2={72}
          stroke={ink}
          strokeWidth={2}
          strokeLinecap="round"
        />
      )}
      {workspace}
      {/* phone, tilted down toward the workspace */}
      <G transform="rotate(-20 104 44)">
        <Rect
          x={97}
          y={24}
          width={14}
          height={28}
          rx={3}
          stroke={ink}
          strokeWidth={2}
          fill="none"
        />
        <Circle cx={100.5} cy={28} r={1.5} fill={ink} />
      </G>
      {/* what holds it */}
      {prop === 'stand' && (
        <Path
          d="M104 58 l-6 14 M106 58 l10 14 M98 72 h20"
          stroke={ink}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
        />
      )}
      {prop === 'jar' && (
        <Path
          d="M112 72 v-24 q0 -4 4 -4 h4 q4 0 4 4 v24"
          stroke={ink}
          strokeWidth={2}
          fill="none"
        />
      )}
      {prop === 'backsplash' && (
        <Line
          x1={110}
          y1={58}
          x2={121}
          y2={30}
          stroke={ink}
          strokeWidth={1}
          opacity={0.4}
        />
      )}
      {/* view cone */}
      <Path
        d="M96 34 L22 58 M98 46 L62 64"
        stroke={accent}
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />
    </Svg>
  );
}

export const SPOT_TEXT: Record<StepLocation, string> = {
  board: 'Behind your cutting board, tilted down',
  stove: 'Beside the stove at the back, angled at the pan',
  oven: 'On the counter next to the oven',
  sink: 'On the counter next to the sink',
  other: 'Somewhere it can see your counter',
};

export const FRAME_LABEL: Record<StepLocation, string> = {
  board: 'Cutting board in view',
  stove: 'Pan in view',
  oven: 'Oven door in view',
  sink: 'Sink in view',
  other: 'Counter in view',
};

export const PROP_OPTIONS: { id: CameraSetup; label: string }[] = [
  { id: 'stand', label: 'Phone stand' },
  { id: 'backsplash', label: 'Against the backsplash' },
  { id: 'jar', label: 'Against a jar' },
  { id: 'hold', label: "I'll hold it up when needed" },
];
