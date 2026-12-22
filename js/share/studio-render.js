// @ts-check
import { BODY_HEAT_FALLBACK, BODY_HEAT_FALLBACK_LIGHT, SHARE_THEME_PRESETS } from '../theme/tokens.js';
import { drawShareBodyMap } from './body-map.js';

const WIDTH = 540;
const SCALE = 2;
const HEIGHT = Object.freeze({ story: 960, portrait: 675, square: 540 });
const TEMPLATES = Object.freeze({
  summary: { margin: 48, title: 53, titleWeight: 800, metric: 31, columns: 2, rule: true },
  photo: { margin: 46, title: 51, titleWeight: 800, metric: 29, columns: 2, rule: true },
  strength: { margin: 48, title: 45, titleWeight: 850, metric: 30, columns: 2, rule: true },
  minimal: { margin: 62, title: 50, titleWeight: 500, metric: 28, columns: 1, rule: false },
  sticker: { margin: 64, title: 43, titleWeight: 850, metric: 29, columns: 2, rule: false },
  detailed: { margin: 36, title: 43, titleWeight: 800, metric: 27, columns: 3, rule: true },
});
const FONT = 'system-ui, sans-serif';
const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function studioPalette(prefs) {
  return prefs.theme === 'custom' ? prefs.colors : SHARE_THEME_PRESETS[prefs.theme];
}

function dateLabel(dateISO) {
  const date = new Date(`${dateISO}T12:00:00Z`);
  return Number.isFinite(date.getTime()) ? DATE.format(date) : '';
}

function font(ctx, size, weight, family) {
  ctx.font = `${weight} ${size}px ${family || FONT}`;
}

