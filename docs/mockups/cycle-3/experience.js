'use strict';

const prototypeDate = '30 November';
const detailBody = (items) => `<div class="flat-list">${items}</div>`;
const subhead = (title, body, side='') => `<section class="group"><div class="section-heading"><h2>${title}</h2>${side}</div>${body}</section>`;
const tile = (id,title,description) => `<a class="tile" href="#${id}" data-to="${id}"><strong>${title}</strong><small>${description}</small></a>`;
const currentEquipment = () => escapeHTML(prefs.equipment);
const noProgramme = () => ['empty','independent','returning'].includes(fixture.value);
const olderHistory = () => fixture.value==='experienced';
const choices = (label,key,options) => `<label>${label}<select data-pref="${key}">${options.map(option=>`<option ${String(prefs[key])===option?'selected':''}>${option}</option>`).join('')}</select></label>`;
const toggle = (label,key) => `<label class="choice"><input type="checkbox" data-pref="${key}" ${prefs[key]?'checked':''}> ${label}</label>`;
const field = (label,key,placeholder='') => `<label>${label}<input data-pref="${key}" placeholder="${placeholder}" value="${escapeHTML(prefs[key]||'')}"></label>`;
const helper = (content) => `<p class="meta">${content}</p>`;
const appHead = (title,desc,side='') => heading(title,{desc,side});
const settingsGear = () => link('settings',`${icon('gear')}<span class="meta">Settings</span>`,'icon quiet');
const panel = (label,title,copy,control,extra='') => `<section class="focus-panel"><p class="label-line">${label}</p><h2>${title}</h2><p class="lead">${copy}</p>${control}${extra}</section>`;

function homeDay() {
  if (state.active) {
    const count=logged().length;
    return panel('Workout in progress',scheduleTitle(),`${count} ${count===1?'set':'sets'} logged · ${currentEquipment()}`,action('start','Resume workout','primary full'));
  }
  if (state.receipt) return panel('Today · finished',scheduleTitle(),'Your working sets are saved in History.',link('receipt','Review workout','primary full'));
  if (fixture.value==='empty') return panel('First workout','Start training','Log an empty workout, choose a programme or restore your records.',action('empty-workout','Start empty workout','primary full'),link('setup','Set up or restore'));
  if (fixture.value==='rest') return panel('Today · 30 November','Rest day','Next planned workout is Lower strength on Wednesday.',action('checkin',state.checkin?'Edit check-in':'Log check-in','primary full'));
  if (fixture.value==='returning') return panel('Your last session · 28 September','Welcome back','Start a new workout or choose a programme when you’re ready.',action('empty-workout','Start empty workout','primary full'),link('history','Review your history'));
  if (noProgramme()) return panel('Today · 30 November','No active programme','Start from a routine, an empty session or a personal programme.',link('routines','Choose a workout','primary full'));
  return panel('Today',scheduleTitle(),`Base Strength · Week 5 of 8 · ${exerciseNames.length} exercises`,action('start','Start workout','primary full'),homeOutline());
}
function scheduleTitle() {
  return state.plannedWorkout ? 'Upper strength' : 'Independent workout';
}
function outlineRows() {
  return detailBody(exerciseNames.map((name,i)=>`<div class="row"><strong>${escapeHTML(name)}</strong><small>${state.exerciseSets[i].length} × ${i?8:5}</small></div>`).join(''));
}
function homeOutline() {
  const limit = prefs.homePreview==='Compact (2 exercises)' ? 2 : 3;
  const canExpand = exerciseNames.length>limit;
  const expanded = canExpand && !!state.homeOutlineOpen;
  const items = exerciseNames.map((name,index)=>{
    const reps=name==='Barbell bench press'?5:8;
    return `<li class="row" ${!expanded&&index>=limit?'hidden':''}>
      <strong>${escapeHTML(name)}</strong><small aria-label="${state.exerciseSets[index].length} sets of ${reps} reps">${state.exerciseSets[index].length} × ${reps}</small>
    </li>`;
  }).join('');
  return `<div class="home-outline"><ul id="home-plan-exercises" aria-label="Today’s planned exercises">${items}</ul>${canExpand?action('home-outline',expanded?'Show fewer exercises':`Show all ${exerciseNames.length} exercises`,'quiet',`aria-expanded="${expanded}" aria-controls="home-plan-exercises"`):''}</div>`;
}
function weekRail() {
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const picked=state.pickedDay??0;
  const labels=['30 Nov','1 Dec','2 Dec','3 Dec','4 Dec','5 Dec','6 Dec'];
  const sessions=['Upper strength','Rest','Lower strength','Rest','Full body','Rest','Rest'];
  if (prefs.weekStart==='Sunday') { days.unshift(days.pop()); labels.unshift(labels.pop()); sessions.unshift(sessions.pop()); }
  return `<div class="rail" role="group" aria-label="This week">${days.map((day,i)=>action('select-day',`${day}<small>${labels[i].split(' ')[0]}</small>`,'',`aria-label="${day} ${labels[i]}" aria-pressed="${picked===i}" data-day="${i}"`)).join('')}</div>${helper(noProgramme()?'No scheduled training':`${labels[picked]} · ${sessions[picked]}`)}`;
}
const quickActions = () => `<div class="inline">${action('empty-workout','Empty workout')}${link('history','History')}${link('equipment',currentEquipment())}</div>`;
const checkinRow = () => actionRow('checkin',state.checkin?'Edit today’s check-in':'Daily check-in',state.checkin?'Saved for 30 November':'Record sleep, mood or soreness');
function homeView() {
  const personal=!empty() ? `<p class="label-line">${escapeHTML(prefs.name.split(' ')[0])} · Monday 30 November</p>` : '';
  const checkins = prefs.showCheckin ? subhead('Record today',detailBody(checkinRow()+actionRow('weigh',state.weighIn?'Edit today’s weight':'Log bodyweight',state.weighIn?`30 November · ${escapeHTML(state.weighIn.value)} ${state.weighIn.unit}`:'Optional measurement'))) : '';
  const week = prefs.showWeek && !noProgramme() ? subhead('This week',weekRail(),link('plan','Programme')) : '';
  const optional= prefs.homeOrder==='Check-in first' ? checkins+week : week+checkins;
  return `<div class="appbar"><span class="brand">Open<span>Hybrid</span></span>${settingsGear()}</div>${personal}${homeDay()}${optional}
  ${prefs.showCoaching && !noProgramme() && !state.active ? subhead('Training insight',detailBody(row('block','Review your last block','7 of 8 planned strength sessions complete'))) : ''}
  ${olderHistory()?subhead('Recent achievement',detailBody(row('record','Bench press · 80 kg × 5','View the supporting workout · 23 November'))):''}
  ${quickActions()}${link('home-layout','Customise Home')}`;
}

