// Real-browser contract for the mobile custom-program editor.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTHS = [320, 360, 390, 412];
const runtime = await resolveChromium();
if (!runtime) process.exit(0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const bytes = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(bytes);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;

const days = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, { title: 'Rest', desc: '', runs: 'Rest', lifts: [] }]));
days.mon = { title: 'Upper strength', desc: '', runs: 'Rest', lifts: ['Bench Press', 'Push-Ups 4×max'] };
days.wed = { title: 'Intervals & threshold endurance progression', desc: '', runs: '6 × 800 m', lifts: [] };
const program = {
  id: 'prog_browser_editor', name: 'Hybrid Build', totalWeeks: 4,
  dossier: { creator: 'You', focus: 'Strength + 10K', philosophy: '' }, days,
  weeklyVolModifiers: {
    '1': { sets: 3, reps: '8-10', intensityLabel: 'Build' },
    '2': { sets: 3, reps: '8-10', intensityLabel: 'Build' },
    '3': { sets: 4, reps: 8, intensityLabel: 'Overload' },
    '4': { sets: 2, reps: 8, intensityLabel: 'Deload week' },
  },
};
const seed = {
  schemaVersion: 5, settings: { sex: 'male', name: 'Athlete', onboardingComplete: true },
  currentWeek: '1', activeProgramId: program.id, activeActivationId: 'browser-activation',
  customPrograms: [program], weeks: {},
};

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openEditor(width, extraCss = '') {
  const context = await createBrowserContext(browser, { viewport: { width, height: 780 }, deviceScaleFactor: 2 });
  // Seed only when absent, so a reload in a scenario keeps what the athlete
  // just saved (a persistence assertion needs that).
  await context.addInitScript((value) => { if (!localStorage.getItem('hybrid_engine_v2_state')) localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(value)); }, seed);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;}' + extraCss });
  await page.click('.nav-item[data-target="program"]');
  await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_browser_editor'));
  return { context, page };
}

async function setTheme(page, theme) {
  await page.evaluate((value) => {
    document.documentElement.dataset.theme = value;
    document.documentElement.dataset.palette = 'midnight';
  }, theme);
  await page.waitForTimeout(60);
}

/** The editable identity: heading, labelled fields, facts and active-plan note. */
async function readIdentity(page) {
  await page.evaluate(() => {
    const details = /** @type {HTMLDetailsElement|null} */ (document.getElementById('builderPlanDetails'));
    if (details) details.open = true;
  });
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const hero = document.querySelector('.program-editor__hero');
    const heading = document.getElementById('programEditorTitleHeading');
    const name = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('programEditorTitle'));
    const nameLabel = document.querySelector('label[for="programEditorTitle"]');
    const focusLabel = document.querySelector('label[for="programEditorFocus"]');
    const weeksLabel = document.querySelector('label[for="programEditorWeeks"]');
    const focus = document.getElementById('programEditorFocus');
    const weeks = document.getElementById('programEditorWeeks');
    const summary = document.querySelector('.program-editor__summary');
    const note = document.querySelector('.program-editor__active-note');
    const details = document.getElementById('builderPlanDetails');
    const nav = [...document.querySelectorAll('.program-editor__section-link')];
    const style = (element, pseudo) => element ? getComputedStyle(element, pseudo || null) : null;
    const rect = (element) => element ? element.getBoundingClientRect() : null;
    const parse = (value) => (String(value).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const luminance = (value) => {
      const [r, g, b] = parse(value).map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (foreground, background) => {
      const a = luminance(foreground);
      const b = luminance(background);
      return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
    };
    const nameStyle = style(name);
    const heroBackground = style(hero).backgroundColor;
    const probe = document.createElement('div');
    probe.style.background = 'var(--bg)';
    document.body.append(probe);
    const pageBackground = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const weekdayEls = [...document.querySelectorAll('#builderViewContainer .program-editor__day-row-day')];
    const gripEls = [...document.querySelectorAll('#builderViewContainer .program-editor__day-grip')];
    const weekdayColors = weekdayEls.map((el) => style(el)?.color || '');
    const gripColors = gripEls.map((el) => style(el)?.color || '');
    return {
      vw,
      heading: heading?.textContent.trim() || '',
      headingSize: parseFloat(style(heading)?.fontSize || '0'),
      headingWeight: style(heading)?.fontWeight || '',
      headingSpacing: style(heading)?.letterSpacing || '',
      headingTransform: style(heading)?.textTransform || '',
      detailsOpen: !!details?.open,
      detailsSummary: details?.querySelector('summary')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      heroBackground,
      heroImage: style(hero)?.backgroundImage || '',
      heroBorder: parseFloat(style(hero)?.borderTopWidth || '0'),
      labelText: nameLabel?.textContent.trim() || '',
      labelFor: nameLabel?.getAttribute('for') || '',
      nameTag: name?.tagName || '',
      nameLabel: name?.labels?.[0]?.textContent.trim() || '',
      nameHeight: Math.round(rect(name)?.height || 0),
      nameScrollWidth: name?.scrollWidth || 0,
      nameClientWidth: name?.clientWidth || 0,
      nameValue: name?.value || '',
      nameBackground: nameStyle?.backgroundColor || '',
      nameColor: nameStyle?.color || '',
      namePlaceholder: style(name, '::placeholder')?.color || '',
      labelColor: style(nameLabel)?.color || '',
      focusTop: Math.round(rect(focus)?.top || 0),
      weeksTop: Math.round(rect(weeks)?.top || 0),
      summary: summary?.textContent.replace(/\s+/g, ' ').trim() || '',
      summaryChips: summary?.querySelectorAll('span').length || 0,
      note: note?.textContent.replace(/\s+/g, ' ').trim() || '',
      noteColor: style(note?.querySelector('strong'))?.color || '',
      status: document.getElementById('builderSaveStatus')?.textContent.trim() || '',
      statusColor: style(document.getElementById('builderSaveStatus'))?.color || '',
      navHeights: nav.map((element) => Math.round(rect(element)?.height || 0)),
      labelsVisible: [nameLabel, focusLabel, weeksLabel].every((element) => (rect(element)?.height || 0) > 0),
      overflow: document.documentElement.scrollWidth > vw + 0.5,
      nameContrast: contrast(nameStyle?.color, nameStyle?.backgroundColor),
      placeholderContrast: contrast(style(name, '::placeholder')?.color, nameStyle?.backgroundColor),
      labelContrast: contrast(style(nameLabel)?.color, heroBackground),
      statusContrast: contrast(style(document.getElementById('builderSaveStatus'))?.color, heroBackground),
      noteContrast: contrast(style(note?.querySelector('strong'))?.color, heroBackground),
      focusRing: style(name)?.outlineColor || '',
      weekdayLabels: weekdayEls.map((el) => el.textContent.trim()),
      weekdayFont: weekdayEls.length ? Math.min(...weekdayEls.map((el) => parseFloat(style(el)?.fontSize || '0'))) : 0,
      weekdayTransform: weekdayEls[0] ? style(weekdayEls[0])?.textTransform : '',
      weekdayContrast: weekdayColors.length ? Math.min(...weekdayColors.map((color) => contrast(color, pageBackground))) : 0,
      gripCount: gripEls.length,
      gripSvgCount: gripEls.filter((el) => {
        const svg = el.querySelector('svg');
        const r = svg?.getBoundingClientRect();
        return !!svg && !!r && r.width >= 12 && r.height >= 18;
      }).length,
      gripContrast: gripColors.length ? Math.min(...gripColors.map((color) => contrast(color, pageBackground))) : 0,
      gripWidth: Math.round(rect(gripEls[0])?.width || 0),
    };
  });
}

