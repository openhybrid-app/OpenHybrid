// Design prototype logic — synthetic data only, no network, no persistence to real app.
const params = new URLSearchParams(location.search);
const screens = [
  ['program', 'Program editor'],
  ['simple', 'Simple target'],
  ['set-builder', 'Set plan builder'],
  ['progression-rule', 'Progression rule'],
  ['training-max', 'Training maxes'],
  ['weekly-preview', 'Weekly preview'],
  ['exercise-history', 'Progression history'],
  ['workout', 'Active workout'],
  ['explanation', 'Why this target'],
  ['override', 'Adjust target'],
  ['stall', 'Plateau review'],
  ['deload', 'Deload preview'],
  ['receipt', 'Post-workout receipt'],
];
const state = {
  screen: params.get('screen') || 'program',
  theme: params.get('theme') || 'dark',
  amoled: params.get('amoled') === '1',
  scale: Number(params.get('scale') || '100'),
  chrome: params.get('chrome') !== '0',
  method: 'double',
  programTab: 'progression',
  targetUsed: false,
  overrideSaved: false,
  overrideScope: 'session',
  showDrop: false,
  tmEditing: null,
  tmValue: 120,
  stallChoice: null,
  deloadApplied: false,
  previewApplied: false,
  toast: '',
};

const methods = {
  manual: { label: 'Manual', blurb: 'No automatic changes; previous results stay visible for reference.', ex: 'Next session keeps your planned target.' },
  linear: { label: 'Linear', blurb: 'Add one feasible step when every working set reaches the target; hold on a miss.', ex: 'Complete 4×5 @105 → next 107.5×5' },
  rep: { label: 'Rep progression', blurb: 'Build reps at the same load before adding weight.', ex: 'Complete 4×5 @105 → next 105×6 at fixed target' },
  double: { label: 'Double progression', blurb: 'Build reps in a range or to target, then add one equipment-feasible step.', ex: 'Complete 4×5 @105 → next 107.5×5; miss a set at 4 → 105×5' },
  triple: { label: 'Triple progression', blurb: 'Reps first, then sets, then load, with explicit ceilings.', ex: '3×12 @60 → add a 4th set; at max sets → 62.5×8' },
  auto: { label: 'Autoregulated (RIR/RPE)', blurb: 'Optional target effort and recorded ratings can hold or advance a step.', ex: 'Easier than target → advance; harder/failure → hold' },
  pct: { label: 'Percentage / training max', blurb: 'Resolve loads from a dated training max, with explicit rounding.', ex: '87.5% of TM 120 → 105 kg after plates' },
  top: { label: 'Top set + back-offs', blurb: 'Progress the top-set anchor; back-offs follow its percentage as support.', ex: 'Top 105×5 hit → 107.5×5; back-offs 85% → 92.5×5' },
  volume: { label: 'Volume accumulation', blurb: 'Add a working set after configured successes, up to a ceiling.', ex: '3 successful sessions → 4 working sets' },
};

function toolbarHTML() {
  return `<div class="proto-bar" role="region" aria-label="Prototype controls">
    <strong class="proto-bar__brand">openHybrid · prototype</strong>
    <span class="proto-bar__note">synthetic data · not shipped</span>
    <span class="proto-bar__spacer"></span>
    <label class="sr-only" for="protoScreen">Screen</label>
    <select id="protoScreen" data-action="screen">${screens.map(([id, label]) => `<option value="${id}"${state.screen === id ? ' selected' : ''}>${label}</option>`).join('')}</select>
    <button type="button" data-action="theme" data-theme="light" aria-pressed="${state.theme === 'light'}">Light</button>
    <button type="button" data-action="theme" data-theme="dark" data-amoled="0" aria-pressed="${state.theme === 'dark' && !state.amoled}">Studio</button>
    <button type="button" data-action="theme" data-theme="dark" data-amoled="1" aria-pressed="${state.theme === 'dark' && state.amoled}">AMOLED</button>
    <button type="button" data-action="scale" aria-pressed="${state.scale === 200}">${state.scale === 200 ? 'Text 200%' : 'Text 100%'}</button>
  </div>`;
}

function railHTML(active = 'plan') {
  const items = [['home', 'Home'], ['train', 'Train'], ['progress', 'Progress'], ['plan', 'Plans']];
  return `<aside class="rail" aria-label="Prototype navigation">
    <div class="rail__brand">open<span>Hybrid</span></div>
    ${items.map(([id, label]) => `<button type="button" class="rail__item${id === active ? ' is-active' : ''}" data-action="noop">${label}</button>`).join('')}
    <div class="rail__foot">Studio 3.0 design prototype<br>Synthetic athlete · no real data</div>
  </aside>`;
}

function tabbarHTML(active = 'plan') {
  const items = [['home', 'Home'], ['train', 'Train'], ['progress', 'Progress'], ['plan', 'Plans']];
  return `<nav class="tabbar" aria-label="Prototype bottom navigation">${items.map(([id, label]) => `<button type="button" class="${id === active ? 'is-active' : ''}" data-action="noop">${label}</button>`).join('')}</nav>`;
}

function shell(inner, { rail = 'plan', tabbar = null } = {}) {
  return `<div class="app-layout">${railHTML(rail)}<main class="main">${inner}${tabbar ? tabbarHTML(tabbar) : ''}</main></div>`;
}

function toastHTML() {
  if (!state.toast) return '';
  return `<div class="callout inset--accent" role="status" style="margin-bottom:.8rem">${state.toast}</div>`;
}

// ---------- Screens ----------


function programBackground() {
  return `<div class="app-shell"><div class="view dimmed">
    <div class="back">‹ Plans</div>
    <div class="page-head"><p class="eyebrow">Plan editor · Week 5</p><h1>Strength + 10K</h1><p class="muted">8-week original hybrid block</p></div>
    <div class="tabs"><button type="button" class="tab">Schedule</button><button type="button" class="tab is-active">Progression</button><button type="button" class="tab">Analysis</button></div>
    <div class="surface stack-sm"><h2>Progression rules</h2><p class="small muted">Program default · Double progression</p></div>
    <div class="surface stack-sm" style="margin-top:.75rem"><h2>Weekly targets</h2><p class="small muted">Week 5 · Build · 4×5</p></div>
  </div></div>`;
}

function targetSheetBackground() {
  return `<div class="dimmed"><div class="view">
    <div class="back">‹ Plans</div>
    <div class="page-head"><p class="eyebrow">Plan · Week 5</p><h1>Strength + 10K</h1><p class="muted">An original 8-week hybrid block · Week 5 of 8</p></div>
    <div class="surface"><h2>Bench Press</h2><p class="muted">Top set + 3 back-offs · 4 sets</p></div>
    <div class="surface"><h2>Dumbbell Row</h2><p class="muted">3 × 8–12 · Double progression</p></div>
  </div></div>`;
}

