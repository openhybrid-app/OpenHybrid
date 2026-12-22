// ==========================================
// ONBOARDING FLOW
// ==========================================
import { saveStateToLocalStorage, getProgramById, reseedActiveProgramIntoWeek, startProgramActivation } from './state.js';
import { requestNotificationPermission } from './notifications.js';
import { provisionalScore } from './onboarding/provisional-score.js';
import { recommendStarterPrograms } from './onboarding/starter-programs.js';
import { difficultyDisclosure, onboardingSettings } from './onboarding/preferences.js';
import { normalizeWeightUnit } from './metrics/weight-unit.js';
import { applyActiveEquipment } from './equipment-profiles.js';
import { todayKey } from './dates.js';
import { completeRecoveryGate } from './state/recovery-gate.js';
import { toCanonicalWeight } from './metrics/weight-unit.js';
import { isCanonicalSex, normalizeSex } from './profile/sex.js';

let _getState;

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

export function startOnboarding() {
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay) return;
  _selectedSex = null;
  _syncSexUI();
  _setSexError('');
  _showRecoveryGateway();
  _showStep(1);
  overlay.classList.add('active');
}

function _showRecoveryGateway() {
  const gateway = document.getElementById('obRecoveryGateway');
  const setup = document.getElementById('obNewProfileSetup');
  if (gateway) gateway.hidden = false;
  if (setup) setup.hidden = true;
}

function _showNewProfileSetup() {
  const gateway = document.getElementById('obRecoveryGateway');
  const setup = document.getElementById('obNewProfileSetup');
  if (gateway) gateway.hidden = true;
  if (setup) setup.hidden = false;
  document.getElementById('obName')?.focus();
}

const GOAL_PROGRAMS = {
  strength:  ['ppl_hypertrophy', 'jacked_and_tan_2', 'reddit_ppl', 'nsuns_531'],
  hybrid:    ['hybrid_engine', 'hybrid_strength_5k', 'kong_savage_size'],
  endurance: ['hybrid_engine', 'hybrid_strength_5k'],
};

const PROGRAM_META = {
  hybrid_engine:       { name: 'Sub-20 5K Hybrid Engine',       desc: 'Balanced running performance & strength' },
  hybrid_strength_5k:  { name: 'Hybrid Strength & 5K Builder',  desc: 'Strength-first with structured aerobic work' },
  kong_savage_size:    { name: 'KONG: Savage Size',             desc: 'Intensity-focused hypertrophy' },
  ppl_hypertrophy:     { name: 'Push Pull Legs',                desc: 'Classic 6-day hypertrophy split' },
  jacked_and_tan_2:    { name: 'GZCL: Jacked & Tan 2.0',       desc: 'Tier-based powerlifting progression' },
  reddit_ppl:          { name: 'Reddit PPL',                    desc: 'High-volume 6-day proven program' },
  nsuns_531:           { name: 'nSuns 5/3/1',                   desc: 'Autoregulated strength + accessory work' },
};

let _selectedGoal    = 'hybrid';
let _selectedProgram = 'hybrid_engine';
let _weightUnit      = 'kg';
let _distUnit        = 'km';
let _fitnessLevel    = 'intermediate';
let _equipmentTier   = 'gym';
// V2-2 — the two self-reports (alongside experience level) that seed the
// provisional Hybrid Score reveal at the end of onboarding.
let _weeklyFrequency = 'some';   // low | some | high | daily
let _recoveryFeel    = 'ok';     // low | ok | fresh
let _sessionMinutes  = 45;       // typical session length
// Mandatory and deliberately without a default: the athlete must explicitly
// choose Male or Female before the profile can be completed.
let _selectedSex     = null;     // male | female | null