async function openDay(page, day = 'mon') {
  await page.click(`#builderViewContainer [data-action="b-select-day"][data-day="${day}"]`);
  await page.waitForSelector('#builderViewContainer .program-editor__day-card', { timeout: 4000 });
}

async function measure(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const controls = [...document.querySelectorAll('#builderViewContainer button, #builderViewContainer input, #builderViewContainer textarea, #builderViewContainer select')]
      .filter((element) => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0);
    const clippedElements = [...document.querySelectorAll('#builderViewContainer .program-editor, #builderViewContainer .program-editor *')]
      .filter((element) => {
        // Closed folds keep layout boxes in Chromium but are not painted; only
        // measure what the athlete can actually see. The 200% block opens the
        // Checks fold and re-measures it.
        if (element.closest('details:not([open])')) return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.right > vw + 0.5;
      });
    const lowControls = controls.filter((element) => element.getBoundingClientRect().height < 43);
    return {
      docOverflow: document.documentElement.scrollWidth > vw,
      clipped: clippedElements.length,
      clippedNames: clippedElements.slice(0, 4).map((element) => `${element.tagName}.${element.className}[${Math.round(element.getBoundingClientRect().right)}] ${element.outerHTML.slice(0, 120)}`),
      minimumControl: controls.length ? Math.min(...controls.map((element) => Math.round(element.getBoundingClientRect().height))) : 0,
      lowControlNames: lowControls.slice(0, 6).map((element) => `${element.tagName}.${element.className}[${element.getAttribute('data-action') || ''}]`),
      days: document.querySelectorAll('.program-editor__day').length,
      cards: document.querySelectorAll('.program-editor__day-card').length,
    };
  });
}

for (const width of WIDTHS) {
  const { context, page } = await openEditor(width);
  const detailsCollapsedAtEntry = await page.$eval('#builderPlanDetails', (el) => !/** @type {HTMLDetailsElement} */ (el).open);
  const result = await measure(page);
  const identity = await readIdentity(page);
  check(!result.docOverflow, `${width}px: document has horizontal overflow`);
  check(result.clipped === 0, `${width}px: ${result.clipped} editor elements clip past the viewport`);
  check(result.days === 7, `${width}px: the week list is missing`);
  check(result.cards === 0, `${width}px: the plan screen must list days, not render a day card`);
  check(identity.heading === 'Edit plan', `${width}px: the identity region must say Edit plan, got "${identity.heading}"`);
  check(identity.headingSize >= 10 && identity.headingSize <= 11.5 && identity.headingWeight === '700'
    && identity.headingTransform === 'uppercase',
  `${width}px: Edit plan is ${identity.headingSize}px/${identity.headingWeight}/${identity.headingTransform}, not the compact eyebrow`);
  check(detailsCollapsedAtEntry, `${width}px: Focus & length details must start collapsed for a compact header`);
  check(identity.detailsOpen && /Focus & length/.test(identity.detailsSummary) && /Strength \+ 10K · 4 weeks/.test(identity.detailsSummary),
    `${width}px: Focus & length summary states the current values (${identity.detailsSummary})`);
  check(identity.labelText === 'Plan name' && identity.labelFor === 'programEditorTitle',
    `${width}px: Plan name is not a visible label for the name field`);
  check(identity.nameTag === 'TEXTAREA' && identity.nameLabel === 'Plan name',
    `${width}px: the name field must be a labelled textarea`);
  check(identity.nameHeight >= 48, `${width}px: the name field is ${identity.nameHeight}px, under 48px`);
  check(identity.heroImage === 'none' && identity.heroBorder === 0,
    `${width}px: the identity region still renders a card or gradient (${identity.heroImage})`);
  check(identity.summary === '1 strength day · 1 run day · 2 exercises',
    `${width}px: the summary is "${identity.summary}"`);
  check(identity.summaryChips === 0, `${width}px: summary pills remain instead of one facts line`);
  check(identity.note === 'Active plan Changes apply to workouts you haven’t started.',
    `${width}px: the active-plan note is "${identity.note}"`);
  check(identity.status === 'Saved on this device', `${width}px: save status is "${identity.status}"`);
  check(identity.labelsVisible, `${width}px: one or more identity labels are invisible`);
  check(identity.navHeights.length === 3 && identity.navHeights.every((height) => height >= 44),
    `${width}px: Schedule / Progression / Analysis tabs must be present and at least 44px (${identity.navHeights.join(',')})`);
  check(identity.nameContrast >= 4.5 && identity.placeholderContrast >= 4.5,
    `${width}px: field text/placeholder contrast is ${identity.nameContrast}/${identity.placeholderContrast}`);
  check(identity.labelContrast >= 4.5 && identity.statusContrast >= 4.5 && identity.noteContrast >= 4.5,
    `${width}px: label/status/note contrast is ${identity.labelContrast}/${identity.statusContrast}/${identity.noteContrast}`);
  check(!identity.overflow, `${width}px: the identity region overflows horizontally`);
  check(identity.weekdayLabels.length === 7 && identity.weekdayLabels.every((label) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(label)),
    `${width}px: weekday labels must be seven natural-case names (${identity.weekdayLabels.join(',')})`);
  check(identity.weekdayFont >= 11.5 && identity.weekdayTransform === 'none' && identity.weekdayContrast >= 4.5,
    `${width}px: weekday label legibility font=${identity.weekdayFont}px transform=${identity.weekdayTransform} contrast=${identity.weekdayContrast}`);
  check(identity.gripCount === 7 && identity.gripSvgCount === 7 && identity.gripWidth >= 18 && identity.gripContrast >= 3,
    `${width}px: drag handles legibility svg=${identity.gripSvgCount}/7 width=${identity.gripWidth} contrast=${identity.gripContrast}`);
  if (width <= 360) {
    check(identity.weeksTop > identity.focusTop + 20, `${width}px: Focus and Length must stack`);
  } else {
    check(Math.abs(identity.weeksTop - identity.focusTop) <= 2, `${width}px: Focus and Length must share a row`);
  }
  await openDay(page);
  const openedCards = await page.evaluate(() => document.querySelectorAll('.program-editor__day-card').length);
  check(openedCards === 1, `${width}px: opening a day must render exactly one day card`);
  check(result.minimumControl >= 43, `${width}px: an editor control is below ~44px (${result.minimumControl}px)`);
  console.log(`  ${width}px overflow=${result.docOverflow} clipped=${result.clipped} days=${result.days} focusedCards=${result.cards} minControl=${result.minimumControl} low=${result.lowControlNames.join(',')} clippedNames=${result.clippedNames.join(',')}`);
  await context.close();
}