function program() {
  const isSchedule = state.programTab === 'schedule';
  const weeks = [
    ['1', 'Build', '4×5', 'Completed · kept'],
    ['2', 'Build', '4×5', 'Completed · kept'],
    ['3', 'Build', '4×5', 'Completed · kept'],
    ['4', 'Build', '4×5', 'Completed · kept'],
    ['5', 'Build', '4×5', 'Current week'],
    ['6', 'Deload', '2×5 · −10% load', 'Planned'],
    ['7', 'Intensify', '4×5', 'Open'],
    ['8', 'Peak', '3×5', 'Open'],
  ];
  const scheduleHTML = `<div class="tabs" role="tablist" aria-label="Program editor sections">
      <button type="button" class="tab${!isSchedule ? '' : ' is-active'}" data-action="program-tab" data-value="schedule" role="tab" aria-selected="${isSchedule}">Schedule</button>
      <button type="button" class="tab${!isSchedule ? ' is-active' : ''}" data-action="program-tab" data-value="progression" role="tab" aria-selected="${!isSchedule}">Progression</button>
      <button type="button" class="tab" data-action="noop" role="tab" aria-selected="false">Analysis</button>
    </div>
    ${isSchedule ? `<div class="list">
      ${[['Mon', 'Upper strength', 'Bench Press · Dumbbell Row · Pull-Up'], ['Tue', 'Easy run', '30 min · Zone 2'], ['Wed', 'Lower strength', 'Back Squat · Romanian Deadlift · Split Squat'], ['Thu', 'Rest', 'Recovery day'], ['Fri', 'Upper strength', 'Bench Press · Dumbbell Row · Pull-Up'], ['Sat', 'Easy run', '35 min · Zone 2'], ['Sun', 'Rest', 'Recovery day']].map(([d, t, s]) => `<div class="list-row"><div class="list-main"><div class="list-title">${d} · ${t}</div><div class="list-sub">${s}</div></div><button type="button" class="btn btn--quiet btn--small" data-action="noop">Edit</button></div>`).join('')}
    </div>` : `<div class="stack">
      <section class="surface stack-sm" aria-labelledby="rulesTitle">
        <div class="row-start"><div><h2 id="rulesTitle">Progression rules</h2><p class="small muted">Defaults apply unless an exercise or set overrides them.</p></div></div>
        <div class="list">
          <button type="button" class="list-row" style="background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:inherit;width:100%" data-action="go" data-screen="progression-rule">
            <div class="list-main"><div class="list-title">Program default · Double progression</div><div class="list-sub">Strength focus · step from equipment (2.5 kg) · recovery-aware</div></div><span class="chip chip--accent">Change</span>
          </button>
          <div class="list-row"><div class="list-main"><div class="list-title">Exercise overrides</div><div class="list-sub">Incline DB Press · Assisted Pull-Up</div></div><span class="chip">2</span></div>
          <button type="button" class="list-row" style="background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:inherit;width:100%" data-action="go" data-screen="training-max">
            <div class="list-main"><div class="list-title">Training maxes</div><div class="list-sub">4 lifts configured · 1 lift needs a value</div></div><span class="chip chip--warn">Review</span>
          </button>
          <div class="list-row"><div class="list-main"><div class="list-title">Deload rule</div><div class="list-sub">Halve volume · load −10% · effort cap RIR 3+</div></div><button type="button" class="btn btn--quiet btn--small" data-action="noop">Edit</button></div>
        </div>
      </section>

      <section class="stack-sm" aria-labelledby="weeklyTitle">
        <div class="row"><h2 id="weeklyTitle">Weekly targets</h2><div class="seg" role="group" aria-label="Weekly target mode"><button type="button" class="is-active">Simple</button><button type="button" data-action="noop">Advanced</button></div></div>
        <div class="callout">Simple shapes write sets and reps to weekly targets. Completed weeks are kept when you apply changes; nothing in History is rewritten.</div>
        <div class="list surface">
          ${weeks.slice(4).map(([w, phase, targets, status]) => `<div class="list-row"><div class="list-main"><div class="list-title">Week ${w} · ${phase}</div><div class="list-sub">${targets} · ${status}</div></div>${w === '6' ? '<span class="chip chip--warn">Deload</span>' : `<button type="button" class="btn btn--quiet btn--small" data-action="noop">Edit</button>`}</div>`).join('')}
        </div>
        <div class="row wrap"><button type="button" class="btn btn--quiet" data-action="noop">Advanced weekly targets</button><button type="button" class="btn" data-action="go" data-screen="weekly-preview">Preview changes</button></div>
      </section>

      <section class="stack-sm" aria-labelledby="exTitle">
        <div class="row"><h2 id="exTitle">Exercises &amp; set plans</h2><span class="small muted">Week 5 preview</span></div>
        <div class="list surface">
          ${[
            ['Barbell Bench Press', 'Top set + 3 back-offs · 87.5% TM · 85% back-off', 'set-builder', 'Top set plan'],
            ['Dumbbell Row', '3 × 8–12 · Double', null, 'Simple'],
            ['Pull-Up', '3 × 8–10 · Bodyweight', null, 'Simple'],
            ['Incline Dumbbell Press', '3 × 8 · Override: Linear', null, 'Override'],
          ].map(([name, sub, go, tag]) => `<div class="list-row"><div class="list-main"><div class="list-title">${name}</div><div class="list-sub">${sub}</div></div><div class="pill-row">${tag === 'Override' ? '<span class="chip chip--info">Override</span>' : ''}<button type="button" class="btn btn--quiet btn--small" data-action="${go ? `go" data-screen="${go}` : 'noop'}">${tag === 'Top set plan' ? 'Edit set plan' : tag === 'Override' ? 'Edit rule' : tag}</button></div></div>`).join('')}
        </div>
      </section>
    </div>`}`;
  return shell(`<div class="view">${toastHTML()}
    <button type="button" class="back" data-action="noop">‹ Plans</button>
    <div class="page-head"><p class="eyebrow">Plan editor · Week 5</p><h1>Strength + 10K</h1><p class="muted">8-week original hybrid block · 4 strength days · 2 easy runs</p></div>
    ${scheduleHTML}
    <p class="tiny faint" style="margin-top:1rem">Completed weeks remain untouched by bulk progression or deload previews.</p>
  </div>`, { rail: 'plan', tabbar: 'plan' });
}

function simpleTarget() {
  const sheet = `<section class="sheet" role="dialog" aria-labelledby="simpleTitle">
    <div class="sheet-head"><div class="sheet-head__copy"><p class="eyebrow">Exercise target · Plan</p><h2 id="simpleTitle">Barbell Bench Press</h2><p class="small muted">Effective: 4 × 5 · Plan target</p></div><button type="button" class="icon-btn" aria-label="Close" data-action="go" data-screen="program">✕</button></div>
    <div class="sheet-body">${toastHTML()}
      <p class="small muted">Sets and reps are all you need for a basic workout. Add a set plan when individual sets should differ.</p>
      <div class="grid-2">
        <label class="field"><span>Sets</span><input class="input" type="number" inputmode="numeric" value="4" aria-label="Sets"></label>
        <label class="field"><span>Reps</span><input class="input" type="text" value="5" aria-label="Reps"></label>
        <label class="field"><span>Rest (sec)</span><input class="input" type="number" inputmode="numeric" value="120" aria-label="Rest in seconds"></label>
        <label class="field"><span>Starting load (optional)</span><input class="input" type="text" placeholder="None" aria-label="Starting load"></label>
        <label class="field"><span>Target RIR min</span><input class="input" type="number" inputmode="decimal" placeholder="Optional" aria-label="Target RIR min"></label>
        <label class="field"><span>Target RIR max</span><input class="input" type="number" inputmode="decimal" placeholder="Optional" aria-label="Target RIR max"></label>
      </div>
      <div class="surface surface--2 stack-sm">
        <div class="row"><div><div class="list-title">Set plan</div><div class="list-sub">Straight sets · 4 sets</div></div><button type="button" class="btn btn--small" data-action="go" data-screen="set-builder">Edit set plan</button></div>
        <div class="row"><div><div class="list-title">Progression</div><div class="list-sub">Inherit program · Double progression</div></div><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="progression-rule">Configure</button></div>
      </div>
      <details><summary class="small muted" style="min-height:2.75rem;display:flex;align-items:center">More prescription options</summary>
        <div class="grid-2" style="margin-top:.5rem">
          <label class="field"><span>Set shape</span><select class="input" aria-label="Set shape"><option>Reps</option><option>Time</option><option>Distance</option></select></label>
          <label class="field"><span>Load mode</span><select class="input" aria-label="Load mode"><option>Weighted</option><option>Bodyweight</option><option>Assisted</option><option>Band</option></select></label>
          <label class="field"><span>Tempo</span><input class="input" type="text" placeholder="3-1-2" aria-label="Tempo"></label>
          <label class="field"><span>Alternatives</span><input class="input" type="text" placeholder="Optional" aria-label="Alternatives"></label>
        </div>
      </details>
      <div class="callout">A deload week halves these sets once. Completed sessions keep what was prescribed and performed at the time.</div>
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--primary btn--block" data-action="toast" data-message="Target saved in the prototype (no real data written)">Save target</button><button type="button" class="btn btn--quiet btn--block" data-action="noop">Use week default</button></div>
  </section>`;
  return `<div class="sheet-layer">${targetSheetBackground()}<div class="sheet-backdrop"></div>${sheet}</div>`;
}

