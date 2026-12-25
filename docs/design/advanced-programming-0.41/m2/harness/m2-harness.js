// M2 Advanced Set Programming isolated interactive harness — synthetic data only.
// Pure local preview: no production storage, network, schema activation or app imports.
import { applyStudio3Tokens, normalizeStudio3Prefs, STUDIO3_ACCENTS } from '../../../../../js/theme/tokens.studio3.js';
import {
  applySetPlanOperation, prepareSetPlanForSave, validateSetPlanDraft, cloneSetPlan,
  createDeterministicIdFactory, SET_PLAN_TEMPLATES,
} from '../src/set-plan-authoring.js';
import {
  expandSetPlanForPreview, formatRepTarget, formatLoadSummary, CLASS_LABELS,
} from '../src/set-plan-expansion.js';
import { buildPlanJsonV3, parsePlanJson, planJsonPreviewLines } from '../src/set-plan-json.js';
import {
  LOAD_TARGET_KINDS, effortFormValues, formatEffortForDisplay, loadFormValues,
  repTargetToForm, segmentFormValuesFor, segmentPatchFromForm, setFormValuesFor,
  setPatchFromForm, switchEffortInputMode, blockFormValuesFor, blockPatchFromForm,
  GROUP_KINDS, POLICY_PRESETS,
} from '../src/set-plan-fields.js';
import { M2_EXAMPLES, buildM2Example, createEmptySetPlanExample } from '../src/examples.js';

const params = new URLSearchParams(location.search);
const SCREENS = [
  ['examples', 'Examples'], ['builder', 'Set plan builder'], ['preview', 'Workout preview'], ['json', 'Plan JSON'],
];
const STRUCTURES = new Set(['drop', 'restPause', 'myoRep', 'cluster']);
const LOAD_KIND_LABELS = Object.freeze({
  absolute: 'Absolute kg', trainingMaxPercent: '% of training max', oneRmPercent: '% of 1RM',
  percentOfSet: '% of set', relativeToSet: 'Relative to set (± kg / %)', bodyweight: 'Bodyweight',
  addedLoad: 'Added load', assisted: 'Assisted', banded: 'Banded', previous: 'Previous load',
  unspecified: 'Unspecified / inherited', inherited: 'Inherit from parent set',
});
const EXAMPLE_IDS = new Set([...M2_EXAMPLES.map((item) => item.id), 'empty']);
const ACCENTS = [...STUDIO3_ACCENTS.map((item) => item.id), 'custom'];
const DAY = 'mon';

const state = {
  screen: SCREENS.some(([id]) => id === params.get('screen')) ? params.get('screen') : 'builder',
  exampleId: EXAMPLE_IDS.has(params.get('example')) ? params.get('example') : 'bench-top-backoff',
  theme: params.get('theme') === 'light' ? 'light' : (params.get('theme') === 'amoled' || params.get('theme') === 'black') ? 'amoled' : 'dark',
  accent: ACCENTS.includes(params.get('accent')) ? params.get('accent') : 'teal',
  customHex: /^#[0-9a-fA-F]{6}$/.test(params.get('customHex') || '') ? params.get('customHex') : '#d946ef',
  surface: params.get('surface') === 'tinted' ? 'tinted' : 'neutral',
  scale: Number(params.get('scale') || 100) === 200 ? 200 : 100,
  reduced: params.get('reduced') === '1',
  chrome: params.get('chrome') !== '0',
  demo: params.get('demo') || null,
  toast: '',
  toastTone: 'accent',
  selectedBlockId: null,
  expandedSetId: params.get('details') === '1' ? 'first' : (params.get('expand') || null),
  formValues: null,
  formEffortMode: 'rir',
  formIssues: [],
  blockEditing: false,
  blockIssues: [],
  segmentIssues: {},
  segmentDrafts: {},
  actionIssues: [],
  importText: '',
  importResult: null,
  importDraftApplied: false,
  undoStack: [],
  savedOnce: false,
  customTitle: null,
};

let example = null;
let savedPlan = null;
let draftPlan = null;
let idFactory = null;
let demoInvalidSetId = null;

function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function attr(value) { return esc(value); }
function fmtRest(sec) {
  if (sec == null) return 'Inherits rest';
  if (Number(sec) === 0) return 'No timer';
  const n = Number(sec);
  return `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`;
}
function roleLabel(set) {
  if (set.class === 'warmup') return 'Warm-up · not anchor';
  if (set.progressionRole) {
    const labels = { anchor: 'Anchor', support: 'Support', volumeOnly: 'Volume only', notEligible: 'Not used' };
    return labels[set.progressionRole] || set.progressionRole;
  }
  if (STRUCTURES.has(set.class) || set.class === 'backoff') return 'Support';
  return 'Anchor';
}
function humanLoadSummary(set, block) {
  const load = set?.load || null;
  if (load && (load.kind === 'percentOfSet' || load.kind === 'relativeToSet')) {
    const ref = (block?.sets || []).find((candidate) => candidate.setId === load.refSetId);
    if (ref) {
      const refLabel = ref.class === 'top' ? 'top set' : ref.class === 'backoff' ? 'back-off' : `${(CLASS_LABELS[ref.class] || ref.class).toLowerCase()} set`;
      return formatLoadSummary({ ...load, refSetId: refLabel }, null);
    }
  }
  return formatLoadSummary(load, null);
}
function currentBlock() {
  const blocks = draftPlan?.days?.[DAY] || [];
  return blocks.find((block) => block.blockId === state.selectedBlockId) || blocks[0] || null;
}
function blockLabelFor(plan, block) {
  const dayBlocks = plan?.days?.[DAY] || [];
  const count = dayBlocks.filter((item) => item.exerciseId === block.exerciseId).length;
  if (count <= 1) return block.exerciseName;
  const index = dayBlocks.filter((item) => item.exerciseId === block.exerciseId).findIndex((item) => item.blockId === block.blockId) + 1;
  return `${block.exerciseName} · Block ${index}`;
}
function resolveExpandedId() {
  if (state.expandedSetId === 'first') {
    const first = currentBlock()?.sets?.[0];
    state.expandedSetId = first?.setId || null;
  }
  return state.expandedSetId;
}
function currentSet() {
  return currentBlock()?.sets?.find((set) => set.setId === state.expandedSetId) || null;
}

function loadExampleState(id, options = {}) {
  state.exampleId = EXAMPLE_IDS.has(id) ? id : 'bench-top-backoff';
  example = state.exampleId === 'empty' ? createEmptySetPlanExample() : buildM2Example(state.exampleId);
  state.customTitle = null;
  savedPlan = clone(example.plan);
  draftPlan = clone(example.plan);
  demoInvalidSetId = null;
  if (state.demo === 'validation') {
    const sets = draftPlan.days?.mon?.[0]?.sets || [];
    const target = sets[sets.length - 1];
    if (target) {
      target.tempo = 'bad-tempo';
      demoInvalidSetId = target.setId;
    }
  }
  idFactory = createDeterministicIdFactory(`ui${state.exampleId}`);
  state.selectedBlockId = draftPlan.days?.[DAY]?.[0]?.blockId || null;
  const firstSetId = currentBlock()?.sets?.[0]?.setId || null;
  state.expandedSetId = options.expandedSetId ?? (params.get('details') === '1' ? firstSetId : (params.get('expand') || null));
  state.formValues = null;
  state.formIssues = [];
  state.blockEditing = false;
  state.blockIssues = [];
  state.segmentIssues = {};
  state.segmentDrafts = {};
  state.actionIssues = [];
  state.undoStack = [];
  state.toast = '';
  state.savedOnce = false;
  state.importDraftApplied = false;
  state.importResult = null;
  if (state.screen === 'json' || params.get('import')) {
    const payload = params.get('import') || 'legacy';
    state.importText = importPayload(payload);
    if (params.get('validateImport') === '1' || params.get('import')) {
      state.importResult = parsePlanJson(state.importText, { idFactory: createDeterministicIdFactory('importui') });
    }
  }
}

function importPayload(kind) {
  if (kind === 'invalid') return '{"format":"openhybrid-plan","version":3,"plan":';
  if (kind === 'newer') return JSON.stringify({ format: 'openhybrid-plan', version: 99, plan: { name: 'Future plan', totalWeeks: 1 } }, null, 2);
  if (kind === 'current') {
    const built = buildPlanJsonV3(example?.program || buildM2Example('bench-top-backoff').program, { exportedAt: '2026-12-20T00:00:00.000Z' });
    return built.json || '';
  }
  if (kind === 'dirty') {
    const clean = buildPlanJsonV3(buildM2Example('bench-top-backoff').program, { exportedAt: '2026-12-20T00:00:00.000Z' });
    const parsed = JSON.parse(clean.json);
    parsed.envelopeExtra = true;
    parsed.plan.unknownPayload = 'ignored';
    parsed.plan.prescriptionPlan.days.mon[0].unknownBlock = 'ignored';
    parsed.plan.prescriptionPlan.days.mon[0].sets[0].note = '<b>Sanitized</b> synthetic note';
    return JSON.stringify(parsed, null, 2);
  }
  return JSON.stringify({
    format: 'openhybrid-plan', version: 2, exportedAt: '2026-12-20T00:00:00.000Z', envelopeExtra: 'demo only',
    plan: {
      name: '  Synthetic Legacy Bench  ', totalWeeks: 200, extraLegacyField: 'ignored with report',
      days: { mon: { title: 'Push', lifts: ['Barbell Bench Press'], extraDayField: true } },
      prescriptions: { mon: { 'Barbell Bench Press': { sets: 3, reps: '5', weight: 100, restSec: 120 } } },
      weeklyVolModifiers: { 1: { sets: 3, reps: '5' } },
    },
  }, null, 2);
}

