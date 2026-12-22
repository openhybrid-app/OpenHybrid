// @ts-check
import { BODY_MAP_VIEWS, bodyMapLayers } from '../home/body-heatmap.js';
import { BODY_HEAT_FALLBACK, BODY_MAP_STROKE } from '../theme/tokens.js';

/**
 * Canvas cannot inherit CSS, so the heat ramp is read from the same tokens the
 * SVG uses. `--heat-0` is a var() reference for the untrained base, so it falls
 * back to the dark card's own surface tint.
 */
/** @param {number} level */
function heatFill(level) {
  const safe = Math.max(0, Math.min(4, Math.round(Number(level) || 0)));
  try {
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
    const value = style?.getPropertyValue(`--heat-${safe}`)?.trim();
    if (value && !value.startsWith('var(')) return value;
  } catch (_) { /* headless test or no document */ }
  return BODY_HEAT_FALLBACK[safe];
}

/**
 * Draw the same front/back map the recap and Home use. Best-effort: if Path2D
 * is unavailable the card simply omits the silhouettes rather than failing.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {any} muscles
 */
export function drawShareBodyMap(ctx, x, y, w, h, muscles, palette = null) {
  if (typeof Path2D !== 'function') return;
  const layers = bodyMapLayers(muscles);
  if (!layers) return;
  const half = w / 2;
  const views = [
    { layer: layers.front, box: BODY_MAP_VIEWS.front, offset: 0 },
    { layer: layers.back, box: BODY_MAP_VIEWS.back, offset: half },
  ];
  for (const view of views) {
    const [vx, vy, vw, vh] = view.box.viewBox.split(' ').map(Number);
    if (![vw, vh].every((value) => value > 0)) continue;
    const scale = Math.min(half / vw, h / vh);
    ctx.save();
    ctx.translate(x + view.offset + (half - vw * scale) / 2, y + (h - vh * scale) / 2);
    ctx.scale(scale, scale);
    // The back viewBox starts at x=35; without removing that origin the back
    // silhouette is painted outside its half of the card.
    ctx.translate(-vx, -vy);
    ctx.strokeStyle = BODY_MAP_STROKE;
    ctx.lineWidth = 0.6;
    for (const part of view.layer) {
      const path = new Path2D(part.d);
      ctx.fillStyle = palette?.[part.level] || heatFill(part.level);
      ctx.fill(path);
      ctx.stroke(path);
    }
    ctx.restore();
  }
}