function setBuilder() {
  const drop = state.showDrop ? `<div class="surface surface--2 stack-sm" style="border-left:2px solid var(--info)">
      <div class="row-start"><div><div class="list-title"><span class="badge badge--info">Drop structure</span> Drop set</div><div class="list-sub">1 working set · parent load 107.5 kg → drop 80% = 86 kg · 10 reps · rest 10 s</div></div><button type="button" class="btn btn--danger btn--small" data-action="toggle-drop">Remove</button></div>
      <p class="tiny muted">Segments count once in volume and set-equivalents; not an anchor and no PR/e1RM by default.</p>
    </div>` : '';
  return `<div class="sheet-layer"><div class="sheet sheet--pushed">
    <div class="sheet-head"><button type="button" class="back" data-action="go" data-screen="simple">‹ Target</button><div class="sheet-head__copy"><p class="eyebrow">Applies to: Plan</p><h2>Set plan · Barbell Bench Press</h2><p class="small muted">Draft · saved with the exercise target</p></div></div>
    <div class="sheet-body">${toastHTML()}
      <div class="pill-row" aria-label="Set plan templates">
        <span class="chip chip--accent">Top set + back-offs</span>
        <button type="button" class="chip" data-action="noop">Straight sets</button>
        <button type="button" class="chip" data-action="noop">Pyramid</button>
        <button type="button" class="chip" data-action="toggle-drop">${state.showDrop ? 'Drop chain ✓' : '+ Drop chain'}</button>
        <button type="button" class="chip" data-action="noop">Rest-pause</button>
        <button type="button" class="chip" data-action="noop">AMRAP</button>
      </div>

      <section class="stack-sm" aria-labelledby="setsTitle">
        <div class="row"><h3 id="setsTitle">Sets · 4</h3><span class="small muted">Top set is the anchor</span></div>
        <div class="surface stack-sm">
          <div class="row-start">
            <div class="list-main"><div class="row wrap" style="justify-content:flex-start"><span class="badge badge--top">Top set</span><strong>5 reps</strong></div>
              <div class="list-sub">87.5% of training max 120 kg → <strong class="numeric">105 kg</strong></div>
              <div class="list-sub">Rest 3:00 · RIR 1–2 · Tempo 2-1-2 · Progression anchor</div>
            </div>
            <button type="button" class="icon-btn" aria-label="Set options" data-action="noop">⋯</button>
          </div>
          <div class="grid-2">
            <label class="field"><span>Load</span><select class="input" aria-label="Top set load"><option>% of TM</option><option>% of top set</option><option>Absolute kg</option></select></label>
            <label class="field"><span>Value</span><input class="input" type="text" value="87.5%" aria-label="Load value"></label>
            <label class="field"><span>Rest</span><input class="input" type="text" value="3:00" aria-label="Rest"></label>
          </div>
          <p class="tiny muted">Anchor: progression rules read the top set. Back-offs support volume and effort evidence.</p>
        </div>
        ${[1, 2, 3].map((n) => `<div class="surface surface--2 row-start">
          <div class="list-main"><div class="row wrap" style="justify-content:flex-start"><span class="badge">Back-off ${n}</span><strong>5 reps</strong></div>
            <div class="list-sub">85% of top set → <strong class="numeric">90 kg</strong> after rounding · rest 2:30 · Support only</div></div>
          <button type="button" class="icon-btn" aria-label="Back-off ${n} options" data-action="noop">⋯</button>
        </div>`).join('')}
        ${drop}
        <div class="row wrap"><button type="button" class="btn" data-action="noop">+ Add set</button><button type="button" class="btn btn--quiet" data-action="toggle-drop">${state.showDrop ? 'Remove drop chain' : '+ Add drop / rest-pause / cluster'}</button></div>
      </section>

      <div class="callout">Each set can override load, reps/range/AMRAP, % reference, effort, rest, tempo, notes and progression eligibility. Drop, rest-pause, myo-rep and cluster segments count as one working set and are not anchors by default.</div>
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--primary btn--block" data-action="toast" data-message="Set plan saved in the prototype (no real data written)">Save set plan</button><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="simple">Cancel</button></div>
  </div></div>`;
}

function progressionRule() {
  const active = methods[state.method];
  return `<div class="sheet-layer"><div class="sheet sheet--pushed">
    <div class="sheet-head"><button type="button" class="back" data-action="go" data-screen="program">‹ Program</button><div class="sheet-head__copy"><p class="eyebrow">Program default</p><h2>Progression rule</h2><p class="small muted">Inherited by exercises and sets unless overridden</p></div></div>
    <div class="sheet-body">${toastHTML()}
      <section class="stack-sm" aria-labelledby="methodTitle">
        <h3 id="methodTitle">Method</h3>
        <div class="surface" role="radiogroup" aria-label="Progression method">
          ${Object.entries(methods).map(([id, m]) => `<button type="button" class="rule-option${state.method === id ? ' is-active' : ''}" role="radio" aria-checked="${state.method === id}" data-action="method" data-value="${id}">
            <span class="rule-radio" aria-hidden="true"></span><span class="list-main"><span class="list-title">${m.label}${id === 'double' ? ' (default)' : ''}</span><span class="list-sub">${m.blurb}</span></span>
          </button>`).join('')}
        </div>
      </section>
      <section class="stack-sm" aria-labelledby="ruleControls">
        <h3 id="ruleControls">Rule controls</h3>
        <div class="grid-2">
          <label class="field"><span>Effort target (optional)</span><input class="input" type="text" value="1–2 RIR" aria-label="Target effort range"></label>
          <label class="field"><span>Load step</span><select class="input" aria-label="Load step"><option>Equipment / setup default · 2.5 kg</option><option>5 kg</option><option>Percentage of load</option></select></label>
          <label class="field"><span>Cadence</span><select class="input" aria-label="Cadence"><option>Every session</option><option>Every week</option><option>Every N successes</option></select></label>
          <label class="field"><span>After deload</span><select class="input" aria-label="After deload"><option>Resume progression from last clean session</option><option>Resume same load</option></select></label>
        </div>
        <details><summary class="small muted" style="min-height:2.75rem;display:flex;align-items:center">Guards &amp; evidence rules</summary>
          <div class="stack-sm" style="margin-top:.4rem">
            <div class="row"><span class="small">Require finished, complete session</span><span class="chip chip--accent">On</span></div>
            <div class="row"><span class="small">Hold increase on recovery caution</span><span class="chip chip--accent">On</span></div>
            <div class="row"><span class="small">Exclude warm-up, drop &amp; technique sets from anchors</span><span class="chip chip--accent">On</span></div>
            <div class="row"><span class="small">Different gym / setup = new baseline</span><span class="chip chip--accent">On</span></div>
            <div class="row"><span class="small">Adapted / reduced session = no progression</span><span class="chip chip--accent">On</span></div>
          </div>
        </details>
      </section>
      <section class="inset inset--accent stack-sm" aria-labelledby="exampleTitle">
        <div class="row"><h4 id="exampleTitle">Live example · ${active.label}</h4><span class="chip chip--accent">Preview</span></div>
        <p class="small">${active.ex}</p>
        <p class="tiny muted">Worked example uses your current Bench Press anchor. Preview only; no plan or history writes.</p>
      </section>
      <div class="surface surface--2 row-start"><div><div class="list-title">Deload rule</div><div class="list-sub">Halve working sets · load −10% · effort cap RIR 3+</div></div><button type="button" class="btn btn--quiet btn--small" data-action="noop">Edit</button></div>
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--primary btn--block" data-action="toast" data-message="Progression rule saved in the prototype (no real data written)">Save rule</button><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="program">Cancel</button></div>
  </div></div>`;
}

