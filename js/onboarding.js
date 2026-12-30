// @ts-check
// ==========================================
// ONBOARDING FLOW 2.0
// ==========================================
import {
  saveStateToLocalStorage, setAppState, getProgramById, reseedActiveProgramIntoWeek,
  startProgramActivation, verifyWeekStorageSchema,
} from './state.js';
import { requestNotificationPermission } from './notifications.js';
import { provisionalScore } from './onboarding/provisional-score.js';
import { recommendStarterPrograms } from './onboarding/starter-programs.js';
import {
  difficultyDisclosure, goalFromInterests, goalLabel, onboardingSettings,
} from './onboarding/preferences.js';
import {
  clearOnboardingDraft, readOnboardingDraft, writeOnboardingDraft,
} from './onboarding/draft.js';
import { normalizeWeightUnit } from './metrics/weight-unit.js';
import { applyActiveEquipment } from './equipment-profiles.js';
import { todayKey } from './dates.js';
import { beginRecoveryGate, completeRecoveryGate } from './state/recovery-gate.js';
import { toCanonicalWeight } from './metrics/weight-unit.js';
import { isCanonicalSex, normalizeSex } from './profile/sex.js';
import { applyOnboardingExperience, experiencePresetForInterests, experiencePresetLabel } from './experience-presets.js';
import { escapeHtml } from './util.js';
import { showToast } from './toast.js';

let _getState;

const PROGRAM_META = {
  hybrid_engine:       { name: 'Sub-20 5K Hybrid Engine',       desc: 'Balanced running performance & strength' },
  hybrid_strength_5k:  { name: 'Hybrid Strength & 5K Builder',  desc: 'Strength-first with structured aerobic work' },
  kong_savage_size:    { name: 'KONG: Savage Size',             desc: 'Intensity-focused hypertrophy' },
  ppl_hypertrophy:     { name: 'Push Pull Legs',                desc: 'Classic 6-day hypertrophy split' },
  jacked_and_tan_2:    { name: 'GZCL: Jacked & Tan 2.0',       desc: 'Tier-based powerlifting progression' },
  reddit_ppl:          { name: 'Reddit PPL',                    desc: 'High-volume 6-day proven program' },
  nsuns_531:           { name: 'nSuns 5/3/1',                   desc: 'Autoregulated strength + accessory work' },
};

let _step = 1;
let _profileOpen = false;
let _selectedInterests = new Set();
let _selectedProgram = 'hybrid_engine';
let _weightUnit = 'kg';
let _distUnit = 'km';
let _fitnessLevel = 'intermediate';
let _equipmentTier = 'gym';
let _weeklyFrequency = 'some';
let _recoveryFeel = 'ok';
let _sessionMinutes = 45;
let _weightGoal = 'maintain';
// Mandatory and deliberately without a default: the athlete must explicitly
// choose Male or Female before the profile can be completed.
let _selectedSex = null;
let _inputListenersBound = false;
let _lastRecommended = [];

export function initOnboarding(getStateFn) {
  _getState = getStateFn;
}

export function shouldShowOnboarding() {
  const s = _getState();
  if (s.settings?.onboardingComplete) return false;

  // Existing user: had a saved state blob on load (or real logged data) — skip
  // onboarding and mark done. We deliberately DON'T test `weeks` here: boot seeds
  // an empty week scaffold before this runs, so a weeks-key check would flag every
  // brand-new install as "existing" and suppress onboarding entirely.
  const hasData = s._hadStoredState
    || s.settings?.name
    || (s.bodyWeightLog || []).length > 0
    || (s.customExercises || []).length > 0;

  if (hasData) {
    if (!s.settings) s.settings = {};
    s.settings.onboardingComplete = true;
    import('./state.js').then(({ saveStateToLocalStorage }) => saveStateToLocalStorage(true));
    return false;
  }

  return true;
}

