// ==========================================
// HOME DASHBOARD — coordinator. UI sub-modules live in ./home/
// ==========================================
import { isCardVisible, orderedCards, homeShowGreeting, homeCardSize } from './ui/customize.js';
import { getProgramById, saveStateToLocalStorage } from './state.js';
import { dashboardExperience } from './ui/customize.js';
import { renderDashboardHome } from './dashboard/view.js';
import { computeHybridScore } from './brain/hybrid-score/hybrid-score.js';
import { recordDailyScore } from './brain/hybrid-score/history.js';
import { buildMorningBriefing } from './brain/morning-briefing.js';
import { buildTodayCardModel, readinessRowHTML, todayProgramDay } from './home/today-card.js';
import { resolveEffectiveDay } from './coaching/effective-day.js';
import { celebrateMilestone, celebrate } from './ui/celebration.js';
import { assessOvertrainingRisk, riskSignature } from './brain/risk.js';
import { answerCoachQuestion } from './brain/coach-qa.js';
import { pushOvertrainingWarning, pushFastingStageNudge } from './notifications.js';
import { reconcileStreakFreezes } from './brain/streak.js';
import { computeDashboardModel, showHomeFirstRun } from './home/dashboard-model.js';
import { buildStrengthInsight, chooseHomeInsight } from './home/strength-insight.js';
import { initFastingCard } from './home/fasting-card.js';
import { setHTML } from './ui/render.js';
import { buildHomeWeekStrip } from './home/week-strip.js';
import { buildDayRecap } from './home/week-view.js';
import { getWeekPanelUi, observeWeekRail } from './home/week-panel.js';
import { renderHomeBodyweight } from './home/bodyweight-card.js';
import { renderHomeRestPill } from './home/rest-pill.js';
import { backupNudgeFor } from './portability/backup-status.js';
import { automaticBackupSupported } from './portability/auto-backup.js';
import { balanceCardHTML, buildHomeHybrid, enduranceCardHTML } from './home/hybrid-dashboard.js';
import {
  buildHomeFallbackInsight, buildHomeMuscleMap, buildHomePerformanceMetrics,
  buildHomeRecentActivities, buildHomeRecentPrs, buildHomeTodayDetails, buildHomeWeekOverview,
} from './home/home-model.js';
import {
  homeModuleHTML, homeMuscleMapHTML, homePerformanceMetricsHTML, homeRecentActivityHTML,
  homeRecentPrsHTML, homeRecoveryModuleHTML, homeTodayCardHTML, homeWeekOverviewHTML,
} from './home/view-home.js';
import { openActionMenu } from './ui/action-menu.js';
import { reportHandledError, renderSafely } from './monitoring/report-error.js';
import { startOfProgramWeek, todayKey } from './dates.js';
import { isMovedAway, movableDay, scheduledDayForDate, undoMove } from './schedule/week.js';
import { openMoveDaySheet } from './home/move-day-sheet.js';
import { showUndo } from './ui/undo-bar.js';
import { buildVolumeGuideModel, hasExplicitMusclePriorities } from './analytics/volume-guide.js';
import { hybridTrainingEnabled, moduleEnabled } from './modules.js';
import { wellnessHasObservation } from './metrics/wellness.js';

let _getState;
let _getSelectedDay;
let _getDays;

// Today's expansion is presentation-only, so it deliberately stays out of
// appState: a fresh app open returns to the compact decision-first layout, and the
// state never enters an export or sync surface.
let _todayCardExpanded = false;
let _todayCardExpandedDate = null;
/** @type {null | { state:string, day:string, canMove:boolean, secondary:any }} */
let _homeTodayMenu = null;

// Week offset/selection is presentation-only and owned by the shared week panel
// (js/home/week-panel.js) so Home and Train keep the same date-selection rules.

export function initHome(getStateFn, getSelectedDayFn, getDaysFn) {
  _getState = getStateFn;
  _getSelectedDay = getSelectedDayFn;
  _getDays = getDaysFn;
  initFastingCard(getStateFn);
}

export { openFastingDetail, closeFastingDetail, openHistoryEditPanel, closeHistoryEditPanel } from './home/fasting-card.js';

// ==========================================
// HYBRID SCORE — still computed and recorded once per day, but the full gauge
// now lives in Progress. Home only shows a compact supporting row when the
// score has enough real-data confidence to be useful.
// ==========================================
function renderHybridScoreHome(appState, model, { persist = true } = {}) {
  const result = computeHybridScore(model, appState, _getDays(), getProgramById(appState.activeProgramId));
  if (!persist) return result;
  try {
    const { changed, milestones } = recordDailyScore(appState, result, model);
    if (changed) saveStateToLocalStorage(true);
    // Keep the score surface training-led: XP/ranks remain available in the
    // athlete profile, while Home only celebrates real consistency/score
    // milestones rather than interrupting a workout flow with level-ups.
    (milestones || []).filter(m => m.kind !== 'level').forEach(celebrateMilestone);
  } catch (e) {
    console.warn('Hybrid Score record failed (non-fatal):', e);
  }
  return result;
}