function trainingMax() {
  const rows = [
    ['Back Squat', '120 kg', '1 Dec 2026', 'Manual'],
    ['Barbell Bench Press', state.tmValue + ' kg', '1 Dec 2026', 'Manual'],
    ['Conventional Deadlift', '160 kg', '1 Dec 2026', 'Tested'],
    ['Standing OHP', '70 kg', '1 Dec 2026', 'Manual'],
  ];
  const missing = ['Romanian Deadlift', 'Needed by 3 percentage targets (70%, 75%, 80%)'];
  return `<div class="sheet-layer"><div class="sheet sheet--pushed">
    <div class="sheet-head"><button type="button" class="back" data-action="go" data-screen="program">‹ Program</button><div class="sheet-head__copy"><p class="eyebrow">Training</p><h2>Training maxes</h2><p class="small muted">A dated working reference, not a measured 1RM</p></div></div>
    <div class="sheet-body">${toastHTML()}
      <div class="callout">Percentage sets resolve from the active record effective on the session date. Changing a training max creates a new dated record; completed sessions and snapshots keep the value they used. Values are never generated from a first-ever set.</div>
      <section class="list surface" aria-label="Training max records">
        ${rows.map(([name, value, date, source]) => `<div class="list-row">
          <div class="list-main"><div class="list-title">${name}</div><div class="list-sub">${value} · effective ${date} · ${source}</div>
            ${state.tmEditing === name ? `<div class="grid-2" style="margin-top:.5rem"><label class="field"><span>New max (kg)</span><input class="input" type="number" inputmode="decimal" value="${state.tmValue}" data-tm-input aria-label="New training max kg"></label><div class="row" style="align-items:flex-end"><button type="button" class="btn btn--primary btn--small" data-action="tm-save">Save record</button><button type="button" class="btn btn--quiet btn--small" data-action="tm-cancel">Cancel</button></div></div>` : ''}
          </div>
          <div class="pill-row">${state.tmEditing === name ? '' : `<button type="button" class="btn btn--quiet btn--small" data-action="tm-edit" data-name="${name}">Edit</button><button type="button" class="btn btn--quiet btn--small" data-action="noop">History</button>`}</div>
        </div>`).join('')}
      </section>
      <div class="surface surface--2 row-start" style="border-left:2px solid var(--warning)">
        <div class="list-main"><div class="list-title">${missing[0]} <span class="chip chip--warn">Needs value</span></div><div class="list-sub">${missing[1]}</div></div>
        <button type="button" class="btn btn--small" data-action="noop">Set max</button>
      </div>
      <button type="button" class="btn btn--block" data-action="noop">+ Add training max</button>
      <p class="tiny faint">Used by: Back Squat 87.5% × 5 · Bench Press 87.5% top / 85% back-off · Romanian Deadlift 70–80%. Personal values are included in backups but never in shared plan/routine JSON.</p>
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="program">Done</button></div>
  </div></div>`;
}

function weeklyPreview() {
  const applied = state.previewApplied;
  const rows = [
    ['3', 'Build · Completed', '4×5', '4×5', 'Completed · kept'],
    ['4', 'Build · Completed', '4×5', '4×5', 'Completed · kept'],
    ['5', 'Build', '4×5 · 105 kg top', '4×5 · 107.5 kg top', 'Open · changes'],
    ['6', 'Deload', '4×5 · 105 kg top', '2×5 · 95 kg top · −10%', 'Open · deload added'],
    ['7', 'Intensify', '4×5 · 105 kg top', '4×5 · 107.5 kg top', 'Open · changes'],
    ['8', 'Peak', '3×5', '3×5', 'No change'],
  ];
  return `<div class="sheet-layer">${programBackground()}<div class="sheet-backdrop"></div><section class="sheet" role="dialog" aria-labelledby="previewTitle">
    <div class="sheet-head"><div class="sheet-head__copy"><p class="eyebrow">Preview · no writes yet</p><h2 id="previewTitle">Progression changes</h2><p class="small muted">Strength + 10K · 4 open weeks</p></div><button type="button" class="icon-btn" aria-label="Close preview" data-action="go" data-screen="program">✕</button></div>
    <div class="sheet-body">
      <p class="small">Volume shape adds a set and planned deload halves volume with −10% load. Completed weeks stay untouched.</p>
      <div class="list surface">
        ${rows.map(([w, phase, before, after, stateLabel]) => `<div class="list-row"><div class="list-main"><div class="list-title">Week ${w} · ${phase}</div><div class="list-sub">${stateLabel === 'Completed · kept' || stateLabel === 'No change' ? `${before}` : `${before} → ${after}`}</div><div class="tiny faint">${stateLabel}</div></div>${stateLabel === 'Completed · kept' ? '<span class="chip">Kept</span>' : stateLabel.includes('deload') ? '<span class="chip chip--warn">Deload</span>' : ''}</div>`).join('')}
      </div>
      <div class="surface surface--2 stack-sm">
        <h4>Resolved sample · Week 5</h4>
        <div class="kv"><dt>Top set</dt><dd>87.5% of TM 120 kg → 105 → requested 107.5 next</dd><dt>Back-offs</dt><dd>85% of top set → 90 → 92.5 next</dd><dt>Rounding</dt><dd>Nearest 2.5 kg plates</dd></div>
      </div>
      ${applied ? `<div class="callout inset--accent" role="status">Applied to 3 open weeks in the prototype. Completed weeks and History are unchanged. <button type="button" class="btn btn--quiet btn--small" data-action="undo-preview">Undo</button></div>` : ''}
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--primary btn--block" data-action="apply-preview" ${applied ? 'disabled' : ''}>${applied ? 'Applied' : 'Apply to 3 weeks'}</button><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="program">Keep current</button></div>
  </section></div>`;
}

