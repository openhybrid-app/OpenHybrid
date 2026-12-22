// =============================================================================
// SETTINGS COMPONENTS BROWSER CHECK — Phase 3, extended with the text-fit gate
//
// Renders the shared components from their real module (not a copy) and
// measures the contract: 64px rows, 36px icon tiles, 44/48px controls, one
// fixed row structure, no horizontal overflow, a collapsing title and a visible
// disabled reason. 320/390/412, light/dark.
//
// Slice 1 of docs/UI_REVIEW.md added the part that used to be invisible:
// a row label or value can be ellipsised INSIDE a row with no document
// overflow, and a 3–4 option segment can wrap to a second line, while every
// existing assertion still passes. So the check now also:
//   • renders a 4-option segment and a long label/value in the probe;
//   • asserts no row label/value is clipped (both axes);
//   • asserts a segmented control stays on one line at default text and never
//     escapes its control at 200%;
//   • asserts the back control never overlaps the page title;
//   • walks EVERY real Settings page (registry owner) and the profile panel at
//     320 and 390, at default and 200% text.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

/** A seeded athlete so Settings is reachable without onboarding. */
const seed = {
  schemaVersion: 18,
  currentWeek: '1',
  activeProgramId: 'hybrid_engine',
  activeActivationId: 'review',
  settings: {
    name: 'Alex', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
    measurementUnit: 'cm', weekStartDay: 'mon', onboardingComplete: true,
    fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', weightGoal: 'cut',
    targetWeight: 76, rateGoal: -0.25, heightCm: 178, birthDate: '1990-04-12', sex: 'male',
    notificationsEnabled: true, notifWeeklySummary: true, notifStreak: true, notifMissedWorkout: true,
    equipmentProfiles: [{
      id: 'eq-review', name: 'Commercial gym',
      equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true, bands: false, kettlebells: false, ezBar: true, treadmill: true },
      bandWeights: { L: 10, M: 20, H: 30 },
      plateSetup: { kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] }, lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] } },
    }],
    activeEquipmentProfileId: 'eq-review',
    modules: { running: true, fasting: true, health: true, recovery: true },
    hybridTraining: true,
    restOverrides: { 'Back Squat': 180 },
  },
  bodyWeightLog: [{ date: '2026-11-02', weight: 78.4 }],
  bodyMeasurements: [],
  weeks: {},
  customPrograms: [],
  routines: [],
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
};

/**
 * Inspect one mounted surface for the four text-fit failures. Runs in the page.
 * @param {string} rootSel
 * @param {{ singleLineSegments: boolean }} options
 */
function inspectSurface(rootSel, options) {
  const root = document.querySelector(rootSel);
  if (!root) return { missing: true };
  const clipped = [];
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const textNodes = [...root.querySelectorAll('.s-row__label, .s-row__value, .s-row__reason, .s-row__footnote, .s-group__label, .s-page__title, .s-page__intro, .s-data-panel__title, .s-data-panel__detail, .s-data-panel__label')];
  for (const el of textNodes) {
    if (!visible(el)) continue;
    const horizontal = el.scrollWidth > el.clientWidth + 1;
    const vertical = el.scrollHeight > el.clientHeight + 1;
    if (horizontal || vertical) {
      clipped.push({
        className: typeof el.className === 'string' ? el.className : el.tagName.toLowerCase(),
        text: (el.textContent || '').trim().slice(0, 60),
        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
      });
    }
  }

  const segments = [...root.querySelectorAll('.s-segmented')].filter(visible).map((seg) => {
    const chips = [...seg.querySelectorAll('.s-segmented__chip')].filter(visible);
    const tops = new Set(chips.map((chip) => Math.round(chip.getBoundingClientRect().top)));
    const segRect = seg.getBoundingClientRect();
    const escaped = chips.some((chip) => {
      const r = chip.getBoundingClientRect();
      return r.left < segRect.left - 1 || r.right > segRect.right + 1;
    });
    const control = seg.closest('.s-row__control');
    const controlRect = control ? control.getBoundingClientRect() : null;
    const outsideControl = controlRect
      ? (segRect.left < controlRect.left - 1 || segRect.right > controlRect.right + 1)
      : false;
    return {
      count: chips.length,
      rows: tops.size,
      height: Math.round(segRect.height),
      width: Math.round(segRect.width),
      chipWidths: chips.map((chip) => Math.round(chip.getBoundingClientRect().width)),
      escaped,
      outsideControl,
      labels: chips.map((chip) => (chip.textContent || '').trim()).join('|'),
    };
  });

  const controlRows = [...root.querySelectorAll('.s-row')].filter((row) => row.querySelector('.s-row__control')).map((row) => {
    const control = row.querySelector('.s-row__control');
    const rowRect = row.getBoundingClientRect();
    const controlRect = control.getBoundingClientRect();
    const label = row.querySelector('.s-row__label');
    return {
      label: label ? (label.textContent || '').trim() : '',
      outsideRow: controlRect.left < rowRect.left - 1 || controlRect.right > rowRect.right + 1,
      labelWidth: label ? Math.round(label.getBoundingClientRect().width) : null,
    };
  });

  const overlaps = [];
  const pairs = [
    ['.s-back', '.s-page__title'],
    ['.settings-back-btn', '.settings-header-title'],
  ];
  for (const [backSel, titleSel] of pairs) {
    const back = root.querySelector(backSel);
    const title = root.querySelector(titleSel);
    if (!back || !title || !visible(back) || !visible(title)) continue;
    const a = back.getBoundingClientRect();
    const b = title.getBoundingClientRect();
    const intersect = a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
    if (intersect) overlaps.push({ back: backSel, title: titleSel, backRect: [Math.round(a.left), Math.round(a.right)], titleRect: [Math.round(b.left), Math.round(b.right)] });
  }

  return {
    clipped,
    segments,
    controlRows,
    overlaps,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    singleLineSegments: options.singleLineSegments,
  };
}