// Both themes use the same semantic field surface, and the visible label,
// value and placeholder keep AA contrast on that surface.
for (const theme of ['light', 'dark']) {
  const { context, page } = await openEditor(390);
  await setTheme(page, theme);
  const identity = await readIdentity(page);
  const tokens = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--surface-2)';
    document.body.append(probe);
    const surface2 = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { surface2, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() };
  });
  check(identity.nameBackground === tokens.surface2,
    `${theme}: the name field is ${identity.nameBackground}, not --surface-2 (${tokens.surface2})`);
  check(identity.nameContrast >= 4.5 && identity.placeholderContrast >= 4.5,
    `${theme}: name/placeholder contrast ${identity.nameContrast}/${identity.placeholderContrast}`);
  check(identity.labelContrast >= 4.5 && identity.statusContrast >= 4.5 && identity.noteContrast >= 4.5,
    `${theme}: label/status/note contrast ${identity.labelContrast}/${identity.statusContrast}/${identity.noteContrast}`);
  check(identity.heading === 'Edit plan' && identity.note.includes('Changes apply to workouts'),
    `${theme}: identity copy is missing`);
  check(identity.weekdayContrast >= 4.5 && identity.gripContrast >= 3,
    `${theme}: weekday/grip legibility contrast ${identity.weekdayContrast}/${identity.gripContrast}`);
  console.log(`  ${theme} contrast name=${identity.nameContrast} placeholder=${identity.placeholderContrast} label=${identity.labelContrast} status=${identity.statusContrast} note=${identity.noteContrast}`);
  await context.close();
}

// A long, wrapped name (and a pasted newline) stays one logical line, survives
// Enter/blur and reload, and never creates horizontal overflow.
for (const width of [320, 390, 412]) {
  const { context, page } = await openEditor(width);
  const longName = 'Progressive Hybrid Strength and Endurance Build for Spring';
  await page.fill('#programEditorTitle', longName);
  await page.waitForTimeout(150);
  const wrapped = await readIdentity(page);
  check(wrapped.nameValue === longName, `${width}px: the long name was not kept`);
  check(wrapped.nameHeight > 60, `${width}px: a long name must wrap to more than one row (${wrapped.nameHeight}px)`);
  check(wrapped.nameScrollWidth <= wrapped.nameClientWidth + 1,
    `${width}px: the wrapped name scrolls horizontally (${wrapped.nameScrollWidth}/${wrapped.nameClientWidth})`);

  await page.press('#programEditorTitle', 'Enter');
  const blurred = await page.evaluate(() => ({
    active: document.activeElement?.id || '',
    value: /** @type {HTMLTextAreaElement} */ (document.getElementById('programEditorTitle')).value,
  }));
  check(blurred.active !== 'programEditorTitle', `${width}px: Enter did not commit and leave the name field`);
  check(blurred.value === longName, `${width}px: Enter changed the plan name`);

  await page.fill('#programEditorTitle', 'Line one\n\nLine two');
  const multiline = await readIdentity(page);
  check(multiline.nameValue === 'Line one Line two',
    `${width}px: a pasted newline survived as "${multiline.nameValue}"`);

  const unbroken = 'W'.repeat(80);
  await page.fill('#programEditorTitle', unbroken);
  await page.waitForTimeout(150);
  const clipped = await readIdentity(page);
  check(clipped.nameValue === 'W'.repeat(70), `${width}px: the 70-character cap did not apply`);
  check(clipped.nameScrollWidth <= clipped.nameClientWidth + 1,
    `${width}px: an unbroken name overflows its field (${clipped.nameScrollWidth}/${clipped.nameClientWidth})`);
  check(clipped.nameHeight > 60, `${width}px: an unbroken 70-character name did not wrap`);

  const saved = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    return state.getProgramById('prog_browser_editor')?.name || '';
  });
  check(saved === 'W'.repeat(70), `${width}px: the name was not persisted through the existing owner`);

  await page.reload({ waitUntil: 'load' });
  await page.click('.nav-item[data-target="program"]');
  await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_browser_editor'));
  await page.waitForTimeout(200);
  const restored = await readIdentity(page);
  check(restored.nameValue === 'W'.repeat(70), `${width}px: the long name did not survive reload`);
  console.log(`  ${width}px name wrapped=${wrapped.nameHeight}px unbroken=${clipped.nameHeight}px saved=${saved.length}`);
  await context.close();
}