function applyAppearance() {
  const mode = state.theme === 'light' ? 'light' : state.theme === 'amoled' ? 'black' : 'dark';
  const prefs = normalizeStudio3Prefs({
    appearance: { mode, accent: state.accent === 'custom' ? 'custom' : state.accent, customHex: state.customHex, surfaceStyle: state.surface },
  });
  applyStudio3Tokens(document.documentElement, prefs, { resolvedMode: mode });
  document.documentElement.dataset.amoled = state.theme === 'amoled' ? 'true' : 'false';
  document.documentElement.dataset.largeText = state.scale === 200 ? 'true' : 'false';
  document.documentElement.dataset.reducedMotion = state.reduced ? 'true' : 'false';
  document.documentElement.style.fontSize = `${state.scale === 200 ? 32 : 16}px`;
}

function setToast(message, tone = 'accent') {
  state.toast = message;
  state.toastTone = tone;
}

function programFromDraft() {
  return {
    ...example.program,
    name: state.customTitle || example.program.name,
    prescriptionPlan: draftPlan,
  };
}

function validationState() {
  return validateSetPlanDraft(draftPlan);
}

function rememberUndo() {
  state.undoStack.push(clone(draftPlan));
  if (state.undoStack.length > 30) state.undoStack.shift();
}

function runOperation(operation, successMessage = 'Updated in preview') {
  const result = applySetPlanOperation(draftPlan, operation, { idFactory });
  if (!result.ok) {
    state.actionIssues = result.issues;
    return result;
  }
  rememberUndo();
  draftPlan = result.plan;
  state.actionIssues = [];
  state.savedOnce = false;
  state.toast = successMessage;
  state.toastTone = 'accent';
  return result;
}

function issueMarkup(issues) {
  if (!issues?.length) return '';
  return `<div class="m2-callout m2-callout--danger" role="alert"><strong>${issues.length} issue${issues.length === 1 ? '' : 's'} to resolve</strong><ul class="m2-issue-list">${issues.slice(0, 8).map((issue) => `<li><strong>${esc(issue.code)}</strong>: ${esc(issue.message)}${issue.setId ? ` · set ${esc(issue.setId)}` : ''}</li>`).join('')}</ul></div>`;
}