const inspect = (page, rootSel, options = { singleLineSegments: true }) => page.evaluate(
  `(${inspectSurface.toString()})(${JSON.stringify(rootSel)}, ${JSON.stringify(options)})`,
);
const describe = (data) => JSON.stringify(data);

/** Assert the shared contract for one surface and record every failure. */
function assertSurface(label, data, { singleLineSegments = true } = {}) {
  if (!data || data.missing) { failures.push(`${label}: surface not found`); return; }
  if (data.clipped.length) {
    console.error(`FAIL: ${label}: clipped text`, describe(data.clipped));
    failures.push(`${label}: ${data.clipped.length} clipped label/value element(s)`);
  } else {
    console.log(`  ok · ${label}: no clipped label/value`);
  }
  for (const seg of data.segments) {
    const rowsOk = singleLineSegments ? seg.rows === 1 : true;
    // 44px chip + a 1-2px border: a taller segment means a chip wrapped its own
    // text inside a single row, which is the same clipping failure visually.
    const heightOk = singleLineSegments ? seg.height <= 48 : true;
    const inside = !seg.escaped && !seg.outsideControl;
    if (!rowsOk || !heightOk || !inside) {
      console.error(`FAIL: ${label}: segmented ${seg.labels}`, describe(seg));
      failures.push(`${label}: segmented "${seg.labels}" ${rowsOk ? '' : `wrapped to ${seg.rows} rows; `}${heightOk ? '' : `grew to ${seg.height}px; `}${inside ? '' : 'escaped its control'}`);
    }
  }
  if (data.segments.length) console.log(`  ok · ${label}: ${data.segments.length} segmented control(s) fit${singleLineSegments ? ' one line' : ''}`);
  for (const row of data.controlRows) {
    if (row.outsideRow) {
      console.error(`FAIL: ${label}: control outside its row (${row.label})`);
      failures.push(`${label}: control outside its row (${row.label})`);
    }
    if (row.labelWidth != null && row.labelWidth < 80) {
      console.error(`FAIL: ${label}: label squeezed to ${row.labelWidth}px (${row.label})`);
      failures.push(`${label}: label squeezed to ${row.labelWidth}px (${row.label})`);
    }
  }
  if (data.overlaps.length) {
    console.error(`FAIL: ${label}: back/title overlap`, describe(data.overlaps));
    failures.push(`${label}: back control overlaps the title`);
  }
  if (data.docOverflow > 1) failures.push(`${label}: document overflows by ${data.docOverflow}px`);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  // ── 1. The component probe: contract + the four new failures ───────────────
  for (const [width, theme] of [[320, 'light'], [390, 'dark'], [412, 'dark']]) {
    const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, colorScheme: theme });
    const probeState = { ...seed, settings: { sex: 'male', ...seed.settings, theme, palette: 'midnight' } };
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(probeState)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const c = await import('/js/settings/components.js');
      const rows = [
        c.settingsRow({ id: 'probe-workout', label: 'Workout', icon: 'dumbbell', tone: 'blue', summary: 'Default · 2:00', nav: true, action: 'noop', context: 'workout' }),
        c.settingsRow({ id: 'probe-toggle', label: 'Keep screen awake', icon: 'clock', tone: 'green', footnote: 'Only while the workout is open', control: c.toggleControl({ key: 'keepAwake', label: 'Keep screen awake', checked: true }) }),
        c.settingsRow({ id: 'probe-segment', label: 'Theme', icon: 'sparkle', tone: 'purple', control: c.segmentedControl({ key: 'theme', label: 'Theme', value: 'dark', options: [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] }) }),
        c.settingsRow({ id: 'probe-long-segment', label: 'Training days per week', icon: 'calendar', tone: 'purple', control: c.segmentedControl({ key: 'weeklyFrequency', label: 'Training days per week', value: 'some', options: [{ value: 'low', label: 'Low' }, { value: 'some', label: 'Some' }, { value: 'high', label: 'High' }, { value: 'daily', label: 'Daily' }] }) }),
        c.settingsRow({ id: 'probe-palette', label: 'Palette', icon: 'sparkle', tone: 'purple', control: c.segmentedControl({ key: 'palette', label: 'Palette', value: 'midnight', options: [{ value: 'midnight', label: 'Midnight' }, { value: 'slate', label: 'Slate' }, { value: 'forest', label: 'Forest' }, { value: 'ember', label: 'Ember' }] }) }),
        c.settingsRow({ id: 'probe-long-value', label: 'Last manual backup', icon: 'clock', tone: 'green', summary: 'No manual backup yet — export a JSON copy when you are ready.', nav: true, action: 'noop' }),
        c.settingsRow({ id: 'probe-stepper', label: 'Session length', icon: 'clock', tone: 'orange', control: c.stepperControl({ key: 'sessionMinutes', label: 'Session length', value: 45, min: 15, max: 90, step: 5, unit: 'min' }) }),
        c.settingsRow({ id: 'probe-slider', label: 'Alert volume', icon: 'activity', tone: 'pink', control: c.sliderRow({ key: 'restAlertVolume', label: 'Alert volume', value: 40, min: 0, max: 100, unit: '%' }) }),
        c.settingsRow({ id: 'probe-time', label: 'Reminder time', icon: 'calendar', tone: 'teal', control: c.timeControl({ key: 'reminderTime', label: 'Reminder time', value: '07:30' }) }),
        c.settingsRow({ id: 'probe-text', label: 'Name', icon: 'user', tone: 'slate', control: c.textControl({ key: 'name', label: 'Name', value: 'Alex' }) }),
        c.settingsRow({ id: 'probe-disabled', label: 'Streak alert time', icon: 'clock', tone: 'red', disabled: true, disabledReason: 'Turn streak alerts on first.', control: c.timeControl({ key: 'streakAlertTime', label: 'Streak alert time', value: '20:00', disabled: true }) }),
        c.dangerRow({ label: 'Delete all data', description: 'Cannot be undone', action: 'noop-danger' }),
      ];
      const pageHtml = c.settingsPage({
        title: 'Units & language',
        backLabel: 'Settings',
        backAction: 'noop-back',
        intro: 'How sets are logged and what the logger remembers.',
        groups: [
          c.settingsGroup({ label: 'Logging', rows, footnote: 'Changes save instantly.' }),
          c.settingsGroup({ label: 'Theme', rows: [c.selectList({ key: 'theme', label: 'Theme', value: 'dark', options: [{ value: 'dark', label: 'Dark', description: 'Navy' }, { value: 'light', label: 'Light', description: 'Daylight' }] })] }),
          c.settingsGroup({ label: 'Actions', rows: [
            `<div style="padding:12px 14px;display:grid;gap:10px">
              <button type="button" class="btn-action-block btn-blue" id="probe-action">Save changes</button>
              <button type="button" class="btn-action-block btn-green" id="probe-action-success">Save changes</button>
              <button type="button" class="btn-action-block btn-danger" id="probe-action-danger">Delete all data</button>
            </div>`,
          ] }),
        ],
        footer: 'Reset to defaults lives at the bottom of the page.',
      });
      const host = document.createElement('div');
      host.id = 'settingsComponentProbe';
      host.style.cssText = 'position:fixed;inset:0;z-index:2000;background:var(--bg-deep);';
      host.innerHTML = pageHtml;
      document.body.appendChild(host);
      c.mountCollapsingTitle(host.querySelector('.s-page'));
    });

    const probe = await page.$eval('#settingsComponentProbe', (host) => {
      const size = (sel) => [...host.querySelectorAll(sel)].map((el) => {
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      const rows = size('.s-row');
      const icons = size('.s-icon:not(.s-icon--empty)');
      const toggles = size('.s-switch');
      const segments = size('.s-segmented__chip');
      const steppers = size('.s-stepper__btn');
      const inputs = size('.s-time, .s-input');
      const back = size('.s-back');

      // Resolve a token the way the page paints it, then measure the rendered
      // control against that value. A hex-to-rgb conversion in the check would
      // drift from the cascade; this reads the actual computed colour.
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        host.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const effectiveOpacity = (el) => {
        let opacity = 1;
        for (let node = el; node; node = node.parentElement) {
          const value = Number(getComputedStyle(node).opacity);
          if (Number.isFinite(value)) opacity *= value;
        }
        return Number(opacity.toFixed(3));
      };
      const read = (el) => {
        if (!el) return null;
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return {
          height: Math.round(rect.height),
          background: cs.backgroundColor,
          color: cs.color,
          textTransform: cs.textTransform,
          fontWeight: cs.fontWeight,
          borderRadius: cs.borderRadius,
          effectiveOpacity: effectiveOpacity(el),
        };
      };
      const parse = (value) => {
        const match = String(value).match(/rgba?\(([^)]+)\)/);
        if (!match) return null;
        const parts = match[1].split(/[,/ ]+/).filter(Boolean).map(Number);
        if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
      };
      const luminance = ({ r, g, b }) => {
        const channels = [r, g, b].map((v) => {
          const x = v / 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      const contrast = (fgValue, bgValue, alpha = 1) => {
        const fg = parse(fgValue);
        const bg = parse(bgValue);
        if (!fg || !bg) return null;
        const painted = alpha >= 1 ? fg : {
          r: fg.r * alpha + bg.r * (1 - alpha),
          g: fg.g * alpha + bg.g * (1 - alpha),
          b: fg.b * alpha + bg.b * (1 - alpha),
        };
        const f = luminance(painted);
        const b = luminance(bg);
        return Number(((Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05)).toFixed(2));
      };

      const tokens = {
        focusRing: token('--focus-ring'),
        actionFill: token('--action-fill'),
        actionInk: token('--action-ink'),
        warningText: token('--warning-text'),
        dangerText: token('--danger-text'),
        textInverse: token('--text-inverse'),
        surface1: token('--surface-1'),
        success: token('--success'),
        danger: token('--danger'),
      };
      const actions = {
        blue: read(host.querySelector('#probe-action')),
        green: read(host.querySelector('#probe-action-success')),
        danger: read(host.querySelector('#probe-action-danger')),
      };
      const status = {
        reason: read(host.querySelector('#probe-disabled .s-row__reason')),
        danger: read(host.querySelector('.s-row--danger .s-row__label')),
      };
      return {
        rows,
        icons,
        toggles,
        segments,
        steppers,
        inputs,
        back,
        disabledReason: host.querySelector('#probe-disabled .s-row__reason')?.textContent?.trim() || '',
        disabledToggle: host.querySelector('#probe-disabled input')?.disabled ?? null,
        selectedChecks: host.querySelectorAll('.s-select-item.is-selected .s-select-item__check').length,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        overflowBy: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        rowCopyColumns: new Set(rows.map((r) => r.w)).size,
        tokens,
        actions,
        status,
        contrast: {
          action: contrast(tokens.actionInk, tokens.actionFill),
          success: contrast(actions.green?.color, tokens.success),
          dangerAction: contrast(actions.danger?.color, tokens.danger),
          reason: contrast(status.reason?.color, tokens.surface1, status.reason?.effectiveOpacity),
          dangerLabel: contrast(status.danger?.color, tokens.surface1, status.danger?.effectiveOpacity),
        },
      };
    });
    console.log(`settings components ${width}px/${theme}:`, JSON.stringify(probe));

    ok(probe.rows.every((r) => r.h >= 64), `${width}px: every row is at least 64px`);
    ok(probe.icons.every((r) => r.w === 36 && r.h === 36), `${width}px: icon tiles are 36px`);
    ok(probe.toggles.every((r) => r.w >= 48 && r.h >= 48), `${width}px: toggles have a 48px hit area`);
    ok(probe.segments.every((r) => r.h >= 44), `${width}px: segmented options are 44px`);
    ok(probe.steppers.every((r) => r.w >= 48 && r.h >= 48), `${width}px: stepper buttons are 48px`);
    ok(probe.inputs.every((r) => r.h >= 48), `${width}px: text/time inputs are 48px`);
    ok(probe.back.every((r) => r.w >= 48 && r.h >= 48), `${width}px: the back control is 48px`);
    ok(probe.disabledReason === 'Turn streak alerts on first.', `${width}px: the disabled row states its reason`);
    ok(probe.disabledToggle === true, `${width}px: the disabled control is really disabled`);
    ok(probe.selectedChecks === 1, `${width}px: exactly one select-list check is visible`);
    ok(!probe.overflow, `${width}px: no horizontal overflow (${probe.overflowBy}px)`);

    // V1 shared primitives: one action fill/ink, sentence case, 48px floor;
    // status text uses the text-safe token; focus uses the semantic ring.
    ok(probe.actions.blue?.background === probe.tokens.actionFill, `${width}px: primary action uses --action-fill (${probe.actions.blue?.background})`);
    ok(probe.actions.blue?.color === probe.tokens.actionInk, `${width}px: primary action uses --action-ink (${probe.actions.blue?.color})`);
    ok(probe.actions.blue?.textTransform === 'none', `${width}px: primary action is sentence case`);
    ok((probe.actions.blue?.height || 0) >= 48, `${width}px: primary action is at least 48px`);
    ok(probe.actions.green?.color === probe.tokens.textInverse, `${width}px: success action uses inverse ink (${probe.actions.green?.color})`);
    ok(probe.actions.danger?.color === probe.tokens.textInverse, `${width}px: danger action uses inverse ink (${probe.actions.danger?.color})`);
    ok(probe.contrast.action >= 4.5, `${width}px: action ink on fill is AA (${probe.contrast.action}:1)`);
    ok(probe.contrast.success >= 4.5, `${width}px: success action ink is AA (${probe.contrast.success}:1)`);
    ok(probe.contrast.dangerAction >= 4.5, `${width}px: danger action ink is AA (${probe.contrast.dangerAction}:1)`);
    ok(probe.status.reason?.color === probe.tokens.warningText, `${width}px: disabled reason uses --warning-text (${probe.status.reason?.color})`);
    ok(probe.status.danger?.color === probe.tokens.dangerText, `${width}px: danger row uses --danger-text (${probe.status.danger?.color})`);
    ok(probe.status.reason?.effectiveOpacity === 1, `${width}px: the reason is not dimmed by a disabled row (${probe.status.reason?.effectiveOpacity})`);
    ok(probe.contrast.reason >= 4.5, `${width}px: disabled reason is AA (${probe.contrast.reason}:1)`);
    ok(probe.contrast.dangerLabel >= 4.5, `${width}px: danger row text is AA (${probe.contrast.dangerLabel}:1)`);

    // Keyboard focus on every shared control resolves the semantic ring. A
    // preceding Tab sets the keyboard modality so programmatic focus matches
    // :focus-visible exactly as a real keyboard walk would.
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const host = document.querySelector('#settingsComponentProbe');
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        host.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const outline = (el, target = el) => {
        if (!el) return null;
        el.focus();
        const cs = getComputedStyle(target);
        return {
          width: cs.outlineWidth, style: cs.outlineStyle, color: cs.outlineColor,
          focused: document.activeElement === el,
          focusVisible: el.matches(':focus-visible'),
          inert: target.closest('[inert]') !== null,
        };
      };
      const switchInput = host.querySelector('#probe-toggle input');
      return {
        ring: token('--focus-ring'),
        row: outline(host.querySelector('#probe-workout')),
        chip: outline(host.querySelector('#probe-palette .s-segmented__chip')),
        stepper: outline(host.querySelector('.s-stepper__btn')),
        input: outline(host.querySelector('.s-input')),
        back: outline(host.querySelector('.s-back')),
        switchTrack: outline(switchInput, switchInput?.nextElementSibling),
      };
    });
    for (const [name, style] of Object.entries(focus)) {
      if (name === 'ring') continue;
      ok(style?.width === '2px' && style?.style === 'solid' && style?.color === focus.ring,
        `${width}px: ${name} focus is 2px solid --focus-ring (${style?.width} ${style?.style} ${style?.color})`);
    }

    const probeFit = await inspect(page, '#settingsComponentProbe');
    assertSurface(`${width}px probe`, probeFit);

    const collapse = await page.evaluate(() => {
      const pageEl = document.querySelector('#settingsComponentProbe .s-page');
      const body = pageEl.querySelector('.s-page__body');
      const before = getComputedStyle(pageEl.querySelector('.s-page__title')).fontSize;
      body.style.maxHeight = '220px';
      body.style.overflowY = 'auto';
      body.scrollTop = 40;
      body.dispatchEvent(new Event('scroll'));
      return new Promise((resolve) => setTimeout(() => resolve({
        before,
        after: getComputedStyle(pageEl.querySelector('.s-page__title')).fontSize,
        scrolled: pageEl.classList.contains('is-scrolled'),
      }), 320));
    });
    ok(collapse.scrolled && collapse.before !== collapse.after, `${width}px: the large title collapses on scroll (${collapse.before} → ${collapse.after})`);
    if (errors.length) failures.push(`${width}px: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── 1b. Alternate dark palettes: the same primitive contract, resolved from
  //       each palette's own action/ink, status and focus tokens. ─────────────
  for (const palette of ['slate', 'forest', 'ember']) {
    const state = { ...seed, settings: { sex: 'male', ...seed.settings, theme: 'dark', palette } };
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(state)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('.bottom-nav', { timeout: 15000 });
    await page.waitForTimeout(300);
    await page.evaluate(async () => {
      const c = await import('/js/settings/components.js');
      const host = document.createElement('div');
      host.id = 'v1PaletteProbe';
      host.style.cssText = 'position:fixed;inset:0;z-index:2000;background:var(--bg-deep);padding:20px;';
      host.innerHTML = `<div class="s-group__card">
        ${c.settingsRow({ id: 'palette-disabled', label: 'Streak alert time', icon: 'clock', tone: 'red', disabled: true, disabledReason: 'Turn streak alerts on first.', control: c.timeControl({ key: 'streakAlertTime', label: 'Streak alert time', value: '20:00', disabled: true }) })}
        ${c.dangerRow({ label: 'Delete all data', description: 'Cannot be undone', action: 'noop-danger' })}
        <div style="padding:12px 14px;display:grid;gap:10px">
          <button type="button" class="btn-action-block btn-blue" id="palette-action">Save changes</button>
          <button type="button" class="btn-action-block btn-green" id="palette-success">Save changes</button>
          <button type="button" class="btn-action-block btn-danger" id="palette-danger">Delete all data</button>
        </div>
      </div>`;
      document.body.appendChild(host);
    });
    const paletteProbe = await page.evaluate(() => {
      const host = document.querySelector('#v1PaletteProbe');
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        host.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const effectiveOpacity = (el) => {
        let opacity = 1;
        for (let node = el; node; node = node.parentElement) {
          const value = Number(getComputedStyle(node).opacity);
          if (Number.isFinite(value)) opacity *= value;
        }
        return Number(opacity.toFixed(3));
      };
      const read = (el) => {
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { background: cs.backgroundColor, color: cs.color, effectiveOpacity: effectiveOpacity(el) };
      };
      const parse = (value) => {
        const match = String(value).match(/rgba?\(([^)]+)\)/);
        if (!match) return null;
        const parts = match[1].split(/[,/ ]+/).filter(Boolean).map(Number);
        return parts.length >= 3 ? { r: parts[0], g: parts[1], b: parts[2] } : null;
      };
      const luminance = ({ r, g, b }) => {
        const channels = [r, g, b].map((v) => {
          const x = v / 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      const contrast = (fgValue, bgValue, alpha = 1) => {
        const fg = parse(fgValue);
        const bg = parse(bgValue);
        if (!fg || !bg) return null;
        const painted = alpha >= 1 ? fg : {
          r: fg.r * alpha + bg.r * (1 - alpha),
          g: fg.g * alpha + bg.g * (1 - alpha),
          b: fg.b * alpha + bg.b * (1 - alpha),
        };
        const f = luminance(painted);
        const b = luminance(bg);
        return Number(((Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05)).toFixed(2));
      };
      const tokens = {
        focusRing: token('--focus-ring'),
        actionFill: token('--action-fill'),
        actionInk: token('--action-ink'),
        warningText: token('--warning-text'),
        dangerText: token('--danger-text'),
        textInverse: token('--text-inverse'),
        surface1: token('--surface-1'),
        success: token('--success'),
        danger: token('--danger'),
      };
      const action = read(host.querySelector('#palette-action'));
      const success = read(host.querySelector('#palette-success'));
      const danger = read(host.querySelector('#palette-danger'));
      const reason = read(host.querySelector('#palette-disabled .s-row__reason'));
      const dangerLabel = read(host.querySelector('.s-row--danger .s-row__label'));
      return {
        theme: document.documentElement.dataset.theme,
        palette: document.documentElement.dataset.palette,
        tokens,
        action,
        success,
        danger,
        reason,
        dangerLabel,
        contrast: {
          action: contrast(tokens.actionInk, tokens.actionFill),
          success: contrast(success?.color, tokens.success),
          dangerAction: contrast(danger?.color, tokens.danger),
          reason: contrast(reason?.color, tokens.surface1, reason?.effectiveOpacity),
          dangerLabel: contrast(dangerLabel?.color, tokens.surface1, dangerLabel?.effectiveOpacity),
        },
      };
    });
    const where = `${palette} dark 390`;
    ok(paletteProbe.palette === palette, `${where}: the palette is active (${paletteProbe.palette})`);
    ok(paletteProbe.action?.background === paletteProbe.tokens.actionFill, `${where}: action uses the palette fill`);
    ok(paletteProbe.action?.color === paletteProbe.tokens.actionInk, `${where}: action uses the palette ink`);
    ok(paletteProbe.success?.color === paletteProbe.tokens.textInverse, `${where}: success action uses inverse ink`);
    ok(paletteProbe.danger?.color === paletteProbe.tokens.textInverse, `${where}: danger action uses inverse ink`);
    ok(paletteProbe.reason?.color === paletteProbe.tokens.warningText, `${where}: reason uses --warning-text`);
    ok(paletteProbe.dangerLabel?.color === paletteProbe.tokens.dangerText, `${where}: danger row uses --danger-text`);
    ok(paletteProbe.contrast.action >= 4.5, `${where}: action ink is AA (${paletteProbe.contrast.action}:1)`);
    ok(paletteProbe.contrast.success >= 4.5, `${where}: success action ink is AA (${paletteProbe.contrast.success}:1)`);
    ok(paletteProbe.contrast.dangerAction >= 4.5, `${where}: danger action ink is AA (${paletteProbe.contrast.dangerAction}:1)`);
    ok(paletteProbe.reason?.effectiveOpacity === 1, `${where}: the reason is not dimmed by a disabled row`);
    ok(paletteProbe.contrast.reason >= 4.5, `${where}: reason is AA (${paletteProbe.contrast.reason}:1)`);
    ok(paletteProbe.contrast.dangerLabel >= 4.5, `${where}: danger row text is AA (${paletteProbe.contrast.dangerLabel}:1)`);
    await page.keyboard.press('Tab');
    const paletteFocus = await page.evaluate(() => {
      const host = document.querySelector('#v1PaletteProbe');
      const el = host.querySelector('#palette-action');
      el.focus();
      const cs = getComputedStyle(el);
      const ring = document.createElement('span');
      ring.style.color = 'var(--focus-ring)';
      host.appendChild(ring);
      const expected = getComputedStyle(ring).color;
      ring.remove();
      return { width: cs.outlineWidth, style: cs.outlineStyle, color: cs.outlineColor, expected };
    });
    ok(paletteFocus.width === '2px' && paletteFocus.style === 'solid' && paletteFocus.color === paletteFocus.expected,
      `${where}: action focus is 2px solid --focus-ring`);
    if (errors.length) failures.push(`${where}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── 2. Every real Settings page and the profile panel ──────────────────────
  for (const width of [320, 390]) {
    for (const scale of [1, 2]) {
      const textLabel = scale === 2 ? '200% text' : 'default text';
      const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, colorScheme: 'dark' });
      await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(seed)]);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.bottom-nav', { timeout: 15000 });
      await page.waitForTimeout(350);
      await page.click('#homeSettingsBtn');
      await page.waitForSelector('#settingsOverlay.active', { timeout: 10000 });
      await page.waitForSelector('#settingsPageHost .s-home');
      await page.waitForTimeout(250);
      if (scale === 2) {
        await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
        await page.waitForTimeout(250);
      }
      const where = `${width}px ${textLabel}`;

      // Settings root (profile card, search, page rows).
      const homeFit = await inspect(page, '#settingsPageHost');
      assertSurface(`${where} settings home`, homeFit);
      const rootHeader = await page.evaluate(() => {
        const back = document.querySelector('#settingsRootHeader .settings-back-btn');
        const title = document.querySelector('#settingsRootHeader .settings-header-title');
        if (!back || !title) return { overlap: true, missing: true };
        const a = back.getBoundingClientRect();
        const b = title.getBoundingClientRect();
        return {
          overlap: a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1,
          titleRight: Math.round(b.right), viewport: innerWidth,
        };
      });
      if (rootHeader.missing) failures.push(`${where}: the root header is missing its back or title`);
      else if (rootHeader.overlap) failures.push(`${where}: the root header back/title overlap`);
      else console.log(`  ok · ${where}: the root header back/title do not overlap`);
      if (!rootHeader.missing && rootHeader.titleRight > rootHeader.viewport) failures.push(`${where}: the root title escapes the viewport`);

      const pages = await page.evaluate(async () => {
        const registry = await import('/js/settings/registry.js');
        const categories = await import('/js/settings/categories.js');
        return registry.SETTINGS_PAGES.map((entry) => ({
          id: entry.id,
          category: categories.SETTINGS_CATEGORY_BY_PAGE[entry.id],
        }));
      });
      ok(pages.length >= 12, `${where}: the registry lists ${pages.length} Settings pages`);
      const inspectedCategories = new Set();
      for (const { id: pageId, category } of pages) {
        const categoryRow = page.locator(`#settingsPageHost [data-action="open-settings-category"][data-context="${category}"]`).first();
        const direct = !(await categoryRow.count());
        if (direct) {
          // Single-leaf categories open their destination directly.
          const landingRow = page.locator(`#settingsPageHost [data-action="open-settings-page"][data-context="${pageId}"]`).first();
          if (!(await landingRow.count())) {
            failures.push(`${where}: ${pageId} single-leaf category ${category} has no direct row on the Settings home`);
            continue;
          }
        } else {
          await categoryRow.click();
          await page.waitForSelector('#settingsPageHost .s-page');
          await page.waitForTimeout(100);
          if (!inspectedCategories.has(category)) {
            inspectedCategories.add(category);
            const categoryFit = await inspect(page, '#settingsPageHost', { singleLineSegments: scale === 1 });
            assertSurface(`${where} category ${category}`, categoryFit, { singleLineSegments: scale === 1 });
          }
        }
        const row = page.locator(`#settingsPageHost [data-action="open-settings-page"][data-context="${pageId}"]`).first();
        if (!(await row.count())) {
          failures.push(`${where}: ${pageId} has no row in its ${category} category`);
          if (!direct) {
            await page.click('#settingsPageHost .s-back');
          }
          await page.waitForSelector('#settingsPageHost .s-home');
          continue;
        }
        await row.click();
        await page.waitForSelector('#settingsPageHost .s-page');
        await page.waitForTimeout(120);
        const legacyControls = await page.locator('#settingsPageHost .s-stepper, #settingsPageHost [data-setting-step], #settingsPageHost input[type="number"]').count();
        if (legacyControls) failures.push(`${where} ${pageId}: ${legacyControls} stepper-only/native-number control(s) remain`);
        const pageFit = await inspect(page, '#settingsPageHost', { singleLineSegments: scale === 1 });
        assertSurface(`${where} ${pageId}`, pageFit, { singleLineSegments: scale === 1 });
        const header = await page.evaluate(() => {
          const pageEl = document.querySelector('#settingsPageHost .s-page');
          const headerEl = pageEl?.querySelector('.s-page__header');
          const title = pageEl?.querySelector('.s-page__title');
          if (!headerEl || !title) return { missing: true };
          const h = headerEl.getBoundingClientRect();
          const t = title.getBoundingClientRect();
          return { inside: t.left >= h.left - 1 && t.right <= h.right + 1 && t.top >= h.top - 1 && t.bottom <= h.bottom + 1, title: t.right, header: h.right };
        });
        if (header.missing || !header.inside) failures.push(`${where} ${pageId}: the title leaves the header box`);
        await page.click('#settingsPageHost .s-back');
        if (!direct) {
          await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"]');
          await page.click('#settingsPageHost .s-back');
        }
        await page.waitForSelector('#settingsPageHost .s-home');
        await page.waitForTimeout(80);
      }

      // The landing profile summary card opens the dedicated Profile editor,
      // which uses the same shared components at every width and text scale.
      await page.click('#settingsPageHost [data-action="open-settings-profile"]');
      await page.waitForSelector('#settingsProfilePanel.active');
      await page.waitForTimeout(200);
      const legacyProfileControls = await page.locator('#settingsProfilePanel .s-stepper, #settingsProfilePanel [data-setting-step], #settingsProfilePanel input[type="number"]').count();
      if (legacyProfileControls) failures.push(`${where} profile: ${legacyProfileControls} stepper-only/native-number control(s) remain`);
      const profileFit = await inspect(page, '#settingsProfilePanel', { singleLineSegments: scale === 1 });
      assertSurface(`${where} profile`, profileFit, { singleLineSegments: scale === 1 });
      const profileHeader = await page.evaluate(() => {
        const panel = document.getElementById('settingsProfilePanel');
        const back = panel?.querySelector('.settings-back-btn');
        const title = panel?.querySelector('.settings-header-title');
        if (!back || !title) return { missing: true };
        const a = back.getBoundingClientRect();
        const b = title.getBoundingClientRect();
        return { overlap: a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1 };
      });
      if (profileHeader.missing || profileHeader.overlap) failures.push(`${where} profile: the header back/title overlap`);
      await page.click('#settingsProfilePanel [data-action="back-to-settings"]');
      await page.waitForSelector('#settingsPanel.active');

      if (errors.length) failures.push(`${where}: browser errors: ${errors.join(' | ')}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((failure) => console.error(`FAIL: ${failure}`));
  process.exit(1);
}
console.log('Settings components browser contract passed.');