function trainView() {
  const control=state.active ? action('start','Resume workout','primary full') : (noProgramme() ? link('routines','Choose a workout','primary full') : action('start','Start workout','primary full'));
  return appHead('Train','Choose a session or pick up where you left off.')
    +panel(state.active?'In progress':noProgramme()?'Strength':'Planned · Monday 30 Nov',noProgramme()&&!state.active?'Train your way':scheduleTitle(),noProgramme()?'Start from a routine or an empty workout.':`${currentEquipment()} · Base Strength`,control,noProgramme()?'':`<details><summary>View prescription</summary>${outlineRows()}</details>`)
    +subhead('Start something else',detailBody(row('routines','Routines','Use a saved template')+actionRow('empty-workout','Empty workout','Build a one-off session')+(prefs.running?row('run-start','Run or walk','Record an activity using GPS') : '')))
    +subhead('Reference',detailBody(row('library','Exercise library','Find a movement or view technique')+row('history','History','Open exact completed records')));
}

function cockpit(origin) {
  const sets=state.exerciseSets[exercise];
  const title=exerciseNames[exercise];
  const current=sets.findIndex(set=>!set.done);
  const comparable=title==='Barbell bench press' && prefs.equipment==='Main gym' && !empty();
  const restVisible=!!(state.deadline||state.restHeld);
  const rating=state.lastSet && prefs.effortDock && state.exerciseSets[state.lastSet.exercise][state.lastSet.index]?.done;
  const ratingValue=rating ? state.exerciseSets[state.lastSet.exercise][state.lastSet.index].effort : '';
  return `<div class="workout-top"><div class="training-strip">${back(origin)}<small>${logged().length} working ${logged().length===1?'set':'sets'} logged</small>${link('finish','Finish','quiet')}</div></div>
    <div class="exercise-rail" role="group" aria-label="Exercises">${exerciseNames.map((name,i)=>action('jump-exercise',`${i+1}`,'',`data-exercise="${i}" aria-label="${escapeHTML(name)}" aria-pressed="${exercise===i}"`)).join('')}</div>
    <p class="label-line">${exercise+1} of ${exerciseNames.length} · ${escapeHTML(scheduleTitle())}</p>
    <div class="heading"><h1 class="cockpit-title" tabindex="-1">${escapeHTML(title)}</h1>${action('exercise-menu','•••','icon line','aria-label="Exercise actions"')}</div>
    <p class="lead">${sets.length} working sets × ${exercise?8:5} reps · ${currentEquipment()}</p>
    ${offline()?note('Offline','Keep training. Your workout stays on this device.'):''}
    ${comparable?`<details class="focus-panel fold"><summary>Target · ${target()} ${unit()} × 5</summary><p>Last comparable work · ${previous()} ${unit()} × 5. You met the programme target in that session.</p>${action('apply-target','Use target')}${link('record','Open source workout')}</details>`:helper('Choose your load for this exercise.')}
    ${prefs.warmup?`<details><summary>Warm-up</summary>${state.warmupDone?helper('Warm-up recorded · excluded from working sets'):action('warmup','Log warm-up · 20 kg × 8','line')}</details>`:''}
    <div class="set headings meta" aria-hidden="true"><span>Set</span><span>Last</span><span>Weight</span><span>Reps</span><span>Log</span></div>
    ${sets.map((set,i)=>`<div class="set ${i===current?'next':''}"><span class="number">${i+1}</span><small class="previous">${comparable?`${previous()} × 5`:'—'}</small>
      <label><span class="tag meta">Weight (${unit()})</span><input inputmode="decimal" data-set="${i}" data-field="load" aria-label="Set ${i+1} weight in ${unit()}" value="${escapeHTML(set.load)}" ${set.done?'readonly':''}></label>
      <label><span class="tag meta">Reps</span><input inputmode="numeric" data-set="${i}" data-field="reps" aria-label="Set ${i+1} reps" value="${escapeHTML(set.reps)}" ${set.done?'readonly':''}></label>
      ${action('tick',set.done?'✓':'Log',set.done?'line':i===current?'primary':'line',`data-index="${i}" aria-label="${set.done?'Undo':'Log'} set ${i+1}"`)}</div>`).join('')}
    <div class="rest" ${restVisible?'':'hidden'}>
      <div class="inline"><strong>Rest</strong><span id="rest-clock" class="time-large" role="timer" aria-label="Rest time"></span>${action('pause',state.restHeld?'Resume':'Pause')}${action('plus','+15s','quiet','aria-label="Add 15 seconds"')}${action('skip','Skip')}</div>
      ${rating?action('rate-rest',ratingValue?`${ratingValue} reps left · Edit`:`Rate set ${state.lastSet.index+1}`,'line'):''}
    </div>
    <div class="inline">${action('exercise-prev','Previous exercise','quiet',exercise?'':'disabled')}${action('exercise-next','Next exercise','quiet',exercise<exerciseNames.length-1?'':'disabled')}</div>`;
}

function rangeBar() {
  return `<div class="segment" role="group" aria-label="Date range">${['30D','3M','1Y','All'].map(range=>action('range',range,'',`aria-pressed="${state.range===range}" data-range="${range}"`)).join('')}</div>`;
}
function progressView() {
  const count=empty()?0:state.range==='30D'?12:olderHistory()?84:18;
  const categories=`<div class="pair">${tile('block','Programme','Adherence and block reviews')}${tile('progress-volume','Training volume','Working sets and muscle load')}${tile('measures','Body','Weight, measures and photos')}${tile('recovery','Recovery','Check-ins and recorded signals')}${prefs.running?tile('endurance','Running','Pace, distance and exact activities'):''}${tile('effort-detail','Effort','Ratings and coverage')}</div>`;
  const title=appHead('Progress','Follow the work you’ve actually done.',link('history','History','line'));
  if (!count) return title+rangeBar()+panel('First session','Progress starts with a workout','Once you finish a workout, compare your sets here.',link('train','Go to Train','primary full'))+subhead('Explore by topic',categories);
  return title+rangeBar()+`<section class="focus-panel"><p class="label-line">Strength sessions · ${state.range}</p><p class="value-display">${count}</p><p class="meta">Finished strength sessions</p>${link('history','Review workout history')}</section>`
    +subhead('Strength',`<h3>Barbell bench press</h3><p class="meta">Estimated one-rep max\u00a0·\u00a0kg</p><div class="stroke-chart">${chart()}</div><details><summary>Show chart values</summary><ul class="chart-data"><li>5 Nov · 89 kg</li><li>12 Nov · 91 kg</li><li>23 Nov · 93 kg</li></ul></details>${detailBody(row('exercise','Open exercise evidence','Records and comparisons')+row('compare','Compare sessions','Choose two exact workouts'))}`)
    +subhead('Explore by topic',categories);
}

