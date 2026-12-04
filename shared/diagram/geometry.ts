// Path geometry: parse a restricted path language (absolute M L H V Q C Z),
// convert basic shapes to paths, apply affine transforms, measure length and
// bounds. Pure TypeScript so the app and the server render identically.

export type Pt = [number, number];
export type Seg =
  | { c: 'M'; p: Pt }
  | { c: 'L'; p: Pt }
  | { c: 'Q'; c1: Pt; p: Pt }
  | { c: 'C'; c1: Pt; c2: Pt; p: Pt }
  | { c: 'Z' };
export type Path = Seg[];

const ALLOWED = /^[MLHVQCZ0-9eE.,+\-\s]*$/;

export class PathError extends Error {}

/** Parse absolute-only path data into M/L/Q/C/Z segments (H/V become L). */
export function parsePath(d: string): Path {
  if (!ALLOWED.test(d)) throw new PathError('path may only use absolute commands M L H V Q C Z');
  const tokens = d.match(/[MLHVQCZ]|-?\d*\.?\d+(?:[eE][-+]?\d+)?/g) ?? [];
  const out: Path = [];
  let i = 0;
  let cur: Pt = [0, 0];
  let start: Pt = [0, 0];
  let cmd = '';
  const num = () => {
    const v = Number(tokens[i++]);
    if (!Number.isFinite(v)) throw new PathError('bad number in path');
    return v;
  };
  while (i < tokens.length) {
    if (/[MLHVQCZ]/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) throw new PathError('path must start with M');
    switch (cmd) {
      case 'M':
        cur = [num(), num()];
        start = cur;
        out.push({ c: 'M', p: cur });
        cmd = 'L'; // implicit lineto after moveto
        break;
      case 'L':
        cur = [num(), num()];
        out.push({ c: 'L', p: cur });
        break;
      case 'H':
        cur = [num(), cur[1]];
        out.push({ c: 'L', p: cur });
        break;
      case 'V':
        cur = [cur[0], num()];
        out.push({ c: 'L', p: cur });
        break;
      case 'Q': {
        const c1: Pt = [num(), num()];
        cur = [num(), num()];
        out.push({ c: 'Q', c1, p: cur });
        break;
      }
      case 'C': {
        const c1: Pt = [num(), num()];
        const c2: Pt = [num(), num()];
        cur = [num(), num()];
        out.push({ c: 'C', c1, c2, p: cur });
        break;
      }
      case 'Z':
        out.push({ c: 'Z' });
        cur = start;
        cmd = '';
        break;
    }
  }
  if (out.length === 0 || out[0].c !== 'M') throw new PathError('path must start with M');
  return out;
}

export function serialize(path: Path): string {
  const f = (n: number) => (Math.round(n * 100) / 100).toString();
  const p = (pt: Pt) => `${f(pt[0])} ${f(pt[1])}`;
  return path
    .map((s) => {
      switch (s.c) {
        case 'M':
          return `M${p(s.p)}`;
        case 'L':
          return `L${p(s.p)}`;
        case 'Q':
          return `Q${p(s.c1)} ${p(s.p)}`;
        case 'C':
          return `C${p(s.c1)} ${p(s.c2)} ${p(s.p)}`;
        case 'Z':
          return 'Z';
      }
    })
    .join(' ');
}

// ---- shapes -> paths --------------------------------------------------------
const K = 0.5522847498; // cubic bezier circle constant

export function ellipsePath(cx: number, cy: number, rx: number, ry: number): Path {
  const ox = rx * K;
  const oy = ry * K;
  return [
    { c: 'M', p: [cx - rx, cy] },
    { c: 'C', c1: [cx - rx, cy - oy], c2: [cx - ox, cy - ry], p: [cx, cy - ry] },
    { c: 'C', c1: [cx + ox, cy - ry], c2: [cx + rx, cy - oy], p: [cx + rx, cy] },
    { c: 'C', c1: [cx + rx, cy + oy], c2: [cx + ox, cy + ry], p: [cx, cy + ry] },
    { c: 'C', c1: [cx - ox, cy + ry], c2: [cx - rx, cy + oy], p: [cx - rx, cy] },
    { c: 'Z' },
  ];
}

export function rectPath(x: number, y: number, w: number, h: number, r = 0): Path {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (r === 0) {
    return [
      { c: 'M', p: [x, y] },
      { c: 'L', p: [x + w, y] },
      { c: 'L', p: [x + w, y + h] },
      { c: 'L', p: [x, y + h] },
      { c: 'Z' },
    ];
  }
  const o = r * (1 - K);
  return [
    { c: 'M', p: [x + r, y] },
    { c: 'L', p: [x + w - r, y] },
    { c: 'C', c1: [x + w - o, y], c2: [x + w, y + o], p: [x + w, y + r] },
    { c: 'L', p: [x + w, y + h - r] },
    { c: 'C', c1: [x + w, y + h - o], c2: [x + w - o, y + h], p: [x + w - r, y + h] },
    { c: 'L', p: [x + r, y + h] },
    { c: 'C', c1: [x + o, y + h], c2: [x, y + h - o], p: [x, y + h - r] },
    { c: 'L', p: [x, y + r] },
    { c: 'C', c1: [x, y + o], c2: [x + o, y], p: [x + r, y] },
    { c: 'Z' },
  ];
}

