// Frame -> standalone SVG string. Used by the server (quality check renders
// PNGs from this) and for previews. The app draws the same ops natively.
import type { Frame } from './evaluate';
import { STYLE } from './style';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function frameToSvg(frame: Frame, pixelWidth = 640, title?: string): string {
  const scale = pixelWidth / frame.width;
  const h = Math.round(frame.height * scale);
  const body = frame.ops
    .map((op) => {
      if (op.kind === 'text') {
        return (
          `<text x="${op.x.toFixed(2)}" y="${op.y.toFixed(2)}" text-anchor="${op.anchor}" ` +
          `font-family="Helvetica, Arial, sans-serif" font-size="${STYLE.labelSize}" font-weight="${STYLE.labelWeight}" ` +
          `fill="${op.color}" opacity="${op.opacity.toFixed(3)}">${esc(op.text)}</text>`
        );
      }
      const dash = op.dash ? ` stroke-dasharray="${op.dash[0].toFixed(2)} ${op.dash[1].toFixed(2)}"` : '';
      return (
        `<path d="${op.d}" fill="${op.fill ?? 'none'}" stroke="${op.stroke ?? 'none'}" stroke-width="${frame.strokeWidth}" ` +
        `stroke-linecap="round" stroke-linejoin="round" opacity="${op.opacity.toFixed(3)}"${dash}/>`
      );
    })
    .join('\n');
  const titleBlock = title
    ? `<text x="12" y="22" font-family="Helvetica, Arial, sans-serif" font-size="13" font-weight="700" fill="${STYLE.labelColor}">${esc(title)}</text>`
    : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelWidth}" height="${h}" viewBox="0 0 ${frame.width} ${frame.height}">` +
    `<rect width="${frame.width}" height="${frame.height}" fill="${frame.background}"/>${titleBlock}\n${body}</svg>`
  );
}