const comparisonRecords = {
  recordOlder:{date:'12 November, 07:25',name:'Upper strength',load:'77.5',reps:[5,5,4],effort:'Unrated',programme:'Base Strength · Week 2'},
  record:{date:'23 November, 07:10',name:'Upper strength',load:'80',reps:[5,5,5],effort:'2 reps left on final set',programme:'Base Strength · Week 4'},
  recordDifferent:{date:'23 November, 18:36',name:'Independent bench session',load:'70',reps:[8,6],effort:'Unrated',programme:'Unverified load basis'},
};
const comparativeView = (origin) => {
  function side(label,key) {
    const record=comparisonRecords[state[key]];
    return `<section><label>${label}<select data-compare="${key}">${Object.entries(comparisonRecords).map(([id,r])=>`<option value="${id}" ${id===state[key]?'selected':''}>${r.date.replace('November,','Nov ·')}</option>`).join('')}</select></label><h3>${record.name}</h3><small>${record.date}</small><small>${record.programme}</small>${detailBody(record.reps.map((reps,i)=>`<div class="row"><span>Set ${i+1}</span><strong>${record.load} kg × ${reps}</strong></div>`).join(''))}${helper(record.effort)}${link(state[key],'Open exact workout')}</section>`;
  }
  return heading('Compare sessions',{back:origin,desc:'Barbell bench press · recorded working sets'})+
    (state.compareA===state.compareB?note('Choose two sessions','Pick a different date or time for the second record.','warning'):state.compareA==='recordDifferent'||state.compareB==='recordDifferent'?note('Different setups','Compare the recorded sets. There is no comparable estimate for this pair.','warning'):note('Same recorded exercise and load basis','Use the two records to see the changes in actual load, reps and effort coverage.'))+
    `<div class="compare">${side('First workout','compareA')}${side('Second workout','compareB')}</div>`;
};
const historyDates=['Any date','23 November','12 November','30 November'];
const programmeFilters=['Any programme','Base Strength','Independent'];
function historyFilterPanel() {
  const options=(label,key,values)=>`<label>${label}<select data-history="${key}">${values.map(value=>`<option ${(state[key]||values[0])===value?'selected':''}>${value}</option>`).join('')}</select></label>`;
  return `<details ${state.filtersOpen?'open':''}><summary>Filters</summary><div class="fields" id="history-filters">${options('Recorded date','historyDate',historyDates)}${options('Programme','historyProgramme',programmeFilters)}</div></details>`;
}
function historyMatches() {
  const rows=[
    ...(state.receipt?[['savedRecord',state.savedSession?.title||scheduleTitle(),'30 November · Strength','Strength']]:[]),
    ['record','Upper strength','23 November · 07:10 · Base Strength · Bench press','Strength'],
    ['recordDifferent','Independent bench session','23 November · 18:36 · Bench press','Strength'],
    ...(prefs.running? [['run','Riverside easy run','23 November · 12:20 · 5.2 km','Running'],['secondRun','Evening intervals','23 November · 18:05 · 3.1 km','Running']]:[]),
    ['recordOlder','Upper strength','12 November · 07:25 · Base Strength · Bench press','Strength'],
  ];
  if (noProgramme() && fixture.value==='empty' && !state.receipt) return note('No activities yet','Saved workouts and activities will appear here.');
  const query=state.historySearch.toLowerCase().trim();
  const items=rows.filter(item=>item.join(' ').toLowerCase().includes(query)&&(state.historyFilter==='All'||item[3]===state.historyFilter)&&(!state.historyDate||state.historyDate==='Any date'||item[2].includes(state.historyDate))&&(!state.historyProgramme||state.historyProgramme==='Any programme'||(state.historyProgramme==='Independent'?item[0]==='recordDifferent':item[2].includes(state.historyProgramme))));
  return items.length?detailBody(items.map(([id,title,description])=>row(id,escapeHTML(title),description)).join('')):note('No matching records','Try a different name, exercise or activity.');
}

function planView() {
  return appHead('Plans','Plan a block or reuse a single workout.')+
    (noProgramme()?panel('Your programme','Make a plan','Browse a starting programme or build your own.',link('programme-library','Browse programmes','primary full')):panel('Active programme · Week 5 of 8','Base Strength','3 sessions each week · Strength',link('plan','Open Week 5','primary full'),link('editor','Edit programme')))+
    subhead('Your training',detailBody(row('routines','Routines','Reusable single workouts')+row('programme-library','Programme library','Personal and starter programmes')+row('archive','Archive','Past programme activations')))+
    subhead('Build your own',`<div class="inline">${link('editor','Create programme','line')}${link('routine-edit','Create routine','line')}</div>`);
}
function weekEdit() {
  const current=state.weekTargets[5];
  return heading('Edit programme',{back:'Programme',desc:'Base Strength · Personal programme'})
    +subhead('Schedule',detailBody(actionRow('edit-day','Monday · Upper strength','4 exercises · Edit day')+row('library','Choose exercises','Search by movement or equipment')))
    +subhead('Weekly defaults',`<div class="row"><strong>Week 5</strong><small>${current} sets</small></div><div class="row"><strong>Week 6</strong><small>${state.weekTargets[6]} sets</small></div><div class="row"><strong>Week 7</strong><small>${state.weekTargets[7]} sets</small></div>${state.planEdit?note('Future weeks updated','The selected weekly defaults have been saved.','success')+action('undo-weeks','Undo weekly edit','line'):''}${action('start-weeks','Apply a target to future weeks','primary full')}`)
    +helper('Exercise-specific targets and completed prescriptions stay as recorded.');
}
function weekPreview() {
  const proposed=Number(document.querySelector('#weekly-target')?.value);
  const selected=Array.from(document.querySelectorAll('[data-week]:checked'),input=>Number(input.dataset.week));
  if (!Number.isInteger(proposed)||proposed<1||proposed>10||!selected.length) {
    sheet.querySelector('#week-error').textContent='Choose at least one eligible week and enter 1 to 10 sets.';
    return;
  }
  state.weekDraft={proposed,selected,prior:Object.fromEntries(selected.map(w=>[w,state.weekTargets[w]]))};
  openSheet('Review weekly edit',detailBody(selected.map(w=>`<div class="row"><strong>Week ${w}</strong><span>${state.weekTargets[w]} → ${proposed} working sets</span></div>`).join(''))+
    helper('Week 5 has started. Week 8 is a lighter week. Existing exercise targets keep their own settings.')+action('commit-weeks',`Apply to ${selected.length} ${selected.length===1?'week':'weeks'}`,'primary full'));
}