export function polyPath(points: Pt[], closed: boolean): Path {
  const out: Path = points.map((p, i) => (i === 0 ? { c: 'M', p } : { c: 'L', p }));
  if (closed) out.push({ c: 'Z' });
  return out;
}

/** Smooth curve through points (Catmull-Rom -> cubic beziers). */
export function smoothPath(points: Pt[]): Path {
  if (points.length < 3) return polyPath(points, false);
  const out: Path = [{ c: 'M', p: points[0] }];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    out.push({ c: 'C', c1, c2, p: p2 });
  }
  return out;
}

// ---- transforms -------------------------------------------------------------
export type Mat = [number, number, number, number, number, number]; // a b c d e f

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

export function multiply(m: Mat, n: Mat): Mat {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const scale = (s: number): Mat => [s, 0, 0, s, 0, 0];
export function rotate(deg: number): Mat {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}

/** rotate/scale about a pivot, then translate. */
export function elementMatrix(opts: { dx: number; dy: number; rot: number; sc: number; pivot: Pt }): Mat {
  const { dx, dy, rot, sc, pivot } = opts;
  let m = translate(dx, dy);
  m = multiply(m, translate(pivot[0], pivot[1]));
  m = multiply(m, rotate(rot));
  m = multiply(m, scale(sc));
  m = multiply(m, translate(-pivot[0], -pivot[1]));
  return m;
}

export function apply(m: Mat, p: Pt): Pt {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

export function transformPath(path: Path, m: Mat): Path {
  return path.map((s) => {
    switch (s.c) {
      case 'M':
      case 'L':
        return { c: s.c, p: apply(m, s.p) };
      case 'Q':
        return { c: 'Q', c1: apply(m, s.c1), p: apply(m, s.p) };
      case 'C':
        return { c: 'C', c1: apply(m, s.c1), c2: apply(m, s.c2), p: apply(m, s.p) };
      case 'Z':
        return s;
    }
  });
}

// ---- measuring --------------------------------------------------------------
function dist(a: Pt, b: Pt) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function sampleCurve(p0: Pt, s: Seg, n: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    if (s.c === 'Q') {
      pts.push([
        u * u * p0[0] + 2 * u * t * s.c1[0] + t * t * s.p[0],
        u * u * p0[1] + 2 * u * t * s.c1[1] + t * t * s.p[1],
      ]);
    } else if (s.c === 'C') {
      pts.push([
        u * u * u * p0[0] + 3 * u * u * t * s.c1[0] + 3 * u * t * t * s.c2[0] + t * t * t * s.p[0],
        u * u * u * p0[1] + 3 * u * u * t * s.c1[1] + 3 * u * t * t * s.c2[1] + t * t * t * s.p[1],
      ]);
    }
  }
  return pts;
}

/** Points along the path (curves sampled), used for length and bounds. */
export function flatten(path: Path): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  let cur: Pt = [0, 0];
  let start: Pt = [0, 0];
  for (const s of path) {
    if (s.c === 'M') {
      if (run.length) runs.push(run);
      cur = start = s.p;
      run = [cur];
    } else if (s.c === 'L') {
      cur = s.p;
      run.push(cur);
    } else if (s.c === 'Q' || s.c === 'C') {
      run.push(...sampleCurve(cur, s, 16));
      cur = s.p;
    } else {
      run.push(start);
      cur = start;
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

export function pathLength(path: Path): number {
  let len = 0;
  for (const run of flatten(path)) for (let i = 1; i < run.length; i++) len += dist(run[i - 1], run[i]);
  return len;
}

export type Box = { minX: number; minY: number; maxX: number; maxY: number };

export function bounds(path: Path): Box {
  const b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const run of flatten(path))
    for (const [x, y] of run) {
      b.minX = Math.min(b.minX, x);
      b.minY = Math.min(b.minY, y);
      b.maxX = Math.max(b.maxX, x);
      b.maxY = Math.max(b.maxY, y);
    }
  return b;
}

/** Last point and direction at the end of a path (for arrowheads). */
export function endTangent(path: Path, atStart = false): { p: Pt; angle: number } | null {
  const runs = flatten(path);
  if (!runs.length) return null;
  const run = atStart ? [...runs[0]].reverse() : runs[runs.length - 1];
  if (run.length < 2) return null;
  const p = run[run.length - 1];
  // look back a few units for a stable direction
  let j = run.length - 2;
  while (j > 0 && dist(run[j], p) < 4) j--;
  const q = run[j];
  return { p, angle: Math.atan2(p[1] - q[1], p[0] - q[0]) };
}