function _syncSexUI() {
  document.querySelectorAll('[data-action="ob-sex"]').forEach((button) => {
    const selected = isCanonicalSex(_selectedSex) && button.dataset.sex === _selectedSex;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
}

function _setSexError(message) {
  const error = document.getElementById('obSexError');
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
  const field = document.getElementById('obSexChoices');
  if (field) field.classList.toggle('is-invalid', !!message);
}

function _showStep(n) {
  let active = null;
  document.querySelectorAll('.ob-step').forEach((el, i) => {
    const isActive = i + 1 === n;
    el.classList.toggle('ob-step-active', isActive);
    if (isActive) active = el;
  });
  if (!active) return;
  // Keep tall steps (320px / 200% text) starting at their heading and move
  // focus there so keyboard/screen-reader users hear the new step after Back
  // or auto-advance. Inputs on earlier steps stay in the DOM untouched.
  active.scrollTop = 0;
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay?.classList.contains('active')) return;
  const heading = [...active.querySelectorAll('.ob-heading')]
    .find((el) => !el.closest('[hidden]') && el.getClientRects().length > 0);
  if (heading) {
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}

// C1 — the picker is level-, equipment-, frequency- and time-aware. Rank the
// catalog against the self-reports so the first program fits; fall back to the
// curated goal list if the recommender comes back empty.
function _renderProgramList() {
  const list = document.getElementById('obProgramList');
  if (!list) return;

  const recs = recommendStarterPrograms({
    goal: _selectedGoal, level: _fitnessLevel, equipmentTier: _equipmentTier,
    frequency: _weeklyFrequency, sessionMinutes: _sessionMinutes,
  });

  // The one line that shapes week 1: duration · frequency · session length. From
  // the program object (recs) or a catalog lookup (fallback list).
  const metaLine = (p) => {
    if (!p) return '';
    const wk = p.durationWeeks || p.totalWeeks;
    const sd = p.sessionDurationMinutes;
    return [wk ? `${wk} wks` : '', p.sessionsPerWeek ? `${p.sessionsPerWeek}×/wk` : '', sd?.max ? `~${sd.max} min` : '']
      .filter(Boolean).join(' · ');
  };

  let cards;
  if (recs.length) {
    // Keep the current selection if it's still in the list, else pick the top.
    if (!recs.some(p => p.id === _selectedProgram)) _selectedProgram = recs[0].id;
    cards = recs.map(p => ({
      id: p.id,
      name: p.name,
      desc: p.tagline || p.dossier?.focus || '',
      meta: metaLine(p),
      difficulty: difficultyDisclosure(p.difficulty, _fitnessLevel),
    }));
  } else {
    const ids = GOAL_PROGRAMS[_selectedGoal] || [];
    if (!ids.includes(_selectedProgram)) _selectedProgram = ids[0] || 'hybrid_engine';
    cards = ids.map(id => ({ id, ...(PROGRAM_META[id] || { name: id, desc: '' }), meta: metaLine(getProgramById(id)) }));
  }

  list.innerHTML = cards.map(c =>
    `<button class="ob-prog-card${c.id === _selectedProgram ? ' active' : ''}" data-action="ob-program" data-program="${c.id}">
      <span class="ob-prog-name">${c.name}</span>
      <span class="ob-prog-desc">${c.desc}</span>
      ${c.meta ? `<span class="ob-prog-meta">${c.meta}</span>` : ''}
      ${c.difficulty ? `<span class="ob-prog-difficulty ob-prog-difficulty--${c.difficulty.relation}"><strong>${c.difficulty.label}</strong> · ${c.difficulty.explanation}</span>` : ''}
    </button>`).join('');
}

export function handleOnboardingAction(action, target) {
  if (action === 'ob-start-new') {
    _showNewProfileSetup();
  } else if (action === 'ob-back-recovery') {
    _showRecoveryGateway();
    document.querySelector('[data-action="ob-start-new"]')?.focus();
  } else if (action === 'ob-import-backup') {
    document.getElementById('onboardingImportFile')?.click();
  } else if (action === 'ob-sex') {
    const sex = normalizeSex(target.dataset.sex);
    if (!sex) return;
    _selectedSex = sex;
    _syncSexUI();
    _setSexError('');
  } else if (action === 'ob-next') {
    const toStep = parseInt(target.dataset.to, 10);
    if (toStep === 2) {
      const name = document.getElementById('obName')?.value?.trim();
      if (!name) { document.getElementById('obName')?.focus(); return; }
      if (!isCanonicalSex(_selectedSex)) {
        _setSexError('Choose Male or Female to continue.');
        document.querySelector('[data-action="ob-sex"]')?.focus();
        return;
      }
      _setSexError('');
    }
    // Entering the program picker: re-rank now that level + equipment are known.
    if (toStep === 4) _renderProgramList();
    _showStep(toStep);
  } else if (action === 'ob-back') {
    _showStep(parseInt(target.dataset.to, 10));
  } else if (action === 'ob-goal') {
    _selectedGoal = target.dataset.goal;
    document.querySelectorAll('[data-action="ob-goal"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
    _selectedProgram = GOAL_PROGRAMS[_selectedGoal]?.[0] || 'hybrid_engine';
    _renderProgramList();
    setTimeout(() => _showStep(3), 120);
  } else if (action === 'ob-level') {
    _fitnessLevel = target.dataset.level;
    document.querySelectorAll('[data-action="ob-level"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
  } else if (action === 'ob-frequency') {
    _weeklyFrequency = target.dataset.freq;
    document.querySelectorAll('[data-action="ob-frequency"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
    _renderProgramList();
  } else if (action === 'ob-session') {
    const minutes = Number(target.dataset.minutes);
    _sessionMinutes = [30, 45, 60, 90].includes(minutes) ? minutes : 45;
    document.querySelectorAll('[data-action="ob-session"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
    _renderProgramList();
  } else if (action === 'ob-recovery') {
    _recoveryFeel = target.dataset.recovery;
    document.querySelectorAll('[data-action="ob-recovery"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
  } else if (action === 'ob-equipment') {
    _equipmentTier = target.dataset.tier;
    document.querySelectorAll('[data-action="ob-equipment"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
  } else if (action === 'ob-program') {
    _selectedProgram = target.dataset.program;
    document.querySelectorAll('[data-action="ob-program"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
    setTimeout(() => _showStep(5), 180);
  } else if (action === 'ob-unit') {
    _weightUnit = target.dataset.unit;
    document.querySelectorAll('[data-action="ob-unit"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
  } else if (action === 'ob-dist-unit') {
    _distUnit = target.dataset.unit;
    document.querySelectorAll('[data-action="ob-dist-unit"]').forEach(b => b.classList.remove('active'));
    target.classList.add('active');
  } else if (action === 'ob-notif-enable') {
    // Daily-coach step: ask for the OS permission, then finish either way — a
    // denial must never trap the user in onboarding. Granting arms the morning
    // briefing reminder (notifications.js _armAll).
    target.disabled = true;
    requestNotificationPermission()
      .catch(() => ({ granted: false }))
      .then(() => _finish());
  } else if (action === 'ob-notif-skip') {
    _finish();
  } else if (action === 'ob-finish') {
    _finish();
  }
}

function _finish() {
  const appState = _getState();
  if (!appState.settings) appState.settings = {};

  if (!isCanonicalSex(_selectedSex)) {
    _showStep(1);
    _setSexError('Choose Male or Female to continue.');
    document.querySelector('[data-action="ob-sex"]')?.focus();
    return;
  }

  const name = document.getElementById('obName')?.value?.trim();
  if (name) appState.settings.name = name;
  appState.settings.sex = _selectedSex;

  appState.activeProgramId              = _selectedProgram;
  // Boot seeded week 1 under the DEFAULT program before the user picked one. Begin
  // the user's FIRST real program activation, which archives the boot run's (empty)
  // scaffolding, then re-point every materialised week at the chosen program.
  // Otherwise the cockpit renders the default program's set rows under the new
  // program's "Target: N × M" label — see reseedActiveProgramIntoWeek for the guard.
  try {
    startProgramActivation(_selectedProgram, appState.currentWeek || 1);
    Object.keys(appState.weeks || {}).forEach(wk => reseedActiveProgramIntoWeek(wk));
  } catch (_) {}
  appState.settings.weightUnit          = normalizeWeightUnit(_weightUnit);
  appState.settings.distanceUnit        = _distUnit;
  Object.assign(appState.settings, onboardingSettings({
    goal: _selectedGoal,
    level: _fitnessLevel,
    equipmentTier: _equipmentTier,
  }));
  // The equipment answer belongs to the active profile, which boot reprojects
  // over the legacy fields. Writing settings.equipment alone reverted a home
  // athlete to a full gym on the next launch (S-F1).
  applyActiveEquipment(appState, appState.settings.equipment);
  appState.settings.weeklyFrequency     = _weeklyFrequency;
  appState.settings.sessionMinutes      = _sessionMinutes;
  // `_recoveryFeel` still seeds the provisional Hybrid Score priors below, but
  // the retired settings.recoveryFeel store is no longer written.
  appState.settings.onboardingComplete  = true;
  if (!isCanonicalSex(appState.settings.sex)) {
    appState.settings.onboardingComplete = false;
    _showStep(1);
    _setSexError('Choose Male or Female to continue.');
    return;
  }
  document.documentElement.dataset.theme = appState.settings.theme || 'dark';

  // Persist the provisional pillars so Home shows the SAME starting Score the
  // reveal just promised (instead of a bare-engine 0). The engine uses these as
  // low-confidence priors that decay as real sessions are logged; storing only
  // the pillar sub-scores keeps it compact and data-safe.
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
  const bwDisplay = parseFloat(document.getElementById('obBodyWeight')?.value);
  const bw = toCanonicalWeight(bwDisplay, appState.settings?.weightUnit);
  if (bw != null && bw > 0) {
    appState.settings.defaultBodyWeight = bw;
    if (!appState.bodyWeightLog) appState.bodyWeightLog = [];
    const today = todayKey();
    const idx = appState.bodyWeightLog.findIndex(l => l.date === today);
    if (idx >= 0) appState.bodyWeightLog[idx].weight = bw;
    else appState.bodyWeightLog.push({ date: today, weight: bw });
  }

  // Deliberately completing new-profile setup releases the fresh-device write
  // lock. Until this point, blank defaults cannot overwrite a real local
  // profile waiting to be restored.
  completeRecoveryGate();
  saveStateToLocalStorage(true);

  const initials = name
    ? name.trim().split(/\s+/).map(w => w[0].toUpperCase()).slice(0, 2).join('')
    : '?';
  ['profileAvatarInitials', 'settingsAvatarLarge'].forEach(id => {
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
}