Object.assign(parent,{
  compare:'exercise', 'effort-detail':'progress', recordOlder:'history', recordDifferent:'history',
  'programme-library':'plans', archive:'plans', 'routine-edit':'routines', 'run-start':'train','run-live':'run-start','run-receipt':'run-start',
  'home-layout':'appearance','transfer':'data','storage':'data','device':'settings','training':'settings','personal':'settings','athlete':'settings','application':'settings',
  'growth':'athlete','backup-status':'data','help':'application','permissions':'device','offline-help':'application','rest-config':'training',
});
Object.assign(settingsTitles,{
  athlete:'Athlete', training:'Training', personal:'Personalisation', device:'Notifications & integrations', application:'App & support',
  growth:'Goals', 'home-layout':'Home content', 'offline-help':'Offline availability', 'rest-config':'Rest timer', data:'Data & storage',
  editor:'Programme editor', compare:'Compare sessions', 'programme-library':'Programme library', 'run-start':'Running',
});
const settingSections = {
  athlete:[['profile','Athlete profile','Identity and training experience','age birthday sex height personal'],['growth','Goals','Training, bodyweight and performance','strength targets running goal weight']],
  training:[['equipment','Equipment profiles','Available kit and plate hints','plates bar bell gym home'],['workout-settings','Workout defaults','Previous values, effort and warm-ups','warmup logging programme progression RIR'],['rest-config','Rest timer','Defaults and sound','timer rest alert'],['schedule','Training schedule','Programme week settings','week plan frequency'],['running-settings','Running preferences','Threshold pace and running options','running distance GPS']],
  personal:[['appearance','Appearance','Light, Studio dark, text and motion','theme contrast dark light'],['units','Units & week start','Weight, distance and local dates','kg lbs pounds time locale monday sunday'],['home-layout','Home content','Choose what appears and its order','hide reorder content']],
  device:[['notifications','Reminders and rest alerts','Delivery and preferences','timer notification time'],['permissions','Android permissions','Device status and troubleshooting','exact alarm channel gps']],
  application:[['updates','App updates','Installed version, check and restart','build PWA version'],['offline-help','Offline availability','What is available on this device','offline data GPS map'],['about','Privacy, About & licences','Privacy, source and licence information','support legal'],['help','Help','Restore, settings and offline help','guide faq']],
};
settingSections.device.push(['modules','Modules & integrations','Health Connect and optional modules','supported watches recover fasting']);
for (const [group,items] of Object.entries(settingSections)) {
  for (const [id,title] of items) { settingsTitles[id]=title; parent[id]=group; }
}
function settingsLanding() {
  const statusCopy=state.backup;
  return heading('Settings',{back:'Home'})+
    `<label class="fields">Find a setting<input type="search" id="setting-search" placeholder="Try backup, rest timer or kg" value="${escapeHTML(settingsQuery)}"></label><div id="setting-results">${settingsRows(settingsQuery)}</div>`+
    panel('On this installation','Your data',statusCopy,link('data','Manage data','line'));
}
settingsRows = function(text='') {
  const query=text.trim().toLowerCase();
  if (!query) return detailBody(
    row('athlete','Athlete',`${escapeHTML(prefs.name)} · ${escapeHTML(prefs.goal)}`)+row('training','Training',`${currentEquipment()} · Workout defaults`)+row('personal','Personalisation','Appearance, units and Home content')+
    row('device','Notifications & integrations','Alerts, permissions and Health Connect')+row('data','Data & storage','Back up, restore, import and export')+row('application','App & support','Updates, offline, privacy and help'));
  const all=Object.values(settingSections).flat().concat([
    ['data','Data & storage','Backups, stored data and recovery','backup storage reset'],
    ['transfer','Transfer archive','Preview data, GPS and photos','portable backup migration move'],
    ['restore','Restore a backup','Validate before changing data','restore import JSON'],
    ['imports','Import training records','FIT or CSV','import'],
    ['exports','Export training records','Choose a recognised file format','export'],
  ]);
  const matches=all.filter(item=>item.join(' ').toLowerCase().includes(query));
  return matches.length?detailBody(matches.map(([id,title,desc])=>row(id,title,desc)).join('')):note('No matching settings','Try backup, reminders or units.');
};
function groupPage(key,origin) {
  return heading(settingsTitles[key],{back:origin})+
    `<div class="setting-category">${detailBody(settingSections[key].map(([id,title,desc])=>row(id,title,desc)).join(''))}</div>`;
}
function dataCenter(origin) {
  const stored=fixture.value==='empty'?0:olderHistory()?84:12;
  return heading('Data & storage',{back:origin,desc:'These records live on this installation.'})+
    `<div class="pair">${tile('history',`${stored} workouts`,'Finished strength records')}${tile('storage',fixture.value==='empty'?'0 routes':'7 GPS routes','Location records')}${tile('photos',fixture.value==='empty'?'0 photos':'3 progress photos','Local image files')}${tile('storage','Storage details','Coverage and measured use')}</div>`+
    subhead('Backup and transfer',panel('',state.backup,'Make a portable copy of the records you want to move.',link('backup','Create backup','primary full'),link('transfer','Preview transfer archive')))+
    subhead('Restore and import',detailBody(row('restore','Restore a backup','Inspect content before writing')+row('imports','Import training records','CSV or FIT')+row('exports','Export training records','Existing file formats')))+
    subhead('Recovery and deletion',detailBody(row('backup-status','Automatic backup','Android folder and recovery status')+row('recoveryFile','Previous import recovery','Local staging copy if available'))+action('reset-prompt','Reset all data','danger'));
}
function transferView(origin) {
  return heading('Transfer archive',{back:origin,desc:'Preview what would move to another installation.'})+
    note('Candidate format','This design preview checks fictional records. It does not read, create or restore an archive.')+
    detailBody(`<div class="row"><strong>Training and preferences</strong><small>${empty()?'0 workouts':'12 workouts'}</small></div><div class="row"><strong>GPS routes</strong><small>${empty()?'0 verified':'7 verified'}</small></div><div class="row"><strong>Progress photo JPEGs</strong><small>${empty()?'0 verified':'3 verified'}</small></div>`)+
    (state.archivePrepared?note('Ready to choose a destination','Estimated sample size 18 MB. No file has been saved.','success'):'')+
    helper('The archive may contain personal observations, photos and precise locations. Treat the unencrypted file as private.')+
    action('prepare-archive',state.archivePrepared?'Choose destination':'Validate archive contents','primary full')+link('backup','Use standalone files');
}

