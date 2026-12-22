// =============================================================================
// TI4 — the lighter-week action's wiring
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the router builds the evidence preview, writes once and offers Undo', () => {
  const app = read('js/app.js');
  assert.match(app, /action === 'open-lighter-week'/);
  assert.match(app, /evaluateLighterWeek\(model, \{ program, state: appState \}\)/);
  assert.match(app, /buildLighterWeekPreview\(program, lighter\.nextWeek/);
  assert.match(app, /applyLighterWeekPreview\(program, preview, \{ state: appState \}\)/);
  assert.match(app, /saveStateToLocalStorage\(true\)/);
  assert.match(app, /showUndo\(/);
  assert.match(app, /Lighter week saved for week/);
  assert.match(app, /This week changed\. Review the updated plan before applying\./);
  assert.match(app, /This week is no longer available to change\./);
  assert.match(app, /Couldn’t save the lighter week\. Your plan is unchanged\./);
  assert.match(app, /Couldn’t undo the lighter week\. Your saved plan is unchanged\./);
  assert.match(app, /isTargetWeekTouched\(appState, applied\.week\)/);
  assert.doesNotMatch(app, /apply-block-deload|applyBlockDeload|markWeekDeload/);
});

test('TI4 uses the shared effort validator and the real nested target-week check', () => {
  const review = read('js/analytics/block-review.js');
  const lighter = read('js/analytics/lighter-week.js');
  const transaction = read('js/analytics/block-deload.js');
  assert.match(review, /progressionEffortReading/);
  assert.match(review, /liftCohorts/);
  assert.doesNotMatch(review, /ratedEffort|effortForSet|candidate\.delta < existing\.delta/);
  assert.match(lighter, /model\.liftCohorts/);
  assert.match(lighter, /candidate\.decline > existing\.decline/);
  assert.match(review, /explicitlyFinishedForSlot/);
  assert.match(review, /explicit: row\.explicitFinished === true/);
  assert.match(lighter, /row\.explicitFinished === true/);
  assert.match(lighter, /entry\.explicit !== true/);
  assert.doesNotMatch(lighter, /ratedEffort/);
  assert.match(lighter, /week\.lifts\[day\]\[exercise\]/);
  assert.match(transaction, /isTargetWeekTouched\(state, preview\.week\)/);
});

test('the transaction uses liftTarget once and changes only the label', () => {
  const module = read('js/analytics/block-deload.js');
  assert.match(module, /liftTarget\(/);
  assert.match(module, /intensityLabel: 'Deload week'/);
  assert.doesNotMatch(module, /markWeekDeload/);
  assert.match(module, /applyLighterWeekPreview/);
});

test('the Block Review offers the evidence action, not the old direct label', () => {
  const view = read('js/analytics/views/view-block-review.js');
  assert.match(view, /data-action="open-lighter-week"/);
  assert.match(view, /Review a lighter week/);
  assert.match(view, /evaluateLighterWeek/);
  assert.doesNotMatch(view, /data-action="apply-block-deload"|Deload week \$\{model\.nextWeek\}/);
});

test('the retired Home advisory and direct mutation are gone; the warning remains', () => {
  const home = read('js/home.js');
  const html = read('index.html');
  const destinations = read('js/navigation/destinations.js');
  assert.doesNotMatch(home, /homeDeloadSuggestionCard|shouldSuggestDeload|homeOvertrainingDeload/);
  assert.doesNotMatch(html, /homeDeloadSuggestionCard|homeOvertrainingDeload|execute-deload-week|close-deload-modal/);
  assert.doesNotMatch(destinations, /'execute-deload-week'|'close-deload-modal'/);
  assert.match(html, /homeOvertrainingCard/);
  assert.match(home, /renderOvertrainingCard/);
  assert.match(html, /ack-overtraining/);
  assert.match(destinations, /'open-lighter-week': 'sheet\/lighter-week'/);
  assert.match(destinations, /'close-lighter-week'/);
  assert.match(destinations, /'apply-lighter-week'/);
});

test('the preview sheet is a managed modal with one apply and a keep action', () => {
  const html = read('index.html');
  assert.match(html, /id="lighterWeekSheet"[^>]*data-modal-root[^>]*data-modal-close-action="close-lighter-week"/);
  assert.match(html, /data-action="apply-lighter-week"/);
  assert.match(html, /Keep my plan/);
  const view = read('js/analytics/views/view-lighter-week.js');
  assert.match(view, /Show all \$\{evidence\.length\} lifts/);
  assert.match(view, /This week is no longer available to change\./);
  assert.match(view, /apply\.dataset\.action = 'close-lighter-week'/);
});
