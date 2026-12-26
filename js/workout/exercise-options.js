// @ts-check
// =============================================================================
// EXERCISE OPTIONS — the per-exercise sheet opened from the cockpit card.
//
// Rest is the existing name-keyed override the timer engine already reads.
// Warm-up mode, a durable note and a private reference link are additive
// `settings.exercisePrefs`. Progression style, an optional preferred effort
// range, and optional setup profiles (separate comparable progression history
// and increments/ladders) live on the same exercise preference owner.
// =============================================================================
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { setRestOverrides } from '../timers.js';
import { safeExternalHttpUrl } from '../util.js';
import {
  WARMUP_MODE, getExerciseLink, getExercisePrefs, getExerciseRestOverride, getExerciseWarmupMode,
  setExerciseLink, setExercisePref, setExerciseRestOverride,
} from './exercise-config.js';
import { defaultSetModeForExercise } from './set-shape.js';
import { loadModelForExercise } from './load-mode.js';
import {
  catalogueLoadModel, defaultLoadModeForModel, supportedLoadModesForModel,
} from '../exercises/load-model.js';
import {
  coherentConventionDraft, conventionCardSummary, conventionExplanation, conventionModelView,
} from './convention-summary.js';
import { defaultBasisForExercise, normalizeBasis, supportsLoadBasis } from './load-basis.js';
import { SET_MODE } from '../set-utils.js';
import {
  getState, saveState, rerenderWorkout,
} from './context.js';
import {
  PROGRESSION_STYLES, progressionStyleLabel, resolveProgressionStrategySource,
} from '../programs/progression-style.js';
import { resolveProgramForState } from '../programs/resolve.js';
import {
  formatEffortTarget, normalizeEffortTarget,
} from './adaptive-progression.js';
import { exerciseProgressionPreference } from './exercise-progression.js';
import {
  MAX_EXERCISE_SETUPS, MAX_STORED_EXERCISE_SETUPS, newExerciseSetupId, normalizeSetupLoadModel,
  readExerciseSetupState, replaceExerciseSetups, setupLadderUnitKey,
} from './exercise-setups.js';
import { displayWeightString, normalizeWeightUnit, toCanonicalWeight } from '../metrics/weight-unit.js';
import { normalizeWeightList } from '../equipment-profiles.js';
import { resolveExercise } from '../exercises/catalog.js';
import { openProgressionHistorySheet } from '../progression/recommendation-ui.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const STYLE_SHORT = Object.freeze({
  double: 'Double',
  linear: 'Linear',
  'rep-first': 'Rep-first',
  autoregulated: 'Autoregulated',
});