function exerciseHistory() {
  const entries = [
    { date: '18 Dec 2026', title: 'Upper strength', chips: ['Finished'], prescribed: 'Top 105×5 · Back-offs 90×5×3', performed: 'Top 105×5 RIR2 · Back-offs 90×5,5,5', result: 'Next: top 107.5×5 · back-offs 92.5×5', tone: 'success' },
    { date: '11 Dec 2026', title: 'Upper strength', chips: ['Adapted · 20 min'], prescribed: 'Top 102.5×5 · Back-offs 87.5×5×3', performed: 'Top 102.5×5 · 2 back-offs · accessories omitted', result: 'Not used for progression — adapted session', tone: 'warn' },
    { date: '4 Dec 2026', title: 'Upper strength · Home gym', chips: ['Different profile'], prescribed: 'Top 100×5 · Back-offs 85×5×3', performed: 'Top 80×5 · Back-offs 67.5×5×3', result: 'Baseline for Home gym — not compared across equipment', tone: 'info' },
    { date: '27 Nov 2026', title: 'Upper strength · Deload', chips: ['Deload'], prescribed: '2×5 @90 · Deload week', performed: '2×5 @90,90', result: 'Deload completed — no increase during deload', tone: 'neutral' },
    { date: '20 Nov 2026', title: 'Upper strength', chips: ['Finished'], prescribed: 'Top 100×5 · Back-offs 85×5×3', performed: 'Top 100×5 RIR2 · Back-offs 85×5,5,5', result: 'Next: top 102.5×5 · back-offs 87.5×5', tone: 'success' },
  ];
  const toneChip = (tone, label) => tone === 'success' ? `<span class="chip chip--success">${label}</span>` : tone === 'warn' ? `<span class="chip chip--warn">${label}</span>` : tone === 'info' ? `<span class="chip chip--info">${label}</span>` : `<span class="chip">${label}</span>`;
  return shell(`<div class="view">${toastHTML()}
    <button type="button" class="back" data-action="go" data-screen="program">‹ Exercise</button>
    <div class="page-head"><p class="eyebrow">Progress · Progression history</p><h1>Barbell Bench Press</h1><p class="muted">Commercial gym · Barbell setup</p></div>
    <div class="surface stack-sm" style="margin-bottom:.9rem">
      <div class="row-start"><div><h2>Top set + back-offs</h2><p class="small muted">Program default · Double progression · top set is the anchor</p></div><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="progression-rule">Change</button></div>
      <div class="pill-row"><span class="chip">TM 120 kg · effective 1 Dec</span><span class="chip">Environment: Commercial</span><span class="chip">Setup: Barbell</span></div>
    </div>
    <div class="seg" role="group" aria-label="History filter" style="margin-bottom:.8rem"><button type="button" class="is-active">All</button><button type="button" data-action="noop">Clean</button><button type="button" data-action="noop">Held</button><button type="button" data-action="noop">Adapted</button></div>
    <div class="surface">
      ${entries.map((e, i) => `<article class="timeline-row">
        <div class="row-start"><div><div class="list-title">${e.date} · ${e.title}</div><div class="list-sub">${e.chips.map(c => `<span class="chip">${c}</span>`).join(' ')}</div></div><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="explanation">Why</button></div>
        <div class="small"><span class="muted">Prescribed:</span> ${e.prescribed}</div>
        <div class="small"><span class="muted">Performed:</span> ${e.performed}</div>
        <div class="row wrap" style="justify-content:flex-start">${toneChip(e.tone, e.result)}</div>
      </article>`).join('')}
    </div>
    <p class="tiny faint" style="margin-top:.8rem">History is the exact record. A session is never compared across a different exercise, setup or gym profile by default. Older rows keep the prescription captured at the time.</p>
  </div>`, { rail: 'progress' });
}

function workout() {
  const filled = state.targetUsed;
  const val = (v) => filled ? `value="${v}" class="set-input is-filled"` : `placeholder="${v}" class="set-input"`;
  const topRows = [
    ['TOP', '105×5', '107.5', '5', 'top'],
    ['BO1', '90×5', '92.5', '5', 'backoff'],
    ['BO2', '90×5', '92.5', '5', 'backoff'],
    ['BO3', '90×5', '92.5', '5', 'backoff'],
  ];
  const sheet = `<div class="view">${toastHTML()}
    <div class="cockpit-band">
      <div class="row"><div><p class="eyebrow">Week 5 · Sat 26 Dec</p><h1 style="font-size:1.25rem">Upper strength</h1></div><button type="button" class="btn btn--primary btn--small" data-action="go" data-screen="receipt">Finish</button></div>
      <div class="cockpit-band__stats"><span><strong>2,145</strong> kg volume</span><span><strong>0 / 4</strong> sets</span><span class="numeric">34:12</span></div>
      <div class="exercise-rail" aria-label="Exercises"><button type="button" class="rail-pill is-active">Bench Press</button><button type="button" class="rail-pill" data-action="noop">Dumbbell Row</button><button type="button" class="rail-pill" data-action="noop">Pull-Up</button></div>
    </div>
    <article class="ex-card">
      <div class="ex-head"><div><p class="eyebrow">Exercise 1 of 3</p><h2>Barbell Bench Press</h2><p class="small muted">Top set + 3 back-offs · 87.5% TM</p></div><span class="chip chip--accent">Advanced</span></div>
      <div class="next-target">
        <div class="next-target__copy"><div class="tiny muted">Next target · Double progression · program default</div><strong>Top 107.5 kg × 5 · back-offs 92.5 kg × 5</strong><div class="tiny muted">${state.overrideSaved ? 'Using your adjustment for this session: Top 105 kg × 5 · rule unchanged' : 'Based on Fri 18 Dec · top 105×5 RIR2 · back-offs 90×5'}</div></div>
        <div class="pill-row"><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="explanation">Why</button><button type="button" class="btn btn--small" data-action="use-target">${filled ? 'Filled ✓' : 'Use target'}</button></div>
      </div>
      <div class="set-table" role="group" aria-label="Bench Press sets">
        <div class="set-head"><span>SET</span><span>PREVIOUS</span><span>WEIGHT</span><span>VALUE</span><span>DONE</span></div>
        ${topRows.map(([label, prev, w, r, kind]) => `<div class="set-row">
          <button type="button" class="set-label ${kind === 'top' ? 'is-top' : 'is-backoff'}" data-action="noop" aria-label="${label === 'TOP' ? 'Top set options' : `Back-off ${label.slice(-1)} options`}">${label === 'TOP' ? 'TOP' : `BO${label.slice(-1)}`}</button>
          <div class="set-prev">${prev}<br><span class="tiny faint">RIR 2</span></div>
          <input aria-label="${label} weight kg" inputmode="decimal" ${val(w)}>
          <input aria-label="${label} reps" inputmode="numeric" ${val(r)}>
          <button type="button" class="tick" aria-label="Complete ${label} set" data-action="noop">✓</button>
        </div>`).join('')}
        <div class="set-detail">Rest 3:00 on top / 2:30 back-offs · Tempo 2-1-2 · Target effort RIR 1–2 · Drop/cluster segments log inside the parent set.</div>
      </div>
    </article>
    <article class="ex-card" style="opacity:.92">
      <div class="ex-head"><div><p class="eyebrow">Exercise 2 of 3</p><h3>Dumbbell Row</h3><p class="small muted">3 × 8–12 · Double progression</p></div><span class="chip">Simple</span></div>
      <div class="next-target"><div class="next-target__copy"><div class="tiny muted">Next target</div><strong>32.5 kg × 11 per hand</strong></div><div class="pill-row"><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="explanation">Why</button></div></div>
      <div class="set-table" role="group" aria-label="Dumbbell Row sets">
        <div class="set-head"><span>SET</span><span>PREVIOUS</span><span>WEIGHT</span><span>VALUE</span><span>DONE</span></div>
        ${[1,2,3].map(n => `<div class="set-row"><button type="button" class="set-label" data-action="noop" aria-label="Set ${n} options">S${n}</button><div class="set-prev">32.5×${n === 1 ? 12 : n === 2 ? 11 : 10}</div><input class="set-input" aria-label="Set ${n} weight" placeholder="32.5"><input class="set-input" aria-label="Set ${n} reps" placeholder="11"><button type="button" class="tick" aria-label="Complete set ${n}" data-action="noop">✓</button></div>`).join('')}
      </div>
    </article>
    <div class="ex-card" style="opacity:.75"><div class="ex-head"><div><p class="eyebrow">Exercise 3 of 3</p><h3>Pull-Up</h3><p class="small muted">3 × 8–10 · Bodyweight</p></div><span class="chip">Simple</span></div></div>
    <div class="rest-dock" aria-label="Rest timer"><div class="row"><div><p class="eyebrow">Rest · Back-off 1</p><div class="rest-dock__time numeric">2:46</div><div class="tiny muted">Next: Back-off 1 · 92.5 kg × 5</div></div><div class="pill-row"><button type="button" class="btn btn--small" data-action="noop">+30s</button><button type="button" class="btn btn--primary btn--small" data-action="noop">Skip</button></div></div></div>
  </div>`;
  return shell(sheet, { rail: 'train', tabbar: 'train' });
}