function _resetDefaults() {
  _step = 1;
  _profileOpen = false;
  _selectedInterests = new Set();
  _selectedProgram = 'hybrid_engine';
  _weightUnit = 'kg';
  _distUnit = 'km';
  _fitnessLevel = 'intermediate';
  _equipmentTier = 'gym';
  _weeklyFrequency = 'some';
  _recoveryFeel = 'ok';
  _sessionMinutes = 45;
  _weightGoal = 'maintain';
  _selectedSex = null;
}

const _inputValue = (id) => /** @type {HTMLInputElement|null} */ (document.getElementById(id))?.value || '';

function _draftPayload() {
  return {
    v: 1,
    step: _step,
    profileOpen: _profileOpen,
    name: _inputValue('obName'),
    sex: _selectedSex,
    interests: [..._selectedInterests],
    level: _fitnessLevel,
    frequency: _weeklyFrequency,
    sessionMinutes: _sessionMinutes,
    recovery: _recoveryFeel,
    equipmentTier: _equipmentTier,
    weightGoal: _weightGoal,
    weightUnit: _weightUnit,
    distanceUnit: _distUnit,
    bodyWeight: _inputValue('obBodyWeight'),
    program: _selectedProgram,
  };
}

function _persistDraft() {
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay?.classList.contains('active')) return;
  writeOnboardingDraft(_draftPayload());
}

function _bindInputPersistence() {
  if (_inputListenersBound) return;
  _inputListenersBound = true;
  for (const id of ['obName', 'obBodyWeight']) {
    document.getElementById(id)?.addEventListener('input', () => {
      if (id === 'obName') {
        const err = document.getElementById('obNameError');
        if (err) err.hidden = true;
      }
      _persistDraft();
    });
  }
}