// ==========================================
// TODAY COACHING — compose the existing evidence-backed briefing, then reduce
// it to the short contextual line inside Home's Today card.
// ==========================================
// C2 — Ask the coach. Recomputes the live context (readiness model, Hybrid Score
// + delta, overtraining risk, today's session) and answers deterministically
// into the briefing card. Called from the app.js action router on a chip tap.
export function answerCoachOnHome(intent) {
  const el = document.getElementById('coachAnswer');
  if (!el) return;
  try {
    const appState = _getState();
    const days = _getDays();
    const activeProgram = getProgramById(appState.activeProgramId);
    const todayISO = todayKey();
    const effectiveDay = resolveEffectiveDay({
      state: appState, program: activeProgram, dateISO: todayISO, todayISO, days,
    });
    const selectedDay = effectiveDay.items?.find((item) => item.state !== 'completed' && item.state !== 'skipped' && item.state !== 'moved_away')?.day
      || scheduledDayForDate(appState, activeProgram, todayISO)?.day || todayProgramDay();
    const model = computeDashboardModel(appState, days, activeProgram, selectedDay, { today: todayISO, todayISO, effectiveDay });
    const score = computeHybridScore(model, appState, days, activeProgram);
    let risk = model.risk || null;
    if (!risk) {
      try { risk = assessOvertrainingRisk(model, appState, days, { todayISO, program: activeProgram }); }
      catch (e) { reportHandledError('home:coach-qa:risk', e); }
    }
    const rec = model?.rec || {};
    const session = {
      isRest: effectiveDay.restInfo?.isRest === true,
      done: model.disposition?.mode === 'done' || rec.badge === 'Session Done',
      label: model.disposition?.session?.label || rec.sessionLabel,
    };
    const { answer } = answerCoachQuestion(intent, {
      model, score, risk, session, disposition: model.disposition, effectiveDay,
    });
    el.textContent = answer;
    el.hidden = false;
  } catch (e) {
    console.warn('coach Q&A failed (non-fatal):', e);
    el.textContent = "I couldn't read your data just now — try again in a moment.";
    el.hidden = false;
  }
}

