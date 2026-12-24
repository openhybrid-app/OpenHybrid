// @ts-check
// =============================================================================
// PLANS 2.0 — PROGRAMME STUDIO (js/programs/library.js)
// -----------------------------------------------------------------------------
// One destination for structure, discovery and management:
//   • My plans — the active programme as the focal card, then saved/custom/
//     imported/draft/finished plans and archived recovery, plus the offline
//     programme-exchange entry.
//   • Discover — personalised recommendations with stated reasons, curated
//     collections with honest counts, search, one Filters sheet, sort, save and
//     compare on every result.
//   • Routines — reusable single-session templates kept distinct from plans.
// Tabs are presentation state over the existing library; all mutations route
// through the existing actions/state owners.
// =============================================================================
import { PROGRAM_CATALOG, DIFFICULTY_LABELS, getCatalogEntry } from './catalog.js';
import { getRecommendations } from './recommendations.js';
import { athleteProfile, recommendationBasis } from './recommendation-fit.js';
import { categoryIconName, planLinkRowHTML } from './plan-link-row.js';
import { renderProgramDetail } from './detail.js';
import {
  recordRecentlyViewed, getProgramById, getActiveProgramIssue, isCustomProgram,
  saveStateToLocalStorage, planHasRecordedRuns, isBookmarked, toggleBookmark,
  archiveCustomProgram, restoreCustomProgram, toggleBookmark as toggleSaved,
} from '../state.js';
import { showToast } from '../toast.js';
import { escapeHtml } from '../util.js';
import { buildActivePlanBanner } from './active-plan-banner.js';
import { routineSummary } from '../routines/model.js';
import {
  normalizeRoutineCategory, orderedFolders, ROUTINE_CATEGORIES, routineCategoryLabel,
} from '../routines/store.js';
import { planLibraryGroups, planRowFacts, planKindLabel } from './plans-home-model.js';
import {
  BROWSE_DAYS, BROWSE_DURATIONS, BROWSE_EMPHASES, BROWSE_FEATURES, BROWSE_GOALS,
  BROWSE_LENGTHS, BROWSE_LEVELS, BROWSE_SORTS, BROWSE_SPLITS, DISCOVER_COLLECTIONS,
  activeFilterCount, browsePlans, defaultBrowseFilters, emptyStateFor,
  filterChips, filterSummary, hasEquipmentProfile, programFacts,
} from './browse-model.js';
import { openActionMenu } from '../ui/action-menu.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { equipmentFit } from './compare.js';
import {
  categoryLabel, isDraftProgram, programNextMilestone,
} from './studio-model.js';
import { resolveProgramPhase } from './phase.js';
import { textPromptModal } from '../ui/confirm-modal.js';
import { deleteCustomProgram } from '../state.js';
import { icon } from '../ui/icons.js';
import { renderPlansOverview, initPlansOverview } from './overview.js';

let _appState = null;

// Ephemeral Browse state: entering Plans again starts fresh, so a remembered
// filter can never silently hide most of the catalogue.
/** @type {ReturnType<typeof defaultBrowseFilters>|null} */
let _filters = null;
let _sort = 'recommended';
let _browseOpen = false;
/** @type {'my'|'discover'|'routines'} */
let _plansTab = 'my';
let _searchDebounce = null;
// Routine-library category filter (ephemeral, like the Progress filters).
let _routineCategoryFilter = 'all';

export function initProgramLibrary(appState) {
  _appState = appState;
  initPlansListeners();
  initPlansOverview();
}

export function updateLibraryState(appState) {
  _appState = appState;
}

// ── Tabs / home ──────────────────────────────────────────────────────────────

export function setPlansTab(tab) {
  _plansTab = tab === 'discover' || tab === 'routines' ? tab : 'my';
  _browseOpen = _plansTab === 'discover';
  if (_plansTab === 'discover' && !_filters) _filters = defaultBrowseFilters(_appState);
  renderLibrary();
}

function syncTabsUI() {
  const host = document.getElementById('plansTabs');
  if (!host) return;
  for (const button of host.querySelectorAll('[data-action="plans-tab"]')) {
    if (!(button instanceof HTMLElement)) continue;
    const active = button.getAttribute('data-tab') === _plansTab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  }
  const groups = planLibraryGroups(_appState || {});
  const setCount = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value > 0 ? String(value) : ''; };
  setCount('plansTabCountMy', groups.planCount);
  setCount('plansTabCountDiscover', PROGRAM_CATALOG.length);
  setCount('plansTabCountRoutines', groups.routines.length);
}

/**
 * Render the Plans Studio. Entering Plans always lands on My plans unless a
 * tab is explicitly restored (e.g. Back from a plan opened from Discover).
 */
export function renderLibrary() {
  const home = document.getElementById('plansHome');
  if (!home) return;
  initPlansListeners();
  home.style.display = 'block';
  const browse = document.getElementById('plansBrowseScreen');
  const content = document.getElementById('progLibraryContent');
  const banner = document.getElementById('activeProgBanner');
  const entry = document.getElementById('plansBrowseEntry');
  const recommended = document.getElementById('plansRecommended');
  const overview = document.getElementById('plansOverview');
  if (recommended) { recommended.innerHTML = ''; recommended.style.display = 'none'; }

  syncTabsUI();
  if (overview && _plansTab !== 'my') { overview.hidden = true; overview.innerHTML = ''; }
  if (_plansTab === 'discover') {
    _browseOpen = true;
    if (banner) banner.style.display = 'none';
    if (content) content.style.display = 'none';
    if (entry) entry.style.display = 'none';
    if (browse) { browse.style.display = 'block'; renderBrowseShell(); }
    return;
  }
  if (browse) browse.style.display = 'none';

  if (_plansTab === 'routines') {
    _browseOpen = false;
    if (banner) banner.style.display = 'none';
    if (entry) entry.style.display = 'none';
    if (content) { content.style.display = 'block'; renderRoutinesTab(); }
    return;
  }

  _browseOpen = false;
  _plansTab = 'my';
  if (content) content.style.display = 'block';
  if (banner) banner.style.display = 'block';
  if (entry) entry.style.display = 'block';
  renderActiveProgramBanner();
  renderPlansOverview();
  renderMyPlans();
  renderBrowseEntry();
}

/**
 * Kept for import/close call sites. 'my' (default) lands on My plans, 'routines'
 * on the routine library, 'discover' on Discover.
 */