function restLabel(seconds) {
  if (seconds == null) return 'Default';
  if (Number(seconds) <= 0) return 'No timer';
  const value = Math.round(Number(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

/** @param {any} state @param {string} name */
function planEffortTargetFor(state, name) {
  const program = resolveProgramForState(state, state?.activeProgramId);
  const found = new Map();
  if (program?.prescriptions && typeof program.prescriptions === 'object') {
    for (const byLift of Object.values(program.prescriptions)) {
      if (!byLift || typeof byLift !== 'object') continue;
      const entry = /** @type {any} */ (byLift)[name];
      if (!entry) continue;
      const target = normalizeEffortTarget(entry);
      if (!target) continue;
      found.set(`${target.rirMin}:${target.rirMax}`, target);
    }
  }
  if (!found.size) return { target: null, varies: false };
  if (found.size === 1) return { target: [...found.values()][0], varies: false };
  return { target: null, varies: true };
}

/** @param {'override'|'workout'|'program'|'exercise'|'global'|'default'} source */
function styleSourceLabel(source) {
  if (source === 'override') return 'Explicit prescription';
  if (source === 'workout') return 'Workout override';
  if (source === 'program') return 'Plan style';
  if (source === 'exercise') return 'This exercise';
  if (source === 'global') return 'App default';
  return 'Built-in default';
}

/**
 * Open the per-exercise settings sheet.
 * @param {string} name
 * @param {{ onClose?: () => void }} [options]
 */
export function openExerciseOptions(name, options = {}) {
  const state = getState?.();
  if (!state || !name) return;
  const rest = getExerciseRestOverride(state, name);
  const warmup = getExerciseWarmupMode(state, name);
  const prefs = getExercisePrefs(state, name);
  const note = String(prefs.note || '');
  const link = getExerciseLink(state, name);
  const defaultMode = defaultSetModeForExercise(name);
  const storedMode = prefs.mode;
  const initialMode = storedMode === SET_MODE.REPS || storedMode === SET_MODE.TIME || storedMode === SET_MODE.DISTANCE
    ? storedMode : defaultMode;
  const loadModel = loadModelForExercise(name, state);
  const supportedLoadModes = supportedLoadModesForModel(loadModel);
  const defaultLoad = defaultLoadModeForModel(loadModel);
  const initialLoad = supportedLoadModes.includes(prefs.loadMode) ? prefs.loadMode : defaultLoad;
  const loadModeLabel = (mode) => mode === 'weighted' && loadModel.loadClass !== 'external-load' ? 'Added resistance'
    : mode === 'weighted' ? 'Weighted'
      : mode === 'bodyweight' ? 'Bodyweight'
        : mode === 'assisted' ? 'Assisted' : 'Band';
  const basisCapable = supportsLoadBasis(name);
  const defaultBasis = defaultBasisForExercise(name);
  const initialBasis = normalizeBasis(prefs.basis || defaultBasis);

  const unit = normalizeWeightUnit(state.settings?.weightUnit || 'kg');
  const unitLabel = unit === 'lbs' ? 'lb' : 'kg';
  const unitKey = setupLadderUnitKey(unit);
  const activeProgram = resolveProgramForState(state, state.activeProgramId);
  const programStyle = activeProgram?.progressionStyle;
  const globalStyle = state.settings?.progressionStrategy;
  const preference = exerciseProgressionPreference(state, name);
  const planEffort = planEffortTargetFor(state, name);
  const supportsSetupTuning = supportedLoadModes.some((mode) => mode === 'weighted' || mode === 'assisted');
  const supportsSetupLadder = supportedLoadModes.includes('weighted')
    && resolveExercise(name)?.equipment?.includes('barbell') !== true;

  // Draft state — nothing is written until Save.
  let restChoice = rest == null ? 'default' : rest <= 0 ? 'off' : 'custom';
  let warmupChoice = warmup;
  let modeChoice = initialMode;
  let loadChoice = initialLoad;
  let basisChoice = initialBasis;
  let styleDraft = preference.progressionStyle || 'inherit';
  let effortMinDraft = preference.effortTarget ? String(preference.effortTarget.rirMin) : '';
  let effortMaxDraft = preference.effortTarget ? String(preference.effortTarget.rirMax) : '';
  let effortError = '';
  let conventionDraft = /** @type {any} */ (coherentConventionDraft(loadModel));
  let conventionDirty = false;
  let conventionReset = false;
  const conventionGroups = [
    { field: 'loadClass', label: 'Resistance', options: [
      ['external-load', 'External load'], ['bodyweight-only', 'Bodyweight'],
      ['weighted-bodyweight', 'Bodyweight + added load'], ['assisted-bodyweight', 'Assisted bodyweight'],
    ] },
    { field: 'implementsMovedPerRep', label: 'Implements per rep', options: [['1', 'One implement'], ['2', 'Pair (2)']] },
    { field: 'weightEntry', label: 'Entered weight means', options: [['per-implement', 'Per hand / implement'], ['combined', 'Combined total']] },
    { field: 'optionalAddedResistance', label: 'Added load', options: [['true', 'Allow added resistance'], ['false', 'Bodyweight only']] },
    { field: 'laterality', label: 'Sides', options: [['bilateral', 'Both sides together'], ['unilateral', 'One side at a time'], ['alternating', 'Alternating sides']] },
    { field: 'repEntry', label: 'Reps entered as', options: [['per-side', 'Per leg / arm / side'], ['total', 'Total reps']] },
    { field: 'sideUnit', label: 'Side unit', options: [['leg', 'Per leg'], ['arm', 'Per arm'], ['side', 'Per side']] },
    { field: 'sideStructure', label: 'Each set', options: [['paired', 'Paired sides'], ['single-side', 'One side only']] },
    { field: 'sideLogging', label: 'Record sides', options: [['paired', 'Together'], ['independent', 'Separate L/R']] },
  ];
  const conventionSectionHTML = () => `
      <section class="exercise-config__section exercise-config__convention" id="exerciseConfigConventionSection" aria-label="Loading convention">
        <div class="exercise-config__section-head">
          <h3>Loading convention</h3>
          <span class="exercise-config__effective" id="exerciseConfigConventionSummary"></span>
        </div>
        <p class="exercise-config__hint" id="exerciseConfigConventionHint"></p>
        <p class="exercise-config__error" id="exerciseConfigConventionRequired" role="status" hidden>Review and confirm this catalogue entry's loading convention so new sets calculate consistently.</p>
        <div class="exercise-config__convention-groups">
          ${conventionGroups.map((group) => `<div class="exercise-config__convention-group" data-conv-group="${esc(group.field)}">
            <span class="exercise-config__convention-label">${esc(group.label)}</span>
            <div class="exercise-config__choices" role="group" aria-label="${esc(group.label)}">
              ${group.options.map(([value, label]) => `<button type="button" class="exercise-config__choice" data-conv-field="${esc(group.field)}" data-conv-value="${esc(value)}" aria-pressed="false">${esc(label)}</button>`).join('')}
            </div>
          </div>`).join('')}
        </div>
        <div class="exercise-config__convention-actions">
          <button type="button" class="exercise-config__choice exercise-config__choice--add" id="exerciseConfigConfirmConvention" data-confirm-convention hidden>Confirm these values for calculation</button>
          <button type="button" class="exercise-config__reset" data-reset-convention>Reset convention to catalogue default</button>
        </div>
      </section>`;
  const setupState = readExerciseSetupState(state, name);
  /** @type {any[]} */
  let setupDrafts = setupState.setups.map((setup) => ({
    id: setup.id,
    name: setup.name,
    incrementKg: setup.incrementKg,
    incrementDisplay: setup.incrementKg != null ? displayWeightString(setup.incrementKg, unit) : '',
    ladder: {
      kg: [...(setup.ladder?.kg || [])],
      lb: [...(setup.ladder?.lb || [])],
    },
    ladderDisplay: (setup.ladder?.[unitKey] || []).join(', '),
    loadModel: setup.loadModel ? { ...setup.loadModel } : {},
    archived: setup.archived === true,
  }));
  let activeSetupDraft = setupState.activeId || null;
  let setupError = '';

  const overlay = document.createElement('div');
  overlay.className = 'cmodal-overlay exercise-config-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', `${name} settings`);
  overlay.innerHTML = `
    <div class="cmodal exercise-config">
      <div class="cmodal__title">${esc(name)}</div>
      <p class="cmodal__msg">These preferences stick to this exercise across sessions and programs. Nothing here changes logged history.</p>
      <section class="exercise-config__section">
        <h3>Set shape</h3>
        <div class="exercise-config__choices" role="group" aria-label="Set shape">
          <button type="button" class="exercise-config__choice ${initialMode === SET_MODE.REPS ? 'is-active' : ''}" data-mode="reps">Reps</button>
          <button type="button" class="exercise-config__choice ${initialMode === SET_MODE.TIME ? 'is-active' : ''}" data-mode="time">Time</button>
          <button type="button" class="exercise-config__choice ${initialMode === SET_MODE.DISTANCE ? 'is-active' : ''}" data-mode="distance">Distance</button>
        </div>
        <p class="exercise-config__hint">New rows start in this shape. Any set can still be switched from its ⋯ options.</p>
      </section>
      <section class="exercise-config__section">
        <h3>Load default</h3>
        <div class="exercise-config__choices" role="group" aria-label="Load default">
          ${supportedLoadModes.map((mode) => `<button type="button" class="exercise-config__choice ${initialLoad === mode ? 'is-active' : ''}" data-load-mode="${mode}">${esc(loadModeLabel(mode))}</button>`).join('')}
        </div>
        <p class="exercise-config__hint">New rows start with this load. Assistance is recorded but never counted as volume.</p>
      </section>
      ${conventionSectionHTML()}
      ${basisCapable ? `<section class="exercise-config__section">
        <h3>Legacy weight meaning</h3>
        <div class="exercise-config__choices" role="group" aria-label="Weight meaning">
          <button type="button" class="exercise-config__choice ${initialBasis === 'each' ? 'is-active' : ''}" data-basis="each">Each</button>
          <button type="button" class="exercise-config__choice ${initialBasis === 'total' ? 'is-active' : ''}" data-basis="total">Both</button>
          <button type="button" class="exercise-config__choice ${initialBasis === 'per-side' ? 'is-active' : ''}" data-basis="per-side">Per side</button>
        </div>
        <p class="exercise-config__hint">Each counts a dumbbell pair twice; Both counts the entered number once; Per side is for one-arm work.</p>
      </section>` : ''}
      <section class="exercise-config__section exercise-config__progression" aria-label="Progression style">
        <div class="exercise-config__section-head">
          <h3>Progression</h3>
          <span class="exercise-config__effective" data-progression-effective></span>
        </div>
        <div class="exercise-config__choices" role="group" aria-label="Progression style">
          <button type="button" class="exercise-config__choice" data-progression-style="inherit">Inherit default</button>
          ${PROGRESSION_STYLES.map((style) => `<button type="button" class="exercise-config__choice" data-progression-style="${esc(style.id)}">${esc(STYLE_SHORT[/** @type {keyof typeof STYLE_SHORT} */ (style.id)] || style.label)}</button>`).join('')}
        </div>
        <p class="exercise-config__hint" data-progression-source></p>
        <button type="button" class="exercise-config__reset" data-reset-progression>Reset to inherit</button>
        <div class="exercise-config__section-head" style="margin-top:8px">
          <span class="exercise-config__effective">Progression history</span>
          <button type="button" class="exercise-config__reset" data-open-progression-history>View history</button>
        </div>
        <details class="exercise-config__details exercise-config__details--nested" id="exerciseConfigEffortDetails"${preference.effortTarget ? ' open' : ''}>
          <summary>Preferred effort range <span class="exercise-config__summary-value" data-effort-summary></span></summary>
          <div class="exercise-config__details-body">
            <p class="exercise-config__hint">Optional preferred RIR range (0–4). A plan prescription takes priority; this applies when the plan does not prescribe one.</p>
            <div class="exercise-config__effort-fields">
              <label class="exercise-config__field"><span>Min RIR</span><input id="exerciseConfigEffortMin" type="number" min="0" max="4" step="0.5" inputmode="decimal" placeholder="Optional" value="${esc(effortMinDraft)}"></label>
              <label class="exercise-config__field"><span>Max RIR</span><input id="exerciseConfigEffortMax" type="number" min="0" max="4" step="0.5" inputmode="decimal" placeholder="Optional" value="${esc(effortMaxDraft)}"></label>
            </div>
            <p class="exercise-config__hint" data-effort-effective></p>
            <button type="button" class="exercise-config__reset" data-effort-clear>Clear preferred range</button>
            <p class="exercise-config__error" id="exerciseConfigEffortError" role="status" aria-live="polite" hidden></p>
          </div>
        </details>
      </section>
      <section class="exercise-config__section">
        <div id="exerciseConfigSetupHost"></div>
      </section>
      <section class="exercise-config__section">
        <h3>Rest after a set</h3>
        <div class="exercise-config__choices" role="group" aria-label="Rest after a set">
          <button type="button" class="exercise-config__choice ${rest == null ? 'is-active' : ''}" data-rest="default">Default</button>
          <button type="button" class="exercise-config__choice ${rest != null && rest <= 0 ? 'is-active' : ''}" data-rest="off">No timer</button>
          <button type="button" class="exercise-config__choice ${rest != null && rest > 0 ? 'is-active' : ''}" data-rest="custom">Custom</button>
        </div>
        <label class="exercise-config__custom">
          <span>Seconds</span>
          <input type="number" min="0" max="600" step="5" inputmode="numeric" id="exerciseConfigRest" value="${rest != null && rest > 0 ? rest : ''}" placeholder="${esc(restLabel(rest))}">
        </label>
      </section>
      <section class="exercise-config__section">
        <h3>Warm-up ramp</h3>
        <div class="exercise-config__choices" role="group" aria-label="Warm-up ramp">
          <button type="button" class="exercise-config__choice ${warmup === WARMUP_MODE.INHERIT ? 'is-active' : ''}" data-warmup="inherit">Use global</button>
          <button type="button" class="exercise-config__choice ${warmup === WARMUP_MODE.AUTO ? 'is-active' : ''}" data-warmup="auto">Always</button>
          <button type="button" class="exercise-config__choice ${warmup === WARMUP_MODE.OFF ? 'is-active' : ''}" data-warmup="off">Never</button>
        </div>
      </section>
      <section class="exercise-config__section">
        <h3>Exercise note</h3>
        <textarea class="cmodal__input exercise-config__note" id="exerciseConfigNote" maxlength="140" rows="3" placeholder="Loading cue, setup, reminder…">${esc(note)}</textarea>
      </section>
      <section class="exercise-config__section">
        <h3><label for="exerciseConfigLink">Reference link</label></h3>
        <input class="cmodal__input exercise-config__link" type="url" inputmode="url" maxlength="2048" id="exerciseConfigLink" value="${esc(link)}" placeholder="https://…" autocomplete="off" spellcheck="false" aria-describedby="exerciseConfigLinkHint exerciseConfigLinkError" aria-invalid="false">
        <p class="exercise-config__hint" id="exerciseConfigLinkHint">A private shortcut to a video or article. It opens from the exercise card and stays out of recaps and share cards.</p>
        <p class="exercise-config__error" id="exerciseConfigLinkError" role="status" aria-live="polite" hidden></p>
      </section>
      <div class="cmodal__row">
        <button type="button" class="cmodal__btn cmodal__btn--cancel" data-cm="cancel">Cancel</button>
        <button type="button" class="cmodal__btn cmodal__btn--ok" data-cm="ok">Save</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const setupHost = /** @type {HTMLElement|null} */ (overlay.querySelector('#exerciseConfigSetupHost'));

  const syncChoices = () => {
    overlay.querySelectorAll('[data-rest]').forEach((button) => {
      button.classList.toggle('is-active', button.getAttribute('data-rest') === restChoice);
    });
    overlay.querySelectorAll('[data-warmup]').forEach((button) => {
      button.classList.toggle('is-active', button.getAttribute('data-warmup') === warmupChoice);
    });
    overlay.querySelectorAll('[data-mode]').forEach((button) => {
      button.classList.toggle('is-active', button.getAttribute('data-mode') === modeChoice);
    });
    overlay.querySelectorAll('[data-load-mode]').forEach((button) => {
      button.classList.toggle('is-active', button.getAttribute('data-load-mode') === loadChoice);
    });
    overlay.querySelectorAll('[data-basis]').forEach((button) => {
      button.classList.toggle('is-active', button.getAttribute('data-basis') === basisChoice);
    });
    const input = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigRest'));
    if (input) input.disabled = restChoice !== 'custom';
  };

  const syncConventionUI = () => {
    const view = conventionModelView(conventionDraft);
    const external = view.loadClass === 'external-load';
    const unilateral = view.laterality !== 'bilateral';
    const visibleGroups = {
      loadClass: true,
      implementsMovedPerRep: external,
      weightEntry: external && view.implementsMovedPerRep > 1,
      optionalAddedResistance: !external && view.loadClass !== 'assisted-bodyweight',
      laterality: true,
      repEntry: unilateral,
      sideUnit: unilateral,
      sideStructure: unilateral,
      sideLogging: unilateral && view.sideStructure === 'paired',
    };
    overlay.querySelectorAll('[data-conv-group]').forEach((group) => {
      const field = group.getAttribute('data-conv-group') || '';
      /** @type {HTMLElement} */ (group).hidden = !visibleGroups[field];
    });
    overlay.querySelectorAll('[data-conv-field]').forEach((button) => {
      const field = button.getAttribute('data-conv-field') || '';
      const value = button.getAttribute('data-conv-value') || '';
      const active = String(conventionDraft[field] ?? '') === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const summary = overlay.querySelector('#exerciseConfigConventionSummary');
    if (summary) summary.textContent = conventionCardSummary(name, conventionDraft, unit) || 'Default';
    const hint = overlay.querySelector('#exerciseConfigConventionHint');
    if (hint) {
      hint.textContent = conventionExplanation(name, {
        ...conventionDraft,
        requiresConfirmation: loadModel.requiresConfirmation && !conventionDirty && !prefs.loadModel,
      }, unit);
    }
    const required = overlay.querySelector('#exerciseConfigConventionRequired');
    if (required) /** @type {HTMLElement} */ (required).hidden = !(loadModel.requiresConfirmation && !conventionDirty && !prefs.loadModel);
    const confirm = overlay.querySelector('#exerciseConfigConfirmConvention');
    if (confirm) /** @type {HTMLElement} */ (confirm).hidden = !(loadModel.requiresConfirmation && !conventionDirty && !prefs.loadModel);
    const reset = overlay.querySelector('[data-reset-convention]');
    if (reset) /** @type {HTMLElement} */ (reset).hidden = !conventionDirty && !prefs.loadModel;
  };

  const selectedSetupDraft = () => setupDrafts
    .find((setup) => !setup.archived && setup.id === activeSetupDraft) || null;

  const setupSummaryText = () => {
    const selected = selectedSetupDraft();
    if (selected) return selected.name.trim() || 'Setup';
    return setupDrafts.some((setup) => !setup.archived) ? 'None selected' : 'Optional';
  };

  const syncSetupDraftFromInputs = () => {
    const selected = selectedSetupDraft();
    if (!selected) return;
    const nameInput = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigSetupName'));
    if (nameInput) selected.name = nameInput.value;
    const incrementInput = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigSetupIncrement'));
    if (incrementInput) selected.incrementDisplay = incrementInput.value;
    const ladderInput = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigSetupLadder'));
    if (ladderInput) selected.ladderDisplay = ladderInput.value;
    const nextLoadModel = { ...(selected.loadModel || {}) };
    overlay.querySelectorAll('[data-setup-conv]').forEach((node) => {
      const field = /** @type {HTMLSelectElement} */ (node).getAttribute('data-setup-conv') || '';
      const value = /** @type {HTMLSelectElement} */ (node).value;
      if (!field) return;
      if (value === '') delete nextLoadModel[field];
      else nextLoadModel[field] = field === 'implementsMovedPerRep' ? Number(value) : value;
    });
    selected.loadModel = nextLoadModel;
  };

  const renderSetupArea = () => {
    if (!setupHost) return;
    const selectable = setupDrafts.filter((setup) => !setup.archived);
    const removed = setupDrafts.filter((setup) => setup.archived);
    const selected = selectedSetupDraft();
    const activeFull = selectable.length >= MAX_EXERCISE_SETUPS;
    const storedFull = setupDrafts.length >= MAX_STORED_EXERCISE_SETUPS;
    const canAdd = !activeFull && !storedFull;
    const addLimitHint = activeFull && storedFull
      ? `You have the maximum of ${MAX_EXERCISE_SETUPS} active setups and ${MAX_STORED_EXERCISE_SETUPS} saved setups.`
      : activeFull
        ? `You have the maximum of ${MAX_EXERCISE_SETUPS} active setups. Remove one before adding another.`
        : storedFull
          ? `This exercise has reached the limit of ${MAX_STORED_EXERCISE_SETUPS} saved setups. Restore or keep using the current list.`
          : '';
    const appDefaultStep = state.settings?.progressionIncrement != null
      ? displayWeightString(state.settings.progressionIncrement, unit) : (unit === 'lbs' ? '5.5' : '2.5');
    setupHost.innerHTML = `
      <details class="exercise-config__details" id="exerciseConfigSetupDetails"${setupDrafts.length ? ' open' : ''}>
        <summary>Setups <span class="exercise-config__summary-value" id="exerciseConfigSetupSummary">${esc(setupSummaryText())}</span></summary>
        <div class="exercise-config__details-body">
          <p class="exercise-config__hint">Optional. Keep separate progression history, step or weight ladder for a different machine, cable stack, dumbbells or setup. Completed sets keep the setup they were logged with.</p>
          <div class="exercise-config__choices" role="group" aria-label="Active setup">
            ${selectable.length ? `<button type="button" class="exercise-config__choice${activeSetupDraft == null ? ' is-active' : ''}" data-setup-select="" aria-pressed="${activeSetupDraft == null}">None</button>` : ''}
            ${selectable.map((setup) => `<button type="button" class="exercise-config__choice${activeSetupDraft === setup.id ? ' is-active' : ''}" data-setup-select="${esc(setup.id)}" aria-pressed="${activeSetupDraft === setup.id}">${esc(setup.name || 'Setup')}</button>`).join('')}
            ${canAdd ? '<button type="button" class="exercise-config__choice exercise-config__choice--add" data-setup-add>+ Add setup</button>' : ''}
          </div>
          ${!canAdd && addLimitHint ? `<p class="exercise-config__hint">${addLimitHint}</p>` : ''}
          ${selected ? `<div class="exercise-config__setup-editor" id="exerciseConfigSetupEditor">
            <label class="exercise-config__field"><span>Setup name</span><input id="exerciseConfigSetupName" class="exercise-config__input" type="text" maxlength="32" value="${esc(selected.name)}" autocomplete="off" spellcheck="false"></label>
            ${supportsSetupTuning ? `<label class="exercise-config__field"><span>Progression step (${unitLabel}) <small>Optional</small></span><input id="exerciseConfigSetupIncrement" class="exercise-config__input" type="number" min="0.25" max="20" step="0.25" inputmode="decimal" value="${esc(selected.incrementDisplay)}" placeholder="Use app default (${esc(appDefaultStep)} ${unitLabel})"></label>` : ''}
            ${supportsSetupLadder ? `<label class="exercise-config__field"><span>Weight ladder (${unitLabel}) <small>Optional</small></span><input id="exerciseConfigSetupLadder" class="exercise-config__input" type="text" value="${esc(selected.ladderDisplay)}" placeholder="Use equipment profile" autocomplete="off" spellcheck="false"><small class="exercise-config__hint">Weights this setup actually has, separated by commas (for example 20, 22.5, 25).</small></label>` : ''}
            <div class="exercise-config__setup-convention" id="exerciseConfigSetupConvention">
              <p class="exercise-config__hint"><strong>Setup convention override</strong> — applies to new sets while this setup is active; completed history keeps its recorded convention.</p>
              <label class="exercise-config__field"><span>Resistance</span><select class="exercise-config__input" data-setup-conv="loadClass" aria-label="Setup resistance class">
                <option value="">Use exercise default</option>
                ${[['external-load','External load'],['bodyweight-only','Bodyweight'],['weighted-bodyweight','Bodyweight + added load'],['assisted-bodyweight','Assisted bodyweight']].map(([v,l]) => `<option value="${v}"${selected.loadModel?.loadClass === v ? ' selected' : ''}>${l}</option>`).join('')}
              </select></label>
              <label class="exercise-config__field"><span>Entered weight means</span><select class="exercise-config__input" data-setup-conv="weightEntry" aria-label="Setup weight entry convention">
                <option value="">Use exercise default</option>
                ${[['per-implement','Per hand / implement'],['combined','Combined total']].map(([v,l]) => `<option value="${v}"${selected.loadModel?.weightEntry === v ? ' selected' : ''}>${l}</option>`).join('')}
              </select></label>
              <label class="exercise-config__field"><span>Implements per rep</span><select class="exercise-config__input" data-setup-conv="implementsMovedPerRep" aria-label="Setup implements per rep">
                <option value="">Use exercise default</option>
                ${[['1','One implement'],['2','Pair (2)']].map(([v,l]) => `<option value="${v}"${String(selected.loadModel?.implementsMovedPerRep ?? '') === v ? ' selected' : ''}>${l}</option>`).join('')}
              </select></label>
              <label class="exercise-config__field"><span>Record sides</span><select class="exercise-config__input" data-setup-conv="sideLogging" aria-label="Setup side logging">
                <option value="">Use exercise default</option>
                ${[['paired','Together'],['independent','Separate L/R']].map(([v,l]) => `<option value="${v}"${selected.loadModel?.sideLogging === v ? ' selected' : ''}>${l}</option>`).join('')}
              </select></label>
            </div>
            <button type="button" class="exercise-config__reset exercise-config__reset--danger" data-setup-remove>Remove setup</button>
          </div>` : `<p class="exercise-config__hint">${selectable.length ? 'Choose a setup to edit it, or add another.' : 'No personal setups yet. The global equipment profile and progression step apply.'}</p>`}
          ${removed.length ? `<details class="exercise-config__details exercise-config__details--nested" id="exerciseConfigArchivedSetups">
            <summary>Removed setups <span class="exercise-config__summary-value">${removed.length}</span></summary>
            <div class="exercise-config__details-body">
              <p class="exercise-config__hint">Removed setups keep their completed history. Restore one to use it again.</p>
              <div class="exercise-config__choices" role="group" aria-label="Restore removed setup">
                ${removed.map((setup) => `<button type="button" class="exercise-config__choice" data-setup-restore="${esc(setup.id)}">Restore ${esc(setup.name || 'Setup')}</button>`).join('')}
              </div>
            </div>
          </details>` : ''}
          <p class="exercise-config__error" id="exerciseConfigSetupError" role="status" aria-live="polite"${setupError ? '' : ' hidden'}>${esc(setupError)}</p>
        </div>
      </details>`;
  };

  const effortParsedDraft = () => {
    const minRaw = String(effortMinDraft ?? '').trim();
    const maxRaw = String(effortMaxDraft ?? '').trim();
    if (!minRaw && !maxRaw) return { ok: true, target: null };
    const target = normalizeEffortTarget({
      targetRirMin: minRaw,
      targetRirMax: maxRaw,
    });
    if (!target) return { ok: false, target: null };
    return { ok: true, target };
  };

  const refreshProgressionUI = () => {
    overlay.querySelectorAll('[data-progression-style]').forEach((button) => {
      const id = button.getAttribute('data-progression-style') || 'inherit';
      const active = id === styleDraft;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const resolution = resolveProgressionStrategySource({
      programStyle,
      exerciseStyle: styleDraft === 'inherit' ? undefined : styleDraft,
      globalStyle,
    });
    const effectiveLabel = progressionStyleLabel(resolution.value);
    const effectiveEl = overlay.querySelector('[data-progression-effective]');
    if (effectiveEl) {
      effectiveEl.textContent = `Effective · ${styleSourceLabel(resolution.source)} · ${STYLE_SHORT[resolution.value] || effectiveLabel}`;
    }
    const sourceEl = overlay.querySelector('[data-progression-source]');
    if (sourceEl) {
      let note = '';
      const shortLabel = (value) => STYLE_SHORT[/** @type {keyof typeof STYLE_SHORT} */ (value)] || progressionStyleLabel(value);
      if (styleDraft === 'inherit') {
        if (resolution.source === 'program') note = `Following this plan's ${shortLabel(resolution.value)} style. Choose a different style only if you want it in plans without a plan-wide style.`;
        else if (resolution.source === 'global') note = `Following your app default (${shortLabel(resolution.value)}).`;
        else note = 'Using the built-in Double progression default.';
      } else {
        const choiceLabel = shortLabel(styleDraft);
        if (programStyle && programStyle !== styleDraft) {
          note = `This plan sets ${shortLabel(programStyle)}, which still applies while the plan has a plan-wide style. Your ${choiceLabel} choice is kept for plans that do not set one.`;
        } else if (programStyle) {
          note = `This plan sets ${shortLabel(programStyle)}; your exercise choice matches it.`;
        } else {
          note = `Using your exercise choice (${choiceLabel}) ahead of the app default.`;
        }
      }
      sourceEl.textContent = note;
    }
    const resetStyle = /** @type {HTMLButtonElement|null} */ (overlay.querySelector('[data-reset-progression]'));
    if (resetStyle) resetStyle.hidden = styleDraft === 'inherit';
    const parsedEffort = effortParsedDraft();
    const effortSummary = overlay.querySelector('[data-effort-summary]');
    if (effortSummary) {
      effortSummary.textContent = parsedEffort.target
        ? formatEffortTarget({ targetRirMin: parsedEffort.target.rirMin, targetRirMax: parsedEffort.target.rirMax })
        : 'Not set';
    }
    const effortEffective = overlay.querySelector('[data-effort-effective]');
    if (effortEffective) {
      const prefText = parsedEffort.target
        ? formatEffortTarget({ targetRirMin: parsedEffort.target.rirMin, targetRirMax: parsedEffort.target.rirMax })
        : '';
      if (planEffort.varies) {
        effortEffective.textContent = `This plan prescribes effort by day, which takes priority.${prefText ? ` Your preferred ${prefText} applies in plans without one.` : ''}`;
      } else if (planEffort.target) {
        const planText = formatEffortTarget({
          targetRirMin: planEffort.target.rirMin, targetRirMax: planEffort.target.rirMax,
        });
        effortEffective.textContent = `Plan prescription: ${planText}${prefText ? ` · your preferred ${prefText} is kept for plans without one.` : '.'}`;
      } else if (prefText) {
        effortEffective.textContent = `Using this exercise's preferred range: ${prefText}.`;
      } else {
        effortEffective.textContent = 'No prescribed effort range. Recorded effort is considered only when enough sets are rated.';
      }
    }
    const effortErrorEl = overlay.querySelector('#exerciseConfigEffortError');
    if (effortErrorEl) {
      /** @type {HTMLElement} */ (effortErrorEl).hidden = !effortError;
      /** @type {HTMLElement} */ (effortErrorEl).textContent = effortError;
    }
    const setupErrorEl = overlay.querySelector('#exerciseConfigSetupError');
    if (setupErrorEl) {
      /** @type {HTMLElement} */ (setupErrorEl).hidden = !setupError;
      /** @type {HTMLElement} */ (setupErrorEl).textContent = setupError;
    }
    const summary = overlay.querySelector('#exerciseConfigSetupSummary');
    if (summary) summary.textContent = setupSummaryText();
  };

  syncChoices();
  syncConventionUI();
  renderSetupArea();
  refreshProgressionUI();

  const linkInput = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigLink'));
  const linkError = /** @type {HTMLElement|null} */ (overlay.querySelector('#exerciseConfigLinkError'));
  const validateLink = () => {
    const raw = String(linkInput?.value || '').trim();
    const ok = !raw || !!safeExternalHttpUrl(raw);
    if (linkError) {
      linkError.hidden = ok;
      linkError.textContent = ok ? '' : 'Enter a web address (http:// or https://).';
    }
    linkInput?.classList.toggle('is-invalid', !ok);
    linkInput?.setAttribute('aria-invalid', ok ? 'false' : 'true');
    return ok;
  };
  linkInput?.addEventListener('input', validateLink);

  overlay.addEventListener('input', (event) => {
    const target = /** @type {HTMLInputElement} */ (event.target);
    if (target.id === 'exerciseConfigEffortMin') {
      effortMinDraft = target.value;
      effortError = '';
      refreshProgressionUI();
    } else if (target.id === 'exerciseConfigEffortMax') {
      effortMaxDraft = target.value;
      effortError = '';
      refreshProgressionUI();
    } else if (target.id === 'exerciseConfigSetupName') {
      const selected = selectedSetupDraft();
      if (selected) selected.name = target.value;
      const summary = overlay.querySelector('#exerciseConfigSetupSummary');
      if (summary) summary.textContent = setupSummaryText();
      if (selected) {
        const chip = [...overlay.querySelectorAll('[data-setup-select]')]
          .find((node) => node.getAttribute('data-setup-select') === selected.id);
        if (chip) chip.textContent = target.value.trim() || 'Setup';
      }
    } else if (target.id === 'exerciseConfigSetupIncrement' || target.id === 'exerciseConfigSetupLadder') {
      syncSetupDraftFromInputs();
    }
  });

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    closeManagedModal(overlay);
    overlay.classList.remove('cmodal--in');
    setTimeout(() => {
      overlay.remove();
      try { options.onClose?.(); } catch (err) { console.warn('Exercise settings close handler failed:', err); }
    }, 180);
  };

  const validateAndPrepareSetups = () => {
    syncSetupDraftFromInputs();
    const seenNames = new Set();
    /** @type {any[]} */
    const prepared = [];
    for (const draft of setupDrafts) {
      const name = String(draft.name || '').trim().slice(0, 32);
      if (!draft.archived) {
        if (!name) return { ok: false, error: 'Give each setup a name, or remove it.', focus: '#exerciseConfigSetupName' };
        const nameKey = name.toLowerCase();
        if (seenNames.has(nameKey)) {
          return { ok: false, error: 'Setup names need to be different.', focus: '#exerciseConfigSetupName' };
        }
        seenNames.add(nameKey);
      }
      let incrementKg = draft.incrementKg;
      const incrementRaw = String(draft.incrementDisplay ?? '').trim();
      if (!draft.archived && supportsSetupTuning && incrementRaw !== '') {
        const parsed = Number(incrementRaw);
        if (!Number.isFinite(parsed) || parsed < 0.25 || parsed > 20) {
          return { ok: false, error: `Enter a progression step between 0.25 and 20 ${unitLabel}, or leave it blank.`, focus: '#exerciseConfigSetupIncrement' };
        }
        incrementKg = toCanonicalWeight(parsed, unit);
      } else if (!draft.archived && supportsSetupTuning && incrementRaw === '') {
        incrementKg = null;
      }
      const ladder = {
        kg: [...(draft.ladder?.kg || [])],
        lb: [...(draft.ladder?.lb || [])],
      };
      if (!draft.archived && supportsSetupLadder) {
        const raw = String(draft.ladderDisplay ?? '').trim();
        if (!raw) {
          ladder[unitKey] = [];
        } else {
          const tokens = raw.split(/[,;\s]+/).filter(Boolean);
          const parsed = tokens.every((token) => Number.isFinite(Number(token)) && Number(token) > 0);
          if (!parsed) {
            return { ok: false, error: `Enter the ladder as positive ${unitLabel} weights separated by commas, or leave it blank.`, focus: '#exerciseConfigSetupLadder' };
          }
          ladder[unitKey] = normalizeWeightList(raw);
        }
      }
      const cleanLoadModel = normalizeSetupLoadModel(draft.loadModel);
      prepared.push({
        id: draft.id,
        name: name || draft.name || 'Setup',
        incrementKg,
        ladder,
        ...(cleanLoadModel ? { loadModel: cleanLoadModel } : {}),
        archived: draft.archived === true,
      });
    }
    const activeCount = prepared.filter((setup) => !setup.archived).length;
    if (activeCount > MAX_EXERCISE_SETUPS) {
      return { ok: false, error: `Keep at most ${MAX_EXERCISE_SETUPS} active setups, or remove one first.`, focus: '#exerciseConfigSetupDetails summary' };
    }
    if (prepared.length > MAX_STORED_EXERCISE_SETUPS) {
      return { ok: false, error: `This exercise has reached the limit of ${MAX_STORED_EXERCISE_SETUPS} saved setups. Restore an existing setup or keep using the current list.`, focus: '#exerciseConfigSetupDetails summary' };
    }
    if (activeSetupDraft != null && !prepared.some((setup) => !setup.archived && setup.id === activeSetupDraft)) {
      activeSetupDraft = prepared.find((setup) => !setup.archived)?.id || null;
    }
    return { ok: true, setups: prepared };
  };

  const save = () => {
    const input = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigRest'));
    // A blank link is a deliberate clear — it never blocks Save. An unsafe
    // value keeps the sheet open so the inline aria-live message is visible.
    if (!validateLink()) { linkInput?.focus(); return; }
    const parsedEffort = effortParsedDraft();
    if (!parsedEffort.ok) {
      effortError = 'Enter RIR values between 0 and 4 with min no higher than max, or clear both.';
      refreshProgressionUI();
      const focus = /** @type {HTMLElement|null} */ (overlay.querySelector('#exerciseConfigEffortMin'));
      focus?.focus();
      return;
    }
    effortError = '';
    const preparedSetups = validateAndPrepareSetups();
    if (!preparedSetups.ok) {
      setupError = preparedSetups.error || 'Check the setup fields.';
      refreshProgressionUI();
      const focus = /** @type {HTMLElement|null} */ (overlay.querySelector(preparedSetups.focus || '#exerciseConfigSetupName'));
      focus?.focus();
      return;
    }
    setupError = '';
    if (restChoice === 'default') setExerciseRestOverride(state, name, null);
    else if (restChoice === 'off') setExerciseRestOverride(state, name, 0);
    else {
      const seconds = Number(input?.value);
      setExerciseRestOverride(state, name, Number.isFinite(seconds) ? seconds : null);
    }
    setExercisePref(state, name, {
      mode: modeChoice === defaultMode ? null : modeChoice,
      loadMode: loadChoice === defaultLoad ? null : loadChoice,
      ...(conventionDirty ? { loadModel: conventionReset ? null : coherentConventionDraft(conventionDraft) } : {}),
      basis: basisCapable && basisChoice !== defaultBasis ? basisChoice : null,
      warmup: warmupChoice === WARMUP_MODE.INHERIT ? null : warmupChoice,
      note: String(/** @type {HTMLTextAreaElement|null} */ (overlay.querySelector('#exerciseConfigNote'))?.value || '').trim(),
      progressionStyle: styleDraft === 'inherit' ? null : styleDraft,
      targetRirMin: parsedEffort.target ? parsedEffort.target.rirMin : null,
      targetRirMax: parsedEffort.target ? parsedEffort.target.rirMax : null,
      targetRpeMin: null,
      targetRpeMax: null,
    });
    replaceExerciseSetups(state, name, preparedSetups.setups, activeSetupDraft);
    setExerciseLink(state, name, String(linkInput?.value || '').trim());
    setRestOverrides(state.settings?.restOverrides || {});
    Promise.resolve(saveState?.(true)).catch(() => {});
    rerenderWorkout?.();
    close();
  };

  overlay.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target === overlay) { close(); return; }
    if (target.closest('[data-reset-convention]')) {
      conventionDraft = coherentConventionDraft(catalogueLoadModel(name));
      conventionDirty = true;
      conventionReset = true;
      syncConventionUI();
      return;
    }
    if (target.closest('[data-confirm-convention]')) {
      conventionDirty = true;
      conventionReset = false;
      syncConventionUI();
      return;
    }
    const convButton = target.closest('[data-conv-field]');
    if (convButton) {
      const field = convButton.getAttribute('data-conv-field') || '';
      const rawValue = convButton.getAttribute('data-conv-value') || '';
      /** @type {string|number|boolean} */
      let value = rawValue;
      if (field === 'implementsMovedPerRep') value = Number(rawValue);
      else if (field === 'optionalAddedResistance') value = rawValue === 'true';
      const patch = /** @type {any} */ ({ [field]: value });
      if (field === 'implementsMovedPerRep' && Number(value) === 2 && conventionDraft.weightEntry !== 'per-implement') {
        patch.weightEntry = 'per-implement';
      }
      conventionDraft = coherentConventionDraft(conventionDraft, patch);
      conventionDirty = true;
      conventionReset = false;
      syncConventionUI();
      const refocus = /** @type {HTMLElement|null} */ ([...overlay.querySelectorAll('[data-conv-field]')]
        .find((node) => node.getAttribute('data-conv-field') === field && node.getAttribute('data-conv-value') === rawValue) || null);
      refocus?.focus();
      return;
    }
    const restButton = target.closest('[data-rest]');
    if (restButton) { restChoice = restButton.getAttribute('data-rest') || 'default'; syncChoices(); return; }
    const warmButton = target.closest('[data-warmup]');
    if (warmButton) { warmupChoice = warmButton.getAttribute('data-warmup') || WARMUP_MODE.INHERIT; syncChoices(); return; }
    const modeButton = target.closest('[data-mode]');
    if (modeButton) { modeChoice = /** @type {any} */ (modeButton.getAttribute('data-mode')); syncChoices(); return; }
    const loadButton = target.closest('[data-load-mode]');
    if (loadButton) { loadChoice = /** @type {any} */ (loadButton.getAttribute('data-load-mode')); syncChoices(); return; }
    const basisButton = target.closest('[data-basis]');
    if (basisButton) { basisChoice = /** @type {any} */ (basisButton.getAttribute('data-basis')); syncChoices(); return; }
    const styleButton = target.closest('[data-progression-style]');
    if (styleButton) {
      const value = styleButton.getAttribute('data-progression-style') || 'inherit';
      styleDraft = value === 'inherit' ? 'inherit' : (PROGRESSION_STYLES.some((style) => style.id === value) ? value : 'inherit');
      refreshProgressionUI();
      return;
    }
    if (target.closest('[data-reset-progression]')) {
      styleDraft = 'inherit';
      refreshProgressionUI();
      return;
    }
    if (target.closest('[data-effort-clear]')) {
      effortMinDraft = '';
      effortMaxDraft = '';
      effortError = '';
      const minEl = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigEffortMin'));
      const maxEl = /** @type {HTMLInputElement|null} */ (overlay.querySelector('#exerciseConfigEffortMax'));
      if (minEl) minEl.value = '';
      if (maxEl) maxEl.value = '';
      refreshProgressionUI();
      return;
    }
    const setupSelect = target.closest('[data-setup-select]');
    if (setupSelect) {
      syncSetupDraftFromInputs();
      const id = setupSelect.getAttribute('data-setup-select') || null;
      activeSetupDraft = id && setupDrafts.some((setup) => !setup.archived && setup.id === id) ? id : null;
      setupError = '';
      renderSetupArea();
      refreshProgressionUI();
      const refocus = /** @type {HTMLElement|null} */ ([...overlay.querySelectorAll('[data-setup-select]')]
        .find((node) => (node.getAttribute('data-setup-select') || null) === activeSetupDraft) || null);
      refocus?.focus();
      return;
    }
    if (target.closest('[data-setup-add]')) {
      syncSetupDraftFromInputs();
      const selectable = setupDrafts.filter((setup) => !setup.archived);
      if (selectable.length < MAX_EXERCISE_SETUPS && setupDrafts.length < MAX_STORED_EXERCISE_SETUPS) {
        const ids = new Set(setupDrafts.map((setup) => setup.id));
        let id = newExerciseSetupId();
        while (ids.has(id)) id = newExerciseSetupId();
        const names = new Set(selectable.map((setup) => String(setup.name || '').trim().toLowerCase()));
        let nameN = selectable.length + 1;
        while (names.has(`setup ${nameN}`.toLowerCase())) nameN += 1;
        const setup = {
          id,
          name: `Setup ${nameN}`,
          incrementKg: null,
          incrementDisplay: '',
          ladder: { kg: [], lb: [] },
          ladderDisplay: '',
          loadModel: {},
          archived: false,
        };
        setupDrafts.push(setup);
        activeSetupDraft = setup.id;
        setupError = '';
        renderSetupArea();
        refreshProgressionUI();
        const focus = /** @type {HTMLElement|null} */ (overlay.querySelector('#exerciseConfigSetupName'));
        if (focus) { focus.focus(); if (focus instanceof HTMLInputElement) focus.select(); }
      }
      return;
    }
    const setupRestore = target.closest('[data-setup-restore]');
    if (setupRestore) {
      syncSetupDraftFromInputs();
      const id = setupRestore.getAttribute('data-setup-restore') || '';
      const restored = setupDrafts.find((setup) => setup.id === id && setup.archived);
      if (restored) {
        const activeCount = setupDrafts.filter((setup) => !setup.archived).length;
        if (activeCount >= MAX_EXERCISE_SETUPS) {
          setupError = `You already have ${MAX_EXERCISE_SETUPS} active setups. Remove one before restoring another.`;
        } else {
          restored.archived = false;
          activeSetupDraft = restored.id;
          setupError = '';
        }
        renderSetupArea();
        refreshProgressionUI();
        const refocus = /** @type {HTMLElement|null} */ ([...overlay.querySelectorAll('[data-setup-select]')]
          .find((node) => (node.getAttribute('data-setup-select') || null) === activeSetupDraft)
          || overlay.querySelector('#exerciseConfigSetupDetails summary'));
        refocus?.focus();
      }
      return;
    }
    if (target.closest('[data-setup-remove]')) {
      syncSetupDraftFromInputs();
      const selected = selectedSetupDraft();
      if (selected) {
        selected.archived = true;
        const next = setupDrafts.find((setup) => !setup.archived) || null;
        activeSetupDraft = next ? next.id : null;
        setupError = '';
        renderSetupArea();
        refreshProgressionUI();
        // Removing a chip removes the focused button too; return focus to the
        // replacement selection (or the Add control) instead of the body.
        const refocus = /** @type {HTMLElement|null} */ ([...overlay.querySelectorAll('[data-setup-select]')]
          .find((node) => (node.getAttribute('data-setup-select') || null) === activeSetupDraft)
          || overlay.querySelector('[data-setup-add]')
          || overlay.querySelector('#exerciseConfigSetupDetails summary'));
        refocus?.focus();
      }
      return;
    }
    if (target.closest('[data-open-progression-history]')) {
      const activeProgram = state?.customPrograms?.find((entry) => entry?.id === state.activeProgramId)
        || resolveProgramForState(state, state?.activeProgramId);
      openProgressionHistorySheet({ state, program: activeProgram, exerciseName: name });
      return;
    }
    if (target.closest('[data-cm="cancel"]')) { close(); return; }
    if (target.closest('[data-cm="ok"]')) save();
  });
  overlay.addEventListener('keydown', (event) => {
    if (/** @type {KeyboardEvent} */ (event).key === 'Escape') close();
  });

  openManagedModal(overlay, {
    initialFocus: '[data-cm="ok"]',
    onRequestClose: close,
  });
  requestAnimationFrame(() => overlay.classList.add('cmodal--in'));
}
