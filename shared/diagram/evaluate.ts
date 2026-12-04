// The shared diagram renderer core: spec + time -> drawing ops.
// Both the app (react-native-svg) and the server (SVG -> PNG for the quality
// check) draw these exact ops, so what the checker sees is what users see.
// The spec controls content + motion; every visual style decision is here.
import type { DiagramSpec } from '../types/diagram';
import {
  Box,
  bounds,
  elementMatrix,
  ellipsePath,
  endTangent,
  parsePath,
  Path,
  pathLength,
  polyPath,
  Pt,
  rectPath,
  serialize,
  smoothPath,
  transformPath,
  apply,
  translate,
  multiply,
  scale as scaleM,
} from './geometry';
import { PREFABS } from './prefabs';
import { CANVAS, LIMITS, STYLE } from './style';

export type Element = DiagramSpec['elements'][number];
type InternalElement = Element & { swatch?: number }; // templates only
type Anim = NonNullable<Element['animate']>[number];

export type Op =
  | {
      kind: 'path';
      d: string;
      stroke: string | null;
      fill: string | null;
      opacity: number;
      dash: [number, number] | null;
    }
  | { kind: 'text'; x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end'; color: string; opacity: number };

export type Frame = { width: number; height: number; background: string; strokeWidth: number; ops: Op[] };

// ---- easing / keyframes -----------------------------------------------------
const EASE: Record<string, (x: number) => number> = {
  linear: (x) => x,
  'ease-out': (x) => 1 - Math.pow(1 - x, 3),
  'ease-in-out': (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
};

function animValue(anims: Anim[] | undefined, prop: Anim['prop'], t: number, dflt: number): number {
  const a = anims?.find((x) => x.prop === prop);
  if (!a || a.keys.length === 0) return dflt;
  const keys = a.keys;
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const k0 = keys[i - 1];
    const k1 = keys[i];
    if (t <= k1.t) {
      const span = k1.t - k0.t || 1;
      const e = EASE[k1.ease ?? 'ease-in-out'] ?? EASE['ease-in-out'];
      return k0.v + (k1.v - k0.v) * e((t - k0.t) / span);
    }
  }
  return keys[keys.length - 1].v;
}

// ---- element geometry -------------------------------------------------------
type Part = { path: Path; fill: 'light' | 'none' | { swatch: number } };

function n(v: number | undefined, d = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function baseParts(el: InternalElement): Part[] {
  const fill: Part['fill'] = el.swatch !== undefined ? { swatch: el.swatch } : el.fill === 'light' ? 'light' : 'none';
  switch (el.type) {
    case 'line':
      return [{ path: polyPath([[n(el.x1), n(el.y1)], [n(el.x2), n(el.y2)]], false), fill: 'none' }];
    case 'path':
      return [{ path: parsePath(el.d ?? ''), fill }];
    case 'circle':
      return [{ path: ellipsePath(n(el.cx), n(el.cy), n(el.r), n(el.r)), fill }];
    case 'ellipse':
      return [{ path: ellipsePath(n(el.cx), n(el.cy), n(el.rx), n(el.ry)), fill }];
    case 'rect':
      return [{ path: rectPath(n(el.x), n(el.y), n(el.w), n(el.h), n(el.corner)), fill }];
    case 'polygon':
      return [{ path: polyPath((el.points ?? []) as Pt[], true), fill }];
    case 'arrow': {
      const pts = (el.points ?? []) as Pt[];
      return [{ path: el.curve ? smoothPath(pts) : polyPath(pts, false), fill: 'none' }];
    }
    case 'prefab': {
      const parts = PREFABS[el.name ?? ''] ?? [];
      const m = multiply(translate(n(el.x), n(el.y)), scaleM(n(el.size, 40) / 100));
      return parts.map((p) => ({
        path: transformPath(parsePath(p.d), m),
        fill: el.role === 'accent' ? 'none' : p.fill === 'light' ? 'light' : 'none',
      }));
    }
    default:
      return [];
  }
}

function unionBox(boxes: Box[]): Box {
  return boxes.reduce(
    (a, b) => ({
      minX: Math.min(a.minX, b.minX),
      minY: Math.min(a.minY, b.minY),
      maxX: Math.max(a.maxX, b.maxX),
      maxY: Math.max(a.maxY, b.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  );
}

function arrowHead(path: Path, atStart: boolean): Path | null {
  const tan = endTangent(path, atStart);
  if (!tan) return null;
  const len = 9;
  const spread = (28 * Math.PI) / 180;
  const a: Pt = [tan.p[0] - len * Math.cos(tan.angle - spread), tan.p[1] - len * Math.sin(tan.angle - spread)];
  const b: Pt = [tan.p[0] - len * Math.cos(tan.angle + spread), tan.p[1] - len * Math.sin(tan.angle + spread)];
  return polyPath([a, tan.p, b], false);
}

function swatchColor(i: number) {
  return STYLE.doneness[Math.max(0, Math.min(STYLE.doneness.length - 1, i))];
}

function elementOps(el: InternalElement, t: number): Op[] {
  const anims = el.animate;
  const opacity = Math.max(0, Math.min(1, animValue(anims, 'opacity', t, 1)));
  if (opacity <= 0.001) return [];
  const accent = el.role === 'accent';
  const strokeColor = accent ? STYLE.accent : STYLE.stroke;
  const dx = animValue(anims, 'dx', t, 0);
  const dy = animValue(anims, 'dy', t, 0);
  const rot = n(el.rotate) + animValue(anims, 'rotate', t, 0);
  const sc = Math.max(0.01, animValue(anims, 'scale', t, 1));

  if (el.type === 'label') {
    const p = apply(elementMatrix({ dx, dy, rot: 0, sc: 1, pivot: [0, 0] }), [n(el.x), n(el.y)]);
    return [
      {
        kind: 'text',
        x: p[0],
        y: p[1],
        text: (el.text ?? '').slice(0, 24),
        anchor: el.anchor ?? 'middle',
        color: accent ? STYLE.accent : STYLE.labelColor,
        opacity,
      },
    ];
  }

  const parts = baseParts(el);
  if (!parts.length) return [];
  const box = unionBox(parts.map((p) => bounds(p.path)));
  const pivot: Pt = el.origin ? [el.origin[0], el.origin[1]] : [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
  const m = elementMatrix({ dx, dy, rot, sc, pivot });

  const draw = Math.max(0, Math.min(1, animValue(anims, 'draw', t, 1)));
  const drawable = el.type === 'line' || el.type === 'path' || el.type === 'arrow';
  if (drawable && draw <= 0.001) return [];

  const ops: Op[] = [];
  for (const part of parts) {
    const path = transformPath(part.path, m);
    let dash: [number, number] | null = null;
    if (drawable && draw < 0.999) {
      const len = pathLength(path);
      dash = [len * draw, len + 1];
    }
    let fill: string | null = null;
    if (typeof part.fill === 'object') fill = swatchColor(part.fill.swatch);
    else if (part.fill === 'light') fill = accent ? STYLE.fillAccentLight : STYLE.fillLight;
    ops.push({ kind: 'path', d: serialize(path), stroke: strokeColor, fill, opacity, dash });

    if (el.type === 'arrow' && el.head !== 'none' && draw >= 0.95) {
      const heads = [arrowHead(path, false), el.head === 'both' ? arrowHead(path, true) : null];
      for (const h of heads)
        if (h) ops.push({ kind: 'path', d: serialize(h), stroke: strokeColor, fill: null, opacity, dash: null });
    }
  }
  return ops;
}

// ---- templates (reference cards) --------------------------------------------
// Drawn ~2x real scale so they read on a phone; the ratio between objects is kept.
const COMPARE_SIZE: Record<string, number> = {
  pea: 56,
  chickpea: 64,
  blueberry: 68,
  grape: 80,
  coin: 100,
  fingertip: 70,
  thumb: 84,
};

function compareObject(kind: string, cx: number, cy: number, s: number): InternalElement[] {
  const r = s / 2;
  switch (kind) {
    case 'coin':
      return [{ id: 'cmp', type: 'prefab', name: 'coin', x: cx, y: cy, size: s }];
    case 'grape':
      return [{ id: 'cmp', type: 'ellipse', cx, cy, rx: r * 0.8, ry: r, fill: 'light' }];
    case 'blueberry':
      return [
        { id: 'cmp', type: 'circle', cx, cy, r, fill: 'light' },
        { id: 'cmp_top', type: 'path', d: `M ${cx - 5} ${cy - r + 6} L ${cx + 5} ${cy - r + 6} M ${cx} ${cy - r + 1} L ${cx} ${cy - r + 11}` },
      ];
    case 'chickpea':
      return [
        { id: 'cmp', type: 'circle', cx, cy, r, fill: 'light' },
        { id: 'cmp_beak', type: 'path', d: `M ${cx + r * 0.5} ${cy - r * 0.85} Q ${cx + r * 0.9} ${cy - r * 1.1} ${cx + r * 0.95} ${cy - r * 0.5}` },
      ];
    case 'fingertip':
    case 'thumb':
      return [
        {
          id: 'cmp',
          type: 'path',
          fill: 'light',
          d: `M ${cx - r} ${cy + r * 1.4} L ${cx - r} ${cy - r * 0.2} Q ${cx - r} ${cy - r * 1.3} ${cx} ${cy - r * 1.3} Q ${cx + r} ${cy - r * 1.3} ${cx + r} ${cy - r * 0.2} L ${cx + r} ${cy + r * 1.4}`,
        },
        {
          id: 'cmp_nail',
          type: 'path',
          d: `M ${cx - r * 0.55} ${cy - r * 0.1} Q ${cx - r * 0.55} ${cy - r * 0.95} ${cx} ${cy - r * 0.95} Q ${cx + r * 0.55} ${cy - r * 0.95} ${cx + r * 0.55} ${cy - r * 0.1} Z`,
        },
      ];
    default:
      return [{ id: 'cmp', type: 'prefab', name: 'pea', x: cx, y: cy, size: s }];
  }
}

const PULSE: Anim = {
  prop: 'scale',
  keys: [
    { t: 0, v: 1 },
    { t: 0.5, v: 1.08 },
    { t: 1, v: 1 },
  ],
};

function cutPiece(piece: string, cx: number, cy: number, s: number): InternalElement[] {
  s = Math.min(s, 84);
  const h = s / 2;
  const a = (el: InternalElement): InternalElement => ({ ...el, role: 'accent', animate: [PULSE], origin: [cx, cy] });
  switch (piece) {
    case 'slice':
      return [a({ id: 'piece', type: 'rect', x: cx - h, y: cy - s / 8, w: s, h: s / 4, corner: 3, fill: 'light' })];
    case 'mince': {
      const dots: Pt[] = [
        [-0.5, -0.3], [0.1, -0.5], [0.5, -0.1], [-0.2, 0.2], [0.35, 0.4], [-0.55, 0.45],
      ];
      return dots.map(([x, y], i) =>
        a({ id: `piece${i}`, type: 'circle', cx: cx + x * h, cy: cy + y * h, r: Math.max(2, s / 12), fill: 'light' })
      );
    }
    default: {
      // isometric-ish cube (dice / chunk)
      // capped so it never collides with the ≈ sign in the middle
      const k = Math.min(piece === 'chunk' ? s * 1.3 : s, 84);
      const q = k / 2;
      const o = k * 0.28;
      return [
        a({
          id: 'piece',
          type: 'path',
          fill: 'light',
          d:
            `M ${cx - q} ${cy - q + o} L ${cx + q - o} ${cy - q + o} L ${cx + q - o} ${cy + q} L ${cx - q} ${cy + q} Z ` +
            `M ${cx - q} ${cy - q + o} L ${cx - q + o} ${cy - q} L ${cx + q} ${cy - q} L ${cx + q - o} ${cy - q + o} ` +
            `M ${cx + q} ${cy - q} L ${cx + q} ${cy + q - o} L ${cx + q - o} ${cy + q}`,
        }),
      ];
    }
  }
}

function caption(text: string | undefined, x: number, y: number, role: 'base' | 'accent' = 'base'): InternalElement[] {
  return text ? [{ id: 'caption', type: 'label', text, x, y, anchor: 'middle', role }] : [];
}

function bob(id: string, x: number, y: number): InternalElement {
  return {
    id,
    type: 'arrow',
    role: 'accent',
    points: [
      [x, y - 22],
      [x, y],
    ],
    head: 'end',
    animate: [
      {
        prop: 'dy',
        keys: [
          { t: 0, v: 0 },
          { t: 0.5, v: 6 },
          { t: 1, v: 0 },
        ],
      },
    ],
  };
}

export function templateElements(spec: DiagramSpec): InternalElement[] {
  const tp = spec.template;
  if (!tp) return [];
  const W = CANVAS.width;
  switch (tp.type) {
    case 'size_guide': {
      const s = COMPARE_SIZE[tp.compare_to ?? 'pea'] ?? 30;
      return [
        ...cutPiece(tp.piece ?? 'dice', 92, 108, s),
        { id: 'approx', type: 'path', d: 'M 146 100 Q 153 93 160 100 Q 167 107 174 100 M 146 114 Q 153 107 160 114 Q 167 121 174 114' },
        ...compareObject(tp.compare_to ?? 'pea', 228, 108, s),
        ...caption(tp.caption, W / 2, 212),
      ];
    }
    case 'doneness_strip': {
      const count = Math.max(3, Math.min(5, tp.steps ?? 5));
      const pick: Record<number, number[]> = { 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] };
      const target = Math.max(0, Math.min(count - 1, tp.target_index ?? 2));
      const sw = 46;
      const gap = 10;
      const total = count * sw + (count - 1) * gap;
      const x0 = (W - total) / 2;
      const els: InternalElement[] = [];
      for (let i = 0; i < count; i++) {
        els.push({ id: `sw${i}`, type: 'rect', x: x0 + i * (sw + gap), y: 90, w: sw, h: 56, corner: 8, swatch: pick[count][i] });
      }
      const tx = x0 + target * (sw + gap);
      els.push({ id: 'target', type: 'rect', role: 'accent', x: tx - 5, y: 85, w: sw + 10, h: 66, corner: 11 });
      els.push(bob('marker', tx + sw / 2, 76));
      els.push(...caption(tp.caption, tx + sw / 2, 180, 'accent'));
      return els;
    }
    case 'thickness_guide': {
      const xs = [70, 160, 250];
      const kinds = ['thin', 'coats_spoon', 'thick'];
      const targetI = Math.max(0, kinds.indexOf(tp.target ?? 'coats_spoon'));
      const els: InternalElement[] = [];
      xs.forEach((x, i) => {
        els.push({ id: `handle${i}`, type: 'line', x1: x, y1: 30, x2: x, y2: 84 });
        els.push({ id: `bowl${i}`, type: 'ellipse', cx: x, cy: 108, rx: 18, ry: 26, fill: 'light' });
        if (i === 0) {
          // thin: runs straight off in a long thin drip
          els.push({ id: 'drip0', type: 'line', x1: x, y1: 134, x2: x, y2: 170 });
          els.push({
            id: 'drop0',
            type: 'circle',
            cx: x,
            cy: 176,
            r: 3,
            fill: 'light',
            animate: [
              { prop: 'dy', keys: [{ t: 0, v: 0 }, { t: 1, v: 24, ease: 'linear' }] },
              { prop: 'opacity', keys: [{ t: 0, v: 1 }, { t: 0.8, v: 1 }, { t: 1, v: 0 }] },
            ],
          });
        } else if (i === 1) {
          // coats the spoon: even layer, one short slow drip
          els.push({ id: 'coat1', type: 'ellipse', cx: x, cy: 108, rx: 22, ry: 30 });
          els.push({
            id: 'drop1',
            type: 'circle',
            cx: x,
            cy: 142,
            r: 4,
            fill: 'light',
            animate: [
              { prop: 'dy', keys: [{ t: 0, v: 0 }, { t: 0.7, v: 6 }, { t: 1, v: 0 }] },
            ],
          });
        } else {
          // thick: a mound that sits on the spoon
          els.push({ id: 'blob2', type: 'path', fill: 'light', d: `M ${x - 20} 100 Q ${x - 22} 70 ${x} 72 Q ${x + 24} 70 ${x + 20} 100` });
        }
      });
      els.push({ id: 'target', type: 'ellipse', role: 'accent', cx: xs[targetI], cy: 108, rx: 34, ry: 44 });
      els.push(...caption(tp.caption, xs[targetI], 205, 'accent'));
      return els;
    }
    case 'bubble_guide': {
      const pots = [
        { x: 95, kind: 'simmer', bubbles: 3, r: 3, rise: 18, speed: 1 },
        { x: 225, kind: 'boil', bubbles: 7, r: 5, rise: 30, speed: 2 },
      ];
      const els: InternalElement[] = [];
      for (const p of pots) {
        els.push({ id: `pot_${p.kind}`, type: 'prefab', name: 'pot', x: p.x, y: 130, size: 100 });
        els.push({ id: `water_${p.kind}`, type: 'line', x1: p.x - 33, y1: 112, x2: p.x + 33, y2: 112 });
        els.push({ id: `flame_${p.kind}`, type: 'prefab', name: 'flame', x: p.x, y: 186, size: p.kind === 'boil' ? 34 : 22 });
        for (let i = 0; i < p.bubbles; i++) {
          const bx = p.x - 24 + (48 * (i + 0.5)) / p.bubbles;
          const phase = (i * 0.37) % 1;
          const keysY = p.speed === 2
            ? [{ t: 0, v: 0 }, { t: 0.5, v: -p.rise, ease: 'linear' as const }, { t: 0.5001, v: 0 }, { t: 1, v: -p.rise, ease: 'linear' as const }]
            : [{ t: 0, v: 0 }, { t: 1, v: -p.rise, ease: 'linear' as const }];
          els.push({
            id: `b_${p.kind}${i}`,
            type: 'circle',
            cx: bx,
            cy: 150 - phase * 20,
            r: p.r,
            animate: [
              { prop: 'dy', keys: keysY },
              {
                prop: 'opacity',
                keys: p.speed === 2
                  ? [{ t: 0, v: 0 }, { t: 0.1, v: 1 }, { t: 0.45, v: 1 }, { t: 0.5, v: 0 }, { t: 0.6, v: 1 }, { t: 0.95, v: 1 }, { t: 1, v: 0 }]
                  : [{ t: 0, v: 0 }, { t: 0.15, v: 1 }, { t: 0.85, v: 1 }, { t: 1, v: 0 }],
              },
            ],
          });
        }
      }
      const target = pots.find((p) => p.kind === tp.target) ?? pots[0];
      els.push(bob('marker', target.x, 52));
      els.push(...caption(tp.caption, target.x, 228, 'accent'));
      return els;
    }
  }
  return [];
}

// ---- public API -------------------------------------------------------------
export function allElements(spec: DiagramSpec): InternalElement[] {
  return [...templateElements(spec), ...(spec.elements as InternalElement[])];
}

/** Draw ops for one moment. tMs is time since the loop started (wraps). */
export function evaluate(spec: DiagramSpec, tMs: number): Frame {
  const dur = Math.max(LIMITS.minDurationMs, Math.min(LIMITS.maxDurationMs, spec.duration_ms));
  const t = (((tMs % dur) + dur) % dur) / dur;
  const ops: Op[] = [];
  for (const el of allElements(spec)) ops.push(...elementOps(el, t));
  return { width: CANVAS.width, height: CANVAS.height, background: STYLE.background, strokeWidth: STYLE.strokeWidth, ops };
}

// ---- validation (beyond the JSON schema) ------------------------------------
const NEEDS: Record<string, (keyof Element)[]> = {
  line: ['x1', 'y1', 'x2', 'y2'],
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'w', 'h'],
  polygon: ['points'],
  prefab: ['name', 'x', 'y', 'size'],
  arrow: ['points'],
  label: ['text', 'x', 'y'],
};

function opBox(op: Op): Box {
  if (op.kind === 'text') {
    const w = op.text.length * STYLE.labelSize * 0.56;
    const x0 = op.anchor === 'start' ? op.x : op.anchor === 'end' ? op.x - w : op.x - w / 2;
    return { minX: x0, maxX: x0 + w, minY: op.y - STYLE.labelSize, maxY: op.y + 3 };
  }
  const b = bounds(parsePath(op.d));
  const pad = STYLE.strokeWidth / 2;
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
}

/** Returns a list of problems ([] = OK). Checks rules the schema can't. */
export function validateSpec(spec: DiagramSpec, frames = 24): string[] {
  const errs: string[] = [];
  if (spec.duration_ms < LIMITS.minDurationMs || spec.duration_ms > LIMITS.maxDurationMs)
    errs.push(`loop must be ${LIMITS.minDurationMs}-${LIMITS.maxDurationMs} ms`);
  if (spec.elements.length > LIMITS.maxElements) errs.push(`too many shapes (${spec.elements.length} > ${LIMITS.maxElements})`);
  if (!spec.template && spec.elements.length === 0) errs.push('no elements and no template');

  const labels = allElements(spec).filter((e) => e.type === 'label').length;
  if (labels > LIMITS.maxLabels) errs.push(`too many labels (${labels} > ${LIMITS.maxLabels})`);

  const ids = new Set<string>();
  for (const el of spec.elements) {
    if (ids.has(el.id)) errs.push(`duplicate id ${el.id}`);
    ids.add(el.id);
    for (const k of NEEDS[el.type] ?? []) if (el[k] === undefined) errs.push(`${el.id}: ${el.type} needs ${String(k)}`);
    if (el.type === 'path' && el.d) {
      try {
        parsePath(el.d);
      } catch (e) {
        errs.push(`${el.id}: ${(e as Error).message}`);
      }
    }
    if (el.type === 'polygon' && (el.points?.length ?? 0) < 3) errs.push(`${el.id}: polygon needs 3+ points`);
    if (el.type === 'arrow' && (el.points?.length ?? 0) < 2) errs.push(`${el.id}: arrow needs 2+ points`);
    if (el.type === 'prefab' && el.name && !PREFABS[el.name]) errs.push(`${el.id}: unknown prefab ${el.name}`);
    for (const a of el.animate ?? []) {
      for (let i = 1; i < a.keys.length; i++) if (a.keys[i].t < a.keys[i - 1].t) errs.push(`${el.id}: ${a.prop} keys must be in time order`);
      if (a.prop === 'draw' && !['line', 'path', 'arrow'].includes(el.type)) errs.push(`${el.id}: draw only works on line/path/arrow`);
      if (a.prop === 'scale' && a.keys.some((k) => k.v <= 0)) errs.push(`${el.id}: scale must be > 0`);
    }
  }

  const tp = spec.template;
  if (tp) {
    if (tp.type === 'size_guide' && !tp.compare_to) errs.push('size_guide needs compare_to');
    if (tp.type === 'doneness_strip' && tp.target_index !== undefined && tp.target_index >= (tp.steps ?? 5))
      errs.push('doneness_strip target_index must be < steps');
    if (tp.type === 'thickness_guide' && !['thin', 'coats_spoon', 'thick'].includes(tp.target ?? ''))
      errs.push('thickness_guide target must be thin | coats_spoon | thick');
    if (tp.type === 'bubble_guide' && !['simmer', 'boil'].includes(tp.target ?? '')) errs.push('bubble_guide target must be simmer | boil');
  }
  if (errs.length) return errs;

  // Render sample frames: no errors, finite numbers, everything inside the frame.
  const m = LIMITS.frameMargin;
  const out = new Set<string>();
  try {
    for (let i = 0; i < frames; i++) {
      const fr = evaluate(spec, (spec.duration_ms * i) / frames);
      for (const op of fr.ops) {
        if (op.kind === 'path' && /NaN|Infinity/.test(op.d)) {
          errs.push('a shape has invalid numbers');
          return errs;
        }
        const b = opBox(op);
        if (b.minX < -m || b.minY < -m || b.maxX > CANVAS.width + m || b.maxY > CANVAS.height + m)
          out.add(op.kind === 'text' ? `label "${op.text}"` : 'a shape');
      }
    }
  } catch (e) {
    errs.push(`render error: ${(e as Error).message}`);
    return errs;
  }
  for (const what of out) errs.push(`${what} goes outside the frame`);
  return errs;
}
