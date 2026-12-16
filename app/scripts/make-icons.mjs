// Renders the Chefwise mark (components/brand/ChefwiseMark.tsx) to the app icon
// and splash image.  Run:  node scripts/make-icons.mjs
//   assets/icon.png        1024x1024, no transparency: green bg, cream mark at 70% width
//   assets/splash-icon.png the green/orange (default) mark on transparent, 400px wide
//                          (splash background is white, see app.json)
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GREEN = '#1F5C2E';
const CREAM = '#F7F8F4';
const ORANGE = '#FF7A2F';

const mark = (pan, yolk) => `
  <path d="M76 38.1 A34 34 0 1 0 76 81.9" fill="none" stroke="${pan}" stroke-width="13" stroke-linecap="round"/>
  <rect x="88" y="54" width="26" height="12" rx="6" fill="${pan}"/>
  <circle cx="50" cy="60" r="12" fill="${yolk}"/>`;

mkdirSync(resolve(root, 'assets'), { recursive: true });

// Icon: mark at 70% of the canvas, centered.
const S = 1024;
const m = S * 0.7;
const off = (S - m) / 2;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
  <rect width="${S}" height="${S}" fill="${GREEN}"/>
  <g transform="translate(${off} ${off}) scale(${m / 120})">${mark(CREAM, ORANGE)}</g>
</svg>`;
await sharp(Buffer.from(icon)).flatten({ background: GREEN }).removeAlpha().png().toFile(resolve(root, 'assets/icon.png'));

const W = 400;
const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 120 120">${mark(GREEN, ORANGE)}</svg>`;
await sharp(Buffer.from(splash)).png().toFile(resolve(root, 'assets/splash-icon.png'));

console.log('wrote assets/icon.png and assets/splash-icon.png');