// 200% text: the fields stack, labels stay visible, anchors stay 44px and
// nothing leaves the viewport.
for (const width of [320, 390]) {
  const { context, page } = await openEditor(width, 'html{font-size:200%!important;}');
  const identity = await readIdentity(page);
  const layout = await measure(page);
  check(!identity.overflow && !layout.docOverflow, `${width}px @200%: horizontal overflow`);
  check(layout.clipped === 0, `${width}px @200%: ${layout.clipped} editor elements clip`);
  check(identity.labelsVisible, `${width}px @200%: an identity label is invisible`);
  check(identity.weeksTop > identity.focusTop + 20, `${width}px @200%: Focus and Length must stack`);
  check(identity.navHeights.every((height) => height >= 44), `${width}px @200%: a section anchor is under 44px`);
  check(layout.minimumControl >= 43, `${width}px @200%: a control is under 44px (${layout.minimumControl}px)`);
  check(identity.nameHeight >= 48, `${width}px @200%: the name field is under 48px`);
  check(identity.weekdayLabels.length === 7 && identity.gripSvgCount === 7 && identity.weekdayContrast >= 4.5,
    `${width}px @200%: weekday label or drag handle legibility regressed`);
  const longTitleFits = await page.evaluate(() => {
    const el = [...document.querySelectorAll('#builderViewContainer .program-editor__day-tile')]
      .find((tile) => tile.getAttribute('data-day') === 'wed')?.querySelector('strong');
    return !!el && el.getBoundingClientRect().height > 0 && el.scrollHeight <= el.clientHeight + 2
      && el.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5;
  });
  check(longTitleFits, `${width}px @200%: a long mixed day title must wrap fully inside the row`);
  await page.fill('#programEditorTitle', 'Progressive Hybrid Strength and Endurance Build for Spring');
  await page.waitForTimeout(150);
  const enlargedName = await readIdentity(page);
  check(enlargedName.nameHeight > 100, `${width}px @200%: a long name is clipped to ${enlargedName.nameHeight}px`);
  check(enlargedName.nameScrollWidth <= enlargedName.nameClientWidth + 1,
    `${width}px @200%: the enlarged name scrolls horizontally`);
  await page.click('[data-action="b-section"][data-section="analysis"]');
  await page.waitForTimeout(200);
  const previewLayout = await measure(page);
  check(previewLayout.clipped === 0,
    `${width}px @200%: open Analysis clips (${previewLayout.clippedNames.join(', ')})`);
  console.log(`  ${width}px @200% stacked=${identity.weeksTop > identity.focusTop} controls=${layout.minimumControl}px clipped=${layout.clippedNames.join(',')} previewClipped=${previewLayout.clipped} name=${enlargedName.nameHeight}px`);
  await context.close();
}

// Exercise search → add → preview uses the exact logger prescription resolver.
{
  const { context, page } = await openEditor(390);
  await openDay(page);
  await page.click('.program-editor__day-card .program-editor__add[data-day="mon"]');
  await page.fill('#builderExerciseSearch', 'Cable Row');
  const picker = await page.evaluate(() => ({
    modal: document.getElementById('builderExercisePicker')?.classList.contains('active'),
    results: document.querySelectorAll('#builderExerciseResults [data-action="b-pick-exercise"]').length,
    overflow: document.getElementById('builderExercisePicker')?.scrollWidth > innerWidth,
  }));
  check(picker.modal, 'exercise picker did not open as a managed modal');
  check(picker.results > 0, 'exercise search returned no catalogue result');
  check(!picker.overflow, 'exercise picker overflows the viewport');
  await page.click('#builderExerciseResults [data-action="b-pick-exercise"][data-name="Cable Row"]');
  // Back to the week, then the Checks section (the nav belongs to the plan
  // screen; the day editor is a pushed level).
  await page.click('#builderViewContainer [data-action="b-close-day"]');
  await page.click('[data-action="b-section"][data-section="analysis"]');
  const result = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const previewText = document.querySelector('.program-editor__preview-list')?.textContent || '';
    const names = state.getProgramById('prog_browser_editor').days.mon.lifts;
    return { names, previewText, modalOpen: document.getElementById('builderExercisePicker')?.classList.contains('active') };
  });
  check(result.names.includes('Cable Row'), 'picked exercise was not saved to the program');
  check(/Push-Ups 4×max[\s\S]*4 × max reps/.test(result.previewText), 'preview does not preserve the max-reps prescription');
  check(/Bench Press[\s\S]*3 × 8-10/.test(result.previewText), 'preview does not preserve the rep range');
  check(!result.modalOpen, 'exercise picker did not close after selection');
  console.log(`  interaction pickerResults=${picker.results} cableRowSaved=${result.names.includes('Cable Row')} exactPreview=${/max reps/.test(result.previewText)}`);
  await context.close();
}

