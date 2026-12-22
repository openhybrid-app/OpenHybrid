'use strict';

const screen = document.querySelector('#screen');
const dock = document.querySelector('#dock');
const sheet = document.querySelector('#sheet');
const fixture = document.querySelector('#fixture');
const theme = document.querySelector('#theme');
const status = document.querySelector('#status');
const mainRoutes = {home:'Home', train:'Train', progress:'Progress', plans:'Plans'};
const paths = {
  home:'M3 10 12 3l9 7v10h-6v-6H9v6H3z',
  train:'M3 9v6m4-9v12m10-12v12m4-9v6M7 12h10',
  progress:'M3 3v18h18M7 15l5-5 4 2 5-6',
  plans:'M7 4H4v17h16V4h-3M8 3h8v5H8zM8 12h8m-8 4h8',
  gear:'M10 3h4l1 3 3 1 3 3v4l-3 3-3 1-1 3h-4l-1-3-3-1-3-3v-4l3-3 3-1z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
};
const icon = (name) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const escapeHTML = (text) => String(text).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const action = (id,label,type='quiet',extra='') => `<button type="button" class="button ${type}" data-action="${id}" ${extra}>${label}</button>`;
const link = (id,label,type='quiet') => `<a class="button ${type}" href="#${id}" data-to="${id}">${label}</a>`;
const row = (id,label,detail='') => `<a class="row" href="#${id}" data-to="${id}"><span><strong>${label}</strong>${detail ? `<small>${detail}</small>` : ''}</span><span class="chev" aria-hidden="true">›</span></a>`;
const actionRow = (id,label,detail) => `<button type="button" class="row" data-action="${id}"><span><strong>${label}</strong><small>${detail}</small></span><span aria-hidden="true" class="chev">›</span></button>`;
const section = (label,body) => `<section class="group"><h2>${label}</h2>${body}</section>`;
const note = (title,detail,tone='') => `<div class="callout"><strong class="${tone}">${title}</strong><p>${detail}</p></div>`;
const back = (label) => action('back',`<span aria-hidden="true">‹</span> ${label}`,'back');
const heading = (title,options={}) => `<header class="head ${options.compact ? 'small' : ''}">${options.back ? back(options.back) : ''}<div class="heading"><h1 tabindex="-1">${title}</h1>${options.side || ''}</div>${options.desc ? `<p class="lead">${options.desc}</p>` : ''}</header>`;
let exerciseNames = ['Barbell bench press','Barbell row','Overhead press','Incline dumbbell press'];
const settingsGroups = [
  ['You', [['profile','Athlete profile','Name and training goal','name goals strength bodyweight running athlete'],['units','Units & language','kg · km · cm','weight pounds inches locale'],['appearance','Appearance & layout','Theme, text size, motion and layout','dark studio color font home progress']]],
  ['Training', [['workout-settings','Workout','Logging, progression and rest','rest next target timer volume'],['equipment','Equipment','Gym and home profiles','plates bands dumbbell barbell'],['schedule','Plan & schedule','Training days and week start','monday weekdays'],['running-settings','Running','Pace and GPS preferences','running gps threshold endurance']]],
  ['Device', [['notifications','Notifications','Reminders and rest alerts','sound alarm reminders'],['modules','Modules & integrations','Optional features and Health Connect','watches health fasting recovery'],['updates','App updates','Version and update status','installed build pwa refresh']]],
  ['Data & support', [['data','Data & backup','Backup, restore, import and export','photos gps route csv fit reset transfer'],['about','About, privacy & help','Source, licences and local storage','security privacy licence help']]],
];
const settingsTitles = Object.fromEntries(settingsGroups.flatMap(([,items])=>items.map(([id,title])=>[id,title])));
const parent = {
  settings:'home', setup:'home', train:'home', workout:'train', finish:'workout', receipt:'train', history:'progress', record:'history', savedRecord:'history', run:'history', secondRun:'history',
  library:'train', exercise:'library', 'exercise-1':'library', 'exercise-2':'library', 'exercise-3':'library', block:'progress', lighter:'block', measures:'progress', photos:'measures', recovery:'progress', endurance:'progress',
  'progress-volume':'progress', plan:'plans', editor:'plan', routines:'plans', ...Object.fromEntries(Object.keys(settingsTitles).map(id=>[id,'settings'])),
  backup:'data', restore:'data', imports:'data', exports:'data', recoveryFile:'data',
};
let navId = 0;
let renderedRoute = '';
const positions = new Map();
let opener;
let exercise = 0;
let state;
let timer;
let messageTimer;
let prefs = {};
let settingsQuery = '';
let exerciseQuery = '';
const makeSets = () => Array.from({length:3},()=>({load:'',reps:'',done:false}));
function reset() {
  clearTimeout(timer);
  exerciseNames = ['Barbell bench press','Barbell row','Overhead press','Incline dumbbell press'];
  state = {
    active:['offline','active'].includes(fixture.value), exerciseSets:exerciseNames.map(makeSets), deadline:0, restHeld:0,
    receipt:false, published:false, imported:false, backup:'No manual export recorded', updates:'idle',
    replace:false, replacementLocked:true, range:'30D', mode:'all', checkin:null, weighIn:null, weekTargets:{5:3,6:3,7:3,8:2},
    planEdit:null, compareA:'recordOlder', compareB:'record', historySearch:'', historyFilter:'All', runStatus:'idle',
    lastSet:null, archivePrepared:false, plannedWorkout:true, workoutNote:'', savedSession:null, busyTab:fixture.value==='busy-tab',
  };
  prefs = {
    name:'Sam Morgan', goal:'Strength', units:'kg', distance:'km', workoutRest:true, running:true,
    equipment:'Main gym', experience:'Intermediate', showCheckin:true, showCoaching:true, showWeek:true,
    homeOrder:'Training week first', homePreview:'Standard (3 exercises)', weekStart:'Monday', restSeconds:'90', effortDock:true, warmup:true, previousScope:'Same programme',
  };
  if (fixture.value==='active') {
    Object.assign(state.exerciseSets[0][0], {load:'82.5',reps:'5',done:true});
    state.lastSet = {exercise:0,index:0};
    state.restHeld=75;
  }
  if (fixture.value==='interrupted') state.updates='interrupted';
  if (state.busyTab) state.updates='ready';
  exercise = 0;
  settingsQuery = '';
  exerciseQuery = '';
  document.documentElement.dataset.scale = fixture.value==='large' ? 'large' : '';
}
reset();
const empty = () => fixture.value === 'empty' && !state.receipt;
const offline = () => fixture.value === 'offline';
const android = () => fixture.value === 'android';
// DOM-sourced preference text is untrusted; render only a known unit token.
const unit = () => prefs.units === 'lb' ? 'lb' : 'kg';
const previous = () => unit()==='kg' ? '80' : '176.4';
const target = () => unit()==='kg' ? '82.5' : '181.9';
const logged = () => state.exerciseSets.flat().filter(s=>s.done);
const route = () => {
  const id = location.hash.slice(1);
  return Object.hasOwn(views,id) ? id : 'home';
};
const mainTitle = (id) => mainRoutes[id] || settingsTitles[id] || ({
  settings:'Settings', history:'History', workout:'Workout', finish:'Workout', record:'History', library:'Library', measures:'Measures', progress:'Progress', 'progress-volume':'Muscle volume', data:'Data & backup', block:'Block Review', train:'Train', plan:'Programme',
})[id] || 'Back';
function go(id,from = route()) {
  if (id===route() && renderedRoute===id) return;
  positions.set(history.state?.key,{y:scrollY,trigger:document.activeElement?.dataset.to||document.activeElement?.dataset.action});
  history.pushState({key:++navId, from},'',`#${id}`);
  render({focus:true,y:0});
}
function goBack() {
  if (history.state?.from) { history.back(); return; }
  const dest = parent[route()]||'home';
  history.replaceState({key:++navId},'',`#${dest}`);
  render({focus:true,y:0});
}
function drawNav(id) {
  dock.hidden = !Object.hasOwn(mainRoutes,id);
  dock.innerHTML = Object.entries(mainRoutes).map(([key,label]) =>
    `<a href="#${key}" data-to="${key}" ${id===key ? 'aria-current="page"' : ''}>${icon(key)}${label}</a>`).join('');
}
function render({focus=false,y=scrollY,trigger} = {}) {
  const id = route();
  const origin = history.state?.from||parent[id]||'home';
  if (renderedRoute!==id) status.textContent='';
  document.documentElement.dataset.route = id;
  renderedRoute = id;
  screen.innerHTML = views[id](mainTitle(origin));
  drawNav(id);
  if (focus) {
    const candidates = Array.from(document.querySelectorAll('[data-action],[data-to]'));
    const returned = trigger && candidates.find(el=>el.dataset.action===trigger || el.dataset.to===trigger);
    (returned || screen.querySelector('h1') || screen).focus({preventScroll:true});
  }
  window.scrollTo(0,y);
  refreshClock();
}
function openSheet(title,body) {
  opener = document.activeElement;
  sheet.innerHTML = `<div class="heading"><h2 id="sheet-title" tabindex="-1">${title}</h2>${action('close','×','icon','aria-label="Close"')}</div>${body}`;
  if (!sheet.open) sheet.showModal();
  sheet.querySelector('h2').focus();
}
function flash(message) {
  clearTimeout(messageTimer);
  status.textContent = message;
  messageTimer = setTimeout(()=>{status.textContent='';},4000);
}
function today() {
  return empty() ? `${note('No workout planned','Choose a programme or start an empty workout.')}${link('plans','Browse programmes','primary full')}`
    : `<p class="eyebrow">Monday, 30 November · Week 5 of 8</p><h3 class="today-title">Upper strength</h3><p class="lead">4 exercises · 12 planned working sets</p>
      ${action('start',state.active ? 'Resume workout' : state.receipt ? 'Review workout' : 'Start workout','primary full today-action')}
      <div class="group">${exerciseNames.slice(0,3).map((name,i)=>`<div class="row"><strong>${name}</strong><small>3 × ${i ? 8 : 5}</small></div>`).join('')}
      <details><summary>Show all 4 exercises</summary><div class="row"><strong>${exerciseNames[3]}</strong><small>3 × 8</small></div></details></div>`;
}
function workout() {
  const sets = state.exerciseSets[exercise];
  return `<div class="workout-top"><div class="heading inline">${back('Train')}<small id="set-count">${logged().length} working ${logged().length===1 ? 'set' : 'sets'} logged</small>${link('finish','Finish')}</div></div>
  <p class="eyebrow">${exercise+1} of ${exerciseNames.length} · Upper strength</p>
  ${heading(exerciseNames[exercise],{compact:true,desc:`3 working sets × ${exercise ? 8 : 5} reps`})}
  ${offline() ? note('Offline','Keep logging. This workout stays on this device.') : ''}
  ${!exercise && !empty() ? `<div class="callout"><strong>Next target · ${target()} ${unit()}</strong><small>Last comparable session · ${previous()} ${unit()} × 5</small><details><summary>Why this target?</summary><p>You met all 3 prescribed sets last time. The programme calls for a small increase.</p>${link('record','Open last comparable session')}</details>${action('apply-target','Use target')}</div>` : ''}
  <div class="set headings meta" aria-hidden="true"><span>Set</span><span>Previous</span><span>Weight</span><span>Reps</span><span>Done</span></div>
  ${sets.map((set,index)=>`<div class="set"><span class="number">${index+1}</span><small class="previous">${empty() ? 'First session' : `${previous()} × 5`}</small>
      <label><span class="tag meta">Weight (${unit()})</span><input inputmode="decimal" data-set="${index}" data-field="load" aria-label="Set ${index+1} weight in ${unit()}" value="${escapeHTML(set.load)}" ${set.done ? 'readonly' : ''}></label>
      <label><span class="tag meta">Reps</span><input inputmode="numeric" data-set="${index}" data-field="reps" aria-label="Set ${index+1} reps" value="${escapeHTML(set.reps)}" ${set.done ? 'readonly' : ''}></label>
      ${action('tick',set.done ? '✓' : 'Log',set.done ? 'line' : index===sets.findIndex(s=>!s.done) ? 'primary' : 'line',`data-index="${index}" aria-label="${set.done ? 'Undo' : 'Log'} set ${index+1}"`)}</div>`).join('')}
  <div class="rest" ${state.deadline||state.restHeld ? '' : 'hidden'}><div class="inline"><strong>Rest</strong><span id="rest-clock" class="data" role="timer" aria-label="Rest time"></span>${action('pause',state.restHeld ? 'Resume' : 'Pause')}${action('plus','+15s','quiet','aria-label="Add 15 seconds"')}${action('skip','Skip')}</div></div>
  <div class="inline">${action('exercise-prev','Previous exercise','quiet',exercise ? '' : 'disabled')}${action('exercise-next','Next exercise','quiet',exercise===exerciseNames.length-1 ? 'disabled' : '')}</div>
  <details><summary>Exercise options</summary><div class="inline">${link(exercise ? 'exercise-'+exercise : 'exercise','Technique & history')}${action('substitute','Substitute')}${action('effort','Set effort')}${link('workout-settings','Workout settings')}</div></details>`;
}
function refreshClock() {
  const seconds = state.restHeld || Math.max(0,Math.ceil((state.deadline-Date.now())/1000));
  const clock = document.querySelector('#rest-clock');
  if (clock) clock.textContent = `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  if (!seconds && state.deadline) {
    state.deadline = 0;
    if (clock) { clock.closest('.rest').hidden=true; flash('Rest complete.'); }
  }
}
const chart = () => `<svg class="chart" role="img" aria-label="Estimated bench strength rose from 89 to 93 kilograms" viewBox="0 0 320 80"><path d="M0 77h320M0 48h320M0 19h320" stroke="var(--line)"/><path d="M3 66 107 51 213 51 317 23" fill="none" stroke="currentColor" stroke-width="3"/><g fill="currentColor"><circle cx="3" cy="66" r="3"/><circle cx="107" cy="51" r="3"/><circle cx="213" cy="51" r="3"/><circle cx="317" cy="23" r="3"/></g></svg>`;
function exerciseRows(query) {
  const matches=exerciseNames.map((name,index)=>[name,index]).filter(([name])=>name.toLowerCase().includes(query.toLowerCase().trim()));
  return matches.map(([name,index])=>row(index ? 'exercise-'+index : 'exercise',name,'Open details')).join('')||'<p>No matching exercises.</p>';
}
function exerciseDetail(origin,index) {
  return heading(exerciseNames[index],{back:origin,desc:index ? 'Exercise reference' : 'Chest · Barbell'})
    + section('Last performed',empty()||index ? '<p>No completed sets shown for this exercise in the sample.</p>':row('record','23 November · Upper strength','80 kg × 5 · working set'))
    + section('Technique & safety',index ? '<p>Reviewed guidance will appear here when available.</p>' : '<details><summary>Read technique</summary><p>Set up with feet planted, upper back supported and a controlled bar path. Use a rack with safeties or a spotter when needed.</p></details>');
}
function settingsRows(query='') {
  const q = query.toLowerCase().trim();
  const groups = settingsGroups.map(([label,items])=>[label,items.filter(item=>item.slice(1).join(' ').toLowerCase().includes(q))]);
  return groups.some(([,items])=>items.length) ? groups.map(([label,items])=>items.length ? section(label,items.map(([id,name,detail])=>row(id,name,id==='profile' && !empty() ? escapeHTML(prefs.name)+' · '+escapeHTML(prefs.goal) : detail)).join('')):'').join('')
    : note('No matching settings','Try backup, reminders or units.');
}
function dataPage(origin) {
  return heading('Data & backup',{back:origin,desc:'Your records live on this installation. Keep a copy somewhere you can reach from another device.'})
    + section('Portable backup',`<p><strong>${state.backup}</strong></p><p class="lead">Training, settings and GPS routes in an OpenHybrid JSON file. For progress photo images, save a separate ZIP.</p>${link('backup','Create backup','primary full')}${row('restore','Restore a backup','Preview an OpenHybrid JSON before changes')}${row('photos','Progress photo archive','Download or restore a separate ZIP')}`)
    + section('Import & export',row('imports','Import training records','Workout CSV or FIT activities')+row('exports','Export training records','Spreadsheets and training context'))
    + (android() ? section('Automatic backup',actionRow('choose-folder','Choose backup folder','Android · unencrypted JSON · photo images excluded')) : '')
    + section('Storage & recovery',`<p class="meta">Training records and settings live in local app storage. GPS routes and photo images use a separate local database.${android() ? ' Android also keeps a private state recovery copy, which cannot be moved between installations.' : ''}</p>${row('recoveryFile','Previous import recovery','A local pre-import state copy if available')}${action('reset-prompt','Reset all data','danger')}`);
}
function updatePage(origin) {
  const blocked = state.busyTab || state.active || ['active','paused'].includes(state.runStatus);
  const states = {
    idle:['Ready to check','OpenHybrid checks when you launch or return to the app.'],
    checking:['Checking for updates…','Keep using OpenHybrid while it checks.'],
    available:['Update available','Preparing happens in the background.'],
    preparing:['Preparing update…','You can keep training while the new version downloads.'],
    ready:['Update ready',state.busyTab ? 'Another open OpenHybrid tab has unsaved work. Finish there before restarting.' : blocked ? 'Finish or end the active workout before restarting.' : 'Restart OpenHybrid to apply the downloaded version.'],
    applied:['Update applied','OpenHybrid reopened with the prepared build.'],
    interrupted:['Preparation interrupted','The working build is still installed. Check again to prepare a fresh update.'],
    failure:['Couldn’t check for updates','Your current build is still available. Try again when you’re ready.'],
    current:['Up to date','This check found no newer build.'],
    offline:['You’re offline','Connect to check. Your current build and local training are available.'],
  };
  const key = offline() ? 'offline' : state.updates;
  const [title,copy] = states[key];
  return heading('App updates',{back:origin})
    + `<p class="eyebrow">Installed version</p><h2>${android() ? 'Android preview · build 1554' : `OpenHybrid 1.0 · build ${state.published ? 'c24b9d' : 'b18f02'}`}</h2><p class="lead">${android() ? 'Bundled Android app' : 'Installed web app'}</p>`
    + (android() ? note('Update via your APK source','Web update checks are available in the web app. Use the same trusted release source for an Android update.') : `<div aria-live="polite">${note(title,copy,['failure','interrupted','offline'].includes(key) ? 'warning' : '')}</div>`
      + (key==='ready' ? action('apply-update','Restart to update','primary full',blocked ? 'disabled' : '')+link('train','Go to Train')
      : action('check-update',['failure','interrupted','current'].includes(key) ? 'Check again' : 'Check for updates','primary full',['offline','checking','available','preparing'].includes(key) ? 'disabled' : '')));
}
const views = {
  home:()=>`${heading('<span class="brand">Open<span>Hybrid</span></span>',{compact:true,side:link('settings',`${icon('gear')}<span class="meta">Settings</span>`,'icon quiet')})}
    ${section('Today',today())}
    ${empty() ? '' : section('Coaching',row('block','Review the current block','Strength sessions: 7 of 8 planned · See evidence'))}
    ${section('Quick actions',`<div class="inline">${action('empty-workout','Empty workout')}${link('measures','Weight')}${link('history','History')}</div>`)}
    ${empty() ? section('Get started',row('setup','Set up OpenHybrid','Choose preferences or restore a backup')) : section('Recent progress',row('measures','Bodyweight',unit()==='kg' ? '77.8 kg · 28 Nov' : '171.5 lb · 28 Nov')+row('recovery','Recovery','Last check-in · 29 Nov'))}`,
  setup:(origin)=>heading('Set up OpenHybrid',{back:origin,desc:'Start with a profile on this installation or bring your existing training with you.'})+link('profile','Set up profile','primary full')+row('restore','Restore existing training','OpenHybrid JSON · works offline'),
  train:()=>heading('Train')+section(state.active?'Workout in progress':'Planned session',today())+section('Choose what to train',row('routines','Choose another workout','Routines and a one-off session')+(prefs.running ? row('endurance','Run or walk','Activity options') : ''))+section('Reference',row('library','Exercise library','Search and review technique')+row('history','History','Review a completed session')),
  workout,
  finish:()=>heading('Finish review',{back:'Workout',desc:`${logged().length} working ${logged().length===1 ? 'set' : 'sets'} logged. Only completed work goes into History.`})
    + `<div class="fields"><label>Session effort (optional)<select><option>Leave unrated</option><option>Moderate</option><option>Hard</option></select></label><label>Notes (optional)<textarea></textarea></label></div>`
    + action('save-session','Finish workout','primary full',logged().length ? '' : 'disabled')+action('back','Keep training')+action('abandon','Discard workout','danger'),
  receipt:()=>heading('Workout saved',{back:'Train',desc:'Upper strength · Monday, 30 November'})
    + section('Completed work',`<p class="metric data">${logged().length} working sets</p>${row('savedRecord','View this session in History','Sets in performed order')}`)
    + link('train','Done','primary full')+link('progress','Progress'),
  progress:()=>heading('Progress',{side:link('history','History')})
    + `<div class="segment" role="group" aria-label="Date range">${['30D','3M','1Y','All'].map(range=>action('range',range,'',`aria-pressed="${state.range===range}" data-range="${range}"`)).join('')}</div>`
    + (empty() ? note('No sessions in this range','Log a workout to see your strength and consistency here.')+link('train','Go to Train','primary')
      : section('Training consistency',`<p class="metric data">${state.range==='30D' ? '12 sessions' : '18 sessions'}</p><p class="meta">Finished strength sessions · ${state.range}</p>`)
        + section('Strength',`<h3>Barbell bench press</h3><p class="meta">Estimated one-rep max · ${state.range}</p>${chart()}<details><summary>Show chart values</summary><ul class="chart-data"><li>5 Nov · 89 kg</li><li>12 Nov · 91 kg</li><li>19 Nov · 91 kg</li><li>23 Nov · 93 kg</li></ul></details>${row('exercise','Open exercise evidence','Last comparable bench session')}`)
        + section('Explore progress',row('block','Programme Block Review','Adherence and supporting sessions')+row('measures','Body and measurements','Weight, tape, body fat and photos')+row('progress-volume','Muscle volume','Working sets, with weighted credits explained')+(prefs.running ? row('endurance','Running','Runs and walks reported separately') : '')+row('recovery','Recovery','Recorded check-ins and training load'))),
  'progress-volume':(origin)=>heading('Muscle volume',{back:origin,desc:`Weighted working sets · ${state.range}`})
    + (empty() ? note('No working sets','Log your next session to see muscle volume.') : section('Where your work went','<div class="row"><strong>Chest</strong><small>12 weighted sets</small></div><div class="row"><strong>Upper back</strong><small>10 weighted sets</small></div>'))
    + '<details><summary>How weighted sets are counted</summary><p>Primary and secondary muscle work receive different credit. Compare the same date range.</p></details>',
  block:(origin)=>heading('Block Review',{back:origin,desc:'Base Strength · Weeks 1–4 · 2–29 November'})
    + (empty() ? note('More sessions needed','Block Review uses comparable sessions from an active programme.')
      : section('What you completed',`<p class="metric">7 of 8</p><p class="meta">Planned strength sessions finished</p>${row('record','23 November · Upper strength','Open exact supporting workout')}`)
        + section('Review the next week',`<p>Recurring shortfalls across comparable work. Review the next week before changing it.</p>${row('lighter','Review a lighter week','Preview the affected prescription')}`)),
  lighter:(origin)=>heading('Review a lighter week',{back:origin,desc:'Week 5 · Personal programme'})+note('Bench press','Current 3 × 5 · Proposed 2 × 5. Completed sessions and other targets stay as recorded.')+action('lighter','Apply to Week 5','primary full'),
  plans:()=>heading('Plans')+section('Active programme',empty()?note('No active programme','Choose a programme when you’re ready.') : row('plan','Base Strength','Week 5 of 8 · 3 sessions per week'))
    +section('Your training',row('routines','Routines','Reusable single-session templates')+row('editor','Your programmes','Create or edit a schedule'))+section('Find a programme',row('plan','Browse programmes','View days and targets before starting')),
  plan:(origin)=>heading('Base Strength',{back:origin,desc:'8 weeks · 3 days per week'})+section('Week 5',row('train','Monday · Upper strength','4 exercises')+row('train','Wednesday · Lower strength','5 exercises'))+row('editor','Edit programme','Changes use the existing plan editor'),
  editor:(origin)=>heading('Edit programme',{back:origin})+'<div class="fields"><label>Programme name<input value="Base Strength"></label><label>Weeks<input type="number" value="8" min="1"></label></div>'+section('Week 5',actionRow('edit-day','Edit Monday','Upper strength · 4 exercises'))+action('save-plan','Save programme','primary full'),
  routines:(origin)=>heading('Routines',{back:origin,desc:'Starting a routine makes a separate workout.'})+actionRow('empty-workout','Full-body gym','5 exercises · Reusable template')+action('empty-workout','Start empty workout','primary full'),
  library:(origin)=>heading('Exercise library',{back:origin})+`<div class="fields"><label>Search exercises<input type="search" id="exercise-search" placeholder="Name or alias" value="${escapeHTML(exerciseQuery)}"></label></div><div id="exercise-matches">${exerciseRows(exerciseQuery)}</div>`,
  exercise:(origin)=>exerciseDetail(origin,0),
  'exercise-1':(origin)=>exerciseDetail(origin,1),
  'exercise-2':(origin)=>exerciseDetail(origin,2),
  'exercise-3':(origin)=>exerciseDetail(origin,3),
  history:(origin)=>heading('History',{back:origin,desc:'Completed sessions and recorded activities.'})+
    (empty() ? note('No completed sessions yet','Finished workouts and recorded activities will appear here.') :
      section('30 November',state.receipt ? row('savedRecord','Upper strength','Strength · saved this session') : '')+
      section('23 November',row('record','Upper strength','Strength · 07:10')+(prefs.running ? row('run','Riverside easy run','Run · 12:20 · 5.2 km')+row('secondRun','Evening intervals','Run · 18:05 · 3.1 km') : ''))),
  record:(origin)=>heading('Upper strength',{back:origin,desc:'Strength · 23 November, 07:10'})
    + section('Performed sets','<p>Barbell bench press · 80 kg × 5 · three working sets</p>')
    + '<details><summary>Session provenance</summary><p>Base Strength · Week 4 · exact strength record</p></details>',
  savedRecord:(origin)=>heading('Upper strength',{back:origin,desc:'Strength · 30 November'})
    + section('Performed sets',state.receipt ? state.exerciseSets.map((sets,index)=>sets.filter(s=>s.done).map(s=>`<div class="row"><strong>${exerciseNames[index]}</strong><small>${escapeHTML(s.load)} ${unit()} × ${escapeHTML(s.reps)}</small></div>`).join('')).join('') : '<p>This fixture has no saved session for this date.</p>'),
  run:(origin)=>heading('Riverside easy run',{back:origin,desc:'23 November, 12:20 · 5.2 km'})+section('Route',note('Route recorded','Route is stored on this device. A background map needs a connection.')),
  secondRun:(origin)=>heading('Evening intervals',{back:origin,desc:'23 November, 18:05 · 3.1 km'})+section('Route',note('No GPS route','This run was logged manually.')),
  endurance:(origin)=>heading('Running',{back:origin,desc:'Recorded runs and walks are kept separately.'})+section('Recent runs',empty()?note('No runs in this range','Recorded runs will appear here.'):row('run','Riverside easy run','5.2 km')+row('secondRun','Evening intervals','3.1 km')),
  recovery:(origin)=>heading('Recovery',{back:origin})+note(empty()?'No check-ins yet':'Limited signal',empty()?'Log how you feel to start building a record.':'One check-in in this range. More comparable observations are needed for a trend.')+action('checkin','Log a check-in','primary full'),
  measures:(origin)=>heading('Measures',{back:origin})+section('Bodyweight',empty()?note('No weigh-ins yet','One weigh-in gives a starting point.'):`<p class="metric">${unit()==='kg' ? '77.8 kg' : '171.5 lb'}</p><small>28 November · latest measurement</small>`)+action('weigh','Log weight','primary full')+section('Body composition',row('photos','Progress photos','Private on this installation')+note('No tape or body fat readings','Add a measurement when you have one.')),
  photos:(origin)=>heading('Progress photos',{back:origin,desc:'Photo images stay in local storage and use a separate archive for transfer.'})+note('No photos on this installation','Add a dated photo or restore an OpenHybrid photo archive.')+action('photo-import','Restore photo archive','primary full')+action('photo-export','Download photo archive','quiet','disabled'),
  settings:(origin)=>heading('Settings',{back:origin})+`<div class="fields"><label>Search settings<input type="search" id="setting-search" placeholder="Try backup or reminders" value="${escapeHTML(settingsQuery)}"></label></div><div id="setting-results">${settingsRows(settingsQuery)}</div>`,
  profile:(origin)=>heading('Athlete profile',{back:origin,desc:'Your name and goal help personalise plan suggestions.'})
    + `<form id="profile-form" class="fields"><label>Name<input name="athlete" value="${empty() ? '' : escapeHTML(prefs.name)}" maxlength="70"></label><label>Training goal<select name="goal">${['Strength','Hybrid','Endurance'].map(g=>`<option ${prefs.goal===g?'selected':''}>${g}</option>`).join('')}</select></label><button class="button primary full">Save profile</button></form>`
    + section('Targets',row('measures','Bodyweight goal','Review in Measures')+row('running-settings','Running preferences','Pace and thresholds')+row('plan','Programme strength targets','Review in Plans')),
  units:(origin)=>heading('Units & language',{back:origin})+`<div class="fields"><label>Weight unit<select id="weight-unit"><option ${unit()==='kg'?'selected':''}>kg</option><option ${unit()==='lb'?'selected':''}>lb</option></select></label></div>`,
  appearance:(origin)=>heading('Appearance & layout',{back:origin})+action('theme','Switch Light / Studio dark','line')+note('Text size and motion','Use the 200% text fixture to preview reflow. The app retains existing text size and motion preferences.'),
  'workout-settings':(origin)=>heading('Workout',{back:origin})+`<label class="choice"><input type="checkbox" id="rest-preference" ${prefs.workoutRest?'checked':''}> Start rest after a working set</label>`+row('notifications','Rest alerts','Sound and device permission'),
  equipment:(origin)=>heading('Equipment',{back:origin,desc:'Choose a profile for plate hints and exercise suggestions.'})+'<div class="fields"><label>Active equipment profile<select><option>Gym</option><option>Home</option></select></label></div>',
  schedule:(origin)=>heading('Plan & schedule',{back:origin})+'<div class="fields"><label>Start week on<select><option>Monday</option><option>Sunday</option></select></label></div>',
  'running-settings':(origin)=>heading('Running',{back:origin,desc:'Manual training preferences for existing running features.'})+'<div class="fields"><label>Threshold pace (min/km)<input placeholder="Optional"></label></div>',
  notifications:(origin)=>heading('Notifications',{back:origin})+note(android()?'Android permissions':'In-app rest alerts',android()?'System notification and exact-alarm status appear here where available.':'Background delivery depends on the browser and installation.')+'<label class="choice"><input type="checkbox" checked> Rest alert sound</label>',
  modules:(origin)=>heading('Modules & integrations',{back:origin})+`<label class="choice"><input type="checkbox" id="running-module" ${prefs.running?'checked':''}> Running & GPS</label>`+note('Health Connect',android()?'Not connected · read-only integration':'Available on supported Android installations.'),
  updates:updatePage,
  about:(origin)=>heading('About, privacy & help',{back:origin})+note('Local by design','Your training is stored on this installation. No sign-in is required.')+row('data','Data & backup','Make a portable copy')+row('updates','Version and build','App updates')+'<p><a href="https://github.com/openhybrid-app/OpenHybrid">Source and licences on GitHub</a></p>',
  data:dataPage,
  backup:(origin)=>heading('Create backup',{back:origin})+section('OpenHybrid backup · JSON','<p>Includes workouts, plans, recorded body measurements, settings and GPS routes.</p><p>Progress photo images need their own ZIP. Save these unencrypted files in a location you trust.</p>')+action('download-json','Save JSON backup','primary full')+row('photos','Progress photo archive','Separate private photo images'),
  restore:(origin)=>heading('Restore a backup',{back:origin,desc:'Select an OpenHybrid JSON. Review it before adding or replacing any data.'})+action('load-json','Preview sample JSON','primary full')+row('imports','Import a workout CSV or FIT file','Add activity records to History'),
  imports:(origin)=>heading('Import training records',{back:origin,desc:'Imported activity goes into History outside the current programme.'})+section('Choose a format',actionRow('sample-csv','Workout CSV','OpenGym, Strong or Hevy; detected format')+actionRow('sample-fit','FIT activities','One or more recorded runs or walks'))+row('restore','OpenHybrid backup JSON','Merge or replace'),
  exports:(origin)=>heading('Export training records',{back:origin})+section('Spreadsheets',actionRow('sample-export','Workout history','CSV · completed records')+actionRow('sample-export','Bodyweight','CSV · date and weight')+actionRow('sample-export','Measurements','CSV · tape and body fat'))+section('Training context',actionRow('sample-export','Training context JSON','Compact recent training for sharing · not restorable as a backup')),
  recoveryFile:(origin)=>heading('Previous import recovery',{back:origin})+(state.imported?note('Pre-import copy available','This state copy may lack GPS routes and photo images.')+action('previous-copy','Review recovery copy','primary full'):note('No recovery copy found','Create a portable backup to keep a copy outside this installation.')),
};

function restorePreview() {
  if (fixture.value==='invalid') {
    openSheet('Backup could not be read',note('Unsupported or damaged JSON','No records were changed. Choose a different OpenHybrid backup.','problem')+action('close','Back to restore','primary full'));
    return;
  }
  state.replace = false;
  state.replacementLocked = true;
  openSheet('Review backup',`<p class="lead">openhybrid-training-2026-11-29.json · 29 November</p>
    <div class="row"><strong>File contents</strong><small>8 workouts · 2 runs · 1 GPS route</small></div>
    <p class="meta">Photo images are separate. Save a photo ZIP before replacing an existing installation.</p>
    <div class="segment" role="group" aria-label="Restore method">
      ${action('merge-mode','Merge','','aria-pressed="true"')}${action('replace-mode','Replace','','aria-pressed="false"')}</div>
    <div id="restore-method"></div>`);
  drawRestoreMethod();
}
function drawRestoreMethod() {
  sheet.querySelector('[data-action="merge-mode"]').setAttribute('aria-pressed',String(!state.replace));
  sheet.querySelector('[data-action="replace-mode"]').setAttribute('aria-pressed',String(state.replace));
  sheet.querySelector('#restore-method').innerHTML = state.replace
    ? note('Replace records on this installation','Save your current JSON and photo ZIP first. Existing local photo images are preserved. Routes in the JSON replace the covered route data after validation.','warning')+
      '<div class="fields"><label>Type REPLACE to confirm<input id="replace-word" autocomplete="off"></label></div>'+action('commit-import','Replace data','danger-fill full','disabled')
    : '<p>Existing records stay. Identical records are skipped; conflicts are handled by the existing merge rules and reported after import.</p>'+action('commit-import','Merge backup','primary full');
}
function completeRestore() {
  if (state.replace && state.replacementLocked) return;
  const partial=fixture.value==='partial';
  const repeat=state.imported && !state.replace;
  state.imported=true;
  openSheet(partial?'Training imported with a route warning':'Import complete',
    note(partial ? '1 route could not be restored' : repeat ? 'No additional records' : '8 workouts and 2 runs imported',
      partial ? 'Training records are already saved. Keep the original file to retry the missing route.' : repeat ? 'Matching training records were already on this device.' : '1 GPS route restored. Photo images use the separate archive.',
      partial ? 'warning' : 'success')+
    row('recoveryFile','Previous import recovery','Review what can be restored')+action('close','Done','primary full'));
}
function checkUpdate() {
  if (offline() || android() || ['checking','available','preparing','ready'].includes(state.updates)) return;
  const session = state;
  const stages = fixture.value==='failure' ? ['failure'] : fixture.value==='current' ? ['current'] : ['available','preparing','ready'];
  state.updates='checking';
  const advance = () => {
    if (state!==session) return;
    state.updates=stages.shift();
    if (route()==='updates') redraw('check-update');
    if (stages.length) timer=setTimeout(advance,700);
  };
  redraw('check-update');
  timer=setTimeout(advance,500);
}
function redraw(actionId) {
  const focusId = actionId || document.activeElement?.dataset.action;
  render();
  const targetButton = Array.from(screen.querySelectorAll('[data-action]')).find(el=>el.dataset.action===focusId && !el.disabled);
  (targetButton || screen.querySelector('h1'))?.focus({preventScroll:true});
}
function tick(button) {
  const index=Number(button.dataset.index);
  const set=state.exerciseSets[exercise][index];
  if (set.done) {
    set.done=false;
    state.deadline=0;
    state.restHeld=0;
    redraw('tick');
    screen.querySelector(`[data-set="${index}"]`)?.focus();
    return;
  }
  const load=Number(set.load.trim().replace(',','.'));
  const reps=Number(set.reps.trim());
  const loadOK=set.load.trim()!=='' && Number.isFinite(load) && load>=0;
  if (!loadOK || !Number.isInteger(reps) || reps<1) {
    const field=screen.querySelector(`[data-set="${index}"][data-field="${loadOK ? 'reps' : 'load'}"]`);
    field.setAttribute('aria-invalid','true');
    field.focus();
    flash('Enter a valid weight and a whole number of reps.');
    return;
  }
  status.textContent='';
  set.done=true;
  state.lastSet={exercise,index};
  if (prefs.workoutRest) {state.deadline=Date.now()+Number(prefs.restSeconds)*1000; state.restHeld=0;}
  render();
  const next=state.exerciseSets[exercise].findIndex(s=>!s.done);
  (screen.querySelector(`[data-set="${next}"]`)||screen.querySelector('[data-action="exercise-next"]:enabled')||screen.querySelector('[data-to="finish"]'))?.focus();
}
function getTheme() {
  const dark=document.documentElement.dataset.theme==='dark';
  document.documentElement.dataset.theme=dark ? 'light' : 'dark';
  theme.textContent=dark ? 'Studio dark' : 'Light';
}
const actions = {
  back:goBack, theme:getTheme, close:()=>sheet.close(),
  start:()=>{if(state.receipt && !state.active){go('receipt');return;}state.active=true;go('workout');},
  'empty-workout':()=>{state.active=true;go('workout');},
  'apply-target':()=>{
    const current=state.exerciseSets[exercise];
    current.forEach(set=>{if(!set.done && !set.load) set.load=target();});
    render();
    screen.querySelector(`[data-set="${current.findIndex(set=>!set.done)}"][data-field="reps"]`)?.focus();
  },
  tick,
  pause:()=>{if(state.restHeld){state.deadline=Date.now()+state.restHeld*1000;state.restHeld=0;}else{state.restHeld=Math.max(1,Math.ceil((state.deadline-Date.now())/1000));state.deadline=0;}redraw('pause');},
  plus:()=>{if(state.restHeld) state.restHeld+=15;else state.deadline+=15000;refreshClock();},
  skip:()=>{state.deadline=0;state.restHeld=0;redraw();},
  'exercise-next':()=>{exercise+=1;redraw();}, 'exercise-prev':()=>{exercise-=1;redraw();},
  substitute:()=>openSheet('Substitute exercise',note('Choose an equivalent movement','A substitution affects this workout. Existing sets stay attached to the exercise performed.')+row('library','Browse exercise library')),
  effort:()=>openSheet('Set effort','<label class="choice">Reps in reserve <select><option>Leave unrated</option><option>2 reps left</option><option>1 rep left</option><option>0 reps left</option></select></label>'+action('close','Done','primary full')),
  'save-session':()=> {
    state.active=false;state.receipt=true;state.deadline=0;state.restHeld=0;
    history.replaceState({key:++navId},'','#receipt');
    render({focus:true,y:0});
  },
  abandon:()=>openSheet('Discard this workout?',note('Logged sets from this workout will be removed','Completed History records are kept.')+action('close','Keep training','primary full')+action('discard','Discard workout','danger')),
  discard:()=>{state.active=false;state.deadline=0;state.restHeld=0;state.exerciseSets=exerciseNames.map(makeSets);sheet.close();go('train');},
  range:(button)=>{state.range=button.dataset.range;render();screen.querySelector(`[data-range="${state.range}"]`)?.focus();},
  lighter:()=>openSheet('Lighter week applied','<p>Week 5 bench prescription · 2 × 5.</p>'+action('close','Done','primary full')+action('undo-lighter','Undo')),
  'undo-lighter':()=>{sheet.close();flash('Week 5 bench prescription restored to 3 × 5.');},
  'save-plan':()=>flash('Programme saved in the prototype.'),
  'edit-day':()=>openSheet('Monday · Upper strength','<div class="fields"><label>Working sets<input type="number" value="3" min="1"></label><label>Reps<input type="number" value="5" min="1"></label></div>'+action('close','Save day','primary full')),
  checkin:()=>openSheet('How do you feel?','<div class="fields"><label>Energy<select><option>As usual</option><option>Lower than usual</option></select></label></div>'+action('close','Done','primary full')),
  weigh:()=>openSheet('Log weight',`<div class="fields"><label>Bodyweight (${unit()})<input inputmode="decimal"></label></div>`+action('close','Done','primary full')),
  'download-json':()=>openSheet('Save OpenHybrid JSON',note('Simulated file destination','A native picker may confirm a file was saved. A browser download may only confirm it started.')+action('confirm-json','Simulate download','primary full')+action('close','Cancel')),
  'confirm-json':()=>{state.backup='Last download started just now';sheet.close();flash('Backup download started in the prototype.');},
  'load-json':restorePreview, 'previous-copy':restorePreview,
  'merge-mode':()=>{state.replace=false;drawRestoreMethod();},
  'replace-mode':()=>{state.replace=true;state.replacementLocked=true;drawRestoreMethod();},
  'commit-import':completeRestore,
  'sample-csv':()=>openSheet('Review workout CSV',note('Strong CSV detected','4 sessions can be added. 1 row has an unsupported date.')+action('import-activity','Import 4 sessions','primary full')),
  'sample-fit':()=>openSheet('Review FIT files',note('2 runs ready','1 duplicate skipped. 1 file could not be read.')+action('import-activity','Import 2 runs','primary full')),
  'import-activity':()=>openSheet('Activity import complete','<p>Eligible records are ready in History. Skipped files and rows can be reviewed here.</p>'+row('history','Open History')),
  'sample-export':()=>openSheet('Save export','<p>Choose a file destination in the full app. This example uses fictional records.</p>'+action('close','Done','primary full')),
  'choose-folder':()=>openSheet('Android backup folder','<p>Use the Android document picker to choose a folder. Files are unencrypted and exclude progress photo images.</p>'+action('close','Done','primary full')),
  'photo-import':()=>openSheet('Review photo archive','<p>Photo ZIP contains 2 images. A matching date needs confirmation before replacing its image.</p>'+action('close','Done','primary full')),
  'reset-prompt':()=>openSheet('Reset all data?',note('This will remove records from this installation','Save an OpenHybrid JSON for training and GPS routes, and a photo ZIP for progress images. Files already exported will remain where you saved them.','warning')+
      row('backup','Create a backup')+row('photos','Progress photo archive')+'<div class="fields"><label>Type DELETE to confirm<input id="delete-word" autocomplete="off"></label></div>'+action('reset-confirm','Delete local data','danger-fill full','disabled')+action('close','Cancel')),
  'reset-confirm':()=>{if(sheet.querySelector('#delete-word').value.trim()!=='DELETE')return;sheet.close();fixture.value='empty';reset();go('home');flash('Fictional data reset.');},
  'check-update':checkUpdate,
  'apply-update':()=>{if(state.active || state.updates!=='ready') return;state.published=true;state.updates='applied';redraw();},
};

document.addEventListener('click',event=>{
  const nav=event.target.closest('[data-to]');
  if (nav && event.button===0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (sheet.open) sheet.close();
    go(nav.dataset.to);
    return;
  }
  const button=event.target.closest('[data-action]');
  if (button) actions[button.dataset.action]?.(button);
});
document.addEventListener('input',event=>{
  const el=event.target;
  if (el.id==='setting-search') {
    settingsQuery=el.value;
    document.querySelector('#setting-results').innerHTML=settingsRows(settingsQuery);
  }
  if (el.id==='exercise-search') {
    exerciseQuery=el.value;
    document.querySelector('#exercise-matches').innerHTML=exerciseRows(exerciseQuery);
  }
  if (el.id==='replace-word') {
    state.replacementLocked=el.value.trim()!=='REPLACE';
    sheet.querySelector('[data-action="commit-import"]').disabled=state.replacementLocked;
  }
  if (el.id==='delete-word') sheet.querySelector('[data-action="reset-confirm"]').disabled=el.value.trim()!=='DELETE';
  if (el.dataset.set!==undefined) {
    state.exerciseSets[exercise][Number(el.dataset.set)][el.dataset.field]=el.value;
    el.removeAttribute('aria-invalid');
  }
});
document.addEventListener('change',event=>{
  const el=event.target;
  if (el.id==='weight-unit') prefs.units=el.value;
  if (el.id==='rest-preference') prefs.workoutRest=el.checked;
  if (el.id==='running-module') prefs.running=el.checked;
});
document.addEventListener('submit',event=>{
  if(event.target.id!=='profile-form') return;
  event.preventDefault();
  const data=new FormData(event.target);
  prefs.name=String(data.get('athlete')).trim()||'Athlete';
  prefs.goal=String(data.get('goal'));
  flash('Profile saved for this preview.');
});
sheet.addEventListener('close',()=>{ if (opener?.isConnected) opener.focus({preventScroll:true}); });
addEventListener('popstate',()=>render({focus:true,y:0,...positions.get(history.state?.key)}));
fixture.addEventListener('change',()=>{
  if (sheet.open) sheet.close();
  reset();
  render({y:0});
});
theme.addEventListener('click',getTheme);