Object.assign(views,{
  home:homeView,train:trainView,workout:cockpit,progress:progressView,plans:planView,
  settings:settingsLanding,data:dataCenter,compare:comparativeView,editor:weekEdit,transfer:transferView,
  athlete:origin=>groupPage('athlete',origin),training:origin=>groupPage('training',origin),personal:origin=>groupPage('personal',origin),device:origin=>groupPage('device',origin),application:origin=>groupPage('application',origin),
  setup:origin=>heading('Train on your terms',{back:origin,desc:'Your workouts and observations are stored on this installation. Keep a backup you can take with you.'})+
    action('empty-workout','Start a workout','primary full')+detailBody(row('profile','Set up your profile','Optional preferences and experience')+row('equipment','Choose equipment','Set up later if you prefer')+row('programme-library','Choose a programme','Browse before activating')+row('restore','Restore existing training','Use a local backup file')),
  growth:(origin)=>heading('Goals',{back:origin,desc:'Your goals guide what to review. You choose what to change.'})+
    `<div class="fields">${choices('Training focus','goal',['Strength','Hybrid','Endurance'])}${field('Bodyweight target','goalWeight','Optional')}${field('Strength target note','goalStrength','e.g. Bench 90 kg')}</div>`+
    detailBody(row('running-settings','Running targets','Threshold pace supported in this preview')+row('measures','Review bodyweight','See recorded values and trend')),
  'home-layout':origin=>heading('Home content',{back:origin,desc:'Today’s workout decision remains first.'})+`<div class="fields">${toggle('Show this week','showWeek')}${toggle('Show daily check-in','showCheckin')}${toggle('Show training insight','showCoaching')}${choices('After Today','homeOrder',['Training week first','Check-in first'])}${choices('Today workout preview','homePreview',['Standard (3 exercises)','Compact (2 exercises)'])}</div>`,
  equipment:origin=>heading('Equipment profiles',{back:origin})+`<div class="fields">${choices('Active profile','equipment',['Main gym','Home setup','Hotel gym'])}</div>`+
    note(currentEquipment(),prefs.equipment==='Main gym'?'Barbell, dumbbells and cable station.':prefs.equipment==='Home setup'?'Dumbbells and resistance bands.':'Dumbbells and cable station.')+helper('Changing the active profile updates future plate hints and alternatives. Entered sets keep their values.'),
  'workout-settings':origin=>heading('Workout defaults',{back:origin})+`<div class="fields">${choices('Previous values','previousScope',['Same programme','All eligible sessions'])}${toggle('Show optional warm-up','warmup')}${toggle('Effort action during rest','effortDock')}</div>`+
    detailBody(row('rest-config','Rest timer','Duration and sound')+row('plan','Progression settings','Open the active programme')),
  'rest-config':origin=>heading('Rest timer',{back:origin})+`<div class="fields">${toggle('Start rest after a working set','workoutRest')}${choices('Default seconds','restSeconds',['60','90','120','180'])}</div>`+row('notifications','Rest alerts','Sound and device delivery'),
  units:origin=>heading('Units & week start',{back:origin})+`<div class="fields">${choices('Weight','units',['kg','lb'])}${choices('Distance','distance',['km','mi'])}${choices('Week starts','weekStart',['Monday','Sunday'])}</div>`+helper('Dates and times follow this device’s locale.'),
  permissions:origin=>heading('Android permissions',{back:origin})+
    (android()?detailBody(`<div class="row"><strong>Notifications</strong><span>Allowed</span></div><div class="row"><strong>Rest timer channel</strong><span>Enabled</span></div><div class="row"><strong>Precise timing</strong><span>Limited</span></div>`)+note('Delivery can be delayed','Review exact alarm access in Android Settings on your device.'):note('Available in the Android app','Installed web apps use browser permissions.')),
  'offline-help':origin=>heading('Offline availability',{back:origin})+note('Training stays on this device','After installation, workouts and local records are available offline. Maps and device integrations can have different availability.')+row('updates','App updates','Check connection and installed version'),
  help:origin=>heading('Help',{back:origin})+detailBody(row('offline-help','Train offline','Local records and maps')+row('restore','Restore a backup','Review a local file')+row('permissions','Permission help','Supported Android controls')),
  storage:origin=>heading('Storage details',{back:origin})+detailBody(`<div class="row"><strong>Training and preferences</strong><small>${empty()?'No workouts':'12 completed workouts'}</small></div><div class="row"><strong>Local GPS routes</strong><small>${empty()?'0':'7'} records</small></div><div class="row"><strong>Progress photos</strong><small>${empty()?'0':'3'} images</small></div>`)+note('Combined size unavailable','This installation has no verified total across its stores.'),
  'backup-status':origin=>heading('Automatic backup',{back:origin})+(android()?note('No verified backup folder','Choose a folder to save unencrypted JSON on Android. Photo images use their own archive.')+action('choose-folder','Choose backup folder','primary full')+helper('Android also keeps a private local recovery copy. It is separate from portable backup files.'):note('Manual backup','Create a portable backup from Data & storage. Automatic folder backup requires Android.')+link('backup','Create backup','primary full')),
  restore:origin=>heading('Restore a backup',{back:origin,desc:'Review the file’s contents and proposed changes before writing.'})+action('load-json','Preview sample JSON','primary full')+
    action('archive-preview','Preview sample transfer archive','line')+detailBody(row('imports','Import workouts or activities','CSV and FIT')+row('photos','Restore photos','Separate photo ZIP')),
  plan:origin=>heading('Base Strength',{back:origin,desc:'Active programme · Week 5 of 8'})+subhead('This week',weekRail())+
    subhead('Training days',detailBody(row('train','Monday · Upper strength','4 exercises · View and start')+row('editor','Wednesday · Lower strength','5 exercises · View prescription')))+
    `<div class="inline">${link('editor','Edit programme','primary')}${link('block','Block Review')}${link('lighter','Review a lighter week')}</div>`,
  'programme-library':origin=>heading('Programme library',{back:origin})+detailBody(row('plan','Base Strength','Personal programme · 8 weeks')+row('plan','Strength starter','Starter template · Preview before activating'))+link('editor','Create programme','primary'),
  archive:origin=>heading('Programme archive',{back:origin,desc:'Past programme activations are linked to their original recorded workouts.'})+
    detailBody(row('history','Base Strength · previous block','Ended 27 September · View exact sessions')),
  'routine-edit':origin=>heading('Create routine',{back:origin,desc:'A routine starts an independent workout.'})+`<label class="fields">Routine name<input id="routine-name"></label>${row('library','Add exercise','Choose from the library')}${action('save-routine','Save routine','primary full')}`,
  'effort-detail':origin=>heading('Effort',{back:origin,desc:'Recorded reps in reserve and rating coverage.'})+
    note(empty()?'No rated sets':'Ratings are incomplete',empty()?'Rate a working set after logging to see it here.':'Review precise set effort in each supporting workout.')+row('history','Supporting workouts','See exact working sets'),
  history:origin=>heading('History',{back:origin,desc:'One list of exact completed activities.'})+
    `<label class="fields">Search history<input type="search" id="history-search" placeholder="Workout, exercise or programme" value="${escapeHTML(state.historySearch)}"></label><div class="segment" role="group" aria-label="Activity type">${['All','Strength','Running'].map(kind=>action('history-filter',kind,'',`data-filter="${kind}" aria-pressed="${state.historyFilter===kind}"`)).join('')}</div>${historyFilterPanel()}<div id="history-results">${historyMatches()}</div>`+
    link('compare','Compare exercise sessions','line'),
  record:origin=>recordView(origin,'record'),recordOlder:origin=>recordView(origin,'recordOlder'),recordDifferent:origin=>recordView(origin,'recordDifferent'),
});
function recordView(origin,id) {
  const item=comparisonRecords[id];
  return heading(item.name,{back:origin,desc:`${item.date} · ${item.programme}`})+subhead('Performed sets',detailBody(item.reps.map((reps,index)=>`<div class="row"><strong>Bench press · Set ${index+1}</strong><small>${item.load} kg × ${reps}</small></div>`).join('')))+helper(item.effort)+link('compare','Compare sessions','line');
}