// PL5 — per-exercise targets: set one in the row, see it in the preview (with the
// deload applied), and keep it across a reload.
{
  const { context, page } = await openEditor(390);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // ST6: weights are stored in kilograms. An lb athlete typing 225 must persist
  // 102.06 kg and see 225 again when reopening the sheet.
  await page.evaluate(async () => {
    const state = await import('./js/state.js');
    state.appState.settings.weightUnit = 'lbs';
  });
  await openDay(page);
  await page.click('#builderViewContainer [data-action="b-lift-target"]');
  await page.waitForSelector('#builderTargetSheet.active', { timeout: 4000 });
  const unitLabel = await page.$eval('#bTargetWeightLabel', (el) => el.textContent.trim());
  check(/lbs/i.test(unitLabel), `the starting-load field names the display unit (${unitLabel})`);
  await page.fill('#bTargetSets', '3');
  await page.fill('#bTargetReps', '12');
  await page.fill('#bTargetWeight', '225');
  await page.click('[data-action="b-target-save"]');
  await page.waitForTimeout(300);

  const saved = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    return state.getProgramById('prog_browser_editor').prescriptions || null;
  });
  const rowText = await page.$eval('#builderViewContainer .program-editor__target', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  console.log(`  PL5 target ${JSON.stringify(saved?.mon?.['Bench Press'])} row="${rowText}"`);
  check(saved?.mon?.['Bench Press']?.sets === 3, 'the target was not persisted to prescriptions');
  check(saved?.mon?.['Bench Press']?.reps === '12', 'the reps target was not persisted');
  check(saved?.mon?.['Bench Press']?.weight === 102.06, `225 lb must persist as 102.06 kg (got ${saved?.mon?.['Bench Press']?.weight})`);
  check(/3 . 12/.test(rowText), `the row does not show its own target (${rowText})`);

  await page.click('#builderViewContainer [data-action="b-lift-target"]');
  await page.waitForSelector('#builderTargetSheet.active', { timeout: 4000 });
  const shownWeight = await page.$eval('#bTargetWeight', (el) => el.value);
  check(shownWeight === '225', `the sheet must show the stored kg in lb (got ${shownWeight})`);
  await page.click('[data-action="b-close-target"]');
  await page.waitForTimeout(200);

  await page.click('#builderViewContainer [data-action="b-close-day"]');
  await page.click('[data-action="b-section"][data-section="analysis"]');
  await page.selectOption('[data-action="b-preview-week"]', '4');
  await page.waitForTimeout(250);
  const preview = await page.$eval('.program-editor__preview-list', (el) => el.textContent.replace(/\s+/g, ' '));
  check(/Bench Press\s*2 × 12/.test(preview), `the deload week does not halve the prescribed sets (${preview.slice(0, 120)})`);

  await page.reload({ waitUntil: 'load' });
  await page.click('.nav-item[data-target="program"]');
  await page.evaluate(async () => (await import('./js/program_builder.js')).openBuilder('prog_browser_editor'));
  await page.waitForTimeout(200);
  await openDay(page);
  const afterReload = await page.$eval('#builderViewContainer .program-editor__target', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  check(/3 . 12/.test(afterReload), `the target did not survive a reload (${afterReload})`);
  check(errors.length === 0, `PL5 browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// Phase 4C — destructive day edits are reversible, and no longer gated behind a
// confirmation dialog (interaction principle 5).
{
  const { context, page } = await openEditor(390);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openDay(page);

  const lifts = () => page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_browser_editor');
    return {
      mon: [...(program.days.mon.lifts || [])],
      monTitle: program.days.mon.title,
      targets: { ...(program.prescriptions?.mon || {}) },
      undoLabel: document.querySelector('.program-editor__undobar span')?.textContent?.trim() || null,
      undoHeight: Math.round(document.querySelector('.program-editor__undobar-btn')?.getBoundingClientRect().height || 0),
      dialogOpen: !!document.querySelector('.confirm-modal, [data-confirm-modal], #confirmModal.active'),
    };
  });

  const beforeAnyEdit = await lifts();
  check(beforeAnyEdit.undoLabel === null, 'nothing has been edited yet, so no undo strip');

  // Give the first lift its own target so Undo has a sidecar to restore.
  await page.click('#builderViewContainer [data-action="b-lift-target"]');
  await page.waitForSelector('#builderTargetSheet.active', { timeout: 4000 });
  await page.fill('#bTargetSets', '4');
  await page.fill('#bTargetReps', '6');
  await page.click('[data-action="b-target-save"]');
  await page.waitForTimeout(250);

  const start = await lifts();
  check(start.targets['Bench Press']?.sets === 4, 'the target was not set before the undo check');

  // Remove an exercise: no dialog, and the strip names what it will put back.
  // PL5: row actions live in the row's ••• menu.
  await page.click('#builderViewContainer .program-editor__row-menu[data-day="mon"][data-i="0"]');
  await page.waitForSelector('.action-menu [data-action="b-remove-lift"]', { timeout: 4000 });
  await page.click('.action-menu [data-action="b-remove-lift"]');
  await page.waitForTimeout(300);
  const removed = await lifts();
  console.log(`  4C undo    removed=${JSON.stringify(removed.mon)} label="${removed.undoLabel}" btn=${removed.undoHeight}px dialog=${removed.dialogOpen}`);
  check(!removed.dialogOpen, 'removing an exercise must not open a confirmation dialog now Undo exists');
  check(removed.mon.length === start.mon.length - 1, 'the exercise was not removed');
  check(/Removed /.test(removed.undoLabel || ''), `the undo strip must name the edit, got "${removed.undoLabel}"`);
  check(removed.undoHeight >= 44, `undo button is ${removed.undoHeight}px, under the 44px target`);

  await page.click('[data-action="b-undo"]');
  await page.waitForTimeout(300);
  const undone = await lifts();
  console.log(`  4C undo    restored=${JSON.stringify(undone.mon)} label=${undone.undoLabel}`);
  check(JSON.stringify(undone.mon) === JSON.stringify(start.mon), 'Undo did not restore the removed exercise');
  check(undone.targets['Bench Press']?.sets === 4 && undone.targets['Bench Press']?.reps === '6',
    'Undo did not restore the removed lift\'s per-exercise target');
  check(undone.undoLabel === null, 'the strip must clear once the undo is used');

  // Wiping a day to rest is the biggest destructive edit — also undoable.
  await page.click('[data-action="b-mark-rest"]');
  await page.waitForTimeout(300);
  const rested = await lifts();
  console.log(`  4C undo    rest=${JSON.stringify(rested.mon)} label="${rested.undoLabel}"`);
  check(!rested.dialogOpen, 'making a rest day must not open a confirmation dialog');
  check(rested.mon.length === 0, 'the day was not cleared');
  check(/rest day/i.test(rested.undoLabel || ''), `expected a rest-day undo label, got "${rested.undoLabel}"`);

  await page.click('[data-action="b-undo"]');
  await page.waitForTimeout(300);
  const restored = await lifts();
  console.log(`  4C undo    afterRestUndo=${JSON.stringify(restored.mon)} title="${restored.monTitle}"`);
  check(JSON.stringify(restored.mon) === JSON.stringify(start.mon), 'Undo did not restore the wiped day');
  check(restored.monTitle === start.monTitle, 'Undo did not restore the day title');

  // The undo is single level and must not survive into an unrelated programme.
  check(errors.length === 0, `browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// Phase 4C — Simple progression: one question instead of a grid, previewed
// before it is written, and reversible after.
{
  const { context, page } = await openEditor(390);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.click('[data-action="b-section"][data-section="progression"]');
  await page.waitForTimeout(200);

  const read = () => page.evaluate(async () => {
    const state = await import('./js/state.js');
    const program = state.getProgramById('prog_browser_editor');
    const mods = program.weeklyVolModifiers;
    return {
      simpleActive: !!document.querySelector('.program-editor__mode-btn.is-active')?.textContent?.includes('Simple'),
      shapes: document.querySelectorAll('[data-action="b-prog-shape"]').length,
      styles: document.querySelectorAll('[data-action="b-prog-style"]').length,
      styleActive: document.querySelector('[data-action="b-prog-style"].is-active')?.dataset.style || '',
      progressionStyle: program.progressionStyle || 'double',
      weekRows: document.querySelectorAll('.program-editor__week').length,
      preview: document.querySelector('.program-editor__shape-preview p')?.textContent?.trim() || '',
      undoShown: !!document.querySelector('[data-action="b-undo"]'),
      mods: JSON.parse(JSON.stringify(mods)),
    };
  });

  const initial = await read();
  console.log(`  4C simple  shapes=${initial.shapes} weekRows=${initial.weekRows} preview="${initial.preview}"`);
  check(initial.simpleActive, 'the progression tab must open on Simple');
  check(initial.shapes === 3, `expected three progression shapes, got ${initial.shapes}`);
  check(initial.styles === 4, `expected four coach progression styles, got ${initial.styles}`);
  check(initial.styleActive === 'double', `default coach style must be double, got ${initial.styleActive}`);
  check(initial.weekRows === 0, 'the per-week grid belongs to Advanced, not Simple');
  check(/sets/.test(initial.preview), `the shape must describe the block it would produce, got "${initial.preview}"`);
  check(!initial.undoShown, 'nothing has been applied yet, so there is nothing to undo');

  // The coach style is a persisted program preference, independent of the
  // weekly volume/intensity block below it.
  await page.click('[data-action="b-prog-style"][data-style="linear"]');
  await page.waitForTimeout(150);
  const styled = await read();
  check(styled.styleActive === 'linear', 'choosing Linear must select it');
  check(styled.progressionStyle === 'linear', 'the coach style must be persisted on the program');
  await page.click('[data-action="b-prog-style"][data-style="double"]');
  await page.waitForTimeout(150);

  // Choosing a shape and a deload cadence PREVIEWS; it must not write.
  await page.click('[data-action="b-prog-shape"][data-shape="volume"]');
  await page.selectOption('[data-action="b-prog-deload"]', '4');
  await page.waitForTimeout(200);
  const previewed = await read();
  console.log(`  4C preview "${previewed.preview}"`);
  check(/deload week/i.test(previewed.preview), `the deload cadence must show in the preview, got "${previewed.preview}"`);
  check(JSON.stringify(previewed.mods) === JSON.stringify(initial.mods),
    'choosing a shape must not write anything until Apply');

  // Apply previews every changed week and confirms before overwriting.
  await page.click('[data-action="b-prog-apply"]');
  await page.waitForSelector('.cmodal-overlay .cmodal', { timeout: 4000 });
  const applyPreview = await page.locator('.cmodal').innerText();
  check(/Changes \d+ week/.test(applyPreview) && /Week 1:/.test(applyPreview)
    && /Logged workouts and history are never changed/.test(applyPreview),
  `bulk apply confirmation previews changed weeks and history safety (${applyPreview.replace(/\s+/g, ' ').slice(0, 100)})`);
  await page.click('.cmodal-overlay [data-cm="ok"]');
  await page.waitForFunction(() => !document.querySelector('.cmodal-overlay'), null, { timeout: 4000 });
  await page.waitForTimeout(250);
  const applied = await read();
  console.log(`  4C applied w1=${JSON.stringify(applied.mods['1'])} w4=${JSON.stringify(applied.mods['4'])} undo=${applied.undoShown}`);
  check(JSON.stringify(applied.mods) !== JSON.stringify(initial.mods), 'Apply did not change the progression');
  check(/deload/i.test(String(applied.mods['4']?.intensityLabel)), 'week 4 should be the deload the preview promised');
  check(applied.undoShown, 'applying a whole block must offer an Undo');

  await page.click('[data-action="b-undo"]');
  await page.waitForTimeout(300);
  const undone = await read();
  console.log(`  4C undone  w1=${JSON.stringify(undone.mods['1'])} w3=${JSON.stringify(undone.mods['3'])}`);
  check(JSON.stringify(undone.mods) === JSON.stringify(initial.mods),
    'Undo must restore the exact progression that was there before');
  check(!undone.undoShown, 'Undo should not remain offered once it has been used');

  // Advanced still owns the per-week grid.
  await page.click('[data-action="b-prog-mode"][data-mode="advanced"]');
  await page.waitForTimeout(200);
  const advanced = await page.evaluate(() => ({
    weekRows: document.querySelectorAll('.program-editor__week').length,
    shapes: document.querySelectorAll('[data-action="b-prog-shape"]').length,
    lowControls: [...document.querySelectorAll('#builderViewContainer button, #builderViewContainer select')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.height < 43; }).length,
  }));
  console.log(`  4C advanced weekRows=${advanced.weekRows} shapes=${advanced.shapes}`);
  check(advanced.weekRows === 4, `Advanced must keep the per-week grid, got ${advanced.weekRows} rows`);
  check(advanced.shapes === 0, 'the shape picker belongs to Simple');
  check(advanced.lowControls === 0, `${advanced.lowControls} progression controls below the 44px target`);
  check(errors.length === 0, `browser errors: ${errors.join(' | ')}`);
  await context.close();
}

// PL6 — "New plan" asks where to start, not for a name before the editor.
{
  const { context, page } = await openEditor(390);
  await page.click('#builderViewContainer [data-action="close-builder"]');
  await page.waitForTimeout(250);
  await page.click('[data-action="open-plans-create-menu"]');
  await page.waitForSelector('.action-menu [data-action="open-create-program"]', { timeout: 4000 });
  await page.click('.action-menu [data-action="open-create-program"]');
  await page.waitForSelector('#plansStartSheet.active', { timeout: 4000 });

  const sheet = await page.evaluate(() => ({
    options: [...document.querySelectorAll('#plansStartSheet [data-start]')].map((el) => el.getAttribute('data-start')),
    nameInput: !!document.querySelector('#plansStartSheet input[type="text"]'),
  }));
  check(sheet.options.join(',') === 'blank,template,routine,copy,import', `the sheet offers every starting point (${sheet.options.join(',')})`);
  check(!sheet.nameInput, 'the sheet must not ask for a name before the editor');

  const before = await page.evaluate(async () => (await import('./js/state.js')).appState.customPrograms.length);
  await page.click('#plansStartSheet [data-start="blank"]');
  await page.waitForSelector('#builderViewContainer .program-editor', { timeout: 5000 });
  const blank = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    const list = state.appState.customPrograms;
    return { count: list.length, name: list[list.length - 1]?.name || '' };
  });
  check(blank.count === before + 1, 'Start blank creates one custom plan');
  check(blank.name === 'New plan', `the new plan opens ready to name inline (${blank.name})`);

  // Copy one of mine duplicates an existing personal plan.
  await page.click('#builderViewContainer [data-action="close-builder"]');
  await page.waitForTimeout(200);
  await page.click('[data-action="open-plans-create-menu"]');
  await page.waitForSelector('.action-menu [data-action="open-create-program"]');
  await page.click('.action-menu [data-action="open-create-program"]');
  await page.waitForSelector('#plansStartSheet.active');
  await page.click('#plansStartSheet [data-start="copy"]');
  await page.waitForSelector('#plansStartCopies [data-copy]', { timeout: 4000 });
  const copiesBefore = await page.evaluate(async () => (await import('./js/state.js')).appState.customPrograms.length);
  await page.click('#plansStartCopies [data-copy]');
  await page.waitForSelector('#builderViewContainer .program-editor', { timeout: 5000 });
  const copiesAfter = await page.evaluate(async () => (await import('./js/state.js')).appState.customPrograms.length);
  check(copiesAfter === copiesBefore + 1, 'Copy one of mine creates one duplicate');
  await context.close();
}