function _setChoice(selector, isActive) {
  document.querySelectorAll(selector).forEach((button) => {
    const active = !!isActive(button);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function _syncSexUI() {
  _setChoice('[data-action="ob-sex"]', (button) => isCanonicalSex(_selectedSex) && button.dataset.sex === _selectedSex);
}

function _setSexError(message) {
  const error = document.getElementById('obSexError');
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
  const field = document.getElementById('obSexChoices');
  if (field) field.classList.toggle('is-invalid', !!message);
}

function _setNameError(message) {
  const error = document.getElementById('obNameError');
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
}

function _setFocusError(message) {
  const error = document.getElementById('obFocusError');
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
  const group = document.getElementById('obInterests');
  if (group) group.classList.toggle('is-invalid', !!message);
}

function _syncFocusSummary() {
  const summary = document.getElementById('obFocusSummary');
  if (!summary) return;
  const goal = goalFromInterests(_selectedInterests);
  const preset = experiencePresetLabel(experiencePresetForInterests(_selectedInterests));
  summary.textContent = goal
    ? `Your focus: ${goalLabel(goal)} · ${preset} experience.`
    : 'Choose one or both — this maps to your training goal.';
  summary.dataset.experiencePreset = experiencePresetForInterests(_selectedInterests);
}

function _syncAllUI() {
  _syncSexUI();
  _setChoice('[data-action="ob-interest"]', (button) => _selectedInterests.has(button.dataset.interest || ''));
  _setChoice('[data-action="ob-level"]', (button) => button.dataset.level === _fitnessLevel);
  _setChoice('[data-action="ob-frequency"]', (button) => button.dataset.freq === _weeklyFrequency);
  _setChoice('[data-action="ob-session"]', (button) => Number(button.dataset.minutes) === _sessionMinutes);
  _setChoice('[data-action="ob-recovery"]', (button) => button.dataset.recovery === _recoveryFeel);
  _setChoice('[data-action="ob-equipment"]', (button) => button.dataset.tier === _equipmentTier);
  _setChoice('[data-action="ob-body-goal"]', (button) => button.dataset.bodyGoal === _weightGoal);
  _setChoice('[data-action="ob-unit"]', (button) => (button.dataset.unit === 'lb' ? 'lb' : 'kg') === (_weightUnit === 'lb' || _weightUnit === 'lbs' ? 'lb' : 'kg'));
  _setChoice('[data-action="ob-dist-unit"]', (button) => button.dataset.unit === _distUnit);
  const weightInput = document.getElementById('obBodyWeight');
  if (weightInput) weightInput.setAttribute('placeholder', _weightUnit === 'lb' ? 'e.g. 165' : 'e.g. 75');
  _syncFocusSummary();
  _setNameError('');
  _syncSexUI();
}

function _populateFromDraft(draft) {
  _step = draft.step;
  _profileOpen = draft.profileOpen;
  _selectedInterests = new Set(draft.interests);
  _fitnessLevel = draft.level;
  _weeklyFrequency = draft.frequency;
  _sessionMinutes = draft.sessionMinutes;
  _recoveryFeel = draft.recovery;
  _equipmentTier = draft.equipmentTier;
  _weightGoal = draft.weightGoal;
  _weightUnit = draft.weightUnit;
  _distUnit = draft.distanceUnit;
  _selectedSex = draft.sex;
  if (draft.program) _selectedProgram = draft.program;
  const nameInput = /** @type {HTMLInputElement|null} */ (document.getElementById('obName'));
  if (nameInput) nameInput.value = draft.name;
  const weightInput = /** @type {HTMLInputElement|null} */ (document.getElementById('obBodyWeight'));
  if (weightInput) weightInput.value = draft.bodyWeight;
}

function _showRecoveryGateway() {
  _profileOpen = false;
  const gateway = document.getElementById('obRecoveryGateway');
  const setup = document.getElementById('obNewProfileSetup');
  if (gateway) gateway.hidden = false;
  if (setup) setup.hidden = true;
}

function _showNewProfileSetup() {
  _profileOpen = true;
  const gateway = document.getElementById('obRecoveryGateway');
  const setup = document.getElementById('obNewProfileSetup');
  if (gateway) gateway.hidden = true;
  if (setup) setup.hidden = false;
  /** @type {HTMLElement|null} */ (document.getElementById('obName'))?.focus();
  _updateProgressLabels();
}

function _updateProgressLabels() {
  const labels = {
    1: 'Profile',
    2: 'Focus',
    3: 'Training',
    4: 'Plan',
    5: 'Ready',
  };
  document.querySelectorAll('.ob-step').forEach((stepEl, index) => {
    const n = Math.min(5, index + 1);
    const progress = stepEl.querySelector('[data-ob-progress]');
    if (progress) progress.textContent = `Step ${n} of 5 · ${labels[n]}`;
  });
}

function _showStep(n) {
  _step = Number.isInteger(n) ? Math.max(1, Math.min(5, n)) : 1;
  /** @type {HTMLElement|null} */ let active = null;
  document.querySelectorAll('.ob-step').forEach((el, i) => {
    const isActive = i + 1 === _step;
    el.classList.toggle('ob-step-active', isActive);
    if (isActive) active = /** @type {HTMLElement} */ (el);
  });
  if (!active) return;
  if (_step > 1) _profileOpen = true;
  if (_step === 1) {
    if (_profileOpen) _showNewProfileSetup();
    else _showRecoveryGateway();
  }
  if (_step === 5) _renderReadySummary();
  // Keep tall steps (320px / 200% text) starting at their heading and move
  // focus there so keyboard/screen-reader users hear the new step after Back
  // or auto-advance. Inputs on earlier steps stay in the DOM untouched.
  active.scrollTop = 0;
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay?.classList.contains('active')) return;
  const heading = /** @type {HTMLElement|undefined} */ ([...active.querySelectorAll('.ob-heading')]
    .find((el) => !el.closest('[hidden]') && el.getClientRects().length > 0));
  if (heading) {
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}

// Rank catalog programs against the focus, level, equipment, frequency and time
// self-reports so the first plan fits; fall back to the curated list if empty.
function _renderProgramList() {
  const list = document.getElementById('obProgramList');
  if (!list) return;
  const goal = goalFromInterests(_selectedInterests) || 'hybrid';
  const recs = recommendStarterPrograms({
    goal, level: _fitnessLevel, equipmentTier: _equipmentTier,
    frequency: _weeklyFrequency, sessionMinutes: _sessionMinutes,
  });
  _lastRecommended = recs;
  const metaLine = (p) => {
    if (!p) return '';
    const wk = p.durationWeeks || p.totalWeeks;
    const sd = p.sessionDurationMinutes;
    return [wk ? `${wk} wks` : '', p.sessionsPerWeek ? `${p.sessionsPerWeek}×/wk` : '', sd?.max ? `~${sd.max} min` : '']
      .filter(Boolean).join(' · ');
  };
  let cards;
  if (recs.length) {
    if (!recs.some((p) => p.id === _selectedProgram)) _selectedProgram = recs[0].id;
    cards = recs.map((p) => ({
      id: p.id,
      name: p.name,
      desc: p.tagline || p.dossier?.focus || '',
      meta: metaLine(p),
      difficulty: difficultyDisclosure(p.difficulty, _fitnessLevel),
    }));
  } else {
    const fallbackIds = goal === 'strength'
      ? ['ppl_hypertrophy', 'jacked_and_tan_2', 'reddit_ppl', 'nsuns_531']
      : goal === 'endurance'
        ? ['hybrid_engine', 'hybrid_strength_5k']
        : ['hybrid_engine', 'hybrid_strength_5k', 'kong_savage_size'];
    if (!fallbackIds.includes(_selectedProgram)) _selectedProgram = fallbackIds[0];
    cards = fallbackIds.map((id) => {
      const p = getProgramById(id);
      return { id, name: p?.name || PROGRAM_META[id]?.name || id, desc: p?.tagline || PROGRAM_META[id]?.desc || '', meta: metaLine(p) };
    });
  }
  list.innerHTML = cards.map((card) => `
    <button type="button" class="ob-prog-card${card.id === _selectedProgram ? ' active' : ''}" data-action="ob-program" data-program="${escapeHtml(card.id)}" aria-pressed="${card.id === _selectedProgram ? 'true' : 'false'}">
      <span class="ob-prog-name">${escapeHtml(card.name)}</span>
      <span class="ob-prog-desc">${escapeHtml(card.desc)}</span>
      ${card.meta ? `<span class="ob-prog-meta">${escapeHtml(card.meta)}</span>` : ''}
      ${card.difficulty ? `<span class="ob-prog-difficulty ob-prog-difficulty--${escAttr(card.difficulty.relation)}"><strong>${escapeHtml(card.difficulty.label)}</strong> · ${escapeHtml(card.difficulty.explanation)}</span>` : ''}
    </button>`).join('');
  _persistDraft();
}

function escAttr(value) {
  return String(value || '').replace(/[^a-z-]/gi, '');
}

function _programName(id) {
  return getProgramById(id)?.name || PROGRAM_META[id]?.name || _lastRecommended.find((p) => p.id === id)?.name || id || 'Balanced starter plan';
}

function _renderReadySummary() {
  const host = document.getElementById('obReadySummary');
  if (!host) return;
  const name = _inputValue('obName').trim();
  const goal = goalFromInterests(_selectedInterests) || 'hybrid';
  const levelLabel = _fitnessLevel[0].toUpperCase() + _fitnessLevel.slice(1);
  const freqLabel = { low: '1–2 days / week', some: '3–4 days / week', high: '5–6 days / week', daily: 'Daily' }[_weeklyFrequency];
  const equipmentLabel = _equipmentTier === 'home' ? 'Home basics' : 'Full gym';
  const bodyGoalLabel = { cut: 'Lose fat', maintain: 'Maintain', bulk: 'Build muscle' }[_weightGoal];
  const rows = [
    ['Profile', name || 'Your profile'],
    ['Focus', `${goalLabel(goal)} · ${experiencePresetLabel(experiencePresetForInterests(_selectedInterests))} preset`],
    ['Starting plan', _programName(_selectedProgram)],
    ['Experience', levelLabel],
    ['Schedule', `${freqLabel} · ${_sessionMinutes} min`],
    ['Equipment', equipmentLabel],
    ['Body goal', bodyGoalLabel],
  ];
  host.innerHTML = rows.map(([label, value]) => `<div class="ob-summary-row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
}

export function startOnboarding() {
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay) return;
  _bindInputPersistence();
  _resetDefaults();
  const draft = readOnboardingDraft();
  if (draft) {
    _populateFromDraft(draft);
    _syncAllUI();
    if (_step >= 4) _renderProgramList();
  } else {
    const nameInput = /** @type {HTMLInputElement|null} */ (document.getElementById('obName'));
    if (nameInput) nameInput.value = '';
    const weightInput = /** @type {HTMLInputElement|null} */ (document.getElementById('obBodyWeight'));
    if (weightInput) weightInput.value = '';
    _syncAllUI();
  }
  _setNameError('');
  _setSexError('');
  _setFocusError('');
  _updateProgressLabels();
  _syncSexUI();
  if (_step === 1 && _profileOpen) _showNewProfileSetup();
  else if (_step === 1) _showRecoveryGateway();
  overlay.classList.add('active');
  _showStep(_step);
}

function _setInvalidProfileFocus() {
  if (!isCanonicalSex(_selectedSex)) {
    _setSexError('Choose Male or Female to continue.');
    /** @type {HTMLElement|null} */ (document.querySelector('[data-action="ob-sex"]'))?.focus();
    return true;
  }
  _setSexError('');
  const name = _inputValue('obName').trim();
  if (!name) {
    _setNameError('Enter your name to continue.');
    /** @type {HTMLElement|null} */ (document.getElementById('obName'))?.focus();
    return true;
  }
  _setNameError('');
  return false;
}

/**
 * @param {string} action
 * @param {HTMLElement} target
 */
export function handleOnboardingAction(action, target) {
  if (action === 'ob-start-new') {
    _showNewProfileSetup();
    _persistDraft();
  } else if (action === 'ob-back-recovery') {
    _showRecoveryGateway();
    _persistDraft();
    /** @type {HTMLElement|null} */ (document.querySelector('[data-action="ob-start-new"]'))?.focus();
  } else if (action === 'ob-import-backup') {
    document.getElementById('onboardingImportFile')?.click();
  } else if (action === 'ob-sex') {
    const sex = normalizeSex(target.dataset.sex);
    if (!sex) return;
    _selectedSex = sex;
    _syncSexUI();
    _setSexError('');
    _persistDraft();
  } else if (action === 'ob-interest') {
    const interest = target.dataset.interest;
    if (!['strength', 'running'].includes(interest || '')) return;
    if (_selectedInterests.has(interest)) _selectedInterests.delete(interest);
    else _selectedInterests.add(interest);
    _syncAllUI();
    _setFocusError('');
    _persistDraft();
  } else if (action === 'ob-next') {
    const toStep = parseInt(target.dataset.to, 10);
    if (toStep === 2) {
      if (_setInvalidProfileFocus()) return;
    }
    if (toStep === 3) {
      if (!goalFromInterests(_selectedInterests)) {
        _setFocusError('Choose Strength, Running, or both to continue.');
        /** @type {HTMLElement|null} */ (document.querySelector('[data-action="ob-interest"]'))?.focus();
        return;
      }
      _setFocusError('');
    }
    // Entering the program picker: re-rank now that every input is known.
    if (toStep === 4) _renderProgramList();
    if (toStep === 5) _renderReadySummary();
    _showStep(toStep);
    _persistDraft();
  } else if (action === 'ob-back') {
    _showStep(parseInt(target.dataset.to, 10));
    _persistDraft();
  } else if (action === 'ob-level') {
    _fitnessLevel = target.dataset.level || 'intermediate';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-frequency') {
    _weeklyFrequency = target.dataset.freq || 'some';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-session') {
    const minutes = Number(target.dataset.minutes);
    _sessionMinutes = [30, 45, 60, 90].includes(minutes) ? minutes : 45;
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-recovery') {
    _recoveryFeel = target.dataset.recovery || 'ok';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-equipment') {
    _equipmentTier = target.dataset.tier === 'home' ? 'home' : 'gym';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-body-goal') {
    _weightGoal = ['cut', 'maintain', 'bulk'].includes(target.dataset.bodyGoal) ? target.dataset.bodyGoal : 'maintain';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-program') {
    const id = target.dataset.program;
    if (!id) return;
    _selectedProgram = id;
    document.querySelectorAll('[data-action="ob-program"]').forEach((node) => {
      const button = /** @type {HTMLElement} */ (node);
      const active = button.dataset.program === id;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    _renderReadySummary();
    _persistDraft();
    setTimeout(() => { if (_step === 4) { _renderReadySummary(); _showStep(5); _persistDraft(); } }, 180);
  } else if (action === 'ob-unit') {
    _weightUnit = target.dataset.unit === 'lb' ? 'lb' : 'kg';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-dist-unit') {
    _distUnit = target.dataset.unit === 'mi' ? 'mi' : 'km';
    _syncAllUI();
    _persistDraft();
  } else if (action === 'ob-quick-start') {
    if (_setInvalidProfileFocus()) return;
    // Quick start deliberately keeps the required profile (including explicit
    // Sex) and uses the app's balanced defaults for every optional answer.
    _selectedInterests = new Set(['strength', 'running']);
    _fitnessLevel = 'intermediate';
    _weeklyFrequency = 'some';
    _sessionMinutes = 45;
    _recoveryFeel = 'ok';
    _equipmentTier = 'gym';
    _weightGoal = 'maintain';
    _weightUnit = 'kg';
    _distUnit = 'km';
    _selectedProgram = 'hybrid_engine';
    const weightInput = /** @type {HTMLInputElement|null} */ (document.getElementById('obBodyWeight'));
    if (weightInput) weightInput.value = '';
    _finish();
  } else if (action === 'ob-notif-enable') {
    /** @type {HTMLButtonElement} */ (target).disabled = true;
    requestNotificationPermission()
      .catch(() => ({ granted: false }))
      .then(() => _finish());
  } else if (action === 'ob-finish' || action === 'ob-notif-skip') {
    _finish();
  }
}

async function _finish() {
  const appState = _getState();
  if (!appState.settings) appState.settings = {};

  if (!isCanonicalSex(_selectedSex)) {
    _showStep(1);
    if (!_profileOpen) _showNewProfileSetup();
    _setSexError('Choose Male or Female to continue.');
    /** @type {HTMLElement|null} */ (document.querySelector('[data-action="ob-sex"]'))?.focus();
    return false;
  }

  const name = _inputValue('obName').trim();
  if (!name) {
    _showStep(1);
    if (!_profileOpen) _showNewProfileSetup();
    _setNameError('Enter your name to continue.');
    /** @type {HTMLElement|null} */ (document.getElementById('obName'))?.focus();
    return false;
  }
  const goal = goalFromInterests(_selectedInterests) || 'hybrid';
  const before = JSON.parse(JSON.stringify(appState));

  appState.settings.name = name;
  appState.settings.sex = _selectedSex;
  appState.activeProgramId = _selectedProgram;

  // Boot seeded week 1 under the DEFAULT program before the user picked one.
  // Begin the user's FIRST real program activation, which archives the boot
  // run's (empty) scaffolding, then re-point every materialised week at the
  // chosen program.
  try {
    const program = getProgramById(_selectedProgram);
    const targetProgram = program ? _selectedProgram : 'hybrid_engine';
    appState.activeProgramId = targetProgram;
    startProgramActivation(targetProgram, appState.currentWeek || 1);
    // Activation may drop the previous empty boot scaffold; materialise the
    // active week for the chosen programme before re-pointing every week so
    // the saved profile carries its initial scaffold immediately.
    verifyWeekStorageSchema(String(appState.currentWeek || 1));
    Object.keys(appState.weeks || {}).forEach((wk) => reseedActiveProgramIntoWeek(wk));
  } catch (error) {
    console.warn('Onboarding program activation failed (non-fatal):', error);
  }
  appState.settings.weightUnit = normalizeWeightUnit(_weightUnit);
  appState.settings.distanceUnit = _distUnit === 'mi' ? 'mi' : 'km';
  Object.assign(appState.settings, onboardingSettings({
    goal,
    level: _fitnessLevel,
    equipmentTier: _equipmentTier,
    weightGoal: _weightGoal,
  }));
  // The onboarding focus also chooses the starting presentation preset. This
  // writes only presentation preferences (modules, hybrid flag and layout);
  // no planned or historical training data is touched.
  applyOnboardingExperience(appState, _selectedInterests, document.documentElement);
  applyActiveEquipment(appState, appState.settings.equipment);
  appState.settings.weeklyFrequency = _weeklyFrequency;
  appState.settings.sessionMinutes = _sessionMinutes;
  appState.settings.weightGoal = _weightGoal;
  appState.settings.onboardingComplete = true;
  if (!isCanonicalSex(appState.settings.sex)) {
    appState.settings.onboardingComplete = false;
    _showStep(1);
    if (!_profileOpen) _showNewProfileSetup();
    _setSexError('Choose Male or Female to continue.');
    return false;
  }
  document.documentElement.dataset.theme = appState.settings.theme || 'dark';

  // Persist the provisional pillars so Home shows the SAME starting Score the
  // reveal promised (instead of a bare-engine 0).
  try {
    const prov = provisionalScore({
      level: _fitnessLevel, frequency: _weeklyFrequency, recovery: _recoveryFeel,
    });
    const provPillars = {};
    for (const [k, p] of Object.entries(prov.pillars || {})) {
      if (p && typeof p.score === 'number') provPillars[k] = p.score;
    }
    if (!appState.hybridScore) appState.hybridScore = { history: [], xp: 0, lastRecordedDate: null };
    appState.hybridScore.provisional = { score: prov.score, pillars: provPillars, createdAt: new Date().toISOString() };
  } catch (_) { /* provisional is a nicety — never block finishing onboarding */ }

  // The onboarding field is in the athlete's unit; storage is kilograms.
  const bwDisplay = parseFloat(_inputValue('obBodyWeight'));
  const bw = toCanonicalWeight(bwDisplay, appState.settings?.weightUnit);
  if (bw != null && bw > 0) {
    appState.settings.defaultBodyWeight = bw;
    if (!appState.bodyWeightLog) appState.bodyWeightLog = [];
    const today = todayKey();
    const idx = appState.bodyWeightLog.findIndex((l) => l.date === today);
    if (idx >= 0) appState.bodyWeightLog[idx].weight = bw;
    else appState.bodyWeightLog.push({ date: today, weight: bw });
  }

  // Deliberately completing new-profile setup releases the fresh-device write
  // lock. Until this point, blank defaults cannot overwrite a real local
  // profile waiting to be restored.
  completeRecoveryGate();
  let saved = false;
  try {
    saved = await saveStateToLocalStorage(true);
  } catch {
    saved = false;
  }
  if (saved === false) {
    // Non-destructive failure: put the untouched fresh state back and keep the
    // draft/overlay so the athlete can retry instead of losing answers.
    try { setAppState(before); } catch { /* best-effort rollback */ }
    beginRecoveryGate();
    showToast('Setup could not be saved on this device. Your answers are still here — try again.', true);
    return false;
  }
  clearOnboardingDraft();

  const initials = name.trim().split(/\s+/).map((w) => w[0].toUpperCase()).slice(0, 2).join('');
  ['profileAvatarInitials', 'settingsAvatarLarge'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = initials;
  });
  const nameDisplay = document.getElementById('settingsNameDisplay');
  if (nameDisplay) nameDisplay.textContent = name || 'Athlete';

  document.getElementById('onboardingOverlay')?.classList.remove('active');
  document.dispatchEvent(new Event('app:storage-loaded'));

  // R14 — hand off to the first session: land on Home (where the Morning
  // Briefing's mission is the clear next action) and mark a guided-CTA on it.
  appState._justOnboarded = true;
  document.dispatchEvent(new CustomEvent('onboarding:finished', { detail: { name: name || '' } }));
  return true;
}