function explanation() {
  const saved = state.overrideSaved;
  const bg = `<div class="dimmed"><div class="view">
    <div class="cockpit-band"><div class="row"><div><p class="eyebrow">Week 5 · Sat 26 Dec</p><h1 style="font-size:1.25rem">Upper strength</h1></div><button type="button" class="btn btn--primary btn--small">Finish</button></div></div>
    <article class="ex-card"><div class="ex-head"><div><p class="eyebrow">Exercise 1 of 3</p><h2>Barbell Bench Press</h2><p class="small muted">Top set + 3 back-offs</p></div></div>
    <div class="next-target"><div><div class="tiny muted">Next target</div><strong>Top 107.5 kg × 5 · back-offs 92.5 kg × 5</strong></div></div>
    <div class="set-table"><div class="set-head"><span>SET</span><span>PREVIOUS</span><span>WEIGHT</span><span>VALUE</span><span>DONE</span></div>
    <div class="set-row"><span class="set-label is-top">TOP</span><span class="set-prev">105×5</span><input class="set-input" placeholder="107.5"><input class="set-input" placeholder="5"><button class="tick">✓</button></div></div>
    </article></div></div>`;
  const sheet = `<section class="sheet sheet--bottom" role="dialog" aria-labelledby="whyTitle">
    <div class="sheet-head"><div class="sheet-head__copy"><p class="eyebrow">Next target · Barbell Bench Press</p><h2 id="whyTitle">Increase weight</h2><p class="small muted">Top set · Week 5 · Sat 26 Dec</p></div><button type="button" class="icon-btn" aria-label="Close" data-action="go" data-screen="workout">✕</button></div>
    <div class="sheet-body">
      <div class="stack-sm">
        <div class="row wrap" style="justify-content:flex-start"><strong style="font-size:1.55rem;letter-spacing:-.04em" class="numeric">107.5 kg × 5</strong><span class="chip chip--accent">Increase weight</span></div>
        <p class="small muted">Back-offs follow at 85% of the new top: <strong>92.5 kg × 5 × 3</strong></p>
        <div class="pill-row"><span class="chip chip--success">Complete recent session</span><span class="chip">Moderate confidence</span><span class="chip">Double progression · Program default</span></div>
        ${saved ? `<div class="callout inset--accent" role="status">Using your override for this session: <strong>105 kg × 5</strong>. Suggestion was 107.5 kg × 5. <button type="button" class="btn btn--quiet btn--small" data-action="clear-override">Clear override</button></div>` : ''}
      </div>
      <section class="section stack-sm">
        <div class="row"><h3>Last time · Fri 18 Dec</h3><span class="chip chip--success">Finished</span></div>
        <div class="surface surface--2 stack-sm">
          <div class="kv"><dt>Top set</dt><dd>105 kg × 5 · RIR 2</dd><dt>Back-off 1</dt><dd>90 kg × 5 · RIR 2</dd><dt>Back-off 2</dt><dd>90 kg × 5 · RIR 2</dd><dt>Back-off 3</dt><dd>90 kg × 5 · RIR 3</dd><dt>Warm-ups</dt><dd>2 logged, excluded from volume/targets</dd></div>
          <div class="row"><span class="small muted">Commercial gym · Barbell setup</span><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="exercise-history">History</button></div>
        </div>
      </section>
      <section class="section stack-sm">
        <h3>Why this target</h3>
        <div class="stack-sm small">
          <p><strong>Rule:</strong> Double progression, inherited from Program default.</p>
          <p>The top set reached 5 reps at 105 kg with effort on target (RIR 2), so add one equipment-feasible step: <strong>107.5 kg</strong>. Three back-offs completed at 90 kg × 5; they support volume and do not change the anchor.</p>
          <p>No return, deload or recovery hold applies. Readiness and recent strength sessions look normal.</p>
        </div>
      </section>
      <section class="section stack-sm">
        <h3>Equipment &amp; rounding</h3>
        <div class="kv small"><dt>Top request</dt><dd>105 + 2.5 → 107.5 kg · plate-buildable</dd><dt>Back-off request</dt><dd>85% of 107.5 = 91.375 → 92.5 kg (nearest 2.5)</dd><dt>Plates</dt><dd>20 kg bar + per side plates · unlimited</dd><dt>Setup</dt><dd>Barbell · Commercial gym</dd></div>
      </section>
      <section class="section stack-sm">
        <h3>Adjustments</h3>
        <div class="pill-row"><span class="chip">No recovery hold</span><span class="chip">No return adjustment</span><span class="chip">No deload</span><span class="chip">No override</span></div>
      </section>
      <p class="tiny faint">Suggestions fill blank sets only — they never tick sets, edit your program, or change your history.</p>
    </div>
    <div class="sheet-foot">
      <button type="button" class="btn btn--primary btn--block" data-action="use-target-and-close">Use suggested target</button>
      <div class="row wrap"><button type="button" class="btn grow" data-action="go" data-screen="override">Adjust for this session</button><button type="button" class="btn grow" data-action="go" data-screen="progression-rule">Edit progression rule</button></div>
      <button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="workout">Close</button>
    </div>
  </section>`;
  return `<div class="sheet-layer">${bg}<div class="sheet-backdrop"></div>${sheet}</div>`;
}

