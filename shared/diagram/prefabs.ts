// Simple pre-drawn outlines (IKEA-style). Each is drawn in a 100 x 100 box
// centered on (0, 0); the renderer scales it to the element's `size` (width).
// Only absolute M L Q C Z commands. Hands are simple outlines, never realistic.
export type PrefabPart = { d: string; fill?: 'light' };

export const PREFABS: Record<string, PrefabPart[]> = {
  // Chef's knife, tip on the left, cutting edge along the bottom.
  knife: [
    { d: 'M -50 4 Q -44 -6 -30 -11 L 8 -13 L 8 4 Z', fill: 'light' },
    { d: 'M 10 -10 L 46 -10 Q 50 -10 50 -6 L 50 0 Q 50 4 46 4 L 10 4 Z' },
    { d: 'M 22 -3 L 22 -2 M 36 -3 L 36 -2' },
  ],
  // Side view: back of the hand on the left, curled fingers as knuckle bumps
  // on the right (facing the knife), fingertips tucked underneath.
  hand_claw: [
    {
      d:
        'M -40 44 L -40 4 Q -40 -30 -8 -36 L 18 -38 Q 38 -38 38 -24 Q 48 -24 48 -10 ' +
        'Q 48 2 38 2 Q 46 4 46 16 Q 46 28 32 28 L 12 28 L 12 44 Z',
      fill: 'light',
    },
    { d: 'M 30 -24 Q 38 -18 38 -10' },
    { d: 'M 30 2 Q 38 8 36 16' },
    { d: 'M 32 28 Q 22 22 26 12' },
  ],
  // Top view of a flat hand, fingers together, thumb out.
  hand_flat: [
    {
      d:
        'M -24 44 L -26 -20 Q -26 -40 -14 -42 L 14 -42 Q 26 -40 26 -22 L 26 6 ' +
        'Q 40 -2 46 4 Q 48 10 40 16 L 24 32 L 22 44 Z',
      fill: 'light',
    },
    { d: 'M -12 -42 L -12 -8 M 0 -42 L 0 -8 M 12 -42 L 12 -8' },
  ],
  cutting_board: [
    { d: 'M -46 -18 L 46 -18 Q 50 -18 50 -14 L 50 14 Q 50 18 46 18 L -46 18 Q -50 18 -50 14 L -50 -14 Q -50 -18 -46 -18 Z', fill: 'light' },
    { d: 'M 38 -4 Q 42 -4 42 0 Q 42 4 38 4 Q 34 4 34 0 Q 34 -4 38 -4 Z' },
  ],
  onion_whole: [
    {
      d: 'M 0 -46 Q 6 -30 28 -22 Q 46 -8 42 14 Q 36 40 0 42 Q -36 40 -42 14 Q -46 -8 -28 -22 Q -6 -30 0 -46 Z',
      fill: 'light',
    },
    { d: 'M 0 -40 Q 14 -10 10 40' },
    { d: 'M -8 42 L -10 50 M 0 42 L 0 50 M 8 42 L 10 50' },
  ],
  // Half onion, flat cut side down, root end on the right.
  onion_half: [
    { d: 'M -46 22 Q -46 -34 0 -38 Q 46 -34 46 22 Z', fill: 'light' },
    { d: 'M -34 22 Q -34 -22 0 -26 Q 34 -22 34 22' },
    { d: 'M -22 22 Q -22 -10 0 -14 Q 22 -10 22 22' },
    { d: 'M 46 6 L 52 4 M 46 14 L 52 14' },
  ],
  garlic_bulb: [
    { d: 'M 0 -46 Q 8 -30 30 -16 Q 46 4 34 28 Q 20 44 0 42 Q -20 44 -34 28 Q -46 4 -30 -16 Q -8 -30 0 -46 Z', fill: 'light' },
    { d: 'M 0 -40 Q -14 0 -10 40 M 0 -40 Q 14 0 10 40' },
  ],
  garlic_clove: [{ d: 'M -12 30 Q -26 0 -6 -32 Q 4 -42 10 -30 Q 24 0 14 30 Q 2 38 -12 30 Z', fill: 'light' }],
  herb_sprig: [
    { d: 'M 0 46 Q 4 10 0 -44' },
    { d: 'M 1 20 Q 20 10 28 18 Q 20 30 1 20 Z M 1 20 Q -18 10 -26 18 Q -18 30 1 20 Z', fill: 'light' },
    { d: 'M 1 -6 Q 18 -18 26 -10 Q 18 2 1 -6 Z M 1 -6 Q -16 -18 -24 -10 Q -16 2 1 -6 Z', fill: 'light' },
    { d: 'M 0 -30 Q 12 -46 18 -38 Q 12 -26 0 -30 Z', fill: 'light' },
  ],
  carrot: [
    { d: 'M -46 0 Q -40 -10 24 -12 Q 30 -10 30 0 Q 30 10 24 12 Q -40 10 -46 0 Z', fill: 'light' },
    { d: 'M 30 -2 Q 42 -14 48 -10 M 30 0 Q 44 0 50 4 M 30 2 Q 40 12 46 16' },
    { d: 'M -10 -10 L -8 -4 M 6 -11 L 8 -5 M -2 10 L 0 4' },
  ],
  tomato: [
    { d: 'M 0 -34 Q 42 -36 44 4 Q 42 42 0 42 Q -42 42 -44 4 Q -42 -36 0 -34 Z', fill: 'light' },
    { d: 'M 0 -34 L -10 -44 M 0 -34 L 10 -44 M 0 -34 L 0 -46 M 0 -34 L -14 -32 M 0 -34 L 14 -32' },
  ],
  egg: [{ d: 'M 0 -46 Q 34 -44 34 6 Q 32 46 0 46 Q -32 46 -34 6 Q -34 -44 0 -46 Z', fill: 'light' }],
  // Side view frying pan, handle to the right.
  pan: [
    { d: 'M -48 -8 L 26 -8 L 22 8 Q 20 12 14 12 L -36 12 Q -42 12 -44 8 Z', fill: 'light' },
    { d: 'M 26 -6 L 50 -12 Q 52 -8 50 -6 L 25 0' },
  ],
  // Side view pot with two handles.
  pot: [
    { d: 'M -36 -24 L 36 -24 L 34 30 Q 34 36 28 36 L -28 36 Q -34 36 -34 30 Z', fill: 'light' },
    { d: 'M -40 -24 L 40 -24' },
    { d: 'M -36 -14 L -48 -14 L -48 -6 L -35 -6 M 36 -14 L 48 -14 L 48 -6 L 35 -6' },
  ],
  spatula: [
    { d: 'M -50 -2 L 10 -2 L 10 2 L -50 2 Z' },
    { d: 'M 10 -12 L 46 -14 Q 50 -14 50 -10 L 50 10 Q 50 14 46 14 L 10 12 Z', fill: 'light' },
    { d: 'M 22 -6 L 40 -6 M 22 0 L 40 0 M 22 6 L 40 6' },
  ],
  whisk: [
    { d: 'M -50 -3 L -14 -3 L -14 3 L -50 3 Z', fill: 'light' },
    { d: 'M -14 0 Q 20 -26 46 0 Q 20 26 -14 0 Z' },
    { d: 'M -14 0 Q 22 -12 46 0 Q 22 12 -14 0' },
  ],
  spoon: [
    { d: 'M -50 -2 L 8 -2 L 8 2 L -50 2 Z' },
    { d: 'M 8 0 Q 10 -14 30 -14 Q 50 -14 50 0 Q 50 14 30 14 Q 10 14 8 0 Z', fill: 'light' },
  ],
  bowl: [
    { d: 'M -46 -10 L 46 -10 Q 44 30 0 32 Q -44 30 -46 -10 Z', fill: 'light' },
    { d: 'M -20 32 L -16 38 L 16 38 L 20 32' },
  ],
  flame: [
    { d: 'M -20 30 Q -32 10 -20 -6 Q -18 8 -10 10 Q -14 -12 0 -30 Q 2 -8 12 0 Q 16 -10 16 -16 Q 32 6 20 30 Z' },
  ],
  pea: [{ d: 'M -50 0 C -50 -27.62 -27.62 -50 0 -50 C 27.62 -50 50 -27.62 50 0 C 50 27.62 27.62 50 0 50 C -27.62 50 -50 27.62 -50 0 Z', fill: 'light' }],
  coin: [
    { d: 'M -50 0 C -50 -27.62 -27.62 -50 0 -50 C 27.62 -50 50 -27.62 50 0 C 50 27.62 27.62 50 0 50 C -27.62 50 -50 27.62 -50 0 Z', fill: 'light' },
    { d: 'M -38 0 C -38 -20.99 -20.99 -38 0 -38 C 20.99 -38 38 -20.99 38 0 C 38 20.99 20.99 38 0 38 C -20.99 38 -38 20.99 -38 0 Z' },
  ],
};

export const PREFAB_NAMES = Object.keys(PREFABS);
