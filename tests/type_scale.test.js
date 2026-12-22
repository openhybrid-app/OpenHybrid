// =============================================================================
// TYPE SCALE FLOOR (docs/UI_REVIEW.md #6 / Slice 10)
//
// The app has 850+ small font-size declarations. This ratchet does not pretend
// to migrate them all; it pins the READING surfaces named by the review at the
// floor (12px for labels/badges, 13px for setting values and list meta), so a
// later edit cannot quietly shrink them again. The real-page 200% geometry is
// asserted by home-today-browser-check.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const CSS = {
  studio: readFileSync(new URL('../css/brand-consistency.css', import.meta.url), 'utf8'),
  styles: readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8'),
  progress: readFileSync(new URL('../css/progress.css', import.meta.url), 'utf8'),
  settings: readFileSync(new URL('../css/settings.css', import.meta.url), 'utf8'),
};

/** The declared font-size of the FIRST rule whose selector starts with `needle`. */
function fontSize(file, needle) {
  const text = CSS[file];
  let from = 0;
  while (from < text.length) {
    const start = text.indexOf(needle, from);
    if (start < 0) break;
    const open = text.indexOf('{', start);
    const close = text.indexOf('}', open);
    const body = text.slice(open + 1, close);
    const match = /font-size\s*:\s*([^;]+);/.exec(body);
    if (match) return match[1].trim();
    from = close + 1;
  }
  assert.fail(`${file}: ${needle} does not declare a font-size`);
}

/** rem/px/clamp(min, …) → a CSS-pixel number at the 16px root. */
function px(value) {
  const first = value.replace(/^clamp\(\s*/, '').split(',')[0].trim();
  if (first.endsWith('rem')) return parseFloat(first) * 16;
  if (first.endsWith('px')) return parseFloat(first);
  throw new Error(`unexpected font-size ${value}`);
}

const FLOOR = [
  ['styles', '.home-greeting', 12],
  ['styles', '.home-week__eyebrow', 12],
  ['styles', '.home-week-day__name', 12],
  ['styles', '.home-week-day__date', 12],
  ['styles', '.today-card__meta', 13],
  ['styles', '.activity-history-sub', 13],
  ['styles', '.activity-history-date', 12],
  ['styles', '.activity-history-metrics', 13],
  ['styles', '.set-plate-line', 12],
  ['styles', '.set-entry small', 12],
  ['styles', '.srh-lbl', 12],
  ['studio', '.nav-item', 12],
  ['progress', '.pg-band__eyebrow', 12],
  ['progress', '.pg-band__sub', 13],
  ['progress', '.pg-range__chip', 12],
  ['settings', '.s-group__label', 12],
  ['settings', '.s-row__value', 13],
  ['settings', '.s-row__footnote', 12],
];

test('the review reading surfaces keep the 12/13px floor', () => {
  for (const [file, selector, min] of FLOOR) {
    const size = px(fontSize(file, selector));
    assert.ok(size >= min, `${file} ${selector} is ${size}px, expected ≥${min}px`);
  }
});

test('the global type tokens do not fall back below the floor', () => {
  const token = (name) => {
    const match = new RegExp(`--${name}:\\s*([0-9.]+)rem`).exec(CSS.styles);
    assert.ok(match, `--${name} exists`);
    return parseFloat(match[1]) * 16;
  };
  assert.ok(token('text-xxs') >= 12, `--text-xxs is ${token('text-xxs')}px`);
  assert.ok(token('text-xs') >= 12, `--text-xs is ${token('text-xs')}px`);
  assert.ok(token('text-sm') >= 13, `--text-sm is ${token('text-sm')}px`);
});