function override() {
  const scope = state.overrideScope;
  const bg = `<div class="dimmed"><div class="view"><div class="page-head"><p class="eyebrow">Why this target</p><h1>Increase weight</h1><p class="muted">107.5 kg × 5 · suggestion</p></div><div class="surface">Previous: 105 kg × 5 · RIR 2</div></div></div>`;
  return `<div class="sheet-layer">${bg}<div class="sheet-backdrop"></div><section class="sheet sheet--bottom" role="dialog" aria-labelledby="overrideTitle">
    <div class="sheet-head"><div class="sheet-head__copy"><p class="eyebrow">Manual override · Barbell Bench Press</p><h2 id="overrideTitle">Adjust target</h2><p class="small muted">Suggestion: 107.5 kg × 5</p></div><button type="button" class="icon-btn" aria-label="Close" data-action="go" data-screen="explanation">✕</button></div>
    <div class="sheet-body">
      <div class="grid-2">
        <label class="field"><span>Load (kg)</span><input class="input" type="number" inputmode="decimal" value="105" aria-label="Override load kg"></label>
        <label class="field"><span>Reps</span><input class="input" type="number" inputmode="numeric" value="5" aria-label="Override reps"></label>
      </div>
      <div class="stack-sm">
        <h3>Apply to</h3>
        <div class="surface" role="radiogroup" aria-label="Override scope">
          ${[
            ['session', 'This session only', 'Expires after this workout; your progression rule is unchanged.'],
            ['default', 'Make default for this exercise', 'Saves an exercise preference (confirm required); future sessions use it until reset.'],
            ['edit', 'Edit prescription for future sessions', 'Opens the program editor; completed history and snapshots stay protected.'],
          ].map(([id, title, sub]) => `<button type="button" class="rule-option${scope === id ? ' is-active' : ''}" role="radio" aria-checked="${scope === id}" data-action="override-scope" data-value="${id}"><span class="rule-radio" aria-hidden="true"></span><span class="list-main"><span class="list-title">${title}</span><span class="list-sub">${sub}</span></span></button>`).join('')}
        </div>
      </div>
      <label class="field"><span>Reason (optional)</span><textarea class="input" rows="2" placeholder="e.g. Felt strong in warm-up; sticking with 105 today" aria-label="Override reason"></textarea></label>
      <div class="callout">Your override: <strong>105 kg × 5</strong> · suggestion <strong>107.5 kg × 5</strong>. Using it fills blank rows only; it never ticks sets or edits history.</div>
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--primary btn--block" data-action="save-override">Save override</button><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="explanation">Cancel</button></div>
  </section></div>`;
}

function stall() {
  const chosen = state.stallChoice;
  const option = chosen === 'reduce' ? `<div class="callout inset--accent" role="status">Preview: next session <strong>27.5 kg × 8 × 3</strong> (one step lighter from 30 kg). Apply for this session or make it the exercise default with confirmation. <button type="button" class="btn btn--quiet btn--small" data-action="clear-stall">Clear preview</button></div>` : '';
  return `<div class="sheet-layer"><div class="view dimmed"><div class="page-head"><p class="eyebrow">Progress · Main exercises</p><h1>Stalls</h1></div><div class="surface">Incline Dumbbell Press · 30 kg × 8</div></div><div class="sheet-backdrop"></div>
  <section class="sheet sheet--pushed" role="dialog" aria-labelledby="stallTitle">
    <div class="sheet-head"><button type="button" class="back" data-action="go" data-screen="exercise-history">‹ Progress</button><div class="sheet-head__copy"><p class="eyebrow">Plateau review</p><h2 id="stallTitle">Incline Dumbbell Press</h2><p class="small muted">3 comparable sessions missed 8 reps at 30 kg · 27 Nov – 11 Dec · 14 days</p></div></div>
    <div class="sheet-body">
      <div class="callout">A plateau is a review prompt based on comparable sessions, not a diagnosis. Missing one set does not trigger it.</div>
      <section class="list surface" aria-label="Comparable missed sessions">
        ${[['11 Dec', '30 kg × 8, 7, 7', 'RIR 1, 1, 2'], ['4 Dec', '30 kg × 8, 7, 7', 'RIR 1, 0, 2'], ['27 Nov', '30 kg × 8, 7, 6', 'RIR 2, 1, 2']].map(([d, sets, effort]) => `<div class="list-row"><div class="list-main"><div class="list-title">${d} · Prescribed 3×8</div><div class="list-sub">${sets} · ${effort}</div></div><span class="chip chip--warn">Missed top set</span></div>`).join('')}
      </section>
      <section class="surface surface--2 stack-sm">
        <h4>What the evidence says</h4>
        <div class="kv small"><dt>Unchanged</dt><dd>Load 30 kg, target 8, estimated strength</dd><dt>Recent effort</dt><dd>Hard sets (RIR 0–2) in the latest two sessions</dd><dt>Environment/setup</dt><dd>Commercial gym · same setup</dd></div>
      </section>
      <section class="stack-sm">
        <h3>Choose a next step</h3>
        <div class="list">
          <button type="button" class="list-row" style="width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:inherit;padding:.75rem 0" data-action="stall-choice" data-value="keep"><div class="list-main"><div class="list-title">Keep plan and review volume/recovery</div><div class="list-sub">Hold 30 kg × 8; check sleep, load and set count.</div></div><span class="chip">Default</span></button>
          <button type="button" class="list-row" style="width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:inherit;padding:.75rem 0" data-action="stall-choice" data-value="reduce"><div class="list-main"><div class="list-title">Reduce load one step</div><div class="list-sub">30 kg → 27.5 kg next session · rebuild to 3×8.</div></div><span class="chip chip--accent">Preview</span></button>
          <button type="button" class="list-row" style="width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:inherit;padding:.75rem 0" data-action="go" data-screen="deload"><div class="list-main"><div class="list-title">Review a lighter week</div><div class="list-sub">Preview a deload for untouched Week 6.</div></div><span class="chip">Deload</span></button>
          <button type="button" class="list-row" style="width:100%;background:none;border-left:0;border-right:0;border-top:1px solid var(--divider);text-align:left;color:inherit;padding:.75rem 0" data-action="go" data-screen="progression-rule"><div class="list-main"><div class="list-title">Change progression rule</div><div class="list-sub">Program default is Double; override just this exercise.</div></div><span class="chip">Rule</span></button>
        </div>
        ${option}
      </section>
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="workout">Not now</button></div>
  </section></div>`;
}

function deload() {
  const applied = state.deloadApplied;
  return `<div class="sheet-layer">${programBackground()}<div class="sheet-backdrop"></div><section class="sheet" role="dialog" aria-labelledby="deloadTitle">
    <div class="sheet-head"><div class="sheet-head__copy"><p class="eyebrow">Block review · Week 6</p><h2 id="deloadTitle">Review a lighter week</h2><p class="small muted">Preview only · untouched future week</p></div><button type="button" class="icon-btn" aria-label="Close" data-action="go" data-screen="program">✕</button></div>
    <div class="sheet-body">
      <div class="callout callout--warn">2 lifts declined over 3 weeks with repeated hard sets in recent sessions. This is coaching guidance, not a diagnosis.</div>
      <div class="surface surface--2">
        <div class="kv small"><dt>Volume</dt><dd>Halve working sets (floor 2)</dd><dt>Load</dt><dd>−10% applied to resolved target</dd><dt>Effort cap</dt><dd>RIR 3+</dd><dt>After deload</dt><dd>Resume progression from last clean session</dd></div>
      </div>
      <section class="list surface" aria-label="Deload preview rows">
        ${[['Back Squat', '4×5 · 120 kg', '2×5 · 107.5 kg', '−10% 108 → nearest 2.5'], ['Barbell Bench Press', '4×5 · 100 kg', '2×5 · 90 kg', 'exact'], ['Cable Row', '3×10 · 50 kg', '2×10 · 45 kg', 'exact']].map(([name, before, after, note]) => `<div class="list-row"><div class="list-main"><div class="list-title">${name}</div><div class="list-sub">${before} → <strong>${after}</strong> · ${note}</div></div><span class="chip chip--warn">Deload</span></div>`).join('')}
      </section>
      <div class="callout">Deload work is excluded from progression evidence. After completion, the next normal session resumes from your last clean session: <strong>4×5 @100 → 102.5×5</strong> under “resume progression”. Completed history is never changed.</div>
      ${applied ? `<div class="callout inset--accent" role="status">Preview applied to Week 6 in the prototype. <button type="button" class="btn btn--quiet btn--small" data-action="undo-deload">Undo</button></div>` : ''}
    </div>
    <div class="sheet-foot"><button type="button" class="btn btn--primary btn--block" data-action="apply-deload" ${applied ? 'disabled' : ''}>${applied ? 'Applied to Week 6' : 'Apply lighter week'}</button><button type="button" class="btn btn--quiet btn--block" data-action="go" data-screen="program">Keep my plan</button></div>
  </section></div>`;
}

