// The ONE fixed diagram style. Specs can't change any of this; only the
// renderer reads it. Line art on a white card, ~2px dark-gray strokes, one
// warm accent for the action, flat fills only.
export const CANVAS = { width: 320, height: 240 };

export const STYLE = {
  background: '#FFFFFF',
  stroke: '#3A3A3C', // dark gray lines
  accent: '#E8783A', // the ONE warm accent: action only
  strokeWidth: 2, // in canvas units (canvas 320 wide => ~2px at 320pt card)
  fillLight: '#F2F2F4', // flat light fill for base shapes
  fillAccentLight: '#FCE3D3', // flat light fill for accent shapes
  labelColor: '#3A3A3C',
  labelSize: 13,
  labelWeight: '600' as const,
  // Fixed browning palette for doneness strips (pale -> dark). Flat swatches.
  doneness: ['#F6EBD2', '#EFD49A', '#DDAA55', '#B9772F', '#6E4320'],
};

export const LIMITS = {
  maxElements: 24,
  maxLabels: 2,
  minDurationMs: 3000,
  maxDurationMs: 6000,
  frameMargin: 2, // how far (canvas units) shapes may poke outside the frame
};