function buildHomeBriefing(appState, model, scoreResult, activeProgram, selectedDay, overtrainingActive = false) {
  const firstSession = !!appState._justOnboarded;
  const briefing = buildMorningBriefing({
    state: appState, model, score: scoreResult, projection: null,
    program: activeProgram, selectedDay, firstSession,
    overtrainingActive, days: _getDays(),
    effectiveDay: model?.effectiveDay || null, disposition: model?.disposition || null,
  });

  // R14 — the guided first session: once, right after onboarding, welcome the
  // athlete and draw the eye to their first mission.
  if (firstSession) {
    appState._justOnboarded = false;
    saveStateToLocalStorage(true);
    const name = (appState.settings?.name || '').trim().split(/\s+/)[0];
    celebrate({
      icon: 'brand',
      title: name ? `Welcome, ${name}!` : "You're all set!",
      subtitle: 'Your first session is ready on Home — tap Start workout when you are ready.',
    });
    const el = document.getElementById('homeTodayCard');
    setTimeout(() => { try { el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {} }, 900);
  }
  return briefing;
}

// ==========================================
// OVERTRAINING ESCALATION (R10) — a stronger, acknowledge-required warning
// when several fatigue signals stack up. Persists until the exact condition
// (signature) is acknowledged; a new/worse condition resurfaces it. Returns
// true while it's on screen so the advisory deload card stays out of its way.
// ==========================================
function renderOvertrainingCard(appState, model, assessment) {
  const card = document.getElementById('homeOvertrainingCard');
  if (!card) return false;

  if (!assessment) {
    try { assessment = assessOvertrainingRisk(model, appState, _getDays(), { program: getProgramById(appState?.activeProgramId) }); }
    catch (e) { reportHandledError('home:overtraining-card:assess', e); card.style.display = 'none'; return false; }
  }

  const sig = riskSignature(assessment);
  const ack = appState.overtrainingAck;
  const acknowledged = assessment.level === 'high' && ack && ack.sig === sig;

  if (assessment.level !== 'high' || acknowledged) {
    card.style.display = 'none';
    return false;
  }

  const titleEl  = document.getElementById('homeOvertrainingTitle');
  const descEl   = document.getElementById('homeOvertrainingDesc');
  const sigEl    = document.getElementById('homeOvertrainingSignals');
  if (titleEl) titleEl.textContent = assessment.headline;
  if (descEl)  descEl.textContent  = assessment.advice;
  if (sigEl) {
    sigEl.innerHTML = assessment.signals
      .map(s => `<span class="ot-signal${s.severity === 'watch' ? ' ot-signal--watch' : ''}">${s.label}</span>`)
      .join('');
  }
  // Store the signature so the acknowledge handler dismisses THIS condition.
  card.dataset.sig = sig;
  card.style.display = 'block';

  // Fire a single warning push per day when the condition is high (best-effort).
  try {
    const today = todayKey();
    if (appState._overtrainingPushedDate !== today) {
      const pushed = pushOvertrainingWarning(assessment);
      if (pushed) { appState._overtrainingPushedDate = today; saveStateToLocalStorage(true); }
    }
  } catch (_) { /* push is best-effort */ }

  return true;
}

// ==========================================
// HOME SUPPORTING SIGNALS
// Keep the live-fast affordance and owner-preferred In Focus cards. The
// duplicated At-a-Glance tile grid is intentionally no longer rendered.
// ==========================================
function renderHomeSupportingSignals(appState, model) {
  updateQuickActions(model);

  if (appState.fastingSession?.active) {
    pushFastingStageNudge(appState, () => saveStateToLocalStorage(true));
  }
}

// ==========================================
// QUICK ACTIONS — Start/Resume Fast · Check-in · Log Weight.
// ==========================================
function updateQuickActions(model) {
  const fastRow = document.getElementById('dashboardQuickActions');
  const fastBtn = document.getElementById('qaFasting');
  if (fastRow && fastBtn) {
    const f = model.fasting;
    // Home is quiet: starting a fast lives in Train's Quick start sheet. The only
    // fasting thing that surfaces on Home is a live status pill while a fast is
    // actually running — an in-progress timer should never be buried in a menu.
    fastRow.style.display = f.active ? '' : 'none';
    if (f.active) {
      const labelEl = fastBtn.querySelector('.qa-label');
      const subEl   = fastBtn.querySelector('.qa-sub');
      if (labelEl) labelEl.textContent = 'Fasting';
      if (subEl)   subEl.textContent   = `${Math.floor(f.hours)}h · ${f.zone.name}`;
      fastBtn.classList.add('qa-btn--active');
    }
  }
  const checkBtn = document.getElementById('qaCheckin');
  if (checkBtn) {
    // The check-in is complete when ANY observation is saved, including an
    // explicit 0 h sleep. Readiness only counts mood/soreness, so using its
    // `available` list would leave a sleep-only check-in asking again.
    const today = todayKey();
    const done = ((_getState?.()?.wellnessLog) || []).some(
      (entry) => entry?.date === today && wellnessHasObservation(entry),
    );
    const sub = document.getElementById('qaCheckinSub');
    if (sub) sub.textContent = done ? '✓ Done today' : 'Sleep · mood · soreness';
    checkBtn.classList.toggle('home-quick-btn--done', done);
    checkBtn.setAttribute('aria-label', done ? 'Daily check-in — done today' : 'Daily wellness check-in');
  }
}

// ==========================================
// BACKUP NUDGE (ST9, Home)
//
// A local-only app has exactly one durable copy of this device's training: the
// JSON export. Settings → Data already says when the last one was, but nobody
// visits Settings. This is a rare, dismissible reminder that only appears where
// a manual export is the ONLY path (never on Android, which has automatic
// backups), after real use, and at most once a month when dismissed.
// ==========================================
function renderBackupNudge(appState, model) {
  const el = document.getElementById('homeBackupNudge');
  if (!el) return;
  if (document.getElementById('homeFirstRun') && !document.getElementById('homeFirstRun').hidden) {
    el.hidden = true;
    return;
  }
  let nudge;
  try {
    nudge = backupNudgeFor({
      lastBackupAt: appState.lastBackupAt,
      firstTrainingDate: model?.firstTrainingDate,
      dismissedAt: appState.backupNudgeDismissedAt,
      autoBackupSupported: automaticBackupSupported(),
    });
  } catch (e) {
    reportHandledError('home:backup-nudge', e);
    el.hidden = true;
    return;
  }
  if (!nudge.show) { el.hidden = true; return; }
  const text = document.getElementById('homeBackupNudgeText');
  if (text) {
    text.textContent = nudge.reason === 'never'
      ? 'No backup yet — a JSON export is the only copy of this device’s training.'
      : `Last backup ${nudge.days} days ago — export a fresh JSON copy.`;
  }
  el.hidden = false;
}

function renderHomeVolumeGuide(appState, activeProgram) {
  const card = document.getElementById('homeVolumeGuideCard');
  if (!card) return;
  const wrapper = card.closest('.home-module');
  const hide = () => {
    card.style.display = 'none';
    if (wrapper) wrapper.hidden = true;
  };
  if (!hasExplicitMusclePriorities(appState)) { hide(); return; }
  const guide = buildVolumeGuideModel(appState, { program: activeProgram });
  if (!guide.summary.focusCount) { hide(); return; }
  const value = document.getElementById('homeVolumeGuideValue');
  const sub = document.getElementById('homeVolumeGuideSub');
  if (value) value.textContent = `${guide.summary.inRangeCount} of ${guide.summary.focusCount} focus muscles on plan`;
  if (sub) {
    sub.textContent = guide.deload
      ? 'Planned deload · lower volume is expected'
      : guide.summary.scheduledCount
        ? `${guide.summary.scheduledCount} still scheduled this week`
        : 'View logged, planned and supporting work';
  }
  card.style.display = '';
  if (wrapper) wrapper.hidden = false;
}



function greetingFor(name) {
  const hour = new Date().getHours();
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = String(name || '').trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

function shortDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

// The Home headline is the CALENDAR day, never the program week:
// the chip underneath states the week, and a boot flash must never claim
// "Week 1". Noon UTC keeps the weekday stable whatever the host timezone is
// doing. The full date is a quieter editorial line in Studio.
function formatHomeHeadline(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return 'Today';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function renderHomeGreeting(appState, details = null) {
  const showGreeting = homeShowGreeting(appState?.settings);
  const el = document.getElementById('homeGreeting');
  if (el) {
    el.hidden = !showGreeting;
    el.textContent = showGreeting ? greetingFor(appState?.settings?.name) : '';
  }
  const dateEl = document.getElementById('homeWeekBlockIndicator');
  if (dateEl) dateEl.textContent = formatHomeHeadline(todayKey());
  // The program phase belongs to the Today summary facts once, not a second
  // time in the header; keep the header to greeting + calendar day.
  const phaseEl = document.getElementById('homeWeekPhase');
  if (phaseEl) {
    phaseEl.textContent = '';
    phaseEl.hidden = true;
  }
  const firstEl = document.getElementById('homeFirstName');
  if (firstEl) {
    const first = String(appState?.settings?.name || '').trim().split(/\s+/)[0] || '';
    firstEl.textContent = first;
    firstEl.hidden = !first;
  }
}

function renderHomeWeek(appState, activeProgram, card) {
  const host = document.getElementById('homeWeekRail');
  if (!host) return null;
  const today = todayKey();
  const weekUi = getWeekPanelUi('home', today);
  const overview = buildHomeWeekOverview({
    state: appState,
    program: activeProgram,
    today,
    selectedDate: weekUi.selectedDate,
  });
  let canMoveDay = false;
  if (overview.selectedPlan?.canMove && activeProgram) {
    canMoveDay = movableDay(appState, activeProgram, overview.selectedPlan.day, overview.weekStart).ok === true;
  }
  setHTML(host, homeWeekOverviewHTML(overview, { canMoveDay, suppressNext: card?.state === 'rest' }));
  try { observeWeekRail(host); } catch (_) { /* local rail centring is best effort */ }
  return overview;
}

function renderHomeModules(appState, activeProgram, hybridModel, firstRun, performance = null) {
  const host = document.getElementById('homeModules');
  if (!host) return;
  // One canonical card order/visibility source (settings.ui.home), shared with
  // both Customise Home and Studio 3 grouped section controls. The weekly
  // calendar is pinned outside this list directly below Today.
  const studio3Ordered = orderedCards('home', appState?.settings)
    .filter((card) => card.id !== 'weekStrip' && isCardVisible(appState?.settings, 'home', card.id));
  const chunks = [];
  let prs = null;
  let recentActivity = null;
  let muscleMap = null;
  for (const card of studio3Ordered) {
    // A brand-new athlete sees the start-here card instead of empty modules.
    // Recovery & wellness is the one honest exception: the baseline-building
    // readiness row and check-in are useful from day one rather than empty.
    if (firstRun && card.id !== 'recovery' && card.id !== 'insight') continue;
    switch (card.id) {
      case 'strengthWeek':
        if (performance) {
          const html = homePerformanceMetricsHTML(performance);
          if (html) chunks.push(html);
        }
        break;
      case 'insight':
        chunks.push(`<section class="home-module home-insight v7-coach home-module--insight" id="homeInsightCard" data-home-card="insight" hidden>
          <div class="home-module__head"><h2 class="home-module__title">Training intelligence</h2></div>
          <button type="button" class="home-insight__line" id="homeInsightLine" data-action="open-analytics" data-context="progress">
            <span class="home-insight__eyebrow sr-only">Coach</span>
            <span class="home-insight__copy">
              <span class="home-insight__text" id="homeInsightText"></span>
              <span class="home-insight__evidence" id="homeInsightEvidence"></span>
              <span class="home-insight__action" id="homeInsightAction"></span>
            </span>
            <span class="home-insight__arrow" aria-hidden="true">›</span>
          </button>
          <div class="home-insight__ask" role="group" aria-label="Ask the coach">
            <button type="button" class="home-insight__chip" data-action="coach-ask" data-q="train-today">Train today?</button>
            <button type="button" class="home-insight__chip" data-action="coach-ask" data-q="readiness">How recovered am I?</button>
          </div>
          <p class="home-insight__answer" id="coachAnswer" aria-live="polite" hidden></p>
        </section>`);
        break;
      case 'recentPRs':
        if (!prs) prs = buildHomeRecentPrs(appState, 3);
        { const html = homeRecentPrsHTML(prs, appState); if (html) chunks.push(html); }
        break;
      case 'recentActivity':
        if (!recentActivity) recentActivity = buildHomeRecentActivities(appState, 3);
        { const html = homeRecentActivityHTML(recentActivity, appState); if (html) chunks.push(html); }
        break;
      case 'recovery':
        chunks.push(homeRecoveryModuleHTML());
        break;
      case 'muscleMap':
        if (!muscleMap) muscleMap = buildHomeMuscleMap(appState, { today: todayKey() });
        { const html = homeMuscleMapHTML(muscleMap); if (html) chunks.push(html); }
        break;
      case 'enduranceWeek':
        if (hybridModel?.showEndurance && moduleEnabled(appState, 'running') && hybridTrainingEnabled(appState) && hybridModel?.endurance?.hasWork) {
          chunks.push(homeModuleHTML('enduranceWeek', `<div id="homeEnduranceWeekCard">${enduranceCardHTML(hybridModel)}</div>`));
        }
        break;
      case 'hybridBalance':
        if (hybridModel && hybridTrainingEnabled(appState) && hybridModel?.balance?.hasData && hybridModel?.balance?.status !== 'no-data') {
          chunks.push(homeModuleHTML('hybridBalance', `<div id="homeBalanceCard">${balanceCardHTML(hybridModel)}</div>`));
        }
        break;
      case 'bodyweight':
        if (Array.isArray(appState?.bodyWeightLog) && appState.bodyWeightLog.length) {
          chunks.push(homeModuleHTML('bodyweight', '<div id="homeBodyweightCard"></div>'));
        }
        break;
      case 'volumeGuide':
        chunks.push(homeModuleHTML('volumeGuide', `<button id="homeVolumeGuideCard" class="card-dark home-volume-guide" data-action="open-analytics" data-context="strength_pr" aria-label="Open Volume Guide" style="display:none;">
          <span class="home-volume-guide__eyebrow">MUSCLE VOLUME</span>
          <strong id="homeVolumeGuideValue">0 of 0 focus muscles covered</strong>
          <span id="homeVolumeGuideSub">View planned and logged set credits</span>
          <span class="home-volume-guide__arrow" aria-hidden="true">›</span>
        </button>`, { className: 'home-module--volume' }));
        break;
      default:
        break;
    }
  }
  host.innerHTML = chunks.join('');
  host.hidden = chunks.length === 0;
}

function renderHomeInsight(model, state, options = {}) {
  const card = document.getElementById('homeInsightCard');
  const line = document.getElementById('homeInsightLine');
  const text = document.getElementById('homeInsightText');
  const evidence = document.getElementById('homeInsightEvidence');
  const action = document.getElementById('homeInsightAction');
  const answer = document.getElementById('coachAnswer');
  if (!card || !line || !text) return;
  const hide = () => {
    card.hidden = true;
    line.classList.remove('is-coaching');
    if (answer) { answer.hidden = true; answer.textContent = ''; }
  };
  const today = todayKey();
  const weekUi = getWeekPanelUi('home', today);
  if (weekUi.offset < 0) { hide(); return; }

  const top = model?.topInsight;
  const replaceable = !top || (top.tone !== 'warning' && top.tone !== 'caution');
  const coaching = replaceable ? buildStrengthInsight(state, model, options) : null;
  let insight = chooseHomeInsight(top, coaching, options);
  // The briefing already writes a streak-at-risk warning and a memory drawn
  // from the athlete's own history. They fill a line that would otherwise be
  // empty; grounded fallback actions (schedule/improvement/milestone/recovery)
  // outrank generic encouragement and memory.
  if (!insight || (insight.tone === 'neutral' && !insight.action)) {
    const streakRisk = options.briefing?.streakRisk?.text;
    if (streakRisk) insight = { text: streakRisk, tone: 'caution', nav: 'streak' };
    else if (options.briefing?.memory) insight = { text: String(options.briefing.memory), tone: 'neutral', nav: 'progress' };
  }
  const topIsSafety = !!(top && (top.tone === 'warning' || top.tone === 'caution'));
  const existingAction = !!(insight && insight.link && insight.linkLabel && insight.action);
  if (options.recoveryOwnsRecommendation) {
    // Recovery owns the daily recommendation when its brief is on Home; do not
    // add a competing generic/missed-session fallback on the same screen.
    if (!topIsSafety && insight && insight.tone === 'neutral' && !existingAction) insight = null;
  } else if (!options.safetyActive && options.fallbackInsight && !topIsSafety && !existingAction) {
    insight = options.fallbackInsight;
  }

  if (options.recoverySuppressesInsight) {
    insight = (top && (top.tone === 'warning' || top.tone === 'caution')) ? top : null;
  }
  const suppressed = !!options.safetyActive;
  if (suppressed || !insight) {
    line.hidden = true;
    line.classList.remove('is-coaching');
    text.textContent = '';
    if (evidence) evidence.textContent = '';
    if (action) action.textContent = '';
  } else {
    const actionable = !!(insight.link && insight.action && insight.linkLabel) ? insight : null;
    line.classList.toggle('is-coaching', !!actionable);
    const nav = String(insight.nav || 'progress');
    if (!actionable) {
      if (nav === 'custom:fasting' && !moduleEnabled(state, 'fasting')) { hide(); return; }
      const recoveryLink = nav.startsWith('recovery') || nav === 'training-status';
      if (recoveryLink && !moduleEnabled(state, 'recovery')) { hide(); return; }
    }
    line.removeAttribute('data-context');
    line.removeAttribute('data-activity-id');
    line.removeAttribute('data-program-id');
    line.removeAttribute('data-week');
    line.removeAttribute('data-target');
    line.removeAttribute('data-day');
    line.removeAttribute('data-date');
    line.removeAttribute('data-coaching-return');
    if (actionable) {
      const link = actionable.link;
      text.textContent = actionable.action;
      if (evidence) evidence.textContent = actionable.evidence || '';
      if (action) action.textContent = actionable.linkLabel;
      line.setAttribute('data-action', link.action);
      if (link.action === 'open-activity-detail' || link.action === 'open-program-detail') {
        line.setAttribute('data-coaching-return', '1');
      }
      if (link.context) line.setAttribute('data-context', String(link.context));
      if (link.activityId) line.setAttribute('data-activity-id', String(link.activityId));
      if (link.programId) line.setAttribute('data-program-id', String(link.programId));
      if (link.week != null) line.setAttribute('data-week', String(link.week));
      if (link.target) line.setAttribute('data-target', String(link.target));
      if (link.day) line.setAttribute('data-day', String(link.day));
      if (link.date) line.setAttribute('data-date', String(link.date));
    } else {
      text.textContent = nav === 'training-status' ? `${insight.text} See Recovery & load stats.` : insight.text;
      if (evidence) evidence.textContent = '';
      if (action) action.textContent = '';
      if (nav === 'custom:fasting') line.setAttribute('data-action', 'open-fasting-detail');
      else {
        line.setAttribute('data-action', 'open-analytics');
        line.setAttribute('data-context', nav);
      }
    }
    line.hidden = false;
  }
  // Keep the coach module (and its grounded Ask-the-coach chips) available even when
  // Recovery owns the primary recommendation; only the duplicate insight line is suppressed.
  card.hidden = false;
}

function _todayCardIsCollapsible() {
  return !!document.querySelector('#homeTodayCard .today-card.is-collapsible');
}

function _setTodayCardExpanded(expanded) {
  const card = document.querySelector('#homeTodayCard .today-card.is-collapsible');
  if (!card) return false;
  _todayCardExpanded = !!expanded;
  card.classList.toggle('is-collapsed', !_todayCardExpanded);
  for (const toggle of card.querySelectorAll('[data-action="toggle-today-card"]')) {
    toggle.setAttribute('aria-expanded', String(_todayCardExpanded));
  }
  // Collapse keeps focus on the disclosure; reveal it if it would leave the viewport.
  if (!_todayCardExpanded) {
    const disclosure = card.querySelector('[data-action="toggle-today-card"]');
    if (disclosure && disclosure.getBoundingClientRect().top < 0) {
      try { disclosure.scrollIntoView({ block: 'nearest' }); } catch (_) { /* ignore */ }
    }
  }
  const status = document.getElementById('weekPanelStatus');
  if (status) status.textContent = _todayCardExpanded ? 'All exercises shown' : 'Exercise preview collapsed';
  return true;
}

function _toggleTodayCard() {
  return _setTodayCardExpanded(!_todayCardExpanded);
}

/**
 * Action menus own their own Back handling; kept as a compatibility export for
 * the Android Back router (which checks isActionMenuOpen next).
 */
export function closeHomeWorkoutOptions() {
  return false;
}

function openHomeTodayMenu(target) {
  const info = _homeTodayMenu;
  if (!info || !(target instanceof HTMLElement)) return;
  if (info.state === 'ready') {
    const items = [{ label: 'Choose another workout', action: 'open-program-workout-picker' }];
    if (info.canMove) items.push({ label: 'Move this workout…', action: 'move-day', dataset: { day: info.day } });
    openActionMenu(target, items, { label: 'Workout options' });
    return;
  }
  const secondary = info.secondary;
  if (!secondary?.action) return;
  const dataset = {};
  if (secondary.target) dataset.target = secondary.target;
  if (secondary.day) dataset.day = secondary.day;
  if (secondary.date) dataset.date = secondary.date;
  if (secondary.activityId) dataset.activityId = secondary.activityId;
  openActionMenu(target, [{
    label: secondary.label || 'Choose workout',
    action: secondary.action,
    ...(Object.keys(dataset).length ? { dataset } : {}),
  }], { label: 'More workout actions' });
}

document.addEventListener('click', (e) => {
  const target = /** @type {HTMLElement|null} */ (e.target instanceof Element ? e.target : null);
  if (!target) return;
  const move = target.closest('[data-action="move-day"]');
  if (move) {
    e.preventDefault();
    const appState = _getState();
    const program = getProgramById(appState?.activeProgramId);
    const day = move.getAttribute('data-day');
    if (!appState || !program || !day) return;
    openMoveDaySheet({
      state: appState,
      program,
      day,
      isDateLogged: (date) => !!buildDayRecap(appState, date, undefined, getProgramById)?.hasData,
      onMoved: (result, date) => {
        saveStateToLocalStorage(true);
        try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
        renderHome();
        const [y, m, d] = String(date).split('-').map(Number);
        const label = new Date(Date.UTC(y, m - 1, d, 12))
          .toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
          .replace(',', '');
        showUndo(`Workout moved to ${label}`, () => {
          undoMove(appState, result.day, result.weekStart, result.previous);
          saveStateToLocalStorage(true);
          try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
          renderHome();
        });
      },
    });
    return;
  }
  const options = target.closest('[data-action="workout-options"]');
  if (options && options.closest('#homeTodayCard')) {
    e.preventDefault();
    openHomeTodayMenu(options);
    return;
  }
  const toggle = target.closest('[data-action="toggle-today-card"]');
  if (toggle && toggle.closest('#homeTodayCard')) {
    e.preventDefault();
    _toggleTodayCard();
  }
});

function applyHomeCardVisibility(appState) {
  // Dynamic Home module rendering reads the saved order/visibility directly;
  // this only keeps any static Today alerts/nudges in step.
  const weekHidden = !isCardVisible(appState?.settings, 'home', 'weekStrip');
  const week = document.getElementById('homeWeekStrip');
  if (week) {
    week.hidden = weekHidden;
    week.classList.toggle('home-card-hidden', weekHidden);
  }
}

/** Restore shared Home nodes to their classic parents before rendering. */
function restoreClassicHomeNodes() {
  const over = document.getElementById('homeOvertrainingCard');
  const alerts = document.getElementById('homeAlerts');
  if (over && alerts && over.parentElement !== alerts) alerts.appendChild(over);
  const modules = document.getElementById('homeModules');
  const layout = document.querySelector('#view-home .hm-layout');
  if (modules && layout && modules.parentElement !== layout) layout.appendChild(modules);
  const nudge = document.getElementById('homeBackupNudge');
  const view = document.getElementById('view-home');
  if (nudge && view && nudge.parentElement !== view && nudge.parentElement?.id === 'dshHomeExtras') view.appendChild(nudge);
  const firstRun = document.getElementById('homeFirstRun');
  if (firstRun && view && firstRun.parentElement !== view && firstRun.parentElement?.id === 'dshHomeExtras') view.appendChild(firstRun);
}

/** Present the canonical classic Home modules and live alerts inside New Today. */
function attachClassicHomeNodesToDashboard(appState) {
  const extras = document.getElementById('dshHomeExtras');
  if (!extras) return;
  // Keep a single DOM owner for every interactive node (no duplicate IDs or
  // event targets): move rendered classic nodes into the New mount.
  const over = document.getElementById('homeOvertrainingCard');
  if (over && over.style.display !== 'none') extras.appendChild(over);
  const nudge = document.getElementById('homeBackupNudge');
  if (nudge && !nudge.hidden) extras.appendChild(nudge);
  const firstRun = document.getElementById('homeFirstRun');
  if (firstRun && !firstRun.hidden) extras.appendChild(firstRun);
  const modules = document.getElementById('homeModules');
  const mount = document.getElementById('dshLegacyModulesMount');
  const details = document.getElementById('dshLegacyModules');
  if (modules && mount) {
    mount.appendChild(modules);
    const hasModules = !modules.hidden && (modules.childElementCount > 0 || (modules.textContent || '').trim().length > 0);
    if (details) details.hidden = !hasModules;
  }
}

export function renderHome() {
  const experienceState = _getState?.();
  const nextExperience = dashboardExperience(experienceState?.settings, experienceState) === 'next';
  // Classic DOM stays live under the New mount so legacy modules, alerts and
  // backup/reminder surfaces keep their one canonical implementation.
  restoreClassicHomeNodes();
  const appState = _getState();
  try {
    const homeView = document.getElementById('view-home');
    if (homeView) homeView.dataset.homeCardSize = homeCardSize(appState?.settings);
  } catch { /* presentation only */ }
  const renderDay = todayKey();
  // Home is a calendar-today surface. The cockpit's selected day is navigation
  // state and may point at a session the athlete merely previewed.
  const DEFAULT_DAYS = _getDays();

  const activeProgram = getProgramById(appState.activeProgramId);
  // The scheduled day, not the weekday: a moved workout owns today. If today's
  // own plan was moved away, the day is rest rather than the old weekday plan.
  const todayISO = todayKey();
  const todayWeekStart = startOfProgramWeek(todayISO);
  const weekdayToday = todayProgramDay();
  const scheduledToday = scheduledDayForDate(appState, activeProgram, todayISO);
  const effectiveDay = resolveEffectiveDay({
    state: appState, program: activeProgram, dateISO: todayISO, todayISO, days: DEFAULT_DAYS,
  });
  const focusDay = effectiveDay.items?.find((item) => !['completed', 'skipped', 'moved_away'].includes(item.state))?.day
    || effectiveDay.items?.find((item) => item.state === 'completed')?.day
    || null;
  const homeDay = focusDay || scheduledToday?.day || weekdayToday;
  const todayMovedAway = effectiveDay.restInfo?.movedAway?.length > 0 && !focusDay;

  // Streak freezes (R7): auto-cover an occasional missed day and top up the
  // bank on 7-day tiers — before the model computes the streak below.
  try {
    const { changed } = reconcileStreakFreezes(appState, DEFAULT_DAYS);
    if (changed && !nextExperience) saveStateToLocalStorage(true);
  } catch (e) { console.warn('Streak freeze reconcile failed (non-fatal):', e); }

  // One shared brain pass — the header, Today summary and every optional card
  // read from this single model so their numbers never diverge.
  const model = computeDashboardModel(appState, DEFAULT_DAYS, activeProgram, homeDay, {
    today: renderDay, todayISO, effectiveDay, risk: null,
  });

  // Hybrid modules read calendar weeks directly and are isolated: a failure
  // here must never blank the decision surface above them.
  const hybridModel = renderSafely('home:hybrid', () => buildHomeHybrid(appState, { today: renderDay }), null);

  // A brand-new athlete sees one honest "start here" instead of empty modules.
  const firstRun = showHomeFirstRun(model, appState);
  const firstRunCard = document.getElementById('homeFirstRun');
  if (firstRunCard) firstRunCard.hidden = !firstRun;

  const scoreResult = renderHybridScoreHome(appState, model, { persist: !nextExperience });

  // Overtraining escalation assessed ONCE here (or reused from the shared
  // model pass) and reused below.
  let otAssessment = model.risk || null;
  if (!otAssessment) {
    try { otAssessment = assessOvertrainingRisk(model, appState, DEFAULT_DAYS, { todayISO, program: activeProgram }); }
    catch (e) { reportHandledError('home:overtraining-assess', e); }
  }
  const otSig = otAssessment ? riskSignature(otAssessment) : '';
  const otAck = appState.overtrainingAck;
  const otAcknowledged = !!(otAssessment && otAssessment.level === 'high' && otAck && otAck.sig === otSig);
  const overtrainingActive = !!(otAssessment && otAssessment.level === 'high' && !otAcknowledged);

  const briefing = buildHomeBriefing(appState, model, scoreResult, activeProgram, homeDay, overtrainingActive);
  const strip = buildHomeWeekStrip({ state: appState, program: activeProgram, today: todayISO });
  const card = buildTodayCardModel({
    state: appState,
    program: activeProgram,
    model,
    briefing,
    todayDay: homeDay,
    noSession: todayMovedAway,
    offline: typeof navigator !== 'undefined' && navigator.onLine === false,
    nextPlanned: strip.nextPlanned,
    effectiveDay, disposition: model.disposition,
  });
  const details = buildHomeTodayDetails({ state: appState, program: activeProgram, card, now: new Date() });
  const recoveryBrief = card.readiness?.brief || null;
  const recoveryDecision = recoveryBrief?.decision || null;
  // Daily readiness is protected above Today whenever the Recovery module is
  // enabled; hiding the optional Recovery details card never hides readiness.
  const recoveryVisible = moduleEnabled(appState, 'recovery');
  const recoveryOwnsRecommendation = recoveryVisible && !!recoveryBrief
    && recoveryBrief.dataAvailability?.hasNonLoadSignal === true && !recoveryBrief.baselineBuilding;
  const recoverySuppressesInsight = recoveryVisible && !!recoveryDecision
    && ['ease', 'verify', 'refresh', 'connect', 'limited'].includes(recoveryDecision.kind);

  renderHomeGreeting(appState, details);
  applyHomeCardVisibility(appState);

  // A new calendar day resets transient expansion; it never enters appState.
  if (_todayCardExpandedDate !== todayISO) {
    _todayCardExpandedDate = todayISO;
    _todayCardExpanded = false;
  }
  const canMoveToday = !!(todayWeekStart && activeProgram && movableDay(appState, activeProgram, homeDay, todayWeekStart).ok);
  const todayMount = document.getElementById('homeTodayCard');
  _homeTodayMenu = {
    state: card.state,
    day: card.primary?.day || card.day || homeDay,
    canMove: canMoveToday,
    secondary: card.secondary || null,
  };
  if (todayMount) {
    setHTML(todayMount, homeTodayCardHTML(card, details, {
      canMove: canMoveToday,
      moveDay: homeDay,
    }));
  }

  const performance = renderSafely('home:performance', () => buildHomePerformanceMetrics({
    state: appState, today: todayISO,
  }), null);
  renderHomeModules(appState, activeProgram, hybridModel, firstRun, performance);
  // Fill module internals after the personalised order is mounted.
  renderHomeBodyweight(document.getElementById('homeBodyweightCard'), appState);
  const homeWeekStrip = document.getElementById('homeWeekStrip');
  if (homeWeekStrip) homeWeekStrip.hidden = !isCardVisible(appState.settings, 'home', 'weekStrip');
  const overview = renderHomeWeek(appState, activeProgram, card);

  // Protected daily readiness card above Today (distinct from optional Recovery details).
  const readinessHost = document.getElementById('homeReadiness');
  if (readinessHost) {
    const showReadiness = moduleEnabled(appState, 'recovery');
    readinessHost.hidden = !showReadiness;
    if (showReadiness) {
      const readinessInner = readinessRowHTML(card);
      // Protected daily readiness is never an empty silent box: with no
      // check-in or health signals yet, show an honest prompt and the existing
      // check-in action rather than fabricating a score.
      setHTML(readinessHost, readinessInner
        ? `<section class="home-readiness-card" aria-label="Daily readiness">${readinessInner}</section>`
        : `<section class="home-readiness-card home-readiness-card--empty" aria-label="Daily readiness">
            <div class="home-readiness-empty">
              <span class="home-readiness-empty__copy">
                <span class="home-readiness-empty__eyebrow">Daily readiness</span>
                <strong>No check-in yet</strong>
                <small>Complete today’s check-in to see your readiness.</small>
              </span>
              <button type="button" class="home-readiness-empty__btn" data-action="open-wellness-checkin">Check in</button>
            </div>
          </section>`);
    } else readinessHost.innerHTML = '';
  }
  // Rest days use Check-in as the primary action; don't repeat the same entry
  // in Recovery & wellness. A disabled Recovery module hides its entry point.
  const recoveryEnabled = moduleEnabled(appState, 'recovery');
  const checkinIsPrimary = card.primary?.action === 'open-wellness-checkin';
  const checkButton = document.getElementById('qaCheckin');
  if (checkButton) checkButton.hidden = !recoveryEnabled || checkinIsPrimary;
  const recoverySection = document.getElementById('homeRecovery');
  if (recoverySection) {
    recoverySection.hidden = !recoveryEnabled || (!card.readiness && checkinIsPrimary);
  }

  const fallbackInsight = renderSafely('home:fallback-insight', () => buildHomeFallbackInsight({
    state: appState, program: activeProgram, hybridModel, readiness: model?.ready, overview, today: todayISO,
  }), null);
  renderHomeInsight(model, appState, {
    safetyActive: overtrainingActive,
    selectedDay: homeDay,
    scheduledDay: scheduledToday?.day || '',
    today: todayISO,
    briefing,
    fallbackInsight,
    recoveryOwnsRecommendation,
    recoverySuppressesInsight,
    effectiveDay,
    disposition: model.disposition,
  });
  renderHomeSupportingSignals(appState, model);
  renderSafely('home:rest-pill', () => renderHomeRestPill(document.getElementById('homeRestPill')), null);
  renderSafely('home:backup-nudge', () => renderBackupNudge(appState, model), null);
  renderHomeVolumeGuide(appState, activeProgram);

  // Overtraining escalation (R10) keeps its evidence and dismiss action; the
  // retired advisory card and direct program mutation are gone. Wrapped so a
  // render fault degrades to "card hidden" AND is reported — never a silent
  // disappearance.
  renderSafely('home:overtraining-card',
    () => renderOvertrainingCard(appState, model, otAssessment), false);

  if (nextExperience) {
    renderDashboardHome();
    attachClassicHomeNodesToDashboard(appState);
  }
}

// ==========================================
// EVENT DELEGATION ROUTER
// ==========================================
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;

  const action = target.getAttribute('data-action');

  if (action === 'ack-overtraining') {
    // Acknowledge THIS exact risk condition (by signature); a new/worse
    // signal set will resurface the warning.
    const appState = _getState();
    const card = document.getElementById('homeOvertrainingCard');
    appState.overtrainingAck = { sig: card?.dataset.sig || '', date: todayKey() };
    saveStateToLocalStorage(true);
    if (card) card.style.display = 'none';
    renderHome();
    // The warning card is gone; return focus to the Today card rather than
    // dropping it on the document after the dismiss action is removed.
    const today = document.getElementById('homeTodayCard');
    if (today instanceof HTMLElement) {
      if (!today.hasAttribute('tabindex')) today.setAttribute('tabindex', '-1');
      today.focus({ preventScroll: true });
    }
  }

  if (action === 'dismiss-backup-nudge') {
    // Presentation-only, like an acknowledged risk: no setting, no backup
    // change. It returns after BACKUP_NUDGE_REPEAT_DAYS.
    const appState = _getState();
    appState.backupNudgeDismissedAt = new Date().toISOString();
    saveStateToLocalStorage(true);
    const el = document.getElementById('homeBackupNudge');
    if (el) el.hidden = true;
  }
});

// A completed export makes the reminder untrue immediately, not on next visit.
document.addEventListener('app:backup-exported', () => {
  if (document.getElementById('view-home')?.classList.contains('active')) renderHome();
});

// A saved check-in changes Home's quick-action done state and, on a rest day,
// the Today card's action label. Refresh it if Home is the active surface.
document.addEventListener('app:wellness-saved', () => {
  if (document.getElementById('view-home')?.classList.contains('active')) renderHome();
});