// Existing validation and save-failure honesty survive the identity rewrite.
{
  const { context, page } = await openEditor(390);
  await page.evaluate(() => { const d = /** @type {HTMLDetailsElement|null} */ (document.getElementById('builderPlanDetails')); if (d) d.open = true; });
  await page.fill('#programEditorWeeks', '0');
  await page.press('#programEditorWeeks', 'Tab');
  await page.waitForTimeout(150);
  let weeks = await page.evaluate(async () => (await import('./js/state.js')).getProgramById('prog_browser_editor')?.totalWeeks);
  check(weeks === 12, `an invalid zero length must keep the existing 12-week fallback, got ${weeks}`);

  await page.fill('#programEditorWeeks', '99');
  await page.press('#programEditorWeeks', 'Tab');
  await page.waitForTimeout(150);
  weeks = await page.evaluate(async () => (await import('./js/state.js')).getProgramById('prog_browser_editor')?.totalWeeks);
  check(weeks === 52, `an oversized length must clamp to 52 weeks, got ${weeks}`);

  await page.evaluate(() => {
    window.__pl9SetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem() { throw new Error('quota'); };
  });
  await page.fill('#programEditorTitle', 'Failed save name');
  await page.waitForTimeout(250);
  const failedStatus = await page.$eval('#builderSaveStatus', (element) => element.textContent.trim());
  check(/^Couldn’t save/.test(failedStatus), `a failed local write must say so, got "${failedStatus}"`);
  const failureBanner = await page.evaluate(() => ({
    hidden: /** @type {HTMLElement|null} */ (document.getElementById('builderSaveError'))?.hidden,
    text: document.getElementById('builderSaveError')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    retryHeight: Math.round(document.getElementById('builderRetrySave')?.getBoundingClientRect().height || 0),
  }));
  check(failureBanner.hidden === false && /Not saved yet/.test(failureBanner.text) && /editor only/.test(failureBanner.text),
    `failed save shows a visible unsaved banner with recovery limits (${failureBanner.text.slice(0, 90)})`);
  check(failureBanner.retryHeight >= 44, `Retry save renders at ${failureBanner.retryHeight}px, under 44px`);

  await page.evaluate(() => { Storage.prototype.setItem = window.__pl9SetItem; });
  await page.fill('#programEditorTitle', 'Recovered name');
  await page.waitForTimeout(250);
  const recovered = await page.evaluate(async () => {
    const state = await import('./js/state.js');
    return {
      status: document.getElementById('builderSaveStatus')?.textContent.trim() || '',
      name: state.getProgramById('prog_browser_editor')?.name || '',
    };
  });
  check(recovered.status === 'Saved on this device', `a recovered write must say saved, got "${recovered.status}"`);
  check(recovered.name === 'Recovered name', `the recovered name did not persist (${recovered.name})`);
  console.log(`  validation weeks=12/52 saveFailure="${failedStatus}" recovered="${recovered.status}"`);
  await context.close();
}