function topbarHTML() {
  if (!state.chrome) return '';
  const options = (items, current) => items.map(([value, label]) => `<option value="${attr(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
  return `<header class="proto-bar m2-topbar" role="region" aria-label="M2 preview controls">
    <span class="m2-topbar__brand">openHybrid · M2</span>
    <span class="m2-topbar__note">Synthetic set-plan preview · not shipped · no writes</span>
    <span class="m2-topbar__spacer"></span>
    <select aria-label="Screen" data-ui="screen">${options(SCREENS, state.screen)}</select>
    <select aria-label="Example" data-ui="example">${options([...M2_EXAMPLES.map((item) => [item.id, item.title]), ['empty', 'Empty set plan']], state.exampleId)}</select>
    <select aria-label="Theme" data-ui="theme">${options([['light', 'Light'], ['dark', 'Studio dark'], ['amoled', 'AMOLED']], state.theme)}</select>
    <select aria-label="Accent" data-ui="accent">${options(STUDIO3_ACCENTS.map((item) => [item.id, item.name]).concat([['custom', 'Custom accent']]), state.accent)}</select>
    ${state.accent === 'custom' ? `<input type="color" aria-label="Custom accent colour" value="${attr(state.customHex)}" data-ui="customHex">` : ''}
    <select aria-label="Surface style" data-ui="surface">${options([['neutral', 'Neutral surfaces'], ['tinted', 'Subtle tint']], state.surface)}</select>
    <button type="button" data-action="toggle-scale" aria-pressed="${state.scale === 200}">${state.scale === 200 ? 'Text 200%' : 'Text 100%'}</button>
    <button type="button" data-action="toggle-reduced" aria-pressed="${state.reduced}">Reduced motion</button>
  </header>`;
}

function pageHeader(title, eyebrow = 'Advanced set programming', description = '') {
  return `<div class="m2-page-head">
    <p class="eyebrow">${esc(eyebrow)}</p>
    <h1>${esc(title)}</h1>
    ${description ? `<p class="m2-small m2-muted">${esc(description)}</p>` : ''}
  </div>`;
}

function toastHTML() {
  if (!state.toast) return '';
  return `<div class="m2-toast" role="status" aria-live="polite">${esc(state.toast)}</div>`;
}

function examplesScreen() {
  const items = [
    {
      id: 'empty', title: 'New set plan (empty draft)', structure: 'No sets yet',
      summary: 'Starts empty; Save stays disabled until a valid set is added from a template or Add set.',
      tags: ['Empty draft', 'Validation'],
    },
    ...M2_EXAMPLES,
  ];
  return `<div class="m2-main">
    ${pageHeader('Advanced Set Programming', 'M2 isolated authoring harness', 'Synthetic plans only. Set structure stays independent from progression method; advanced controls open through “Set plan”.')}
    ${toastHTML()}
    <div class="m2-callout m2-callout--accent" role="note"><strong>Studio 3.0 native · progressive disclosure.</strong> Ordinary sets × reps is unchanged. Open a plan to author per-set loads, ranges, top/back-off structures, drop/rest-pause/myo/cluster segments, percentages, warm-ups, AMRAP/failure, timed/distance and repeated blocks.</div>
    <section class="m2-card" aria-labelledby="examplesTitle" style="margin-top:.85rem">
      <h2 id="examplesTitle">Genuine synthetic authoring examples</h2>
      <p class="m2-small m2-muted">Every example is deterministic, local and fictional. Open authoring, read-only materialisation preview or portable plan JSON.</p>
      <div class="m2-example-list">
        ${items.map((item) => `<div class="m2-example-row">
          <div class="m2-basis-full">
            <div class="m2-example-title">${esc(item.title)}</div>
            <div class="m2-example-sub">${esc(item.structure)} · ${esc(item.summary || '')}</div>
            <div class="m2-chip-row" style="margin-top:.4rem">${(item.tags || []).map((tag) => `<span class="m2-chip">${esc(tag)}</span>`).join('')}</div>
          </div>
          <div class="m2-row-wrap">
            <button type="button" class="m2-btn m2-btn--primary" data-action="open-example" data-screen="builder" data-example="${attr(item.id)}">Author set plan</button>
            <button type="button" class="m2-btn" data-action="open-example" data-screen="preview" data-example="${attr(item.id)}">Preview workout</button>
            <button type="button" class="m2-btn" data-action="open-example" data-screen="json" data-example="${attr(item.id)}">Plan JSON</button>
          </div>
        </div>`).join('')}
      </div>
    </section>
    <p class="m2-footer-note">All names, loads and notes are synthetic. Nothing is persisted; no production route, schema v24 write, workout execution or progression engine is connected.</p>
  </div>`;
}

function setFormValuesFromSet(set, effortMode = state.formEffortMode || 'rir') {
  return setFormValuesFor(set, { effortMode });
}

function ensureFormValues() {
  const set = currentSet();
  if (!set) { state.formValues = null; return; }
  if (!state.formValues || state.formValues._setId !== set.setId) {
    state.formEffortMode = state.formEffortMode === 'rpe' ? 'rpe' : 'rir';
    state.formValues = { _setId: set.setId, ...setFormValuesFromSet(set, state.formEffortMode) };
    state.formIssues = [];
  }
}

function loadKindSelectHTML(values, fieldAttr = 'data-form-field', allowInherited = false) {
  const kinds = allowInherited ? ['inherited', ...LOAD_TARGET_KINDS.filter((kind) => kind !== 'unspecified')] : LOAD_TARGET_KINDS;
  return `<select class="m2-select" ${fieldAttr}="loadKind" aria-label="Load target kind">${kinds.map((kind) => `<option value="${kind}"${(values.loadKind || (allowInherited ? 'inherited' : 'unspecified')) === kind ? ' selected' : ''}>${esc(kind === 'inherited' ? 'Inherit from parent set' : (LOAD_KIND_LABELS[kind] || kind))}</option>`).join('')}</select>`;
}

function loadFieldsHTML(values, { refs = [], fieldAttr = 'data-form-field', allowInherited = false } = {}) {
  const kind = values.loadKind || (allowInherited ? 'inherited' : 'unspecified');
  const name = (field) => `${fieldAttr}="${attr(field)}"`;
  const refOptions = (current) => `<option value="">Choose set</option>${refs.map((candidate) => `<option value="${attr(candidate.setId)}"${candidate.setId === current ? ' selected' : ''}>${esc(CLASS_LABELS[candidate.class] || candidate.class)} · ${esc(candidate.setId)}</option>`).join('')}`;
  if (kind === 'absolute' || kind === 'addedLoad') {
    return `<label class="m2-field"><span>${kind === 'absolute' ? 'Load (kg)' : 'Added load (kg)'}</span><input class="m2-input" inputmode="decimal" ${name('loadKg')} value="${attr(values.loadKg)}" aria-label="${kind === 'absolute' ? 'Load kg' : 'Added load kg'}"></label>`;
  }
  if (kind === 'trainingMaxPercent') {
    return `<label class="m2-field"><span>% of training max</span><input class="m2-input" inputmode="decimal" ${name('loadPercent')} value="${attr(values.loadPercent)}" aria-label="Percent training max"></label>
      <label class="m2-field"><span>Training max ID (optional)</span><input class="m2-input" ${name('loadTrainingMaxId')} value="${attr(values.loadTrainingMaxId)}" placeholder="tm_…" aria-label="Training max ID"></label>`;
  }
  if (kind === 'oneRmPercent') {
    return `<label class="m2-field"><span>% of 1RM</span><input class="m2-input" inputmode="decimal" ${name('loadPercent')} value="${attr(values.loadPercent)}" aria-label="Percent of 1RM"></label>`;
  }
  if (kind === 'percentOfSet') {
    return `<label class="m2-field"><span>% of set</span><input class="m2-input" inputmode="decimal" ${name('loadPercent')} value="${attr(values.loadPercent)}" aria-label="Percent of set"></label>
      <label class="m2-field"><span>Reference set</span><select class="m2-select" ${name('loadRefSetId')} aria-label="Reference set">${refOptions(values.loadRefSetId)}</select></label>`;
  }
  if (kind === 'relativeToSet') {
    return `<label class="m2-field"><span>Relative to set</span><select class="m2-select" ${name('loadRefSetId')} aria-label="Relative reference set">${refOptions(values.loadRefSetId)}</select></label>
      <label class="m2-field"><span>Offset type</span><select class="m2-select" ${name('loadRelativeMode')} aria-label="Relative offset type"><option value="kg"${values.loadRelativeMode !== 'percent' ? ' selected' : ''}>± kg</option><option value="percent"${values.loadRelativeMode === 'percent' ? ' selected' : ''}>± %</option></select></label>
      <label class="m2-field"><span>Offset</span><input class="m2-input" inputmode="decimal" ${name('loadRelativeValue')} value="${attr(values.loadRelativeValue)}" aria-label="Relative offset value"></label>`;
  }
  if (kind === 'assisted') {
    return `<label class="m2-field"><span>Assist (kg, optional)</span><input class="m2-input" inputmode="decimal" ${name('loadAssistKg')} value="${attr(values.loadAssistKg)}" aria-label="Assist kg"></label>
      <label class="m2-field"><span>Band (alternative)</span><select class="m2-select" ${name('loadBand')} aria-label="Assist band"><option value="">None</option>${['L', 'M', 'H'].map((band) => `<option value="${band}"${values.loadBand === band ? ' selected' : ''}>Band ${band}</option>`).join('')}</select></label>`;
  }
  if (kind === 'banded') {
    return `<label class="m2-field"><span>Band</span><select class="m2-select" ${name('loadBand')} aria-label="Band"><option value="">None</option>${['L', 'M', 'H'].map((band) => `<option value="${band}"${values.loadBand === band ? ' selected' : ''}>Band ${band}</option>`).join('')}</select></label>
      <label class="m2-field"><span>Resistance (kg, optional)</span><input class="m2-input" inputmode="decimal" ${name('loadResistanceKg')} value="${attr(values.loadResistanceKg)}" aria-label="Band resistance kg"></label>`;
  }
  if (kind === 'previous') {
    return `<label class="m2-field"><span>Previous-load fallback</span><select class="m2-select" ${name('loadFallback')} aria-label="Previous load fallback"><option value="unspecified"${values.loadFallback !== 'bodyweight' ? ' selected' : ''}>Unspecified</option><option value="bodyweight"${values.loadFallback === 'bodyweight' ? ' selected' : ''}>Bodyweight</option></select></label>`;
  }
  if (kind === 'bodyweight') return '<p class="m2-small m2-muted">Bodyweight only — no external load field.</p>';
  if (kind === 'inherited') return '<p class="m2-small m2-muted">Inherits the parent set load at materialisation; override below only if this segment differs.</p>';
  return '<p class="m2-small m2-muted">Load unspecified — resolve from context or an explicit target before relying on it.</p>';
}

function repsFieldsHTML(values, fieldAttr = 'data-form-field') {
  const kind = values.repsKind || 'fixed';
  const name = (field) => `${fieldAttr}="${attr(field)}"`;
  const options = [['fixed', 'Fixed reps'], ['range', 'Rep range'], ['amrap', 'AMRAP'], ['legacy', 'Legacy text']];
  return `<label class="m2-field"><span>Rep target</span><select class="m2-select" ${name('repsKind')} aria-label="Rep target kind">${options.map(([value, label]) => `<option value="${value}"${kind === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    ${kind === 'fixed' ? `<label class="m2-field"><span>Reps</span><input class="m2-input" inputmode="numeric" ${name('reps')} value="${attr(values.reps)}" aria-label="Reps"></label>` : ''}
    ${kind === 'range' ? `<label class="m2-field"><span>Min reps</span><input class="m2-input" inputmode="numeric" ${name('repsMin')} value="${attr(values.repsMin)}" aria-label="Min reps"></label><label class="m2-field"><span>Max reps</span><input class="m2-input" inputmode="numeric" ${name('repsMax')} value="${attr(values.repsMax)}" aria-label="Max reps"></label>` : ''}
    ${kind === 'amrap' ? `<label class="m2-field"><span>Minimum reps</span><input class="m2-input" inputmode="numeric" ${name('repsMin')} value="${attr(values.repsMin)}" aria-label="AMRAP min reps"></label><label class="m2-field"><span>Cap (optional)</span><input class="m2-input" inputmode="numeric" ${name('repsCap')} value="${attr(values.repsCap)}" aria-label="AMRAP cap"></label>` : ''}
    ${kind === 'legacy' ? `<label class="m2-field"><span>Legacy rep text</span><input class="m2-input" maxlength="24" ${name('repsText')} value="${attr(values.repsText)}" aria-label="Legacy rep text"></label>` : ''}`;
}

function structureOptionsHTML(values) {
  return `<div class="m2-grid-3" style="margin-top:.45rem">
    <label class="m2-field"><span>Drop mode</span><select class="m2-select" data-form-field="structureDropMode" aria-label="Drop mode"><option value="">Default</option>${[['percentOfParent', 'Percent of parent'], ['absolute', 'Absolute'], ['ladderStep', 'Ladder step']].map(([value, label]) => `<option value="${value}"${values.structureDropMode === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <label class="m2-field"><span>Rest-pause seconds</span><input class="m2-input" inputmode="numeric" data-form-field="structureRestPauseSeconds" value="${attr(values.structureRestPauseSeconds)}" aria-label="Rest-pause seconds"></label>
    <label class="m2-field"><span>Myo mini-set target</span><input class="m2-input" inputmode="numeric" data-form-field="structureMyoMiniSetTarget" value="${attr(values.structureMyoMiniSetTarget)}" aria-label="Myo mini-set target"></label>
    <label class="m2-field"><span>Cluster rest (s)</span><input class="m2-input" inputmode="numeric" data-form-field="structureClusterRestSec" value="${attr(values.structureClusterRestSec)}" aria-label="Cluster rest seconds"></label>
    <label class="m2-field"><span>Cluster reps per segment</span><input class="m2-input" data-form-field="structureClusterRepsPerSegment" value="${attr(values.structureClusterRepsPerSegment)}" placeholder="3, 3, 3" aria-label="Cluster reps per segment"></label>
  </div>`;
}

function segmentEditorHTML(segment, index, setId, parentShape = 'reps', block = null) {
  const draft = state.segmentDrafts?.[segment.segmentId] || {};
  const v = { ...segmentFormValuesFor(segment, parentShape), ...draft };
  const mismatch = state.segmentIssues?.[segment.segmentId];
  const refs = block?.sets || [];
  return `<div class="m2-segment-row" data-segment-id="${attr(segment.segmentId)}" data-set-id="${attr(setId)}" data-segment-index="${index}">
    <div class="m2-between">
      <strong>Segment ${index + 1} · ${esc(segment.segmentId)}</strong>
      <div class="m2-set-actions">
        <button type="button" class="m2-icon-btn" data-action="move-segment" data-direction="up" data-segment-id="${attr(segment.segmentId)}" ${index === 0 ? 'disabled' : ''} aria-label="Move segment ${index + 1} up">↑</button>
        <button type="button" class="m2-icon-btn" data-action="move-segment" data-direction="down" data-segment-id="${attr(segment.segmentId)}" aria-label="Move segment ${index + 1} down">↓</button>
        <button type="button" class="m2-icon-btn m2-icon-btn--danger" data-action="remove-segment" data-segment-id="${attr(segment.segmentId)}" aria-label="Remove segment ${index + 1}">Remove</button>
      </div>
    </div>
    <div class="m2-grid-4">
      <label class="m2-field"><span>Kind</span><select class="m2-select" data-seg-field="kind" aria-label="Segment ${index + 1} kind">${['drop', 'miniSet', 'clusterPiece'].map((kind) => `<option value="${kind}"${segment.kind === kind ? ' selected' : ''}>${kind}</option>`).join('')}</select></label>
      <label class="m2-field"><span>Load target</span>${loadKindSelectHTML(v, 'data-seg-field', true)}</label>
      ${loadFieldsHTML(v, { refs, fieldAttr: 'data-seg-field', allowInherited: true })}
      ${parentShape === 'reps' ? repsFieldsHTML(v, 'data-seg-field') : ''}
      ${parentShape === 'time' ? `<label class="m2-field"><span>Duration (sec)</span><input class="m2-input" inputmode="numeric" data-seg-field="durationSec" value="${attr(v.durationSec)}" aria-label="Segment ${index + 1} duration seconds"></label>` : ''}
      ${parentShape === 'distance' ? `<label class="m2-field"><span>Distance (m)</span><input class="m2-input" inputmode="decimal" data-seg-field="distanceM" value="${attr(v.distanceM)}" aria-label="Segment ${index + 1} distance metres"></label>` : ''}
      <label class="m2-field"><span>Rest before (s)</span><input class="m2-input" inputmode="numeric" data-seg-field="restBeforeSec" value="${attr(v.restBeforeSec)}" aria-label="Segment ${index + 1} rest seconds"></label>
      <label class="m2-field"><span>Note</span><input class="m2-input" data-seg-field="note" value="${attr(v.note)}" aria-label="Segment ${index + 1} note"></label>
    </div>
    <div class="m2-row-wrap">
      <button type="button" class="m2-btn m2-btn--primary" data-action="apply-segment" data-segment-id="${attr(segment.segmentId)}">Apply segment</button>
      ${mismatch ? `<span class="m2-status m2-status--danger">${esc(mismatch.message)}</span>` : ''}
    </div>
  </div>`;
}

function detailPanelHTML(set) {
  ensureFormValues();
  const v = state.formValues;
  const block = currentBlock();
  const refs = (block?.sets || []).filter((candidate) => candidate.setId !== set.setId);
  const effortLabel = v.effortMode === 'rpe' ? 'RPE' : 'RIR';
  return `<div class="m2-detail-panel">
    <div class="m2-callout m2-callout--accent"><strong>Set detail.</strong> Edit the per-set target, load, rest, effort, tempo, note and progression role. Apply changes validates before replacing the draft; Cancel leaves it unchanged. Typed load targets (percentage, relative, absolute, inherited, previous) and existing fields are preserved unless you change them.</div>
    ${issueMarkup(state.formIssues)}
    <form id="setEditForm" data-set-id="${attr(set.setId)}" data-form="set-detail" novalidate>
      <div class="m2-grid-3">
        <label class="m2-field"><span>Role / class</span><select class="m2-select" data-form-field="class" aria-label="Set role class">${['working', 'warmup', 'top', 'backoff', 'drop', 'restPause', 'myoRep', 'cluster', 'amrap', 'failure'].map((cls) => `<option value="${cls}"${v.class === cls ? ' selected' : ''}>${esc(CLASS_LABELS[cls] || cls)}</option>`).join('')}</select></label>
        <label class="m2-field"><span>Shape</span><select class="m2-select" data-form-field="shape" aria-label="Set shape">${[['reps', 'Reps'], ['time', 'Time'], ['distance', 'Distance']].map(([value, label]) => `<option value="${value}"${v.shape === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="m2-field"><span>Load target</span>${loadKindSelectHTML(v, 'data-form-field', false)}</label>
        ${loadFieldsHTML(v, { refs, fieldAttr: 'data-form-field', allowInherited: false })}
        ${v.shape === 'reps' ? repsFieldsHTML(v) : ''}
        ${v.shape === 'time' ? `<label class="m2-field"><span>Duration (sec)</span><input class="m2-input" inputmode="numeric" data-form-field="durationSec" value="${attr(v.durationSec)}" aria-label="Duration seconds"></label>` : ''}
        ${v.shape === 'distance' ? `<label class="m2-field"><span>Distance (m)</span><input class="m2-input" inputmode="decimal" data-form-field="distanceM" value="${attr(v.distanceM)}" aria-label="Distance metres"></label>` : ''}
        <label class="m2-field"><span>Rest (sec, 0 = no timer)</span><input class="m2-input" inputmode="numeric" data-form-field="restSec" value="${attr(v.restSec)}" aria-label="Rest seconds"></label>
        <label class="m2-field"><span>Tempo (e.g. 2-1-2)</span><input class="m2-input" data-form-field="tempo" value="${attr(v.tempo)}" aria-label="Tempo" placeholder="2-1-2"></label>
        <label class="m2-field"><span>Effort entry</span><select class="m2-select" data-form-field="effortMode" data-prev-mode="${v.effortMode === 'rpe' ? 'rpe' : 'rir'}" aria-label="Effort entry mode"><option value="rir"${v.effortMode !== 'rpe' ? ' selected' : ''}>RIR (reps in reserve)</option><option value="rpe"${v.effortMode === 'rpe' ? ' selected' : ''}>RPE (rate of perceived exertion)</option></select></label>
        <label class="m2-field"><span>Effort ${effortLabel} min</span><input class="m2-input" inputmode="decimal" data-form-field="effortMin" value="${attr(v.effortMin)}" aria-label="Effort ${effortLabel} min"></label>
        <label class="m2-field"><span>Effort ${effortLabel} max</span><input class="m2-input" inputmode="decimal" data-form-field="effortMax" value="${attr(v.effortMax)}" aria-label="Effort ${effortLabel} max"></label>
        <label class="m2-field"><span>Progression role</span><select class="m2-select" data-form-field="progressionRole" aria-label="Progression role"><option value="">Auto from class</option>${[['anchor', 'Anchor'], ['support', 'Support only'], ['volumeOnly', 'Volume only'], ['notEligible', 'Not used']].map(([value, label]) => `<option value="${value}"${v.progressionRole === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="m2-field"><span>Eligibility override</span><select class="m2-select" data-form-field="progressionEligible" aria-label="Progression eligibility"><option value=""${v.progressionEligible === '' ? ' selected' : ''}>Auto</option><option value="true"${v.progressionEligible === 'true' ? ' selected' : ''}>Eligible</option><option value="false"${v.progressionEligible === 'false' ? ' selected' : ''}>Not eligible</option></select></label>
      </div>
      <p class="m2-tiny m2-muted" style="margin-top:.35rem">Effort accepts half steps. RPE 10 − RIR: RIR 1–2 is the same target as RPE 8–9. Switching entry conventions keeps the intended canonical effort.</p>
      <label class="m2-field" style="margin-top:.55rem"><span>Set note (optional)</span><textarea class="m2-textarea" data-form-field="note" aria-label="Set note">${esc(v.note)}</textarea></label>
      <label class="m2-field" style="margin-top:.55rem"><span>Set progression policy override (JSON, optional)</span><textarea class="m2-textarea" data-form-field="progressionJson" aria-label="Set progression policy JSON" placeholder='{"preset":"double"}'>${esc(v.progressionJson || '')}</textarea></label>
      <p class="m2-tiny m2-muted">Leave the policy blank to inherit block/program policy. Supported presets: ${esc(POLICY_PRESETS.join(', '))}. Invalid policies are rejected before the draft changes.</p>
      ${v.loadKind === 'percentOfSet' && !refs.length ? `<p class="m2-tiny m2-muted" style="margin-top:.35rem">No other set exists in this block yet; add an earlier set before referencing one.</p>` : ''}
      ${STRUCTURES.has(v.class) ? structureOptionsHTML(v) : ''}
      <div class="m2-row-wrap" style="margin-top:.55rem">
        <button type="submit" class="m2-btn m2-btn--primary">Apply changes</button>
        <button type="button" class="m2-btn" data-action="close-detail">Cancel edit</button>
      </div>
    </form>
    ${STRUCTURES.has(set.class) ? `<div class="m2-stack-sm">
      <div class="m2-between"><h4>Segments</h4><button type="button" class="m2-btn" data-action="add-segment">+ Add segment</button></div>
      <p class="m2-tiny m2-muted">Structured classes require 1–12 compatible segments. One parent set-equivalent counts once; segment volume logs once and separated reps never combine for PR/e1RM. Segment loads preserve percentage/relative/absolute/inherited configuration.</p>
      <div class="m2-segment-list">${(set.segments || []).map((segment, index) => segmentEditorHTML(segment, index, set.setId, set.shape, block)).join('') || '<p class="m2-small m2-muted">No segments yet — add at least one.</p>'}</div>
    </div>` : ''}
  </div>`;
}

function builderScreen() {
  const validation = validationState();
  const block = currentBlock();
  const blocks = draftPlan.days?.[DAY] || [];
  const set = currentSet();
  if (!state.selectedBlockId && blocks[0]) state.selectedBlockId = blocks[0].blockId;
  const expandedId = resolveExpandedId();
  const statusSaved = state.savedOnce ? 'Saved in isolated preview' : 'Draft · save/apply is local preview only';
  const selectedTemplate = null;
  return `<div class="m2-main">
    ${pageHeader(state.customTitle || example.title, `Set plan · ${example.structure}`, 'Structure is what you perform; progression method is how the next target is chosen. They are independent.')}
    ${toastHTML()}
    <div class="m2-callout m2-callout--accent" role="note"><strong>Set structure vs progression method.</strong> Structure: <strong>${esc(example.structure)}</strong>. Method: <strong>${esc(example.methodLabel)}</strong> · Program default. Back-offs stay support and dependent % loads recalculate from the next/held top target after rounding.</div>
    <div class="m2-grid-2" style="margin-top:.75rem">
      <section class="m2-card">
        <div class="m2-between"><div><h2>Set plan · ${esc(currentBlock()?.exerciseName || 'Exercise')}</h2><p class="m2-small m2-muted">${esc(statusSaved)}</p></div><span class="m2-chip ${validation.ok ? 'm2-chip--success' : 'm2-chip--warn'}">${validation.ok ? 'Valid draft' : `${validation.issueCount} issue${validation.issueCount === 1 ? '' : 's'}`}</span></div>
        ${block ? `<div class="m2-kv" style="margin-top:.5rem">
          <div><dt>Block ID</dt><dd class="mono">${esc(block.blockId)}</dd></div>
          <div><dt>Exercise ID</dt><dd class="mono">${esc(block.exerciseId)}</dd></div>
          <div><dt>Sets</dt><dd>${esc(block.sets.length)} · ${esc(block.sets.filter((item) => item.class === 'warmup').length)} warm-up</dd></div>
          <div><dt>Method</dt><dd>${esc(example.methodLabel)}</dd></div>
        </div>
        <div class="m2-row-wrap" style="margin-top:.45rem"><button type="button" class="m2-btn" data-action="toggle-block-edit">${state.blockEditing ? 'Close block details' : 'Edit block details'}</button></div>
        ${state.blockEditing ? (() => {
          const bv = blockFormValuesFor(block);
          return `${issueMarkup(state.blockIssues)}<form id="blockEditForm" data-form="block-detail" novalidate style="margin-top:.55rem">
            <div class="m2-grid-3">
              <label class="m2-field"><span>Exercise name</span><input class="m2-input" data-block-field="exerciseName" value="${attr(bv.exerciseName)}" maxlength="80" aria-label="Block exercise name"></label>
              <label class="m2-field"><span>Exercise ID</span><input class="m2-input" data-block-field="exerciseId" value="${attr(bv.exerciseId)}" aria-label="Block exercise ID"></label>
              <label class="m2-field"><span>Block rest (sec, optional)</span><input class="m2-input" inputmode="numeric" data-block-field="restSec" value="${attr(bv.restSec)}" aria-label="Block rest seconds"></label>
              <label class="m2-field"><span>Block tempo (optional)</span><input class="m2-input" data-block-field="tempo" value="${attr(bv.tempo)}" aria-label="Block tempo"></label>
              <label class="m2-field"><span>Group ID (optional)</span><input class="m2-input" data-block-field="groupId" value="${attr(bv.groupId)}" aria-label="Block group ID"></label>
              <label class="m2-field"><span>Group kind</span><select class="m2-select" data-block-field="groupKind" aria-label="Block group kind"><option value="">None</option>${GROUP_KINDS.map((kind) => `<option value="${kind}"${bv.groupKind === kind ? ' selected' : ''}>${kind}</option>`).join('')}</select></label>
              <label class="m2-field"><span>Training max ID (optional)</span><input class="m2-input" data-block-field="trainingMaxId" value="${attr(bv.trainingMaxId)}" placeholder="tm_…" aria-label="Block training max ID"></label>
              <label class="m2-field"><span>Effort entry</span><select class="m2-select" data-block-field="blockEffortMode" data-prev-mode="${bv.blockEffortMode}" aria-label="Block effort entry mode"><option value="rir"${bv.blockEffortMode !== 'rpe' ? ' selected' : ''}>RIR</option><option value="rpe"${bv.blockEffortMode === 'rpe' ? ' selected' : ''}>RPE</option></select></label>
              <label class="m2-field"><span>Block effort ${bv.blockEffortMode === 'rpe' ? 'RPE' : 'RIR'} min</span><input class="m2-input" inputmode="decimal" data-block-field="blockEffortMin" value="${attr(bv.blockEffortMin)}" aria-label="Block effort ${bv.blockEffortMode === 'rpe' ? 'RPE' : 'RIR'} min"></label>
              <label class="m2-field"><span>Block effort ${bv.blockEffortMode === 'rpe' ? 'RPE' : 'RIR'} max</span><input class="m2-input" inputmode="decimal" data-block-field="blockEffortMax" value="${attr(bv.blockEffortMax)}" aria-label="Block effort ${bv.blockEffortMode === 'rpe' ? 'RPE' : 'RIR'} max"></label>
              <label class="m2-field" style="grid-column:1/-1"><span>Alternative exercises (comma-separated, optional)</span><input class="m2-input" data-block-field="alternatives" value="${attr(bv.alternatives)}" aria-label="Block alternatives"></label>
            </div>
            <label class="m2-field" style="margin-top:.45rem"><span>Block notes</span><textarea class="m2-textarea" data-block-field="notes" aria-label="Block notes">${esc(bv.notes)}</textarea></label>
            <div class="m2-grid-2" style="margin-top:.45rem">
              <label class="m2-field"><span>Block progression policy (JSON, optional)</span><textarea class="m2-textarea" data-block-field="progressionJson" aria-label="Block progression policy JSON" placeholder='{"preset":"double"}'>${esc(bv.progressionJson)}</textarea></label>
              <label class="m2-field"><span>Block deload rule (JSON, optional)</span><textarea class="m2-textarea" data-block-field="deloadRuleJson" aria-label="Block deload rule JSON" placeholder='{"volumeReduce":"halve"}'>${esc(bv.deloadRuleJson)}</textarea></label>
            </div>
            <div class="m2-row-wrap" style="margin-top:.45rem"><button type="submit" class="m2-btn m2-btn--primary">Apply block details</button><button type="button" class="m2-btn" data-action="toggle-block-edit">Cancel</button></div>
          </form>`;
        })() : ''}` : '<p class="m2-small m2-muted">No block in this example.</p>'}
      </section>
      <section class="m2-card m2-card--quiet">
        <h3>Plan controls</h3>
        <div class="m2-row-wrap" style="margin-top:.45rem">
          <button type="button" class="m2-btn m2-btn--primary" data-action="save-plan" ${validation.ok ? '' : 'disabled'}>Save set plan</button>
          <button type="button" class="m2-btn" data-action="undo" ${state.undoStack.length ? '' : 'disabled'}>Undo</button>
          <button type="button" class="m2-btn m2-btn--quiet" data-action="cancel-plan">Cancel changes</button>
        </div>
        <p class="m2-tiny m2-muted" style="margin-top:.35rem">Save validates and keeps changes in this isolated harness only. Cancel restores the last saved/initial draft. Undo restores the previous draft.</p>
      </section>
    </div>
    ${blocks.length > 1 ? `<div class="m2-tabs" role="tablist" aria-label="Exercise blocks" style="margin-top:.75rem">${blocks.map((item) => `<button type="button" role="tab" aria-selected="${item.blockId === (block?.blockId || '')}" class="${item.blockId === (block?.blockId || '') ? 'is-active' : ''}" data-action="select-block" data-block-id="${attr(item.blockId)}">${esc(blockLabelFor(draftPlan, item))}</button>`).join('')}</div>` : ''}
    <section class="m2-card" style="margin-top:.75rem" aria-labelledby="templatesTitle">
      <h2 id="templatesTitle">Set structure templates</h2>
      <p class="m2-small m2-muted">Templates choose the starting structure only; progression method stays separate. Applying replaces the current block's sets in the draft and is undoable.</p>
      <div class="m2-template-row" style="margin-top:.55rem">
        ${SET_PLAN_TEMPLATES.map((template) => `<button type="button" class="m2-template-btn ${selectedTemplate === template.id ? 'is-active' : ''}" data-action="template" data-template="${attr(template.id)}" title="${attr(template.summary)}">${esc(template.label)}</button>`).join('')}
      </div>
      <div class="m2-row-wrap" style="margin-top:.55rem">
        <button type="button" class="m2-btn" data-action="add-set" data-template="working">+ Add set</button>
        <button type="button" class="m2-btn" data-action="add-set" data-template="drop">+ Add drop chain</button>
        <button type="button" class="m2-btn" data-action="add-set" data-template="rest-pause">+ Add rest-pause</button>
        <button type="button" class="m2-btn" data-action="add-set" data-template="warmup">+ Add warm-up set</button>
        <button type="button" class="m2-btn" data-action="duplicate-block">Duplicate block</button>
      </div>
    </section>
    ${issueMarkup(state.actionIssues)}
    ${!validation.ok && !state.actionIssues.length ? issueMarkup(validation.issues) : ''}
    ${block ? `<section class="m2-card" style="margin-top:.75rem" aria-labelledby="setsTitle">
      <div class="m2-between"><div><h2 id="setsTitle">Sets · ${esc(block.sets.length)}</h2><p class="m2-small m2-muted">${esc(blockLabelFor(draftPlan, block))} · ${esc(block.notes || 'No block notes')}</p></div><span class="m2-chip">${esc(example.structure)}</span></div>
      <div class="m2-stack" style="margin-top:.7rem">
        ${block.sets.length === 0 ? `<div class="m2-card m2-card--quiet" data-empty-state="sets"><h3>No sets yet</h3><p class="m2-small m2-muted">This is an empty draft. Add a working set or choose a structure template above. Save stays disabled until at least one valid set exists.</p><div class="m2-row-wrap" style="margin-top:.5rem"><button type="button" class="m2-btn m2-btn--primary" data-action="add-set" data-template="working">+ Add working set</button><button type="button" class="m2-btn" data-action="template" data-template="top-backoff">Use Top set + back-offs</button></div></div>` : ''}
        ${block.sets.map((setItem, index) => {
          const expanded = expandedId === setItem.setId;
          const setIssues = validation.issues.filter((issue) => issue.setId === setItem.setId || issue.blockId === block.blockId && issue.code === 'empty-set-plan');
          const target = setItem.shape === 'time' ? `${setItem.durationSec ?? '—'} s` : setItem.shape === 'distance' ? `${setItem.distanceM ?? '—'} m` : formatRepTarget(setItem.reps);
          const load = humanLoadSummary(setItem, block);
          const effort = setItem.effort ? (formatEffortForDisplay(setItem.effort) || `RIR ${setItem.effort.rirMin}–${setItem.effort.rirMax}`) : 'Effort optional';
          const segmentCount = Array.isArray(setItem.segments) ? setItem.segments.length : 0;
          return `<article class="m2-set-card${expanded ? ' is-expanded' : ''}" data-set-id="${attr(setItem.setId)}" aria-label="Set ${index + 1} ${CLASS_LABELS[setItem.class] || setItem.class}">
            <div class="m2-set-top">
              <div class="m2-basis-full">
                <div class="m2-set-title"><span class="badge ${setItem.class === 'top' ? 'm2-chip--accent' : setItem.class === 'warmup' ? '' : STRUCTURES.has(setItem.class) || setItem.class === 'backoff' ? 'm2-chip--info' : 'm2-chip--accent'}">${esc(CLASS_LABELS[setItem.class] || setItem.class)}</span><strong>${esc(target)}</strong><span class="m2-chip">${esc(roleLabel(setItem))}</span>${STRUCTURES.has(setItem.class) ? `<span class="m2-chip m2-chip--info">${segmentCount} segment${segmentCount === 1 ? '' : 's'} · one set-equivalent</span>` : ''}</div>
                <div class="m2-set-meta">${esc(load)} · Rest ${esc(fmtRest(setItem.restSec))} · ${esc(effort)} · Tempo ${esc(setItem.tempo || '—')} · ${esc(setItem.note || 'No note')}</div>
                ${setIssues.length ? `<div class="m2-status m2-status--danger" role="alert">${esc(setIssues[0].message)}</div>` : ''}
              </div>
              <div class="m2-set-actions">
                <button type="button" class="m2-icon-btn" data-action="move-set" data-direction="up" data-set-id="${attr(setItem.setId)}" ${index === 0 ? 'disabled' : ''} aria-label="Move set ${index + 1} up">↑</button>
                <button type="button" class="m2-icon-btn" data-action="move-set" data-direction="down" data-set-id="${attr(setItem.setId)}" ${index === block.sets.length - 1 ? 'disabled' : ''} aria-label="Move set ${index + 1} down">↓</button>
                <button type="button" class="m2-icon-btn" data-action="toggle-detail" data-set-id="${attr(setItem.setId)}" aria-expanded="${expanded}" aria-controls="detail-${attr(setItem.setId)}">${expanded ? 'Close' : 'Edit'}</button>
                <button type="button" class="m2-icon-btn" data-action="duplicate-set" data-set-id="${attr(setItem.setId)}" aria-label="Duplicate set ${index + 1}">Duplicate</button>
                <button type="button" class="m2-icon-btn m2-icon-btn--danger" data-action="remove-set" data-set-id="${attr(setItem.setId)}" aria-label="Remove set ${index + 1}">Remove</button>
              </div>
            </div>
            ${STRUCTURES.has(setItem.class) && !expanded && segmentCount ? `<div class="m2-segment-list">${setItem.segments.map((segment, segIndex) => `<div class="m2-tiny"><strong>${esc(String(segIndex + 1).padStart(2, '0'))} · ${esc(segment.kind)}</strong> · ${esc(segment.reps ? formatRepTarget(segment.reps) : segment.durationSec != null ? `${segment.durationSec} s` : segment.distanceM != null ? `${segment.distanceM} m` : 'target')} · ${esc(formatLoadSummary(segment.load, null))} · rest before ${esc(segment.restBeforeSec ?? 0)} s</div>`).join('')}</div>` : ''}
            ${expanded ? `<div id="detail-${attr(setItem.setId)}">${detailPanelHTML(setItem)}</div>` : ''}
          </article>`;
        }).join('')}
      </div>
      <p class="m2-tiny m2-muted" style="margin-top:.65rem">Per-set rest, tempo, effort and notes materialise into the read-only workout preview. Warm-ups and support structures never become progression anchors by default.</p>
    </section>` : ''}
    <p class="m2-footer-note">Isolated M2 authoring harness · synthetic data only · no production schema v24 write, UI route, workout execution or progression engine replacement.</p>
  </div>`;
}

function previewScreen() {
  const program = programFromDraft();
  const expansion = expandSetPlanForPreview({
    program,
    weekKey: example.weekKey,
    dayKey: example.dayKey,
    sessionDate: example.sessionDate,
    trainingMaxes: example.trainingMaxes,
    loadConventions: example.loadConventions,
    equipment: example.equipment,
    context: { ...example.context, programId: program.id },
  });
  if (!expansion.ok) {
    return `<div class="m2-main">
      ${pageHeader('Workout materialisation preview', 'Read-only preview', 'No workout row is created or logged.')}
      ${issueMarkup((expansion.errors || []).map((error) => ({ code: error.code || 'expansion-error', message: error.message || 'Plan could not be expanded.' })))}
    </div>`;
  }
  return `<div class="m2-main">
    ${pageHeader('Workout materialisation preview', 'Read-only workout expansion', `${example.structure} · ${example.methodLabel} · Synthetic session ${expansion.sessionDate}`)}
    <div class="m2-callout m2-callout--accent" role="note"><strong>Read-only preview.</strong> Nothing is written, started or persisted. Prescribed targets are expanded with inherited rest/tempo/effort, resolved loads, rounding records and structured segments for future cockpit materialisation.</div>
    <div class="m2-grid-4" style="margin-top:.75rem">
      ${[
        ['Blocks', expansion.summary.blockCount], ['Sets', expansion.summary.setCount], ['Working set-eq', expansion.summary.workingSetCount],
        ['Warm-ups', expansion.summary.warmupSetCount], ['Structured sets', expansion.summary.structuredSetCount], ['Segments', expansion.summary.segmentCount],
        ['Anchor candidates', expansion.summary.anchorCandidateCount], ['Repeated blocks', expansion.summary.repeatedBlockCount],
      ].map(([label, value]) => `<div class="m2-metric"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`).join('')}
    </div>
    ${expansion.summary.needsTrainingMaxCount ? `<div class="m2-callout m2-callout--warn" style="margin-top:.7rem;border-left-color:var(--warning)"><strong>Training max needed.</strong> ${expansion.summary.needsTrainingMaxCount} target(s) unresolved until the athlete sets a dated training max; no 0 kg fallback is fabricated.</div>` : ''}
    <div class="m2-stack" style="margin-top:.75rem">
      ${expansion.blocks.map((block) => `<section class="m2-card m2-preview-block" aria-label="${attr(block.blockLabel)}">
        <div class="m2-between">
          <div><p class="eyebrow">Block ${esc(block.order + 1)} · ${esc(block.exerciseId)}</p><h2>${esc(block.blockLabel)}</h2>${block.notes ? `<p class="m2-small m2-muted">${esc(block.notes)}</p>` : ''}</div>
          <div class="m2-chip-row">${block.repeatedBlock ? `<span class="m2-chip m2-chip--info">Repeated exercise block</span>` : ''}<span class="m2-chip">${esc(block.sets.length)} sets</span></div>
        </div>
        <div class="m2-stack-sm">
          ${block.sets.map((set) => `<article class="m2-preview-set${set.isWarmup ? ' m2-preview-set--warmup' : ''}" data-preview-set-id="${attr(set.setId)}" data-class="${attr(set.class)}">
            <div class="m2-between">
              <div class="m2-set-title"><span class="m2-chip ${set.isWarmup ? '' : 'm2-chip--accent'}">${esc(String(set.order + 1).padStart(2, '0'))} · ${esc(set.classLabel)}</span><strong>${esc(set.targetSummary)}</strong><span class="m2-chip">${esc(set.role)}</span></div>
              <span class="m2-status ${set.status === 'resolved' ? 'm2-status--ok' : 'm2-status--warn'}">${esc(set.status)}</span>
            </div>
            <div class="m2-set-meta">${esc(set.loadSummary)} · Rest ${esc(fmtRest(set.restSec))}${set.tempo ? ` · Tempo ${esc(set.tempo)}` : ''}${set.effort ? ` · ${esc(formatEffortForDisplay(set.effort))}` : ''}${set.note ? ` · ${esc(set.note)}` : ''}</div>
            ${set.warnings.length ? `<div class="m2-chip-row">${set.warnings.map((warning) => `<span class="m2-chip m2-chip--warn">${esc(warning)}</span>`).join('')}</div>` : ''}
            ${set.segments.length ? `<div class="m2-stack-sm" style="gap:.25rem">${set.segments.map((segment) => `<div class="m2-preview-segment"><strong>${esc(segment.kind)} ${esc(segment.order + 1)} · ${esc(segment.targetSummary)}</strong><span>${esc(segment.loadSummary)} · rest before ${esc(segment.restBeforeSec ?? 0)} s${segment.status !== 'resolved' ? ` · ${esc(segment.status)}` : ''}</span></div>`).join('')}</div>` : ''}
          </article>`).join('')}
        </div>
      </section>`).join('')}
    </div>
    <p class="m2-footer-note">Preview generated by the canonical M1 resolver + M2 materialisation layer. No production workout execution integration, snapshot write or schema activation.</p>
  </div>`;
}

function jsonScreen() {
  const exportResult = buildPlanJsonV3(programFromDraft(), { exportedAt: '2026-12-20T00:00:00.000Z' });
  const exportReport = exportResult.report || { adjustments: [], adjustmentCount: 0 };
  const importLines = state.importResult ? planJsonPreviewLines(state.importResult) : [];
  const importOk = state.importResult?.ok === true;
  return `<div class="m2-main">
    ${pageHeader('Portable plan JSON', 'Structured plan file v3 + legacy reads', 'Plan structure only: no personal training-max values, setup stamps, history or credentials. Import preview never writes until confirmed as draft.')}
    ${toastHTML()}
    <div class="m2-grid-2">
      <section class="m2-card" aria-labelledby="exportTitle">
        <div class="m2-between"><div><h2 id="exportTitle">Export preview · v3</h2><p class="m2-small m2-muted">Canonical structured set plans with portable metadata.</p></div><span class="m2-chip m2-chip--success">version 3</span></div>
        ${exportResult.ok ? `<div class="m2-chip-row" style="margin-top:.5rem"><span class="m2-chip">${esc(exportReport.adjustmentCount)} adjustments</span><span class="m2-chip ${exportResult.requiresTrainingMax.length ? 'm2-chip--warn' : ''}">${esc(exportResult.requiresTrainingMax.length)} TM requirement${exportResult.requiresTrainingMax.length === 1 ? '' : 's'}</span><span class="m2-chip">No personal TMs</span></div>
          ${exportResult.requiresTrainingMax.length ? `<div class="m2-callout m2-callout--warn" style="margin-top:.55rem"><strong>Athlete training max required on import.</strong> ${esc(exportResult.requiresTrainingMax.map((item) => `${item.percent}% · ${item.path}`).join('; '))}</div>` : ''}
          ${exportReport.adjustmentCount ? `<ul class="m2-issue-list m2-small" style="margin-top:.5rem">${exportReport.adjustments.map((item) => `<li>${esc(item.path)} · ${esc(item.reason)}</li>`).join('')}</ul>` : ''}
          <label class="m2-field" style="margin-top:.55rem"><span>Portable plan JSON (read-only preview)</span><textarea class="m2-textarea m2-textarea--code" readonly aria-label="Exported plan JSON">${esc(exportResult.json)}</textarea></label>` : issueMarkup((exportResult.errors || []).map((error) => ({ code: error.code || 'export-error', message: error.message || 'Export failed.' })))}
      </section>
      <section class="m2-card" aria-labelledby="importTitle">
        <div class="m2-between"><div><h2 id="importTitle">Import preview</h2><p class="m2-small m2-muted">v3 structured or legacy v1/v2 straight-set plan JSON.</p></div><span class="m2-chip">Nothing saved yet</span></div>
        <label class="m2-field" style="margin-top:.55rem"><span>Plan JSON to validate</span><textarea class="m2-textarea m2-textarea--code" data-ui="import-text" aria-label="Import plan JSON">${esc(state.importText)}</textarea></label>
        <div class="m2-row-wrap" style="margin-top:.5rem">
          <button type="button" class="m2-btn m2-btn--primary" data-action="validate-import">Validate import</button>
          <button type="button" class="m2-btn" data-action="import-draft" ${importOk ? '' : 'disabled'}>Import as draft</button>
          <button type="button" class="m2-btn m2-btn--quiet" data-action="cancel-import">Cancel</button>
        </div>
        ${state.importResult ? `<div class="m2-callout ${importOk ? 'm2-callout--success' : 'm2-callout--danger'}" style="margin-top:.55rem" role="status"><ul class="m2-issue-list">${importLines.map((line) => `<li>${esc(line.replace(/^• /, ''))}</li>`).join('')}</ul>${importOk && state.importResult.requiresTrainingMax.length ? `<p class="m2-tiny" style="margin-top:.35rem">Requires own TM: ${esc(state.importResult.requiresTrainingMax.map((item) => `${item.percent}%`).join(', '))}</p>` : ''}</div>` : `<p class="m2-small m2-muted" style="margin-top:.55rem">Choose Validate import to see normalization adjustments, sanitization and TM requirements. Import as draft enables only after validation succeeds.</p>`}
      </section>
    </div>
    <p class="m2-footer-note">Legacy straight-set v1/v2 files are converted read-only for preview. Personal training-max values and setup stamps never travel in shared plan JSON; backups remain separate.</p>
  </div>`;
}

function render() {
  applyAppearance();
  let body;
  if (state.screen === 'examples') body = examplesScreen();
  else if (state.screen === 'preview') body = previewScreen();
  else if (state.screen === 'json') body = jsonScreen();
  else body = builderScreen();
  document.getElementById('app').innerHTML = `<div class="m2-app">${topbarHTML()}${body}</div>`;
}

function setScreen(screen) {
  if (!SCREENS.some(([id]) => id === screen)) return;
  state.screen = screen;
  state.toast = '';
  state.actionIssues = [];
  if (screen === 'json' && state.importText === '') state.importText = importPayload(params.get('import') || 'legacy');
  if (screen !== 'builder') state.expandedSetId = null;
  render();
}

function switchExample(id) {
  if (!EXAMPLE_IDS.has(id)) return;
  state.demo = null;
  loadExampleState(id);
  state.screen = 'builder';
  render();
}

function captureFormValues() {
  const form = document.getElementById('setEditForm');
  if (!form || !state.formValues) return;
  for (const element of form.querySelectorAll('[data-form-field]')) {
    state.formValues[element.dataset.formField] = element.value;
  }
}

function readSegmentRowValues(row) {
  const values = {};
  for (const element of row.querySelectorAll('[data-seg-field]')) values[element.dataset.segField] = element.value;
  return values;
}

function readBlockFormValues(form) {
  const values = {};
  for (const element of form.querySelectorAll('[data-block-field]')) values[element.dataset.blockField] = element.value;
  return values;
}

function rewriteEffortLabels(form, minInput, maxInput, nextMode) {
  const label = nextMode === 'rpe' ? 'RPE' : 'RIR';
  for (const [input, suffix] of [[minInput, 'min'], [maxInput, 'max']]) {
    if (!input) continue;
    input.setAttribute('aria-label', `Block effort ${label} ${suffix}`);
    const span = input.closest('label')?.querySelector('span');
    if (span) span.textContent = `Block effort ${label} ${suffix}`;
  }
}

document.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const ui = target.dataset?.ui;
  if (ui === 'screen') { setScreen(target.value); return; }
  if (ui === 'example') { switchExample(target.value); return; }
  if (ui === 'theme' && ['light', 'dark', 'amoled'].includes(target.value)) { state.theme = target.value; params.set('theme', state.theme); render(); return; }
  if (ui === 'accent' && ACCENTS.includes(target.value)) { state.accent = target.value; render(); return; }
  if (ui === 'customHex') { state.customHex = target.value; render(); return; }
  if (ui === 'surface' && ['neutral', 'tinted'].includes(target.value)) { state.surface = target.value; render(); return; }
  if (ui === 'import-text') { state.importText = target.value; return; }
  if (target.matches?.('[data-block-field]')) {
    if (target.dataset.blockField === 'blockEffortMode') {
      const form = target.closest('form');
      const minInput = form?.querySelector('[data-block-field="blockEffortMin"]');
      const maxInput = form?.querySelector('[data-block-field="blockEffortMax"]');
      const oldMode = target.dataset.prevMode === 'rpe' ? 'rpe' : 'rir';
      const nextMode = target.value === 'rpe' ? 'rpe' : 'rir';
      const switched = switchEffortInputMode({
        effortMode: oldMode,
        effortMin: minInput?.value ?? '',
        effortMax: maxInput?.value ?? '',
      }, nextMode);
      if (minInput) minInput.value = switched.effortMin;
      if (maxInput) maxInput.value = switched.effortMax;
      target.dataset.prevMode = nextMode;
      rewriteEffortLabels(form, minInput, maxInput, nextMode);
    }
    return;
  }
  if (target.matches?.('[data-seg-field]')) {
    const row = target.closest('.m2-segment-row');
    if (row?.dataset.segmentId) {
      const draft = readSegmentRowValues(row);
      const field = target.dataset.segField;
      if (field === 'loadAssistKg' && String(draft.loadAssistKg || '').trim() !== '') draft.loadBand = '';
      if (field === 'loadBand' && String(draft.loadBand || '') !== '') draft.loadAssistKg = '';
      state.segmentDrafts[row.dataset.segmentId] = draft;
      if (['loadKind', 'repsKind'].includes(field)) render();
    }
    return;
  }
  if (target.matches?.('[data-form-field]')) {
    const field = target.dataset.formField;
    if (field === 'effortMode') {
      const oldMode = target.dataset.prevMode === 'rpe' ? 'rpe' : 'rir';
      const nextMode = target.value === 'rpe' ? 'rpe' : 'rir';
      const current = state.formValues || {};
      const switched = switchEffortInputMode({
        effortMode: oldMode,
        effortMin: current.effortMin ?? '',
        effortMax: current.effortMax ?? '',
      }, nextMode);
      captureFormValues();
      state.formValues = { ...state.formValues, ...switched };
      state.formEffortMode = nextMode;
      render();
      return;
    }
    captureFormValues();
    state.formValues[field] = target.value;
    if (field === 'loadAssistKg' && target.value.trim() !== '') state.formValues.loadBand = '';
    if (field === 'loadBand' && target.value !== '') state.formValues.loadAssistKg = '';
    if (['class', 'shape', 'loadKind', 'repsKind'].includes(field)) render();
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.dataset.form === 'set-detail') {
    event.preventDefault();
    captureFormValues();
    if (!state.formValues) return;
    const set = currentSet();
    if (!set) return;
    const parsed = setPatchFromForm(state.formValues, set);
    if (!parsed.ok) {
      state.formIssues = parsed.issues;
      state.toast = '';
      render();
      return;
    }
    const result = applySetPlanOperation(draftPlan, { type: 'update-set', dayKey: DAY, blockId: currentBlock().blockId, setId: set.setId, patch: parsed.patch }, { idFactory });
    if (!result.ok) {
      state.formIssues = result.issues;
      state.toast = '';
      render();
      return;
    }
    rememberUndo();
    draftPlan = result.plan;
    state.formIssues = [];
    state.actionIssues = [];
    state.savedOnce = false;
    state.formValues = null;
    state.segmentDrafts = {};
    setToast('Set updated in the preview draft');
    render();
    return;
  }
  if (form.dataset.form === 'block-detail') {
    event.preventDefault();
    const block = currentBlock();
    if (!block) return;
    const parsed = blockPatchFromForm(readBlockFormValues(form));
    if (!parsed.ok) {
      state.blockIssues = parsed.issues;
      render();
      return;
    }
    const result = applySetPlanOperation(draftPlan, {
      type: 'update-block', dayKey: DAY, blockId: block.blockId, patch: parsed.patch,
    }, { idFactory });
    if (!result.ok) {
      state.blockIssues = result.issues;
      render();
      return;
    }
    rememberUndo();
    draftPlan = result.plan;
    state.blockIssues = [];
    state.blockEditing = false;
    state.actionIssues = [];
    state.savedOnce = false;
    state.formValues = null;
    setToast('Block details updated in the preview draft');
    render();
  }
});

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'toggle-scale') { state.scale = state.scale === 200 ? 100 : 200; render(); return; }
  if (action === 'toggle-reduced') { state.reduced = !state.reduced; render(); return; }
  if (action === 'open-example') {
    loadExampleState(target.dataset.example);
    state.screen = target.dataset.screen || 'builder';
    if (state.screen === 'json') { state.importText = importPayload('legacy'); state.importResult = null; }
    render();
    return;
  }
  if (action === 'select-block') {
    state.selectedBlockId = target.dataset.blockId;
    state.expandedSetId = null;
    state.formValues = null;
    state.blockEditing = false;
    state.blockIssues = [];
    state.segmentDrafts = {};
    render();
    return;
  }
  if (action === 'toggle-block-edit') {
    state.blockEditing = !state.blockEditing;
    state.blockIssues = [];
    render();
    return;
  }
  if (action === 'template') {
    const block = currentBlock();
    if (!block) return;
    const result = runOperation({ type: 'replace-block-template', dayKey: DAY, blockId: block.blockId, templateId: target.dataset.template }, 'Template applied in preview — Undo available');
    if (result.ok) { state.expandedSetId = null; state.formValues = null; state.formIssues = []; }
    render();
    return;
  }
  if (action === 'add-set') {
    const block = currentBlock();
    if (!block) return;
    const result = runOperation({ type: 'add-set', dayKey: DAY, blockId: block.blockId, templateId: target.dataset.template || 'working' }, 'Set added to draft');
    if (result.ok) state.expandedSetId = result.addedSetIds?.[0] || null;
    render();
    return;
  }
  if (action === 'duplicate-block') {
    const block = currentBlock();
    const result = runOperation({ type: 'duplicate-block', dayKey: DAY, blockId: block.blockId }, 'Block duplicated with fresh identities');
    if (result.ok) state.selectedBlockId = result.blockId;
    render();
    return;
  }
  if (action === 'move-set') {
    const block = currentBlock();
    const result = runOperation({ type: 'move-set', dayKey: DAY, blockId: block.blockId, setId: target.dataset.setId, direction: target.dataset.direction }, 'Set reordered');
    if (!result.ok) render();
    else render();
    return;
  }
  if (action === 'duplicate-set') {
    const block = currentBlock();
    const result = runOperation({ type: 'duplicate-set', dayKey: DAY, blockId: block.blockId, setId: target.dataset.setId }, 'Set duplicated with fresh identity');
    if (result.ok) state.expandedSetId = result.setId;
    state.formValues = null;
    render();
    return;
  }
  if (action === 'remove-set') {
    const block = currentBlock();
    const result = runOperation({ type: 'remove-set', dayKey: DAY, blockId: block.blockId, setId: target.dataset.setId }, 'Set removed from draft — Undo available');
    if (result.ok && state.expandedSetId === target.dataset.setId) state.expandedSetId = null;
    state.formValues = null;
    render();
    return;
  }
  if (action === 'toggle-detail') {
    captureFormValues();
    state.expandedSetId = state.expandedSetId === target.dataset.setId ? null : target.dataset.setId;
    state.formValues = null;
    state.formIssues = [];
    render();
    return;
  }
  if (action === 'close-detail') {
    state.expandedSetId = null;
    state.formValues = null;
    state.formIssues = [];
    render();
    return;
  }
  if (action === 'undo') {
    if (!state.undoStack.length) return;
    draftPlan = state.undoStack.pop();
    state.expandedSetId = null;
    state.formValues = null;
    state.formIssues = [];
    state.blockEditing = false;
    state.blockIssues = [];
    state.segmentDrafts = {};
    state.actionIssues = [];
    setToast('Undone in the preview draft');
    render();
    return;
  }
  if (action === 'cancel-plan') {
    draftPlan = clone(savedPlan);
    state.undoStack = [];
    state.expandedSetId = null;
    state.formValues = null;
    state.formIssues = [];
    state.blockEditing = false;
    state.blockIssues = [];
    state.segmentDrafts = {};
    state.actionIssues = [];
    setToast('Changes discarded; no plan write');
    render();
    return;
  }
  if (action === 'save-plan') {
    const prepared = prepareSetPlanForSave(draftPlan, { idFactory });
    if (!prepared.ok) {
      state.actionIssues = prepared.issues;
      setToast(`Fix ${prepared.issues.length} issue${prepared.issues.length === 1 ? '' : 's'} before saving`, 'danger');
      render();
      return;
    }
    savedPlan = clone(prepared.plan);
    draftPlan = clone(prepared.plan);
    state.undoStack = [];
    state.actionIssues = [];
    state.savedOnce = true;
    state.formIssues = [];
    setToast('Set plan saved in the isolated preview (no real data written)');
    render();
    return;
  }
  if (action === 'add-segment') {
    const set = currentSet();
    if (!set) return;
    const result = runOperation({ type: 'add-segment', dayKey: DAY, blockId: currentBlock().blockId, setId: set.setId }, 'Segment added to structured draft');
    if (!result.ok) render();
    else render();
    return;
  }
  if (action === 'move-segment' || action === 'remove-segment') {
    const set = currentSet();
    if (!set) return;
    const segmentId = target.dataset.segmentId;
    if (action === 'remove-segment') {
      const result = runOperation({ type: 'remove-segment', dayKey: DAY, blockId: currentBlock().blockId, setId: set.setId, segmentId }, 'Segment removed');
      if (!result.ok) render();
      else { delete state.segmentDrafts[segmentId]; delete state.segmentIssues[segmentId]; render(); }
    } else {
      const result = runOperation({ type: 'move-segment', dayKey: DAY, blockId: currentBlock().blockId, setId: set.setId, segmentId, direction: target.dataset.direction }, 'Segment reordered');
      if (!result.ok) render();
      else render();
    }
    return;
  }
  if (action === 'apply-segment') {
    const row = target.closest('.m2-segment-row');
    const set = currentSet();
    if (!row || !set) return;
    const segmentId = target.dataset.segmentId;
    const existing = (set.segments || []).find((segment) => segment.segmentId === segmentId) || null;
    const parsed = segmentPatchFromForm(readSegmentRowValues(row), existing, set.shape);
    if (!parsed.ok) {
      state.segmentIssues = { ...state.segmentIssues, [segmentId]: parsed.issues[0] || { message: 'Invalid segment' } };
      render();
      return;
    }
    const result = applySetPlanOperation(draftPlan, { type: 'update-segment', dayKey: DAY, blockId: currentBlock().blockId, setId: set.setId, segmentId, patch: parsed.patch }, { idFactory });
    if (!result.ok) {
      state.segmentIssues = { ...state.segmentIssues, [segmentId]: result.issues[0] || { message: 'Invalid segment' } };
      render();
      return;
    }
    rememberUndo();
    draftPlan = result.plan;
    delete state.segmentIssues[segmentId];
    delete state.segmentDrafts[segmentId];
    state.actionIssues = [];
    state.savedOnce = false;
    setToast('Segment updated in the preview draft');
    render();
    return;
  }
  if (action === 'validate-import') {
    const textarea = document.querySelector('[data-ui="import-text"]');
    if (textarea) state.importText = textarea.value;
    state.importResult = parsePlanJson(state.importText, { idFactory: createDeterministicIdFactory('importui') });
    state.toast = '';
    render();
    return;
  }
  if (action === 'import-draft') {
    if (!state.importResult?.ok) return;
    state.undoStack.push(clone(draftPlan));
    draftPlan = clone(state.importResult.plan);
    savedPlan = clone(state.importResult.plan);
    state.customTitle = state.importResult.metadata.name;
    state.selectedBlockId = draftPlan.days.mon?.[0]?.blockId || Object.values(draftPlan.days).flat()[0]?.blockId || null;
    state.expandedSetId = null;
    state.formValues = null;
    state.formIssues = [];
    state.importDraftApplied = true;
    state.screen = 'builder';
    setToast('Imported as local draft — nothing persisted');
    render();
    return;
  }
  if (action === 'cancel-import') {
    state.importResult = null;
    state.toast = 'Import cancelled; nothing changed';
    render();
    return;
  }
});

loadExampleState(state.exampleId);
// For the dedicated validation screenshot state, open the edited set so the issue is visible.
if (state.demo === 'validation') {
  state.expandedSetId = demoInvalidSetId || draftPlan.days?.mon?.[0]?.sets?.[0]?.setId || null;
  state.formValues = null;
}
render();