const originalExercise = views.exercise;
const originalFinish = actions['save-session'];
const originalStart = actions.start;
const originalUpdates = views.updates;
const originalNav = drawNav;
const baseMeasures = views.measures;
const baseRecovery = views.recovery;
const baseProfile = views.profile;
const baseAppearance = views.appearance;
let lastResumeCheck = 0;

drawNav = function(id) {
  originalNav(id);
  document.querySelector('.nav-context')?.remove();
  if (!dock.hidden && state.active && id!=='home' && id!=='train') {
    dock.insertAdjacentHTML('beforebegin',`<aside class="nav-context" aria-label="Active workout"><small>Workout in progress · ${logged().length} working sets</small>${action('start','Resume workout')}</aside>`);
  }
};
const originalExerciseRows=exerciseRows;
const equipmentByExercise=['Barbell','Barbell','Barbell','Dumbbells'];
exerciseRows=function(query){
  if (!state.exerciseEquipment||state.exerciseEquipment==='All equipment') return originalExerciseRows(query);
  const items=exerciseNames.map((name,index)=>[name,index]).filter(([name,index])=>equipmentByExercise[index]===state.exerciseEquipment&&name.toLowerCase().includes(query.toLowerCase().trim()));
  return items.length?detailBody(items.map(([name,i])=>row(i?'exercise-'+i:'exercise',name,equipmentByExercise[i])).join('')):note('No matching exercises','Try other equipment or a different name.');
};
views.library=origin=>heading('Exercise library',{back:origin,desc:'Find a movement, written technique or performance history.'})+
  `<label class="fields">Search exercises<input type="search" id="exercise-search" placeholder="Name or alias" value="${escapeHTML(exerciseQuery)}"></label><details ${state.exerciseEquipment?'open':''}><summary>Filter equipment</summary><label class="fields">Equipment<select id="library-equipment">${['All equipment','Barbell','Dumbbells'].map(kit=>`<option ${state.exerciseEquipment===kit?'selected':''}>${kit}</option>`).join('')}</select></label></details><div id="exercise-matches">${exerciseRows(exerciseQuery)}</div>`;
views.exercise = (origin)=>originalExercise(origin)+link('compare','Compare sessions','line');
views.updates = origin=>originalUpdates(origin)+subhead('How checks work',helper('Automatic launch and foreground checks use the same status as a manual check. An active workout, unfinished edit or another busy tab can defer restart.'));
views.profile = origin=>baseProfile(origin)+subhead('Training background',`<div class="fields">${choices('Experience','experience',['Beginner','Intermediate','Experienced'])}</div>`)+row('growth','Review your goals','Strength, bodyweight and running');
views.appearance = origin=>baseAppearance(origin)+subhead('Home',row('home-layout','Home content','Visibility and order'));
views.recovery = origin=>baseRecovery(origin)+(state.checkin?subhead('Today’s observation',checkinSummary()):'');
views.measures = origin=>baseMeasures(origin)+(state.weighIn?subhead('30 November',helper(`${escapeHTML(state.weighIn.value)} ${state.weighIn.unit} · Recorded in this preview`)):'');
views.finish = () => heading('Finish workout',{back:'Workout',desc:`${logged().length} working sets. Only completed work goes into History.`})+
  subhead('Performed exercises',detailBody(exerciseNames.map((name,i)=>{
    const count=state.exerciseSets[i].filter(set=>set.done).length;
    return count?`<div class="row"><strong>${escapeHTML(name)}</strong><small>${count} working ${count===1?'set':'sets'}</small></div>`:'';
  }).join('')))+
  `<div class="fields"><label>Workout notes (optional)<textarea id="finish-notes">${escapeHTML(state.workoutNote)}</textarea></label></div>`+
  action('save-session','Save workout','primary full',logged().length?'':'disabled')+action('back','Keep training')+action('abandon','Discard workout','danger');
views.receipt = () => {
  const saved=state.savedSession;
  if (!saved) return heading('Workout receipt',{back:'Train'})+note('No saved workout yet','Finish a workout to see its receipt.');
  return heading('Workout saved',{back:'Train',desc:`${escapeHTML(saved.title)} · 30 November`})+
    panel('Completed work',`${saved.count} working ${saved.count===1?'set':'sets'}`,'Only the sets you logged were saved.',link('savedRecord','Open exact History record','primary full'))+
    `<div class="inline">${link('progress','View progress')}${link('train','Done')}</div>`;
};
views.savedRecord = (origin)=>{
  const saved=state.savedSession;
  if (!saved) return heading('Workout record',{back:origin})+note('No record available','Complete a workout in the preview first.');
  return heading(escapeHTML(saved.title),{back:origin,desc:'30 November · Workout completed in this preview'})+
    subhead('Performed sets',detailBody(saved.exercises.map(({name,entries})=>entries.map(set=>`<div class="row"><strong>${escapeHTML(name)}</strong><small>${escapeHTML(set.load)} ${saved.unit} × ${escapeHTML(set.reps)}${set.effort?` · ${set.effort} reps left`:''}</small></div>`).join('')).join('')))+
    (saved.notes?subhead('Session notes',`<p>${escapeHTML(saved.notes)}</p>`):'');
};

function checkinSummary() {
  const data=state.checkin;
  return detailBody([
    data.sleep===''?'':`<div class="row"><strong>Sleep</strong><span>${escapeHTML(data.sleep)} h</span></div>`,
    data.mood?`<div class="row"><strong>Mood</strong><span>${escapeHTML(data.mood)}</span></div>`:'',
    data.soreness?`<div class="row"><strong>Soreness</strong><span>${escapeHTML(data.soreness)}</span></div>`:'',
  ].join(''));
}
function checkinSheet() {
  const data=state.checkin||{sleep:'',mood:'',soreness:''};
  function fieldOptions(label,id,list) {
    return `<label>${label}<select id="${id}"><option value="">Leave unanswered</option>${list.map(x=>`<option ${x===data[id]?'selected':''}>${x}</option>`).join('')}</select></label>`;
  }
  openSheet(state.checkin?'Edit daily check-in':'Daily check-in',
    `<p class="label-line">${prototypeDate} · Record what you observed</p><div class="fields">
    <label>Sleep (hours)<input type="number" min="0" max="12" step="0.5" id="check-sleep" value="${escapeHTML(data.sleep)}"></label>
    ${fieldOptions('Mood','mood',['Low','As usual','Good'])}${fieldOptions('Muscle soreness','soreness',['None','Some','High'])}
    </div><p id="observation-error" class="problem" role="alert"></p>${action('save-checkin','Save check-in','primary full')}`);
}
function weighSheet() {
  openSheet(state.weighIn?'Edit weigh-in':'Log bodyweight',
    `<p class="label-line">${prototypeDate} · Measured value</p><label class="fields">Weight (${unit()})<input id="weight-observation" inputmode="decimal" value="${state.weighIn?.unit===unit()?escapeHTML(state.weighIn.value):''}"></label><p id="observation-error" role="alert" class="problem"></p>${action('save-weigh','Save weight','primary full')}`);
}
function rateSheet() {
  const last=state.lastSet;
  const set=last && state.exerciseSets[last.exercise]?.[last.index];
  if (!set?.done) return;
  openSheet(`Reps left in set ${last.index+1}`,
    `<p class="lead">${escapeHTML(exerciseNames[last.exercise])} · Rest continues while you choose.</p><div class="segment" role="group" aria-label="Reps in reserve">${['0','0.5','1','1.5','2','2.5','3','3.5','4+'].map(r=>action('save-rate',r,'',`data-value="${r}" aria-pressed="${set.effort===r}"`)).join('')}</div>${action('close','Leave as is')}`);
}