// Large text remains usable and does not clip the selected day or preview.
{
  const { context, page } = await openEditor(360, 'html{font-size:24px!important;}');
  const result = await measure(page);
  check(!result.docOverflow, '360px @1.5× font: document has horizontal overflow');
  check(result.clipped === 0, `360px @1.5× font: ${result.clipped} editor elements clip`);
  console.log(`  360px@1.5x overflow=${result.docOverflow} clipped=${result.clipped}`);
  await context.close();
}

// Builder → Exercise settings: the pinned note and reference link show on the
// row, and the sheet is reachable from the builder (not only the cockpit).
{
  const { context, page } = await openEditor(390);
  await openDay(page);
  const row = page.locator('.program-editor__exercise-row').first();
  await row.locator('[data-action="b-row-menu"]').click();
  await page.waitForSelector('.action-menu [data-action="b-exercise-settings"]', { timeout: 4000 });
  await page.click('.action-menu [data-action="b-exercise-settings"]');
  await page.waitForSelector('.exercise-config');
  await page.fill('#exerciseConfigNote', 'Pause at the chest.');
  await page.fill('#exerciseConfigLink', 'https://www.youtube.com/watch?v=abc123');
  await page.click('.exercise-config [data-cm="ok"]');
  await page.waitForTimeout(500);
  const pinned = await page.evaluate(() => ({
    note: document.querySelector('.program-editor__exercise-row .program-editor__exercise-note')?.textContent.trim() || '',
    link: document.querySelector('.program-editor__exercise-row .program-editor__exercise-link')?.getAttribute('href') || '',
    label: document.querySelector('.program-editor__exercise-row .program-editor__exercise-link')?.textContent.trim() || '',
    sheetOpen: !!document.querySelector('.exercise-config'),
  }));
  console.log(`  builder pinned note=${JSON.stringify(pinned.note)} link=${JSON.stringify(pinned.link)} label=${JSON.stringify(pinned.label)}`);
  check(pinned.note === 'Pause at the chest.', 'the builder row does not show the pinned exercise note');
  check(pinned.link === 'https://www.youtube.com/watch?v=abc123', 'the builder row does not show the reference link');
  check(pinned.label === 'Watch on YouTube', 'the builder link label does not name the destination');
  check(!pinned.sheetOpen, 'the exercise settings sheet did not close after Save');
  await context.close();
}

