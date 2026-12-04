// Render CLI for the server's diagram quality gate (and for reviewing core
// diagrams). Uses the SAME renderer as the app.
//
// Mode 1 (server): JSON on stdin
//   {"spec": {...}, "frames": [0, 0.33, 0.66], "width": 640, "title": "optional"}
//   -> stdout {"errors": [...], "pngs": ["<base64>", ...]}
// Mode 2 (review): tsx tools/render-cli.ts --sheet spec.json out.png
//   -> one PNG contact sheet with 4 moments of the loop
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
import type { DiagramSpec } from '../types/diagram';
import { evaluate, validateSpec } from '../diagram/evaluate';
import { frameToSvg } from '../diagram/toSvg';

function png(svg: string): Buffer {
  return new Resvg(svg, { font: { loadSystemFonts: true, defaultFontFamily: 'Helvetica' } }).render().asPng();
}

function renderFrames(spec: DiagramSpec, fractions: number[], width: number, title?: string) {
  return fractions.map((f) => png(frameToSvg(evaluate(spec, f * spec.duration_ms), width, title)));
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--sheet') {
    const spec: DiagramSpec = JSON.parse(readFileSync(args[1], 'utf8'));
    const errors = validateSpec(spec);
    const fr = [0, 0.25, 0.5, 0.75];
    const cell = 320;
    const svgs = fr.map((f) => frameToSvg(evaluate(spec, f * spec.duration_ms), cell));
    // Stitch side by side with thin gray separators and the title above.
    const inner = svgs
      .map((s, i) => `<g transform="translate(${i * (cell + 8)}, 28)">${s.replace(/^<svg[^>]*>/, `<svg width="${cell}" height="${cell * 0.75}" viewBox="0 0 320 240">`)}</g>`)
      .join('');
    const sheet =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${4 * cell + 24}" height="${cell * 0.75 + 36}">` +
      `<rect width="100%" height="100%" fill="#D8D8DC"/>` +
      `<text x="4" y="19" font-family="Helvetica" font-size="15" font-weight="700" fill="#1C1C1E">${spec.title}${errors.length ? '  [INVALID: ' + errors.join('; ') + ']' : ''}</text>` +
      inner +
      `</svg>`;
    writeFileSync(args[2], png(sheet));
    process.stdout.write(JSON.stringify({ errors }) + '\n');
    return;
  }

  const req = JSON.parse(await readStdin());
  const spec: DiagramSpec = req.spec;
  let errors: string[];
  try {
    errors = validateSpec(spec);
  } catch (e) {
    errors = [`render error: ${(e as Error).message}`];
  }
  let pngs: string[] = [];
  if (errors.length === 0) {
    try {
      pngs = renderFrames(spec, req.frames ?? [0, 0.33, 0.66], req.width ?? 640, req.title).map((b) => b.toString('base64'));
    } catch (e) {
      errors = [`render error: ${(e as Error).message}`];
    }
  }
  process.stdout.write(JSON.stringify({ errors, pngs }));
}

main().catch((e) => {
  process.stdout.write(JSON.stringify({ errors: [`render crashed: ${String(e?.message ?? e)}`], pngs: [] }));
  process.exit(0);
});