function alternativeSheet() {
  const hasWork=state.exerciseSets[exercise].some(set=>set.done);
  openSheet(hasWork?'Add alternative':'Replace exercise',
    note(escapeHTML(exerciseNames[exercise]),hasWork?'Completed sets stay on the original exercise. The alternative starts with blank inputs.':'The replacement starts without the former exercise’s load.')+
    helper(`Equipment · ${currentEquipment()}`)+action('commit-alternative','Dumbbell floor press','primary full',exerciseNames.includes('Dumbbell floor press')?'disabled':'')+link('equipment','Change equipment'));
}

function updateAfterForeground() {
  const now=Date.now();
  if (document.hidden || now-lastResumeCheck<15000 || state.updates!=='idle') return;
  lastResumeCheck=now;
  if (!offline() && !android()) checkUpdate();
}

Object.assign(actions,{
  start:()=>{if (!state.active&&!state.receipt) state.plannedWorkout=!noProgramme();originalStart();},
  'empty-workout':()=>{
    if (state.active){go('workout');return;}
    if (state.receipt) {
      state.exerciseSets=exerciseNames.map(makeSets);
      state.warmupDone=false;
      state.lastSet=null;
      exercise=0;
    }
    state.active=true;state.plannedWorkout=false;go('workout');
  },
  'save-session':()=>{
    if (!logged().length) return;
    state.savedSession={title:scheduleTitle(),unit:unit(),notes:state.workoutNote,count:logged().length,
      exercises:exerciseNames.map((name,i)=>({name,entries:state.exerciseSets[i].filter(set=>set.done).map(set=>({...set}))}))};
    originalFinish();
  },
  'home-outline':()=>{
    state.homeOutlineOpen=!state.homeOutlineOpen;
    redraw('home-outline');
  },
  'select-day':button=>{
    state.pickedDay=Number(button.dataset.day);
    redraw();
    screen.querySelector(`[data-day="${state.pickedDay}"]`)?.focus({preventScroll:true});
  },
  'jump-exercise':button=>{
    exercise=Number(button.dataset.exercise);
    redraw();
    screen.querySelector(`[data-exercise="${exercise}"]`)?.focus({preventScroll:true});
  },
  warmup:()=>{state.warmupDone=true;flash('Warm-up recorded in this preview.');redraw();},
  'exercise-menu':()=>openSheet('Exercise actions',
    detailBody(actionRow('substitute','Substitute or add alternative','Keep performed work attributed correctly')+
    actionRow('exercise-note','Exercise note','Optional context for this session')+
    actionRow('move-exercise','Move down','Available for work that has not started')+
    actionRow('skip-exercise','Go to next exercise','Keep this exercise in your workout')+
    row('exercise','Technique and history','Reviewed written guidance')+row('workout-settings','Workout defaults','Rest, warm-up and effort')+row('equipment','Active equipment',currentEquipment()))),
  'exercise-note':()=>openSheet('Exercise note',`<label class="fields">Notes<textarea id="exercise-note">${escapeHTML(state.workoutNote)}</textarea></label>${action('save-exercise-note','Save note','primary full')}`),
  'save-exercise-note':()=>{state.workoutNote=document.querySelector('#exercise-note').value;sheet.close();flash('Note saved for this preview.');},
  'skip-exercise':()=>{sheet.close();if(exercise<exerciseNames.length-1){exercise++;redraw();}},
  'move-exercise':()=>{
    if (state.exerciseSets[exercise].some(s=>s.done)||exercise>=exerciseNames.length-1||state.exerciseSets[exercise+1].some(s=>s.done)){
      openSheet('Keep exercise order',note('This exercise cannot move','Finished work and the current ordering stay as recorded.')+action('close','Done','primary full'));return;
    }
    [exerciseNames[exercise],exerciseNames[exercise+1]]=[exerciseNames[exercise+1],exerciseNames[exercise]];
    [state.exerciseSets[exercise],state.exerciseSets[exercise+1]]=[state.exerciseSets[exercise+1],state.exerciseSets[exercise]];
    exercise++;sheet.close();redraw();
  },
  substitute:alternativeSheet,
  'commit-alternative':()=>{
    const hasWork=state.exerciseSets[exercise].some(set=>set.done);
    const newName='Dumbbell floor press';
    if (exerciseNames.includes(newName)) return;
    if (hasWork){
      exerciseNames.push(newName);state.exerciseSets.push(makeSets());exercise=exerciseNames.length-1;
    }else{
      exerciseNames[exercise]=newName;state.exerciseSets[exercise]=makeSets();
    }
    sheet.close();redraw();
    flash(hasWork?'Alternative added. Original sets kept.':'Exercise replaced. Choose a load.');
  },
  'rate-rest':rateSheet,
  'save-rate':button=>{
    const last=state.lastSet;
    const set=last && state.exerciseSets[last.exercise]?.[last.index];
    if(!set?.done)return;
    set.effort=button.dataset.value;
    sheet.close();redraw('rate-rest');
  },
  checkin:checkinSheet,weigh:weighSheet,
  'save-checkin':()=>{
    const data={sleep:document.querySelector('#check-sleep').value,mood:document.querySelector('#mood').value,soreness:document.querySelector('#soreness').value};
    if ((!data.sleep&&!data.mood&&!data.soreness)||(data.sleep!==''&&(Number(data.sleep)<0||Number(data.sleep)>12))) {
      sheet.querySelector('#observation-error').textContent='Enter one observation. Sleep must be between 0 and 12 hours.';
      return;
    }
    state.checkin=data;
    sheet.close();redraw('checkin');flash('Check-in saved for 30 November.');
  },
  'save-weigh':()=>{
    const value=document.querySelector('#weight-observation').value.trim().replace(',','.');
    if (!/^\d+(\.\d+)?$/.test(value)||Number(value)<=0){
      sheet.querySelector('#observation-error').textContent='Enter a positive measured weight.'; return;
    }
    state.weighIn={value,unit:unit()};
    sheet.close();redraw('weigh');flash('Weight saved for 30 November.');
  },
  'start-weeks':()=>openSheet('Apply a weekly target',`<label class="fields">Working sets<input id="weekly-target" type="number" value="4" min="1" max="10"></label>
    <label class="choice"><input type="checkbox" disabled> Week 5 · Started</label>
    <label class="choice"><input type="checkbox" data-week="6" checked> Week 6 · ${state.weekTargets[6]} sets</label>
    <label class="choice"><input type="checkbox" data-week="7" checked> Week 7 · ${state.weekTargets[7]} sets</label>
    <label class="choice"><input type="checkbox" disabled> Week 8 · Lighter week</label>
    <p id="week-error" role="alert" class="problem"></p>${action('preview-weeks','Review changes','primary full')}`),
  'preview-weeks':weekPreview,
  'commit-weeks':()=>{
    const draft=state.weekDraft;
    if (!draft||draft.selected.some(w=>![6,7].includes(w)||state.weekTargets[w]!==draft.prior[w])) return;
    draft.selected.forEach(w=>{state.weekTargets[w]=draft.proposed;});
    state.planEdit={prior:draft.prior,value:draft.proposed};
    state.weekDraft=null;sheet.close();redraw('undo-weeks');
  },
  'undo-weeks':()=>{
    if(!state.planEdit)return;
    Object.assign(state.weekTargets,state.planEdit.prior);state.planEdit=null;redraw('start-weeks');flash('Weekly targets restored.');
  },
  'history-filter':button=>{
    state.historyFilter=button.dataset.filter;render();
    screen.querySelector(`[data-filter="${state.historyFilter}"]`)?.focus({preventScroll:true});
  },
  'prepare-archive':()=>{
    if(!state.archivePrepared){state.archivePrepared=true;redraw('prepare-archive');return;}
    openSheet('Choose file destination',note('Sample destination','A native picker could confirm a save. A browser fallback confirms only that a download was requested.')+action('close','Done','primary full'));
  },
  'archive-preview':()=>openSheet('Review transfer archive',
    (fixture.value==='invalid'?note('Integrity check failed','A JPEG did not match the manifest. No records have changed.','problem'):detailBody(
      '<div class="row"><strong>Training</strong><small>12 workouts</small></div><div class="row"><strong>Photos and GPS</strong><small>3 images · 7 routes verified</small></div>'
    )+note('Existing records stay during Merge','Review conflicts by exact identity. The simulation does not write records.')+
      action('simulate-transfer','Review result','primary full'))+action('close','Cancel')),
  'simulate-transfer':()=>openSheet('Transfer preview complete',note('A complete restore would verify all three categories','This design prototype does not write records.')+action('close','Done','primary full')),
  'save-routine':()=>{
    const name=document.querySelector('#routine-name').value.trim();
    if(!name){flash('Enter a routine name.');return;}state.routine=name;go('routines');
  },
  'run-begin':()=>{state.runStatus='active';go('run-live');},
  'run-toggle':()=>{state.runStatus=state.runStatus==='active'?'paused':'active';redraw('run-toggle');},
  'run-finish':()=>{state.runStatus='saved';state.routeSaved=fixture.value!=='android';go('run-receipt');},
  'run-retry':()=>{state.routeSaved=true;redraw();flash('The exact route was recovered in this preview.');},
});
views.routines=origin=>heading('Routines',{back:origin,desc:'Reusable workout templates start independent sessions.'})+
  detailBody(actionRow('empty-workout','Full body gym','3 exercises · Template')+(state.routine?actionRow('empty-workout',escapeHTML(state.routine),'New routine in this preview'):''))+
  link('routine-edit','Create routine','primary');