// V1-TARGET-SHEET-200: the target sheet keeps its header/close/actions visible
// and stacks fields at 320px/200% with unclipped placeholders and scrollable body.
for (const width of [320, 390]) {
  const { context, page } = await openEditor(width, 'html{font-size:200%!important;}');
  await openDay(page);
  await page.click('#builderViewContainer [data-action="b-lift-target"]');
  await page.waitForSelector('#builderTargetSheet.active', { timeout: 4000 });
  // Let the managed-modal entry transform finish before measuring the 44px
  // close target and layout boxes.
  await page.waitForTimeout(380);
  const targetLayout = await page.evaluate(() => {
    const root = document.getElementById('builderTargetSheet');
    const sheet = root.querySelector('.program-editor__target-sheet');
    const body = root.querySelector('.program-editor__target-body');
    const grid = root.querySelector('.program-editor__target-grid');
    const title = document.getElementById('builderTargetTitle');
    const close = root.querySelector('[data-action="b-close-target"]');
    const actions = root.querySelector('.program-editor__target-actions');
    const rect = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height } : null;
    };
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const inputMeasures = [...root.querySelectorAll('.program-editor__target-grid input')].map((input) => {
      const style = getComputedStyle(input);
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const needed = ctx.measureText(input.placeholder || '').width;
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 2;
      const available = input.clientWidth - padding;
      return { id: input.id, placeholder: input.placeholder, needed: Math.round(needed), available: Math.round(available), fits: needed <= available + 1 };
    });
    const labels = [...root.querySelectorAll('.program-editor__target-grid label')].map(rect);
    return {
      viewport: { w: innerWidth, h: innerHeight },
      sheet: rect(sheet), body: rect(body), title: rect(title), close: rect(close), actions: rect(actions),
      titleText: title?.textContent?.trim() || '',
      gridColumns: getComputedStyle(grid).gridTemplateColumns,
      labels,
      singleColumn: labels.length > 1 && labels.every((label, index) => index === 0 || label.top >= labels[index - 1].bottom - 1),
      inputMeasures,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyScrollHeight: body?.scrollHeight || 0,
      bodyClientHeight: body?.clientHeight || 0,
      initialBodyScrollTop: body?.scrollTop || 0,
      closeSize: rect(close)?.height || 0,
    };
  });
  check(targetLayout.titleText === 'Bench Press', `${width}px @200% target: title missing (${targetLayout.titleText})`);
  check(targetLayout.sheet && targetLayout.sheet.top >= -1 && targetLayout.sheet.bottom <= targetLayout.viewport.h + 1,
    `${width}px @200% target: sheet leaves the viewport (${JSON.stringify(targetLayout.sheet)} in ${targetLayout.viewport.h})`);
  check(targetLayout.title && targetLayout.title.top >= 0 && targetLayout.title.bottom <= targetLayout.viewport.h,
    `${width}px @200% target: title not visible on open`);
  check(targetLayout.closeSize >= 44 && targetLayout.close && targetLayout.close.right <= targetLayout.viewport.w + 1
    && targetLayout.close.top >= 0 && targetLayout.close.bottom <= targetLayout.viewport.h,
    `${width}px @200% target: close control not reachable/44px (${targetLayout.closeSize})`);
  check(targetLayout.actions && targetLayout.actions.top >= 0 && targetLayout.actions.bottom <= targetLayout.viewport.h + 1,
    `${width}px @200% target: actions are not visible in the sheet frame`);
  check(targetLayout.singleColumn, `${width}px @200% target: fields did not stack single-column (${targetLayout.gridColumns})`);
  const clipped = targetLayout.inputMeasures.filter((entry) => !entry.fits);
  check(clipped.length === 0, `${width}px @200% target: placeholder clips (${clipped.map((c) => `${c.placeholder}:${c.needed}>${c.available}`).join(',')})`);
  check(targetLayout.overflowX <= 0, `${width}px @200% target: horizontal overflow`);
  check(targetLayout.initialBodyScrollTop === 0, `${width}px @200% target: body opens scrolled (${targetLayout.initialBodyScrollTop})`);
  // Scroll the middle region to reach the hint, close and reopen: the header stays put and body resets.
  await page.evaluate(() => {
    const body = document.querySelector('.program-editor__target-body');
    body.scrollTop = body.scrollHeight;
  });
  const scrolledHeader = await page.evaluate(() => {
    const title = document.getElementById('builderTargetTitle').getBoundingClientRect();
    const actions = document.querySelector('.program-editor__target-actions').getBoundingClientRect();
    return { titleTop: title.top, actionsBottom: actions.bottom, viewportH: innerHeight };
  });
  check(scrolledHeader.titleTop >= 0 && scrolledHeader.actionsBottom <= scrolledHeader.viewportH + 1,
    `${width}px @200% target: header/actions move with body scroll`);
  await page.click('[data-action="b-close-target"]');
  await page.waitForFunction(() => !document.getElementById('builderTargetSheet')?.classList.contains('active'));
  await page.click('#builderViewContainer [data-action="b-lift-target"]');
  await page.waitForSelector('#builderTargetSheet.active', { timeout: 4000 });
  const reopenedScroll = await page.evaluate(() => document.querySelector('.program-editor__target-body')?.scrollTop || 0);
  check(reopenedScroll === 0, `${width}px @200% target: reopen starts scrolled (${reopenedScroll})`);
  console.log(`  ${width}px @200% target sheet h=${Math.round(targetLayout.sheet?.height || 0)} close=${Math.round(targetLayout.closeSize)} stacked=${targetLayout.singleColumn} bodyScroll=${targetLayout.bodyScrollHeight}/${targetLayout.bodyClientHeight} placeholders=${targetLayout.inputMeasures.map((m) => m.fits).join('/')}`);
  await page.click('[data-action="b-close-target"]');
  await context.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error('\nFAIL — program editor browser regressions:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('\nPASS — program editor is compact, mobile-safe, searchable and prescription-accurate.');
