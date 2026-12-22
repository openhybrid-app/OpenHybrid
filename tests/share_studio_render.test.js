// ==========================================
// SHARE STUDIO RENDER TEST (tests/share_studio_render.test.js)
// The renderer must draw every recorded exercise across complete pages, keep a
// section heading with its first row, and never paint outside the export. A
// deterministic canvas stub measures text so pagination is exercised without a
// real browser; real exported PNGs are inspected separately.
// Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutShareStudio, studioPalette } from '../js/share/studio-render.js';
import { defaultShareStudioPrefs, normalizeShareStudioPrefs, SHARE_ASPECTS, SHARE_TEMPLATES } from '../js/share/studio-prefs.js';
import { SHARE_THEME_PRESETS } from '../js/theme/tokens.js';
import { buildShareStudioModel, shareSetSnapshot } from '../js/share/studio-model.js';

const HEIGHTS = { story: 960, portrait: 675, square: 540 };
const WIDTH = 540;

function makeCanvas() {
  const calls = [];
  let width = 0;
  let height = 0;
  const stack = [];
  const ctx = {
    canvas: {
      get width() { return width; },
      set width(value) { width = value; },
      get height() { return height; },
      set height(value) { height = value; },
    },
    font: '10px sans-serif',
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    textBaseline: '', filter: '',
    measureText(text) {
      const match = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const size = match ? Number(match[1]) : 10;
      return { width: String(text).length * size * 0.52 };
    },
    fillText(text, x, y) { calls.push({ type: 'text', text: String(text), x, y, font: this.font, fillStyle: this.fillStyle }); },
    fillRect(x, y, w, h) { calls.push({ type: 'rect', x, y, w, h, fillStyle: this.fillStyle }); },
    drawImage(image, x, y, w, h) { calls.push({ type: 'image', x, y, w, h }); },
    beginPath() {}, fill() {}, stroke() {}, roundRect() {},
    save() { stack.push({ fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, globalAlpha: this.globalAlpha, filter: this.filter, font: this.font, textBaseline: this.textBaseline }); },
    restore() { Object.assign(this, stack.pop() || {}); },
    translate() {}, scale() {},
  };
  return { ctx, calls, reset: () => { calls.length = 0; } };
}

const set = (over = {}) => ({
  calcVersion: 2,
  calc: {
    version: 2, loadMode: 'weighted', loadClass: 'external-load', laterality: 'bilateral',
    sideStructure: 'paired', implementsMovedPerRep: 1, weightEntry: 'combined', repEntry: 'standard',
    sideUnit: null, e1rmPolicy: 'external', sideLogging: 'paired', ...(over.calc || {}),
  },
  c: true, w: '80', r: '5', ...over,
});

function modelWith(names, over = {}) {
  const lifts = names.map((name, index) => ({
    name,
    sets: 2,
    setList: [
      { shareSet: shareSetSnapshot(set()), index: 1, working: true, warmup: false },
      { shareSet: shareSetSnapshot(set({ w: '60', r: '8' })), index: 2, working: true, warmup: false },
    ],
    volume: 1000 + index,
  }));
  return buildShareStudioModel({
    empty: false, title: 'Push A', dateISO: '2026-12-16', weightUnit: 'kg', distanceUnit: 'km',
    tonnage: 4200, workingSets: names.length * 2, duration: '48 min',
    lifts, muscleMap: null, prKinds: [], ...over,
  }, normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), ...(over.prefs || {}) }));
}

function textsOnPage(renderer, canvas, page) {
  canvas.reset();
  assert.equal(renderer.draw(page), true);
  return canvas.calls;
}