views['run-start']=origin=>heading('Run or walk',{back:origin,desc:'Record an activity using your device’s location.'})+
  (offline()?note('Map unavailable offline','GPS may still be available on supported devices.'):note('Waiting for GPS','Start will ask for access when required.'))+
  `<label class="fields">Activity type<select data-pref="activityType"><option ${prefs.activityType!=='Walk'?'selected':''}>Run</option><option ${prefs.activityType==='Walk'?'selected':''}>Walk</option></select></label>`+
  action('run-begin',state.runStatus==='paused'?'Resume recording':'Start recording','primary full')+row('endurance','Running progress','Recent recorded runs and walks');
views['run-live']=origin=>heading(prefs.activityType==='Walk'?'Walking':'Running',{back:origin,desc:state.runStatus==='paused'?'Recording paused':'GPS recording · sample'})+
  panel('Elapsed time','12:38','2.10 km · Captured distance',action('run-toggle',state.runStatus==='paused'?'Resume':'Pause','primary full'))+action('run-finish','Finish activity','line');
views['run-receipt']=origin=>heading('Activity saved',{back:origin,desc:`${escapeHTML(prefs.activityType||'Run')} · 2.10 km · 12:38`})+
  (state.routeSaved?note('Route saved','The location record is linked to this activity.','success'):note('Activity saved · Route needs recovery','A protected Android copy is available for this recording.','warning')+action('run-retry','Retry route save','primary full'))+
  row('sampleRun','Open exact activity record','The recording saved in this preview');
views.sampleRun=origin=>heading('Recorded activity',{back:origin,desc:'30 November · GPS sample · 2.10 km'})+
  note(state.routeSaved?'Route recorded':'Route needs recovery','Map availability and stored route status are separate.');
parent.sampleRun='run-receipt';

document.addEventListener('input',event=>{
  if (['check-sleep','mood','soreness','weight-observation'].includes(event.target.id)) {
    document.querySelector('#observation-error').textContent='';
  }
  if (event.target.id==='history-search'){
    state.historySearch=event.target.value;
    document.querySelector('#history-results').innerHTML=historyMatches();
  }
  if (event.target.id==='finish-notes') state.workoutNote=event.target.value;
});
document.addEventListener('change',event=>{
  const input=event.target;
  if(input.dataset.pref){
    prefs[input.dataset.pref]=input.type==='checkbox'?input.checked:input.value;
    if(input.dataset.pref==='activityType') prefs.activityType=input.value==='Walk'?'Walk':'Run';
    if(['equipment','activityType'].includes(input.dataset.pref)){
      render();
      screen.querySelector(`[data-pref="${input.dataset.pref}"]`)?.focus();
    }
  }
  if(input.id==='library-equipment'){
    state.exerciseEquipment=input.value;
    document.querySelector('#exercise-matches').innerHTML=exerciseRows(exerciseQuery);
  }
  if(input.dataset.history){
    state.filtersOpen=true;
    state[input.dataset.history]=input.value;
    document.querySelector('#history-results').innerHTML=historyMatches();
  }
  if(input.dataset.compare){
    state[input.dataset.compare]=input.value;
    render();
    screen.querySelector(`[data-compare="${input.dataset.compare}"]`)?.focus();
  }
});
document.addEventListener('visibilitychange',updateAfterForeground);
history.scrollRestoration='manual';
history.replaceState({key:navId},'',location.hash||'#'+(fixture.value==='empty'?'setup':'home'));
render();
setTimeout(updateAfterForeground,3000);
setInterval(refreshClock,250);