export function showLibraryTab(tab = 'my') {
  const next = tab === 'routines' ? 'routines' : tab === 'discover' ? 'discover' : 'my';
  _plansTab = next;
  _browseOpen = next === 'discover';
  if (next !== 'discover') _filters = null;
  renderLibrary();
  const target = document.getElementById('progLibraryContent');
  if (target && typeof target.scrollIntoView === 'function') {
    try { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch { /* best effort */ }
  }
}

// ── Active programme hero ────────────────────────────────────────────────────

export function renderActiveProgramBanner() {
  const banner = document.getElementById('activeProgBanner');
  if (!banner || !_appState) return;

  const activeId = _appState.activeProgramId;
  if (!activeId) {
    banner.innerHTML = '';
    banner.style.display = 'none';
    return;
  }

  const issue = getActiveProgramIssue(_appState);
  if (issue) {
    banner.style.display = 'block';
    banner.innerHTML = `
      <div class="active-prog-card active-prog-card--recovery" role="status" aria-live="polite">
        <div class="active-prog-inner">
          <div class="active-prog-left">
            <span class="active-prog-badge">Action needed</span>
            <div class="active-prog-name">${escapeHtml(issue.title)}</div>
            <div class="active-prog-meta">${escapeHtml(issue.message)}</div>
          </div>
          <button class="create-cta-btn" data-action="open-create-program">Create new</button>
        </div>
      </div>`;
    return;
  }

  const catalog = getCatalogEntry(activeId) || null;
  const resolved = getProgramById(activeId);
  const model = buildActivePlanBanner({
    state: _appState,
    program: resolved,
    catalog,
  });
  if (!model) {
    banner.innerHTML = '';
    banner.style.display = 'none';
    return;
  }

  const currentWeek = Math.max(1, parseInt(String(_appState.currentWeek || '1'), 10) || 1);
  const program = resolved || {};
  const totalWeeks = Number(catalog?.durationWeeks || program.totalWeeks) || model.week.total;
  const phase = resolveProgramPhase(program, currentWeek, _appState);
  const goal = String(catalog?.subcategory || categoryLabel(program) || 'Training').replace(/[-_]/g, ' ');
  const frequency = model.schedule.filter((slot) => !slot.isRest).length || 0;
  const milestone = programNextMilestone({ ...program, totalWeeks }, currentWeek);
  const milestonePrefix = phase?.authoredLabel
    && !milestone.label.toLowerCase().includes(phase.authoredLabel.toLowerCase())
    ? `${phase.authoredLabel} · ` : '';
  const milestoneText = `${milestonePrefix}${milestone.label}`;
  const custom = isCustomProgram(activeId);
  const editAction = custom ? 'open-builder' : 'edit-active-program';
  const editLabel = custom ? 'Edit plan' : 'Edit programme';
  const schedule = model.schedule.map((slot) => {
    const statusText = slot.isRest
      ? 'rest day'
      : slot.status === 'complete'
        ? 'completed'
        : slot.status === 'partial'
          ? 'in progress'
          : slot.isToday ? 'today' : 'planned';
    const classes = ['studio-active__slot', 'studio-active__day'];
    if (slot.isRest) classes.push('is-rest');
    if (slot.isToday) classes.push('is-today');
    if (slot.status === 'complete') classes.push('is-complete');
    if (slot.status === 'partial') classes.push('is-partial');
    const stateText = slot.status === 'complete'
      ? 'Completed'
      : slot.status === 'partial'
        ? 'In progress'
        : slot.isToday && !slot.isRest ? 'Today' : '';
    return `<li class="${classes.join(' ')}">
          <b class="studio-active__slot-day" aria-hidden="true">${escapeHtml(slot.short)}</b>
          <span class="studio-active__slot-short" aria-hidden="true">${escapeHtml(slot.shortLabel)}</span>
          <span class="studio-active__slot-full" aria-hidden="true">${escapeHtml(slot.title)}</span>
          ${stateText ? `<span class="studio-active__slot-state" aria-hidden="true">${escapeHtml(stateText)}</span>` : ''}
          <span class="sr-only">${escapeHtml(`${slot.label}: ${slot.title} — ${statusText}`)}</span>
        </li>`;
  }).join('');

  const durationStatusText = model.week.completed ? 'completed' : (model.week.paused ? 'paused' : 'elapsed');
  banner.style.display = 'block';
  banner.innerHTML = `
    <div class="active-prog-card studio-active" data-plan-state="${escapeHtml(model.session.state)}">
      <div class="studio-active__top">
        <div class="active-prog-left">
          <span class="studio-active__eyebrow">Active programme</span>
          <h2 class="active-prog-name studio-active__name">${escapeHtml(model.name)}</h2>
          <p class="active-prog-meta studio-active__meta">${escapeHtml(goal)} · ${frequency} day${frequency === 1 ? '' : 's'}/week</p>
        </div>
        <div class="studio-active__progress" role="img" aria-label="${escapeHtml(model.week.ariaLabel)}">
          <strong>${model.week.pct}%</strong>
          <span>${escapeHtml(durationStatusText)}</span>
        </div>
      </div>
      <ol class="studio-active__schedule" aria-label="Weekly schedule">${schedule}</ol>
      <div class="studio-active__duration">
        <div class="studio-active__progressline" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${model.week.pct}" aria-label="${escapeHtml(model.week.ariaLabel)}"><i style="width:${Math.max(0, Math.min(100, model.week.pct))}%"></i></div>
        <p class="studio-active__progress-meta"><span>${escapeHtml(model.week.label)}</span><span>${escapeHtml(model.week.caption)}</span></p>
      </div>
      <div class="studio-active__stats">
        <span><small>Programme adherence</small><b>${escapeHtml(model.adherence?.label || 'No sessions due yet')}</b></span>
        <span><small>This week</small><b>${escapeHtml(model.thisWeek?.label || 'No planned sessions this week')}</b></span>
        <span><small>Next milestone</small><b>${escapeHtml(milestoneText)}</b></span>
      </div>
      <div class="studio-active__actions">
        <button type="button" class="studio-btn studio-btn--primary" data-action="open-program-detail" data-program-id="${escapeHtml(activeId)}">View programme</button>
        <button type="button" class="studio-btn" data-action="${editAction}" data-program-id="${escapeHtml(activeId)}">${editLabel}</button>
        <button type="button" class="studio-btn studio-btn--icon" data-action="open-plan-menu" data-program-id="${escapeHtml(activeId)}" aria-haspopup="menu" aria-expanded="false" aria-label="Active programme actions">•••</button>
      </div>
    </div>`;
}

// ── Recommendations & basis (Discover) ───────────────────────────────────────

function recommendationsHTML() {
  const recommendations = getRecommendations(_appState, 3);
  if (!recommendations.length) return '';
  const reasons = recommendations.map((item) => String(item.reason || '').trim()).filter(Boolean);
  const sharedReason = reasons.length === recommendations.length && new Set(reasons).size === 1 ? reasons[0] : '';
  return `
    <section class="collection-row collection-row--recommended" aria-label="Recommended for you">
      <div class="collection-header">
        <div class="collection-title-wrap">
          <div>
            <span class="studio-eyebrow">Curated for your profile</span>
            <div class="collection-title">Recommended for you</div>
          </div>
        </div>
        <span class="collection-count">${recommendations.length} pick${recommendations.length === 1 ? '' : 's'}</span>
      </div>
      ${renderRecommendationBasis(recommendationBasis(athleteProfile(_appState)))}
      ${sharedReason ? `<p class="rec-shared-why">${escapeHtml(sharedReason)}</p>` : ''}
      <div class="rec-list">
        ${recommendations.map((item) => planLinkRowHTML(item.program, { reason: sharedReason ? '' : item.reason })).join('')}
      </div>
    </section>`;
}

function renderRecommendationBasis(basis) {
  if (!basis.length) return '';
  const summary = basis.map((b) => b.currentLabel).join(' · ');
  return `
    <details class="prog-basis">
      <summary class="prog-basis__summary">
        <span class="prog-basis__values">${escapeHtml(summary)}</span>
        <span class="prog-basis__change">Change</span>
      </summary>
      <div class="prog-basis__body">
        ${basis.map((b) => `
          <div class="prog-basis__group">
            <div class="prog-basis__question">${escapeHtml(b.question)}</div>
            <div class="prog-basis__options">
              ${b.options.map((o) => `
                <button class="prog-basis__btn ${o.value === b.current ? 'is-current' : ''}"
                        data-action="set-profile-answer"
                        data-field="${escapeHtml(b.id)}"
                        data-value="${escapeHtml(o.value)}"
                        aria-pressed="${o.value === b.current}">${escapeHtml(o.label)}</button>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    </details>`;
}

// ── My plans ─────────────────────────────────────────────────────────────────

function sectionHead(title, count) {
  const head = document.createElement('div');
  head.className = 'plans-section__head';
  const h = document.createElement('h2');
  h.className = 'plans-section__title';
  h.textContent = title;
  head.append(h);
  if (count != null) {
    const badge = document.createElement('span');
    badge.className = 'plans-section__count';
    badge.textContent = String(count);
    head.append(badge);
  }
  return head;
}

function renderMyPlans() {
  const container = document.getElementById('progLibraryContent');
  if (!container || !_appState) return;

  const groups = planLibraryGroups(_appState);
  const rows = groups.rows.filter((row) => !row.active);
  /** @type {HTMLElement[]} */
  const nodes = [sectionHead('Your plans', rows.length)];

  if (!rows.length) {
    nodes.push(emptyPlansCard());
  } else {
    const list = document.createElement('div');
    list.className = 'plan-list';
    for (const row of rows) list.append(planRowNode(row));
    nodes.push(list);
  }
  renderArchivedPlans(nodes, groups.archived);
  nodes.push(exchangeEntryNode());
  container.replaceChildren(...nodes);
}

function exchangeEntryNode() {
  const section = document.createElement('section');
  section.className = 'plans-exchange';
  section.setAttribute('aria-label', 'Bring a programme from an AI coach');
  section.innerHTML = `
    <div class="plans-exchange__copy">
      <span class="plans-exchange__eyebrow">External AI programme exchange</span>
      <strong>Have a programme from an external coach or AI?</strong>
      <p>Export your training context, copy the compatible prompt, then paste the returned plan here. Everything stays on this device; nothing is sent automatically.</p>
    </div>
    <div class="plans-exchange__actions">
      <button type="button" class="studio-btn" data-action="open-training-context-sheet">Open programme exchange</button>
      <button type="button" class="studio-btn studio-btn--quiet" data-action="open-plan-paste">Paste returned plan</button>
    </div>`;
  return section;
}

/**
 * Archived plans. Archiving is how a trained plan leaves the list without
 * destroying the record its History attribution depends on, so restoring has to
 * be reachable — a one-way hide would be a slower delete.
 */
function renderArchivedPlans(nodes, archived) {
  if (!archived.length) return;
  const details = document.createElement('details');
  details.className = 'plans-archived';
  const summary = document.createElement('summary');
  summary.className = 'plans-archived__summary';
  summary.textContent = `Archived (${archived.length})`;
  details.append(summary);
  for (const program of archived) {
    if (!program?.id) continue;
    const row = document.createElement('div');
    row.className = 'plans-archived__row';
    const name = document.createElement('span');
    name.className = 'plans-archived__name';
    name.textContent = String(program.name || 'Plan');
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'plans-archived__restore';
    restore.dataset.action = 'restore-program';
    restore.dataset.programId = String(program.id);
    restore.textContent = 'Restore';
    row.append(name, restore);
    details.append(row);
  }
  nodes.push(details);
}

function emptyPlansCard() {
  const card = document.createElement('div');
  card.className = 'plans-empty';
  const title = document.createElement('div');
  title.className = 'plans-empty__title';
  title.textContent = 'No saved or personal plans yet';
  const sub = document.createElement('p');
  sub.className = 'plans-empty__sub';
  sub.textContent = 'Discover a programme that fits your goal and kit, build your own, or bring one in from an external plan file.';
  const browse = document.createElement('button');
  browse.type = 'button';
  browse.className = 'plans-empty__cta';
  browse.dataset.action = 'open-browse';
  browse.textContent = 'Discover programmes';
  const create = document.createElement('button');
  create.type = 'button';
  create.className = 'plans-empty__cta plans-empty__cta--quiet';
  create.dataset.action = 'open-create-program';
  create.textContent = 'Build a plan';
  card.append(title, sub, browse, create);
  return card;
}

/**
 * One plan row. DOM + textContent, because a plan name can come from the athlete
 * or an imported file.
 * @param {{program:any, kind:string, active:boolean, completed:boolean, saved:boolean, draft?:boolean, imported?:boolean}} row
 */
function planRowNode(row) {
  const program = row.program;
  const facts = planRowFacts(program);
  const id = String(program.id || '');
  const nameText = String(program.name || 'Plan');

  const stateKey = row.draft ? 'draft' : row.imported ? 'imported' : row.active ? 'active' : row.completed && row.kind === 'completed' ? 'finished' : row.kind;
  const wrapper = document.createElement('div');
  wrapper.className = `plan-row plan-row--${row.kind} plan-row--${stateKey}${row.active ? ' plan-row--active' : ''}`;
  wrapper.dataset.programId = id;
  wrapper.dataset.state = stateKey;

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'plan-row__open';
  open.dataset.action = 'open-program-detail';
  open.dataset.programId = id;

  const main = document.createElement('span');
  main.className = 'plan-row__main';

  const nameLine = document.createElement('span');
  nameLine.className = 'plan-row__name-line';
  const name = document.createElement('span');
  name.className = 'plan-row__name';
  name.textContent = nameText;
  nameLine.append(name);
  const kindLabel = planKindLabel(row);
  if (kindLabel) {
    const badge = document.createElement('span');
    const kindClass = row.active ? 'active' : row.draft ? 'draft' : row.imported ? 'imported' : row.completed && row.kind === 'completed' ? 'done' : row.saved ? 'saved' : 'custom';
    badge.className = `plan-row__badge plan-row__badge--${kindClass}`;
    badge.textContent = kindLabel;
    nameLine.append(badge);
  }

  const meta = document.createElement('span');
  meta.className = 'plan-row__meta';
  const bits = [];
  if (!row.draft) {
    if (facts.weeks) bits.push(`${facts.weeks} week${facts.weeks === 1 ? '' : 's'}`);
    if (facts.daysPerWeek) bits.push(`${facts.daysPerWeek}×/week`);
    if (facts.level) bits.push(DIFFICULTY_LABELS[facts.level]?.label || facts.level);
  }
  meta.textContent = row.draft
    ? 'Draft · no training days yet'
    : (bits.join(' · ') || 'No training days set');

  main.append(nameLine, meta);
  if (facts.focus) {
    const focus = document.createElement('span');
    focus.className = 'plan-row__focus';
    focus.textContent = facts.focus;
    main.append(focus);
  }
  open.append(main);

  const chevron = document.createElement('span');
  chevron.className = 'plan-row__chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '›';
  open.append(chevron);

  const menu = document.createElement('button');
  menu.type = 'button';
  menu.className = 'plan-row__menu';
  menu.dataset.action = 'open-plan-menu';
  menu.dataset.programId = id;
  menu.setAttribute('aria-haspopup', 'menu');
  menu.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-label', `Actions for ${nameText}`);
  menu.textContent = '•••';

  wrapper.append(open, menu);
  return wrapper;
}

function renderBrowseEntry() {
  const container = document.getElementById('plansBrowseEntry');
  if (!container) return;
  container.innerHTML = `
    <button type="button" class="plans-browse-entry" data-action="open-browse">
      <span class="plans-browse-entry__text">
        <strong>Discover programmes</strong>
        <span>${PROGRAM_CATALOG.length} plans with fit reasons, filters and comparisons</span>
      </span>
      <span class="plans-browse-entry__chevron" aria-hidden="true">›</span>
    </button>`;
}

// ── Routines ─────────────────────────────────────────────────────────────────

// ── Routines (unchanged section, now below plans) ───────────────────────────

function routineFilterValue(routine) {
  return normalizeRoutineCategory(routine?.category) || 'uncategorised';
}

function routineFilterOptions(routines) {
  const counts = new Map();
  for (const routine of routines) {
    const key = routineFilterValue(routine);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const options = [{ value: 'all', label: 'All routines', count: routines.length }];
  for (const category of ROUTINE_CATEGORIES) {
    const count = counts.get(category.id) || 0;
    if (count) options.push({ value: category.id, label: category.label, count });
  }
  const uncategorised = counts.get('uncategorised') || 0;
  if (uncategorised) options.push({ value: 'uncategorised', label: 'Uncategorised', count: uncategorised });
  return options;
}

function routineFilterEmptyNode() {
  const empty = document.createElement('div');
  empty.className = 'routine-filter-empty';
  const text = document.createElement('p');
  text.textContent = 'No routines in this category.';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'routine-filter-clear';
  clear.setAttribute('data-action', 'clear-routine-filter');
  clear.textContent = 'Show all routines';
  empty.append(text, clear);
  return empty;
}

function renderRoutineCardNode(routine) {
  const summary = routineSummary(routine);
  const id = String(routine.id || '');
  const nameText = String(routine.name || 'Routine');

  const card = document.createElement('div');
  card.className = 'routine-card';
  card.setAttribute('data-routine-id', id);

  const main = document.createElement('div');
  main.className = 'routine-card__main';
  const name = document.createElement('div');
  name.className = 'routine-card__name';
  name.textContent = nameText;
  if (routine.favourite) {
    const star = document.createElement('span');
    star.className = 'routine-card__favourite';
    star.setAttribute('aria-label', 'Favourite');
    star.textContent = '★';
    name.append(star);
  }
  const meta = document.createElement('div');
  meta.className = 'routine-card__meta';
  const parts = [
    `${summary.exercises} exercise${summary.exercises === 1 ? '' : 's'}`,
    `${summary.workingSets} working set${summary.workingSets === 1 ? '' : 's'}`,
  ];
  if (summary.minutes != null) parts.push(`~${summary.minutes} min`);
  meta.textContent = parts.join(' · ');
  main.append(name, meta);
  const category = routineCategoryLabel(routine.category);
  if (category) {
    const categoryFlag = document.createElement('span');
    categoryFlag.className = 'routine-card__category';
    categoryFlag.textContent = category;
    main.append(categoryFlag);
  }
  if (String(routine.note || '').trim()) {
    const noteFlag = document.createElement('span');
    noteFlag.className = 'routine-card__note-flag';
    noteFlag.textContent = 'Note';
    main.append(noteFlag);
  }

  const actions = document.createElement('div');
  actions.className = 'routine-card__actions';

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'routine-card__start';
  start.setAttribute('data-action', 'start-routine');
  start.setAttribute('data-routine-id', id);
  start.textContent = 'Start';

  const menu = document.createElement('button');
  menu.type = 'button';
  menu.className = 'routine-card__menu';
  menu.setAttribute('data-action', 'open-routine-menu');
  menu.setAttribute('data-routine-id', id);
  menu.setAttribute('aria-haspopup', 'menu');
  menu.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-label', `Actions for ${nameText}`);
  menu.textContent = '•••';

  actions.append(start, menu);
  card.append(main, actions);
  return card;
}

/**
 * The Routines area of "Your plans". With no folders it is a flat list; with
 * folders it is one section per folder (sortOrder, then name) plus Unfiled.
 * Empty folders stay visible. A category filter narrows the same list.
 * @param {HTMLElement[]} nodes
 * @param {any[]} routines
 * @param {any[]} folders
 */
function renderRoutineLibrary(nodes, routines, folders) {
  if (!routines.length && !folders.length) return;

  const options = routineFilterOptions(routines);
  const active = options.some((option) => option.value === _routineCategoryFilter)
    ? _routineCategoryFilter
    : 'all';
  const visible = active === 'all'
    ? routines
    : routines.filter((routine) => routineFilterValue(routine) === active);

  const header = document.createElement('div');
  header.className = 'filtered-grid-header routine-library-head';
  const titleWrap = document.createElement('div');
  titleWrap.className = 'routine-library-head__title';
  const title = document.createElement('div');
  title.className = 'filtered-grid-title';
  title.textContent = 'Routines';
  const count = document.createElement('div');
  count.className = 'filtered-grid-count';
  count.textContent = visible.length === routines.length
    ? String(visible.length)
    : `${visible.length} of ${routines.length}`;
  titleWrap.append(title, count);
  const create = document.createElement('button');
  create.type = 'button';
  create.className = 'routine-folder-create';
  create.setAttribute('data-action', 'create-routine-folder');
  create.textContent = '+ New folder';
  header.append(titleWrap, create);
  nodes.push(header);

  if (routines.length) {
    const filterRow = document.createElement('div');
    filterRow.className = 'routine-library-filter';
    const select = document.createElement('select');
    select.className = 'routine-filter-select';
    select.setAttribute('data-routine-category', '');
    select.setAttribute('aria-label', 'Filter routines by category');
    for (const option of options) {
      const item = document.createElement('option');
      item.value = option.value;
      item.textContent = `${option.label} (${option.count})`;
      if (option.value === active) item.selected = true;
      select.append(item);
    }
    filterRow.append(select);
    nodes.push(filterRow);
  }

  if (!folders.length) {
    if (visible.length) {
      const list = document.createElement('div');
      list.className = 'routine-list';
      visible.forEach((routine) => list.append(renderRoutineCardNode(routine)));
      nodes.push(list);
    } else if (routines.length) {
      nodes.push(routineFilterEmptyNode());
    }
    return;
  }

  const folderIds = new Set(folders.map((folder) => folder.id));
  let rendered = false;
  for (const folder of folders) {
    const members = visible.filter((routine) => routine?.folderId === folder.id);
    if (!members.length && active !== 'all') continue;
    nodes.push(renderRoutineFolderNode(folder, members));
    rendered = true;
  }
  const unfiled = visible.filter((routine) => !routine?.folderId || !folderIds.has(routine.folderId));
  if (unfiled.length) {
    nodes.push(renderRoutineFolderNode(null, unfiled));
    rendered = true;
  }
  if (!rendered && routines.length) nodes.push(routineFilterEmptyNode());
}

function renderRoutineFolderNode(folder, members) {
  const section = document.createElement('div');
  section.className = `routine-folder${folder ? '' : ' routine-folder--unfiled'}${members.length ? '' : ' routine-folder--empty'}`;
  section.setAttribute('data-folder-id', folder ? String(folder.id || '') : '');

  const head = document.createElement('div');
  head.className = 'routine-folder__head';
  const title = document.createElement('div');
  title.className = 'routine-folder__title';
  const name = document.createElement('span');
  name.className = 'routine-folder__name';
  name.textContent = folder ? String(folder.name || 'Folder') : 'Unfiled';
  const count = document.createElement('span');
  count.className = 'routine-folder__count';
  count.textContent = String(members.length);
  title.append(name, count);
  head.append(title);

  if (folder) {
    const menu = document.createElement('button');
    menu.type = 'button';
    menu.className = 'routine-folder__menu';
    menu.setAttribute('data-action', 'open-routine-folder-menu');
    menu.setAttribute('data-folder-id', String(folder.id || ''));
    menu.setAttribute('aria-haspopup', 'menu');
    menu.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-label', `Actions for ${String(folder.name || 'folder')}`);
    menu.textContent = '•••';
    head.append(menu);
  }
  section.append(head);

  if (members.length) {
    const list = document.createElement('div');
    list.className = 'routine-list';
    members.forEach((routine) => list.append(renderRoutineCardNode(routine)));
    section.append(list);
  } else {
    const empty = document.createElement('p');
    empty.className = 'routine-folder__empty';
    empty.textContent = 'No routines yet';
    section.append(empty);
  }
  return section;
}


function renderRoutinesTab() {
  const container = document.getElementById('progLibraryContent');
  if (!container || !_appState) return;
  const routines = Array.isArray(_appState.routines) ? _appState.routines.filter(Boolean) : [];
  const folders = orderedFolders(_appState);
  const nodes = [];

  const intro = document.createElement('div');
  intro.className = 'studio-routines-intro';
  intro.innerHTML = `
    <p class="studio-tab-intro">Routines are reusable single-session templates. Start one any time without changing your active programme.</p>
    <div class="studio-inline-actions">
      <button type="button" class="studio-btn studio-btn--primary" data-action="create-routine">New routine</button>
      <button type="button" class="studio-btn" data-action="import-routine-json">Import routine (.json)</button>
    </div>`;
  nodes.push(intro);

  if (routines.length || folders.length) {
    renderRoutineLibrary(nodes, routines, folders);
  } else {
    const head = document.createElement('div');
    head.className = 'filtered-grid-header routine-library-head';
    head.innerHTML = '<div class="routine-library-head__title"><div class="filtered-grid-title">Routines</div><div class="filtered-grid-count">0</div></div>';
    nodes.push(head);
    const empty = document.createElement('div');
    empty.className = 'plans-empty studio-routines-empty';
    empty.innerHTML = `<div class="plans-empty__title">No routines yet</div><p class="plans-empty__sub">Create a routine from a plan day, save a finished workout from History, or import routine JSON.</p>`;
    nodes.push(empty);
  }
  container.replaceChildren(...nodes);
}

// ── Discover / browse ────────────────────────────────────────────────────────

export function openBrowse() {
  _plansTab = 'discover';
  _browseOpen = true;
  if (!_filters) _filters = defaultBrowseFilters(_appState);
  renderLibrary();
  if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
}

export function closeBrowse() {
  _plansTab = 'my';
  _browseOpen = false;
  _filters = null;
  renderLibrary();
}

export function capturePlansLibrary() {
  const tab = _plansTab;
  const filters = _filters && { ..._filters };
  const sort = _sort;
  const routineCategory = _routineCategoryFilter;
  return () => {
    _plansTab = tab;
    _browseOpen = tab === 'discover';
    _sort = sort;
    _routineCategoryFilter = routineCategory;
    _filters = filters && { ...filters };
    renderLibrary();
  };
}

function currentFilters() {
  if (!_filters) _filters = defaultBrowseFilters(_appState);
  return _filters;
}

const COLLECTION_ICONS = Object.freeze({
  strength: 'dumbbell',
  hypertrophy: 'flame',
  beginner: 'seed',
  intermediate: 'activity',
  advanced: 'mountain',
  full_body: 'shuffle',
  upper_lower: 'sliders',
  ppl: 'bolt',
  hybrid: 'heart',
  home: 'home',
  time_efficient: 'clock',
});

function collectionsHTML() {
  const factsById = new Map(PROGRAM_CATALOG.map((program) => [program.id, programFacts(program)]));
  const active = currentFilters().collection || 'all';
  const chips = DISCOVER_COLLECTIONS.map((collection) => {
    const count = PROGRAM_CATALOG.filter((program) => collection.test(program, factsById.get(program.id))).length;
    if (!count) return '';
    return `<button type="button" class="studio-collection${active === collection.id ? ' is-active' : ''}"
        data-action="browse-facet" data-facet="collection" data-value="${escapeHtml(collection.id)}"
        aria-pressed="${active === collection.id}" title="${escapeHtml(collection.blurb)}">
        <span class="studio-collection__icon" aria-hidden="true">${icon(COLLECTION_ICONS[collection.id] || 'clipboard', { size: 18 })}</span>
        <span class="studio-collection__copy">
          <strong>${escapeHtml(collection.label)}</strong>
          <span>${escapeHtml(collection.blurb)}</span>
          <small>${count} plan${count === 1 ? '' : 's'}</small>
        </span>
      </button>`;
  }).join('');
  return `<section class="studio-collections" aria-label="Programme collections">
    <div class="studio-collections__head">
      <h2>Explore by collection</h2>
      <button type="button" class="v7-quiet studio-collection-all${active === 'all' ? ' is-active' : ''}" data-action="browse-facet" data-facet="collection" data-value="all">All ${PROGRAM_CATALOG.length}</button>
    </div>
    <div class="studio-collections__list">${chips}</div>
  </section>`;
}

function renderBrowseShell() {
  const screen = document.getElementById('plansBrowseScreen');
  if (!screen || !_appState) return;
  const filters = currentFilters();
  const query = String(filters.query || '');

  screen.innerHTML = `
    <div class="browse studio-discover">
      <div class="browse__bar">
        <h2 class="browse__title">Discover</h2>
        <button type="button" class="browse__filter-btn browse__compare-btn" data-action="open-compare-picker">Compare</button>
        <button type="button" class="browse__filter-btn" data-action="open-plan-filters">
          Filters<span class="browse__filter-count" id="browseFilterCount"></span>
        </button>
      </div>

      <div class="browse__search">
        <span class="browse__search-icon" aria-hidden="true">${icon('search', { size: 18 })}</span>
        <input id="plansBrowseSearch" type="search" inputmode="search" autocomplete="off"
               autocorrect="off" spellcheck="false" value="${escapeHtml(query)}"
               placeholder="Search plans, goals, equipment" aria-label="Search plans">
      </div>

      <div class="browse__kinds" role="group" aria-label="Show">
        ${[['all', 'All'], ['program', 'Plans'], ['wod', 'Single workouts']].map(([kind, label]) => `
          <button type="button" class="browse__kind ${filters.kind === kind ? 'is-active' : ''}"
                  data-action="browse-kind" data-kind="${kind}"
                  aria-pressed="${filters.kind === kind}">${label}</button>
        `).join('')}
      </div>

      <section id="browseRecommendations" aria-label="Recommended for you">${recommendationsHTML()}</section>
      ${collectionsHTML()}

      <div class="browse__summary-row">
        <div id="browseSummary" class="browse__summary" role="status" aria-live="polite"></div>
        <label class="browse__sort">
          <span class="sr-only">Sort plans</span>
          <select id="plansBrowseSort" data-browse-sort aria-label="Sort plans">
            ${BROWSE_SORTS.map((sort) => `<option value="${sort.id}" ${sort.id === _sort ? 'selected' : ''}>${escapeHtml(sort.label)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div id="browseActiveChips" class="browse__chips" aria-label="Active filters"></div>

      <div id="browseResults" class="browse__results"></div>
    </div>
  `;
  renderBrowseResults();
}

function browseRowNode(program) {
  const facts = programFacts(program);
  const id = String(program.id || '');
  const nameText = String(program.name || 'Plan');
  const wrap = document.createElement('div');
  wrap.className = 'browse-row-wrap';
  wrap.dataset.programId = id;

  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'browse-row';
  row.dataset.action = 'open-program-detail';
  row.dataset.programId = id;

  const name = document.createElement('span');
  name.className = 'browse-row__name';
  name.textContent = nameText;

  const meta = document.createElement('span');
  meta.className = 'browse-row__meta';
  const metaIcon = document.createElement('span');
  metaIcon.className = 'browse-row__meta-icon';
  metaIcon.setAttribute('aria-hidden', 'true');
  metaIcon.innerHTML = icon(categoryIconName(program?.category), { size: 14 });
  const bits = [];
  bits.push(facts.wod ? 'Single workout' : (facts.categoryLabel || 'Plan'));
  if (!facts.wod) {
    if (facts.weeks) bits.push(`${facts.weeks} wks`);
    if (facts.daysPerWeek) bits.push(`${facts.daysPerWeek}×/wk`);
    if (facts.level) bits.push(DIFFICULTY_LABELS[facts.level]?.label || facts.level);
    if (facts.sessionMinutes) bits.push(`~${facts.sessionMinutes} min`);
  }
  meta.append(metaIcon, document.createTextNode(bits.join(' · ')));

  const detailBits = [];
  if (facts.splitLabel) detailBits.push(facts.splitLabel);
  if (facts.emphasis) detailBits.push(facts.emphasis.replace(/^\w/, (c) => c.toUpperCase()));
  const fit = equipmentFit(facts.equipment, _appState?.settings?.equipment || {});
  let kitLine = null;
  if (fit.missing.length) kitLine = `Needs ${fit.missing.map((t) => t.replace(/-/g, ' ')).join(', ')}`;
  else if (fit.owned.length) kitLine = 'You have the kit';
  const detail = document.createElement('span');
  detail.className = 'browse-row__detail';
  detail.textContent = detailBits.join(' · ');
  const extra = document.createElement('span');
  extra.className = `browse-row__kit${fit.missing.length ? ' browse-row__kit--missing' : ' browse-row__kit--ok'}`;
  extra.textContent = kitLine || '';

  const chevron = document.createElement('span');
  chevron.className = 'browse-row__chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '›';

  row.append(name, meta);
  if (detail.textContent) row.append(detail);
  if (extra.textContent) row.append(extra);
  row.append(chevron);

  const tools = document.createElement('div');
  tools.className = 'browse-row__tools';
  const saved = isBookmarked(id);
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = `browse-row__tool${saved ? ' is-saved' : ''}`;
  saveBtn.dataset.action = 'toggle-plan-saved';
  saveBtn.dataset.programId = id;
  saveBtn.setAttribute('aria-pressed', String(saved));
  saveBtn.textContent = saved ? 'Saved' : 'Save';
  const compareBtn = document.createElement('button');
  compareBtn.type = 'button';
  compareBtn.className = 'browse-row__tool';
  compareBtn.dataset.action = 'open-compare';
  compareBtn.dataset.programId = id;
  compareBtn.textContent = 'Compare';
  tools.append(saveBtn, compareBtn);
  wrap.append(row, tools);
  return wrap;
}

function browseGroupHeading(label) {
  const h = document.createElement('h2');
  h.className = 'browse-group';
  h.textContent = label;
  return h;
}

function renderBrowseResults() {
  const results = document.getElementById('browseResults');
  const summary = document.getElementById('browseSummary');
  const count = document.getElementById('browseFilterCount');
  if (!results) return;

  const filters = currentFilters();
  const model = browsePlans(_appState, filters, { sort: _sort });
  const labels = filterSummary(filters, _appState);

  if (count) count.textContent = ` (${activeFilterCount(filters, _appState)})`;
  if (summary) {
    const noun = model.total === 1 ? 'plan' : 'plans';
    summary.textContent = `${model.total} ${noun}${labels.length ? ` · ${labels.join(' · ')}` : ''}${model.query ? ` · “${model.query}”` : ''}`;
  }
  // Keep collection, kind and selection chips in sync when a facet is chosen
  // from the sheet, a collection card or a removable selection chip.
  const screen = document.getElementById('plansBrowseScreen');
  if (screen) {
    for (const chip of screen.querySelectorAll('.studio-collection')) {
      const active = chip.getAttribute('data-value') === filters.collection;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
    const allChip = screen.querySelector('.studio-collection-all');
    if (allChip) allChip.classList.toggle('is-active', (filters.collection || 'all') === 'all');
    for (const button of screen.querySelectorAll('.browse__kind')) {
      const active = button.getAttribute('data-kind') === (filters.kind || 'all');
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }
  const chipHost = document.getElementById('browseActiveChips');
  if (chipHost) {
    const chips = filterChips(filters, _appState);
    const query = String(filters.query || '').trim();
    const parts = chips.map((chip) => `<button type="button" class="browse-chip" data-action="browse-facet"
        data-facet="${escapeHtml(chip.facet)}" data-value="${escapeHtml(chip.value)}"
        aria-label="Remove ${escapeHtml(chip.label)} filter">${escapeHtml(chip.label)} ${icon('close', { size: 12 })}</button>`);
    if (query) {
      parts.push(`<button type="button" class="browse-chip browse-chip--query" data-action="clear-browse-query"
        aria-label="Clear search ${escapeHtml(query)}">“${escapeHtml(query)}” ${icon('close', { size: 12 })}</button>`);
    }
    if (chips.length || query) {
      parts.push('<button type="button" class="browse-chip browse-chip--clear" data-action="clear-browse-filters">Clear all</button>');
    }
    chipHost.innerHTML = parts.join('');
    chipHost.hidden = parts.length === 0;
  }

  results.replaceChildren();
  if (!model.total) {
    const empty = emptyStateFor(filters, _appState);
    const box = document.createElement('div');
    box.className = 'browse-empty';
    const title = document.createElement('div');
    title.className = 'browse-empty__title';
    title.textContent = empty.title;
    const message = document.createElement('p');
    message.className = 'browse-empty__message';
    message.textContent = empty.message;
    box.append(title, message);
    if (empty.clearable || String(filters.query || '').trim()) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'browse-empty__cta';
      clear.dataset.action = 'clear-browse-filters';
      clear.textContent = 'Clear filters and search';
      box.append(clear);
    }
    results.append(box);
    return;
  }

  if (model.mine.length) {
    results.append(browseGroupHeading('Your plans'));
    for (const program of model.mine) results.append(browseRowNode(program));
  }
  if (model.library.length) {
    results.append(browseGroupHeading(model.mine.length ? 'Library' : 'Plans'));
    for (const program of model.library) results.append(browseRowNode(program));
  }
}

// ── Filters sheet ────────────────────────────────────────────────────────────

function ensureFiltersSheet() {
  let root = document.getElementById('plansFilterSheet');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'plansFilterSheet';
  root.className = 'modal-overlay plans-filter-sheet';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'plansFilterSheetTitle');
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-close-action', 'close-plan-filters');
  root.setAttribute('inert', '');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="modal-content plans-filter-panel">
      <div class="plans-filter-head">
        <h2 id="plansFilterSheetTitle">Filters</h2>
        <button type="button" data-action="close-plan-filters" aria-label="Close filters">${icon('close', { size: 18 })}</button>
      </div>
      <div id="plansFilterBody" class="plans-filter-body"></div>
      <div class="plans-filter-foot">
        <button type="button" class="plans-filter-clear" data-action="clear-browse-filters">Clear all</button>
        <button type="button" class="plans-filter-done btn-blue" data-action="close-plan-filters" id="plansFilterDone">Show plans</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  return root;
}

function openFilters() {
  const root = ensureFiltersSheet();
  renderFilterSheet();
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '.plans-filter-option' });
}

function closeFilters() {
  const root = document.getElementById('plansFilterSheet');
  if (!root) return;
  root.classList.remove('active');
  closeManagedModal(root);
}

function filterGroup(title, options, facet, value) {
  return `
    <div class="plans-filter-group" role="group" aria-label="${escapeHtml(title)}">
      ${title ? `<div class="plans-filter-label">${escapeHtml(title)}</div>` : ''}
      <div class="plans-filter-options">
        <button type="button" class="plans-filter-option ${value === 'all' ? 'is-active' : ''}"
                data-action="browse-facet" data-facet="${facet}" data-value="all"
                aria-pressed="${value === 'all'}">Any</button>
        ${options.map((option) => `
          <button type="button" class="plans-filter-option ${value === option.id ? 'is-active' : ''}"
                  data-action="browse-facet" data-facet="${facet}" data-value="${escapeHtml(option.id)}"
                  aria-pressed="${value === option.id}">${escapeHtml(option.label)}</button>
        `).join('')}
      </div>
    </div>`;
}

function renderFilterSheet() {
  const body = document.getElementById('plansFilterBody');
  const done = document.getElementById('plansFilterDone');
  if (!body) return;
  const filters = currentFilters();
  const model = browsePlans(_appState, filters, { sort: _sort });

  const equipmentGroup = `
    <div class="plans-filter-group">
      <div class="plans-filter-label">Equipment</div>
      ${hasEquipmentProfile(_appState?.settings)
        ? filterGroup('', [{ id: 'mine', label: 'Only what I have' }], 'equipment', filters.equipment)
          + '<button type="button" class="plans-filter-kit" data-action="open-settings" data-page="once.equipment">Edit my kit</button>'
        : '<p class="plans-filter-hint">Tell the app what kit you have to filter by it.</p>'
          + '<button type="button" class="plans-filter-kit" data-action="open-settings" data-page="once.equipment">Add my kit in Settings</button>'}
    </div>`;

  body.innerHTML = `
    ${filterGroup('Goal', BROWSE_GOALS, 'goal', filters.goal)}
    ${filterGroup('Experience', BROWSE_LEVELS, 'level', filters.level)}
    ${filterGroup('Days per week', BROWSE_DAYS.map(({ id, label }) => ({ id, label })), 'days', filters.days)}
    ${filterGroup('Training split', BROWSE_SPLITS, 'split', filters.split)}
    ${filterGroup('Emphasis', BROWSE_EMPHASES, 'emphasis', filters.emphasis)}
    ${filterGroup('Session duration', BROWSE_DURATIONS, 'duration', filters.duration)}
    ${filterGroup('Programme length', BROWSE_LENGTHS, 'length', filters.length)}
    ${filterGroup('Feature', BROWSE_FEATURES.map(({ id, label }) => ({ id, label })), 'feature', filters.feature)}
    ${equipmentGroup}
  `;
  if (done) done.textContent = `Show ${model.total} plan${model.total === 1 ? '' : 's'}`;
}

// ── Detail / navigation ─────────────────────────────────────────────────────

export function openProgramDetail(programId, options = {}) {
  const libraryScreen = document.getElementById('programLibraryScreen');
  const detailScreen = document.getElementById('programDetailScreen');
  if (!libraryScreen || !detailScreen) return;

  recordRecentlyViewed(programId);
  libraryScreen.style.display = 'none';
  detailScreen.style.display = 'block';
  detailScreen.scrollTop = 0;
  renderProgramDetail(programId, _appState, options);
}

export function returnToLibrary() {
  const libraryScreen = document.getElementById('programLibraryScreen');
  const detailScreen = document.getElementById('programDetailScreen');
  if (!libraryScreen || !detailScreen) return;

  detailScreen.style.display = 'none';
  libraryScreen.style.display = 'block';
  renderLibrary();
}

// ── Actions ─────────────────────────────────────────────────────────────────

export async function renameProgramById(id) {
  if (!id || !_appState) return;
  const program = getProgramById(id);
  if (!program || !isCustomProgram(id)) {
    showToast('Customise this plan to rename your own copy.', true);
    return;
  }
  const name = await textPromptModal({
    title: 'Rename plan',
    message: 'Only the plan name changes. Your training history and logged workouts stay untouched.',
    label: 'Plan name',
    value: String(program.name || ''),
    maxLength: 70,
    confirmLabel: 'Save name',
  });
  if (name == null) return;
  const next = String(name).trim();
  if (!next) { showToast('A plan needs a name.', true); return; }
  const previous = program.name;
  program.name = next;
  const saved = await saveStateToLocalStorage(true);
  if (saved === false) {
    program.name = previous;
    showToast('The plan could not be renamed on this device.', true);
    return;
  }
  renderLibrary();
  showToast('Plan renamed');
}

/**
 * Route a Plans action. Returns nothing; the app's global handler calls this for
 * its whitelist of actions.
 * @param {string} action
 * @param {HTMLElement} el
 * @param {Event} [event]
 */
export function handleLibraryAction(action, el, event) {
  switch (action) {
    case 'plans-tab': {
      const tab = el.getAttribute('data-tab') || 'my';
      setPlansTab(tab);
      const selected = document.querySelector(`#plansTabs [data-action="plans-tab"][data-tab="${tab}"]`);
      if (selected instanceof HTMLElement) selected.focus({ preventScroll: true });
      break;
    }
    case 'open-program-detail': {
      const owner = el.closest('[data-program-id]');
      const id = owner?.getAttribute('data-program-id');
      const week = owner?.getAttribute('data-week') || owner?.querySelector('[data-week]')?.getAttribute('data-week');
      if (id) openProgramDetail(id, week ? { week } : {});
      break;
    }
    case 'set-profile-answer': {
      const field = el.getAttribute('data-field');
      const value = el.getAttribute('data-value');
      if (!_appState || !field || !value) break;
      if (!_appState.settings) _appState.settings = {};
      if (field === 'goal') _appState.settings.fitnessGoal = value;
      else if (field === 'level') _appState.settings.fitnessLevel = value;
      else if (field === 'equipment') _appState.settings.equipmentTier = value;
      else break;
      saveStateToLocalStorage(true);
      if (_plansTab === 'discover') {
        const rec = document.getElementById('browseRecommendations');
        if (rec) rec.innerHTML = recommendationsHTML();
      }
      break;
    }
    case 'clear-routine-filter': {
      _routineCategoryFilter = 'all';
      renderLibrary();
      break;
    }
    case 'open-browse':
      openBrowse();
      break;
    case 'close-browse':
      closeBrowse();
      break;
    case 'open-plan-filters':
      openFilters();
      break;
    case 'close-plan-filters':
      closeFilters();
      break;
    case 'browse-facet': {
      const facet = el.getAttribute('data-facet');
      const value = el.getAttribute('data-value') || 'all';
      if (!facet) break;
      const filters = currentFilters();
      filters[facet] = (filters[facet] === value && value !== 'all') ? 'all' : value;
      renderFilterSheet();
      renderBrowseResults();
      break;
    }
    case 'browse-kind': {
      const kind = el.getAttribute('data-kind');
      if (!kind) break;
      currentFilters().kind = kind;
      for (const button of document.querySelectorAll('.browse__kind')) {
        const isActive = button.getAttribute('data-kind') === kind;
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      }
      renderBrowseResults();
      break;
    }
    case 'clear-browse-query': {
      clearTimeout(_searchDebounce);
      currentFilters().query = '';
      const input = /** @type {HTMLInputElement|null} */ (document.getElementById('plansBrowseSearch'));
      if (input) input.value = '';
      renderBrowseResults();
      break;
    }
    case 'clear-browse-filters': {
      clearTimeout(_searchDebounce);
      const defaults = defaultBrowseFilters(_appState);
      _filters = { ...defaults, query: '' };
      const input = /** @type {HTMLInputElement|null} */ (document.getElementById('plansBrowseSearch'));
      if (input) input.value = '';
      renderFilterSheet();
      if (_plansTab === 'discover') renderBrowseShell();
      break;
    }
    case 'open-plans-create-menu': {
      openActionMenu(/** @type {HTMLElement} */ (el), [
        { label: 'New plan', action: 'open-create-program' },
        { label: 'Import plan (.json)', action: 'import-plan-json' },
        { label: 'Paste plan JSON', action: 'open-plan-paste' },
        { label: 'Import routine (.json)', action: 'import-routine-json' },
        { label: 'Open programme exchange', action: 'open-training-context-sheet' },
      ], { label: 'Create' });
      break;
    }
    case 'open-plan-menu': {
      const id = el.getAttribute('data-program-id');
      if (!id) break;
      const custom = isCustomProgram(id);
      const active = _appState?.activeProgramId === id;
      const trained = planHasRecordedRuns(id);
      const saved = isBookmarked(id);
      const items = [
        { label: 'Open plan', action: 'open-program-detail', programId: id },
        { label: custom ? 'Edit plan' : 'Customise copy', action: custom ? 'open-builder' : 'customize-program', programId: id },
        ...(custom ? [{ label: 'Rename', action: 'rename-program', programId: id }] : []),
        { label: 'Duplicate', action: 'duplicate-program', programId: id },
        { label: saved ? 'Remove from saved' : 'Save plan', action: 'toggle-plan-saved', programId: id },
        { label: 'Share as text', action: 'copy-program-text', programId: id },
        { label: 'Export plan (.json)', action: 'export-program-json', programId: id },
        { label: 'Compare', action: 'open-compare', programId: id },
        ...(active || isDraftProgram(getProgramById(id) || {}) ? [] : [{ label: 'Make active', action: 'make-active-program', programId: id }]),
        ...(custom && trained ? [{ label: 'Archive (keeps history)', action: 'archive-program', programId: id }] : []),
        ...(custom && !trained ? [{ label: 'Delete', action: 'delete-program', programId: id, danger: true }] : []),
      ];
      openActionMenu(/** @type {HTMLElement} */ (el), items, { label: 'Plan actions' });
      break;
    }
    case 'archive-program': {
      const id = el.getAttribute('data-program-id');
      if (!id) break;
      const result = archiveCustomProgram(id);
      if (result.success) {
        showToast('Plan archived — your history is kept');
        renderLibrary();
      } else {
        showToast(result.message, true);
      }
      break;
    }
    case 'restore-program': {
      const id = el.getAttribute('data-program-id');
      if (!id) break;
      const result = restoreCustomProgram(id);
      if (result.success) {
        showToast('Plan restored');
        renderLibrary();
      } else {
        showToast(result.message, true);
      }
      break;
    }
    case 'rename-program': {
      const id = el.getAttribute('data-program-id');
      if (id) renameProgramById(id).catch((error) => {
        console.warn('Rename plan failed:', error);
        showToast('The plan could not be renamed', true);
      });
      break;
    }
  }
}

// ── DOM listeners (search, sort, routine filter) ─────────────────────────────

let _listenersReady = false;

export function initPlansListeners() {
  const screen = document.getElementById('programLibraryScreen');
  if (!screen || _listenersReady) return;
  _listenersReady = true;

  screen.addEventListener('change', (event) => {
    const target = /** @type {HTMLSelectElement|null} */ (event.target instanceof HTMLSelectElement ? event.target : null);
    if (!target) return;
    if (target.hasAttribute('data-routine-category')) {
      const value = target.value;
      _routineCategoryFilter = value === 'uncategorised' || ROUTINE_CATEGORIES.some((category) => category.id === value)
        ? value
        : 'all';
      renderLibrary();
      return;
    }
    if (target.hasAttribute('data-browse-sort')) {
      _sort = BROWSE_SORTS.some((sort) => sort.id === target.value) ? target.value : 'recommended';
      renderBrowseResults();
    }
  });

  screen.addEventListener('input', (event) => {
    const target = /** @type {HTMLInputElement|null} */ (event.target instanceof HTMLInputElement ? event.target : null);
    if (!target || target.id !== 'plansBrowseSearch') return;
    const value = target.value;
    clearTimeout(_searchDebounce);
    _searchDebounce = setTimeout(() => {
      currentFilters().query = value.trim();
      renderBrowseResults();
    }, 160);
  });

  // Tabs follow the ARIA tabs keyboard pattern: Left/Right move between tabs,
  // Home/End jump to the ends. Tapping remains the primary mobile path.
  screen.addEventListener('keydown', (event) => {
    const target = event.target instanceof HTMLElement ? event.target.closest('#plansTabs [data-action="plans-tab"]') : null;
    if (!target) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [...screen.querySelectorAll('#plansTabs [data-action="plans-tab"]')].filter((node) => node instanceof HTMLElement);
    const current = tabs.indexOf(/** @type {HTMLElement} */ (target));
    if (current < 0) return;
    event.preventDefault();
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    const tab = tabs[next];
    if (!(tab instanceof HTMLElement)) return;
    setPlansTab(tab.getAttribute('data-tab') || 'my');
    const selected = document.querySelector(`#plansTabs [data-action="plans-tab"][data-tab="${tab.getAttribute('data-tab') || 'my'}"]`);
    if (selected instanceof HTMLElement) selected.focus({ preventScroll: true });
  });
}