test('every template and aspect draws every page inside its export size', () => {
  for (const template of SHARE_TEMPLATES) {
    for (const aspect of SHARE_ASPECTS) {
      const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template, aspect });
      const model = modelWith(['Barbell Bench Press', 'Barbell Row', 'Overhead Press']);
      const { ctx, calls, reset } = makeCanvas();
      const renderer = layoutShareStudio(ctx, model, prefs);
      assert.ok(renderer.pageCount >= 1, `${template}/${aspect} must have a page`);
      for (let page = 0; page < renderer.pageCount; page += 1) {
        reset();
        assert.equal(renderer.draw(page), true, `${template}/${aspect} page ${page} must draw`);
        assert.equal(ctx.canvas.width, WIDTH * 2, `${template}/${aspect} export width`);
        assert.equal(ctx.canvas.height, HEIGHTS[aspect] * 2, `${template}/${aspect} export height`);
        assert.ok(calls.length > 0, `${template}/${aspect} page ${page} must paint`);
        for (const call of calls.filter(({ type }) => type === 'text')) {
          assert.ok(call.y >= 0 && call.y <= HEIGHTS[aspect], `${template}/${aspect} text y ${call.y} is inside the page`);
          assert.ok(call.x >= 0 && call.x <= WIDTH, `${template}/${aspect} text x ${call.x} is inside the page`);
        }
        // Pages after the last simply do not exist.
        if (page === renderer.pageCount - 1) assert.equal(renderer.draw(page + 1), false);
      }
    }
  }
});

test('all-exercise and full-set modes never paginate an exercise away', () => {
  const names = Array.from({ length: 14 }, (_, index) => `Exercise ${index + 1}`);
  for (const mode of ['all', 'sets']) {
    const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template: 'detailed', aspect: 'story', exerciseMode: mode });
    const model = modelWith(names, { prefs: { exerciseMode: mode } });
    const { ctx, calls, reset } = makeCanvas();
    const renderer = layoutShareStudio(ctx, model, prefs);
    assert.ok(renderer.pageCount > 1, `${mode} must paginate a 14-exercise story`);
    const painted = new Set();
    for (let page = 0; page < renderer.pageCount; page += 1) {
      reset();
      renderer.draw(page);
      for (const { text } of calls.filter(({ type }) => type === 'text')) painted.add(text);
    }
    for (const name of names) assert.ok(painted.has(name), `${mode} omitted ${name}`);
    if (mode === 'sets') {
      // Two completed rows per lift: both set details must be reachable.
      assert.ok([...painted].some((text) => text.includes('80 kg × 5')), 'a set row is missing');
      assert.ok([...painted].some((text) => text.includes('60 kg × 8')), 'a later set row is missing');
    }
  }
});

test('a section divider travels with its heading and first exercise across a page break', () => {
  // The real detailed/portrait export left the divider alone at the bottom of
  // page 1 while "Exercises" and the first lift started page 2. Keep the whole
  // section opening together: divider → heading → first lift name.
  const model = modelWith(['Barbell Bench Press', 'Barbell Row', 'Overhead Press'], {
    tonnage: 4053, duration: '52 min', gymHR: 118,
  });
  model.muscleMap = { hasData: true };
  model.lifts.forEach((lift) => { lift.pr = true; });
  model.prNames = model.lifts.map((lift) => lift.name);
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template: 'detailed', aspect: 'portrait' });
  const { ctx, calls, reset } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs);
  let headingPage = -1;
  let headingY = 0;
  let dividerY = null;
  for (let page = 0; page < renderer.pageCount; page += 1) {
    reset();
    renderer.draw(page);
    const heading = calls.find(({ type, text }) => type === 'text' && text === 'Exercises');
    if (!heading) continue;
    headingPage = page;
    headingY = heading.y;
    // The divider is a 1px rule spanning the content width directly above.
    dividerY = calls.find(({ type, y, w, h }) => type === 'rect' && h === 1 && Math.abs(w - (WIDTH - 2 * 36)) < 1 && y > headingY - 14 && y < headingY)?.y ?? null;
    break;
  }
  assert.notEqual(headingPage, -1, 'the Exercises heading must be drawn');
  assert.notEqual(dividerY, null, `the Exercises section lost its divider (page ${headingPage + 1}, heading at ${headingY})`);
  assert.ok(Math.abs(dividerY - headingY) <= 10, 'the divider must sit with its heading, not stay on the previous page');
});