function receipt() {
  return shell(`<div class="view">${toastHTML()}
    <div class="page-head"><p class="eyebrow">Studio receipt · Saved</p><h1>Upper strength</h1><p class="muted">Fri 18 Dec 2026 · Week 5 · 52:10</p></div>
    <div class="seg" role="tablist" aria-label="Receipt tabs" style="margin-bottom:.85rem"><button type="button" class="is-active" role="tab" aria-selected="true">Summary</button><button type="button" role="tab" aria-selected="false" data-action="noop">Breakdown</button></div>
    <div class="receipt-hero"><div><strong>4,020 kg</strong><span class="tiny muted">Volume</span></div><div><strong>10</strong><span class="tiny muted">Working sets</span></div><div><strong>52:10</strong><span class="tiny muted">Time</span></div></div>
    <p class="tiny faint" style="margin:.55rem 0 .9rem">Volume counts performed working sets only. Drop/cluster segments count once; warm-ups excluded.</p>
    <section class="list">
      <article class="timeline-row">
        <div class="row-start"><div><div class="list-title">Barbell Bench Press</div><div class="list-sub">Top set + 3 back-offs</div></div><span class="chip">4 sets</span></div>
        <div class="small"><span class="muted">Top:</span> 105 kg × 5 · RIR 2　<span class="muted">Back-offs:</span> 90 kg × 5,5,5</div>
        <div class="surface surface--2 row-start"><div class="list-main"><div class="tiny muted">Next time · top set / back-offs</div><div class="list-title">Top 107.5 kg × 5 · Back-offs 92.5 kg × 5</div><div class="list-sub">Double progression · program default</div></div><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="explanation">Why</button></div>
      </article>
      <article class="timeline-row">
        <div class="row-start"><div><div class="list-title">Dumbbell Row</div><div class="list-sub">3 × 8–12 · Double progression</div></div><span class="chip">3 sets</span></div>
        <div class="small">32.5 kg × 12, 11, 10 per hand · RIR unrated</div>
        <div class="surface surface--2 row-start"><div class="list-main"><div class="tiny muted">Next time</div><div class="list-title">32.5 kg × 11 × 3</div><div class="list-sub">Weakest set 10 → build to 11</div></div><button type="button" class="btn btn--quiet btn--small" data-action="go" data-screen="explanation">Why</button></div>
      </article>
      <article class="timeline-row">
        <div class="row-start"><div><div class="list-title">Pull-Up</div><div class="list-sub">3 × 8–10 · Bodyweight</div></div><span class="chip">3 sets</span></div>
        <div class="small">10, 10, 9 reps · bodyweight</div>
        <div class="surface surface--2 row-start"><div class="list-main"><div class="tiny muted">Next time</div><div class="list-title">3 × 11 reps</div><div class="list-sub">All sets reached 10; no external load</div></div><button type="button" class="btn btn--quiet btn--small" data-action="noop">Why</button></div>
      </article>
    </section>
    <div class="callout" style="margin-top:1rem">Next-time targets are projections from this session's frozen evidence. Your program and plan are not changed automatically.</div>
    <div class="row wrap" style="margin-top:1rem"><button type="button" class="btn" data-action="go" data-screen="exercise-history">History</button><button type="button" class="btn btn--primary grow" data-action="go" data-screen="program">Done</button></div>
  </div>`, { rail: 'train', tabbar: 'home' });
}

const renderers = { program, simple: simpleTarget, 'set-builder': setBuilder, 'progression-rule': progressionRule, 'training-max': trainingMax, 'weekly-preview': weeklyPreview, 'exercise-history': exerciseHistory, workout, explanation, override, stall, deload, receipt };

function render() {
  document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.amoled = state.amoled ? 'true' : 'false';
  document.documentElement.dataset.largeText = state.scale === 200 ? 'true' : 'false';
  document.documentElement.style.fontSize = `${state.scale === 200 ? 32 : 16}px`;
  const app = document.getElementById('app');
  const html = (renderers[state.screen] || program)();
  app.innerHTML = `${state.chrome ? toolbarHTML() : ''}<div class="app-shell">${html}</div>`;
}

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  switch (action) {
    case 'go': state.screen = el.dataset.screen; state.toast = ''; break;
    case 'screen': break;
    case 'theme': state.theme = el.dataset.theme; state.amoled = el.dataset.amoled === '1'; break;
    case 'scale': state.scale = state.scale === 200 ? 100 : 200; break;
    case 'program-tab': state.programTab = el.dataset.value; break;
    case 'method': state.method = el.dataset.value; break;
    case 'toggle-drop': state.showDrop = !state.showDrop; break;
    case 'apply-preview': state.previewApplied = true; state.toast = 'Applied to 3 open weeks in the prototype (no real data changed).'; break;
    case 'undo-preview': state.previewApplied = false; state.toast = 'Preview undone in the prototype.'; break;
    case 'tm-edit': state.tmEditing = el.dataset.name; break;
    case 'tm-cancel': state.tmEditing = null; break;
    case 'tm-save': { const inp = document.querySelector('[data-tm-input]'); const v = Number(inp?.value || 120); if (Number.isFinite(v) && v > 0) state.tmValue = v; state.tmEditing = null; state.toast = 'New dated training-max record added (prototype). Existing snapshots keep their old value.'; break; }
    case 'use-target': state.targetUsed = true; state.toast = 'Target filled blank rows only. Sets were not ticked or saved.'; break;
    case 'use-target-and-close': state.targetUsed = true; state.screen = 'workout'; state.toast = 'Target filled blank rows only. Sets were not ticked or saved.'; break;
    case 'override-scope': state.overrideScope = el.dataset.value; break;
    case 'save-override': state.overrideSaved = true; state.screen = 'explanation'; state.toast = ''; break;
    case 'clear-override': state.overrideSaved = false; break;
    case 'stall-choice': state.stallChoice = el.dataset.value; break;
    case 'clear-stall': state.stallChoice = null; break;
    case 'apply-deload': state.deloadApplied = true; break;
    case 'undo-deload': state.deloadApplied = false; break;
    case 'toast': state.toast = el.dataset.message || 'Saved in the prototype.'; break;
    case 'noop': return;
    default: return;
  }
  render();
});
document.addEventListener('change', (event) => {
  if (event.target.id === 'protoScreen') { state.screen = event.target.value; state.toast = ''; render(); }
});
render();