function textLines(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of Array.from(word)) {
      if (line && ctx.measureText(line + character).width > width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Prepare reusable drawing blocks measured at export resolution. Long
 * breakdowns continue on another PNG of the same aspect without scaling the
 * text down. The preview and exported pixels use the same drawing routine.
 * @param {CanvasRenderingContext2D} ctx
 * @param {NonNullable<ReturnType<typeof import('./studio-model.js').buildShareStudioModel>>} model
 * @param {ReturnType<typeof import('./studio-prefs.js').normalizeShareStudioPrefs>} prefs
 */
export function layoutShareStudio(ctx, model, prefs, photo = null) {
  const template = prefs.template;
  const style = TEMPLATES[template];
  const palette = studioPalette(prefs);
  const height = HEIGHT[prefs.aspect];
  const margin = style.margin;
  const width = WIDTH - 2 * margin;
  const hasPhoto = Boolean(photo && template !== 'sticker');
  const top = template === 'photo' && hasPhoto ? Math.round(height * 0.24) : (template === 'sticker' ? 65 : 42);
  const bottom = height - (model.logo ? 80 : 49);
  const pageSize = bottom - top;
  /** @type {Array<{height:number, draw:(y:number)=>void, lead?:number}>} */
  const blocks = [];

  function addText(text, { size, weight = 600, color = palette.text, leading = Math.ceil(size * 1.24),
    indent = 0, after = 0, before = 0, family = FONT, keep = false }) {
    font(ctx, size, weight, family);
    const lines = textLines(ctx, text, width - indent);
    lines.forEach((line, index) => {
      const first = index === 0;
      const last = index === lines.length - 1;
      const pad = first ? before : 0;
      blocks.push({
        height: leading + pad + (last ? after : 0),
        lead: (keep || !last) ? Math.min(leading + after, 38) : 0,
        draw(y) {
          ctx.fillStyle = color;
          font(ctx, size, weight, family);
          ctx.fillText(line, margin + indent, y + pad);
        },
      });
    });
  }

  function divider(space = 16) {
    if (!style.rule) return;
    blocks.push({
      height: space,
      lead: 28,
      draw(y) {
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = palette.text;
        ctx.fillRect(margin, y + space / 2, width, 1);
        ctx.globalAlpha = 1;
      },
    });
  }

  function metricsRow(items, size, emphasized = false) {
    const labelSize = 14;
    const gutter = 16;
    const columnWidth = (width - gutter * (items.length - 1)) / items.length;
    const valueHeight = Math.round(size * 1.15);
    font(ctx, size, 800);
    const values = items.map(({ value }) => textLines(ctx, value, columnWidth));
    font(ctx, labelSize, 650);
    const labels = items.map(({ label }) => textLines(ctx, label, columnWidth));
    const labelHeight = 18 * Math.max(...labels.map(lines => lines.length));
    const rowHeight = valueHeight * Math.max(...values.map(lines => lines.length)) + labelHeight + 14;
    blocks.push({
      height: rowHeight,
      draw(y) {
        for (let index = 0; index < items.length; index += 1) {
          const x = margin + index * (columnWidth + gutter);
          font(ctx, size, 800);
          ctx.fillStyle = emphasized ? palette.accent : palette.text;
          values[index].forEach((value, row) => ctx.fillText(value, x, y + row * valueHeight));
          font(ctx, labelSize, 650);
          ctx.fillStyle = palette.text;
          labels[index].forEach((label, row) => ctx.fillText(label, x, y + values[index].length * valueHeight + row * 18));
        }
      },
    });
  }

  const date = dateLabel(model.dateISO);
  if (date) addText(date, { size: 15, weight: 700, color: palette.accent, after: 12, keep: !!model.title });
  if (model.title) {
    addText(model.title, { size: style.title, weight: style.titleWeight, leading: Math.ceil(style.title * 1.09),
      family: template === 'minimal' ? 'Georgia, serif' : FONT, after: 24 });
  }

  const metrics = [...model.stats];
  if (template === 'strength' && metrics.length) {
    const index = metrics.findIndex(({ label }) => label === 'Volume');
    metricsRow(metrics.splice(Math.max(index, 0), 1), 63, true);
    divider(20);
  }
  for (let start = 0; start < metrics.length; start += style.columns) {
    metricsRow(metrics.slice(start, start + style.columns), style.metric);
  }

  if (model.muscleMap) {
    divider();
    const mapHeight = template === 'minimal' ? 100 : 126;
    blocks.push({
      height: mapHeight + 16,
      draw(y) {
        ctx.fillStyle = palette.accent;
        font(ctx, 15, 700);
        ctx.fillText('Muscles trained', margin, y + 9);
        drawShareBodyMap(ctx, margin + width / 2, y, width / 2, mapHeight,
          model.muscleMap, prefs.theme === 'light' ? BODY_HEAT_FALLBACK_LIGHT : BODY_HEAT_FALLBACK);
      },
    });
  }

  if (model.prNames.length) {
    divider();
    addText(model.prNames.length === 1 ? 'Personal record' : 'Personal records',
      { size: 15, color: palette.accent, keep: true, after: 4 });
    addText(model.prNames.join(' · '), { size: 20, after: 12 });
  }

  if (model.lifts.length) {
    divider();
    addText(model.exerciseMode === 'sets' ? 'Workout breakdown' : model.exerciseMode === 'top' ? 'Top lifts' : 'Exercises',
      { size: 15, color: palette.accent, keep: true, after: 6 });
  }

  for (const [index, lift] of model.lifts.entries()) {
    if (index > 0) divider(13);
    addText(lift.name, { size: template === 'detailed' ? 22 : 24, weight: 760,
      before: style.rule ? 0 : 7, keep: true });
    const setCount = lift.count ? `${lift.count} working ${lift.count === 1 ? 'set' : 'sets'}` : '';
    if (model.exerciseMode === 'sets' && lift.sets.length) {
      if (setCount) addText(setCount, { size: 16, weight: 500, color: palette.accent, keep: true });
      for (const row of lift.sets) {
        if (row.detail) addText(`${row.label}   ${row.detail}`, { size: 18, weight: 540, indent: 8, after: 2 });
      }
    } else {
      addText([setCount, ...lift.details].filter(Boolean).join(' · '),
        { size: 18, weight: 540, after: 7 });
    }
  }
  if (model.omittedLifts) {
    addText(`+${model.omittedLifts} more ${model.omittedLifts === 1 ? 'exercise' : 'exercises'}`,
      { size: 17, color: palette.accent, before: 12 });
  }

  // How much of the following content each block must keep on its page. A
  // block with `lead` travels with the next block, and that block may itself
  // travel with the one after (a divider → section heading → first lift → its
  // details). The old one-step lookahead could leave a divider alone at the
  // bottom of a page while the heading and first row moved to the next.
  const keepWith = new Array(blocks.length).fill(0);
  for (let index = blocks.length - 2; index >= 0; index -= 1) {
    keepWith[index] = blocks[index].lead
      ? blocks[index + 1].height + keepWith[index + 1]
      : 0;
  }

  const pages = [[]];
  let used = 0;
  blocks.forEach((block, index) => {
    if (used && used + block.height + keepWith[index] > pageSize) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1).push({ ...block, y: top + used });
    used += block.height;
  });

  function draw(pageIndex) {
    const page = pages[pageIndex];
    if (!page) return false;
    ctx.canvas.width = WIDTH * SCALE;
    ctx.canvas.height = height * SCALE;
    ctx.scale(SCALE, SCALE);
    ctx.textBaseline = 'top';
    if (template !== 'sticker') {
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, WIDTH, height);
      if (hasPhoto) {
        drawBackgroundPhoto(ctx, photo, height, prefs.photo, palette.bg);
        if (template === 'photo') {
          ctx.fillStyle = palette.bg;
          ctx.fillRect(0, top - 26, WIDTH, height);
        } else {
          ctx.globalAlpha = 0.88;
          ctx.fillStyle = palette.bg;
          ctx.fillRect(margin - 22, top - 24, width + 44, height - top - 8);
          ctx.globalAlpha = 1;
        }
      }
      if (template === 'strength') {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(0, top, 8, Math.min(190, height - top));
      }
    } else {
      const end = page.at(-1);
      const contentBottom = end ? end.y + end.height : top;
      const endOfPanel = Math.min(height - 58, contentBottom + 18);
      const x = margin - 24;
      const y = top - 23;
      ctx.fillStyle = palette.bg;
      ctx.beginPath();
      ctx.roundRect(x, y, width + 48, endOfPanel - y + (model.logo || pages.length > 1 ? 31 : 0), 27);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.accent;
      ctx.stroke();
    }

    page.forEach(block => block.draw(block.y));
    if (model.logo || pages.length > 1) {
      let footer = height - 33;
      if (template === 'sticker') {
        const end = page.at(-1);
        footer = Math.min(height - 58, (end ? end.y + end.height : top) + 18);
      }
      font(ctx, 14, 800);
      ctx.fillStyle = palette.text;
      if (model.logo) ctx.fillText('OpenHybrid', margin, footer);
      if (pages.length > 1) {
        const label = `${pageIndex + 1} / ${pages.length}`;
        ctx.fillText(label, WIDTH - margin - ctx.measureText(label).width, footer);
      }
    }
    return true;
  }
  return { pageCount: pages.length, draw };
}

function drawBackgroundPhoto(ctx, photo, height, crop, background) {
  const guard = crop.blur ? crop.blur * 2 : 0;
  const scale = Math.max((WIDTH + guard * 2) / photo.width, (height + guard * 2) / photo.height) * crop.zoom;
  const w = photo.width * scale;
  const h = photo.height * scale;
  const x = (WIDTH - w) / 2 + Math.max(0, (w - WIDTH) / 2 - guard) * crop.x / 100;
  const y = (height - h) / 2 + Math.max(0, (h - height) / 2 - guard) * crop.y / 100;
  ctx.save();
  if (crop.blur) ctx.filter = `blur(${crop.blur * SCALE}px)`;
  ctx.drawImage(photo, x, y, w, h);
  ctx.restore();
  ctx.globalAlpha = crop.dim / 100;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.globalAlpha = 1;
}