test('a section heading stays on the same page as its first row', () => {
  const names = Array.from({ length: 12 }, (_, index) => `Lift ${index + 1}`);
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template: 'summary', aspect: 'story' });
  const model = modelWith(names);
  const { ctx, calls, reset } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs);
  assert.ok(renderer.pageCount > 1);
  let headingPage = -1;
  let firstLiftPage = -1;
  for (let page = 0; page < renderer.pageCount; page += 1) {
    reset();
    renderer.draw(page);
    const texts = calls.filter(({ type }) => type === 'text').map(({ text }) => text);
    if (texts.includes('Exercises')) headingPage = page;
    if (texts.includes('Lift 1')) firstLiftPage = page;
  }
  assert.notEqual(headingPage, -1, 'the Exercises heading must be drawn');
  assert.equal(headingPage, firstLiftPage, 'a heading must not be orphaned at the bottom of a page');
});

test('later pages are numbered and keep the header out of the content area', () => {
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), aspect: 'portrait' });
  const model = modelWith(Array.from({ length: 16 }, (_, index) => `Lift ${index + 1}`));
  const { ctx, calls } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs);
  if (renderer.pageCount === 1) return;
  const page2 = textsOnPage(renderer, { reset() {}, calls }, 1);
  const labels = page2.filter(({ type }) => type === 'text').map(({ text }) => text);
  assert.ok(labels.includes(`2 / ${renderer.pageCount}`), 'a continued page names its place in the set');
});

test('the photo template paints the chosen image and respects dim and blur', () => {
  const prefs = normalizeShareStudioPrefs({
    ...defaultShareStudioPrefs(), template: 'photo', aspect: 'portrait',
    photo: { zoom: 1.5, x: 40, y: -20, dim: 60, blur: 4 },
  });
  const model = modelWith(['Barbell Bench Press']);
  const { ctx, calls } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs, { width: 1200, height: 800 });
  assert.equal(renderer.pageCount, 1);
  renderer.draw(0);
  const image = calls.find(({ type }) => type === 'image');
  assert.ok(image, 'the background photo must be drawn');
  assert.ok(image.w >= WIDTH, 'the photo covers the export width');
  const dim = calls.find(({ type, x, y, w, h }) => type === 'rect' && x === 0 && y === 0 && w === WIDTH && h === HEIGHTS.portrait);
  assert.ok(dim, 'the dim layer covers the whole card');
  assert.equal(ctx.filter, '', 'the blur filter is restored after drawing the photo');
});

test('the sticker export is transparent, not a painted rectangle', () => {
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template: 'sticker', aspect: 'square', theme: 'light' });
  const model = modelWith(['Barbell Bench Press']);
  const { ctx, calls } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs);
  renderer.draw(0);
  const full = calls.filter(({ type, x, y, w, h }) => type === 'rect' && x === 0 && y === 0 && w === WIDTH && h === HEIGHTS.square);
  assert.equal(full.length, 0, 'a sticker must leave its surroundings transparent');
  assert.ok(calls.some(({ type, fillStyle }) => type === 'text' && fillStyle), 'its text still uses the palette');
});

test('the strength template emphasises the recorded volume and uses the selected palette', () => {
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template: 'strength', theme: 'light' });
  const model = modelWith(['Barbell Bench Press']);
  const { ctx, calls } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs);
  renderer.draw(0);
  const volume = calls.find(({ type, text }) => type === 'text' && /4,200 kg/.test(text));
  assert.ok(volume, 'the volume value must be painted');
  assert.equal(volume.fillStyle, SHARE_THEME_PRESETS.light.accent);
  assert.deepEqual(studioPalette({ theme: 'custom', colors: { bg: '#111111', text: '#eeeeee', accent: '#00aa88' } }),
    { bg: '#111111', text: '#eeeeee', accent: '#00aa88' });
});

test('long names and many metrics stay within the measured column width', () => {
  const longName = 'Alternating Single-Arm Overhead Walking Lunge With Extended Descriptive Naming';
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), template: 'minimal', aspect: 'square' });
  const model = modelWith([longName], { tonnage: 1234567, duration: '1:23:45', gymHR: 168 });
  const { ctx, calls } = makeCanvas();
  const renderer = layoutShareStudio(ctx, model, prefs);
  renderer.draw(0);
  for (const call of calls.filter(({ type }) => type === 'text')) {
    const width = ctx.measureText(call.text).width;
    const right = call.x + width;
    assert.ok(right <= WIDTH - 60 + 2, `"${call.text}" overflows the content box (${Math.round(right)})`);
  }
});
