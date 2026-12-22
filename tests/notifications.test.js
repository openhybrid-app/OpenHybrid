// ==========================================
// NOTIFICATIONS TEST (tests/notifications.test.js)
// Phase 2 notification flow: the daily/streak fire-time math, and the
// unified permission check that prefers the native Android bridge over the
// (WebView-absent) Web Notifications API. Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { msUntilNextDaily, nextWeekEndInstant, notificationsGranted, notificationPermissionState, initNotifications, cancelReminders, composeMorningReminder, checkMissedWorkout } from '../js/notifications.js';
import { localDayKey } from '../js/dates.js';

const HOUR = 3600 * 1000;
const MIN  = 60 * 1000;

test('msUntilNextDaily: later today → same-day delay', () => {
  const now = new Date(2026, 0, 1, 12, 0, 0, 0);
  assert.equal(msUntilNextDaily(now, 12, 30), 30 * MIN);
});

test('msUntilNextDaily: earlier today → rolls to tomorrow', () => {
  const now = new Date(2026, 0, 1, 12, 0, 0, 0);
  assert.equal(msUntilNextDaily(now, 11, 30), 23 * HOUR + 30 * MIN);
});

test('msUntilNextDaily: exactly now → tomorrow (never fires immediately)', () => {
  const now = new Date(2026, 0, 1, 12, 0, 0, 0);
  assert.equal(msUntilNextDaily(now, 12, 0), 24 * HOUR);
});

test('nextWeekEndInstant: the summary lands at the END of the athlete week', () => {
  // Wednesday 2026-11-25 09:00 local.
  const wednesday = new Date(2026, 10, 25, 9, 0, 0, 0);
  assert.equal(wednesday.getDay(), 3);

  const mondayStart = nextWeekEndInstant(wednesday, 'mon');
  assert.equal(mondayStart.getDay(), 0, 'Monday-start weeks end on Sunday');
  assert.equal(mondayStart.getDate(), 29);
  assert.equal(mondayStart.getHours(), 18);

  const sundayStart = nextWeekEndInstant(wednesday, 'sun');
  assert.equal(sundayStart.getDay(), 6, 'Sunday-start weeks end on Saturday');
  assert.equal(sundayStart.getDate(), 28);
  assert.equal(sundayStart.getHours(), 18);

  // On the end day itself the summary describes the week that is still running,
  // so it rolls a full week instead of firing part-way through today.
  const sunday = new Date(2026, 10, 29, 9, 0, 0, 0);
  assert.equal(nextWeekEndInstant(sunday, 'mon').getDate(), 6, 'rolls to the next Sunday');
  const saturday = new Date(2026, 10, 28, 9, 0, 0, 0);
  assert.equal(nextWeekEndInstant(saturday, 'sun').getDate(), 5, 'rolls to the next Saturday');
});

test('notificationsGranted: false when no window (Node/SSR)', () => {
  const saved = globalThis.window;
  delete globalThis.window;
  assert.equal(notificationsGranted(), false);
  if (saved !== undefined) globalThis.window = saved;
});

test('notificationsGranted: uses the native bridge when present', () => {
  const saved = globalThis.window;
  globalThis.window = { HybridNotifyBridge: { hasPermission: () => true } };
  assert.equal(notificationsGranted(), true);
  globalThis.window = { HybridNotifyBridge: { hasPermission: () => false } };
  assert.equal(notificationsGranted(), false);
  // A throwing bridge must not crash the check.
  globalThis.window = { HybridNotifyBridge: { hasPermission: () => { throw new Error('x'); } } };
  assert.equal(notificationsGranted(), false);
  if (saved === undefined) delete globalThis.window; else globalThis.window = saved;
});

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function everyDayProgram() {
  const days = {};
  for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
    days[day] = { title: `${day} session`, lifts: ['Back Squat'] };
  }
  return { totalWeeks: 12, days };
}

function restProgram() {
  const days = {};
  for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
    days[day] = { title: 'Rest', lifts: [], runs: 'Rest' };
  }
  return { totalWeeks: 12, days };
}

function fakeStore() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function recordingBridge() {
  const calls = [];
  const notes = [];
  return {
    calls,
    notes,
    bridge: {
      hasPermission: () => true,
      showNotification: (title, body, tag) => calls.push({ title, body, tag }),
      lastReminderPromptDate: () => '',
      noteMorningPrompt: (dateISO) => notes.push(dateISO),
      syncTrainingReminders: () => {},
      cancelDailyReminder: () => {},
    },
  };
}

test('the current bridge receives one alarm date per planned day', () => {
  const saved = globalThis.window;
  const program = everyDayProgram();
  let synced = null;
  globalThis.window = {
    _hybridGetProgram: () => program,
    HybridNotifyBridge: {
      hasPermission: () => true,
      syncTrainingReminders: (json, h, m) => { synced = { dates: JSON.parse(json), h, m }; },
      cancelDailyReminder: () => {},
    },
  };
  initNotifications(() => ({ currentWeek: '1', settings: { notificationsEnabled: true }, weeks: {} }));
  assert.ok(synced, 'the per-date scheduler is used when the bridge exposes it');
  assert.ok(Array.isArray(synced.dates) && synced.dates.length > 0);
  assert.ok(synced.dates.every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
  assert.equal(synced.h, 7);
  assert.equal(synced.m, 30);
  cancelReminders();
  if (saved === undefined) delete globalThis.window; else globalThis.window = saved;
});

test('an empty planned-date list tells the bridge to cancel', () => {
  const saved = globalThis.window;
  let synced = null;
  globalThis.window = {
    _hybridGetProgram: () => restProgram(),
    HybridNotifyBridge: {
      hasPermission: () => true,
      syncTrainingReminders: (json) => { synced = JSON.parse(json); },
      cancelDailyReminder: () => {},
    },
  };
  initNotifications(() => ({ currentWeek: '1', settings: { notificationsEnabled: true }, weeks: {} }));
  assert.deepEqual(synced, []);
  cancelReminders();
  if (saved === undefined) delete globalThis.window; else globalThis.window = saved;
});

test('the legacy native bridge still schedules when a planned date exists', () => {
  const saved = globalThis.window;
  let scheduled = null;
  globalThis.window = {
    _hybridGetProgram: () => everyDayProgram(),
    HybridNotifyBridge: {
      hasPermission: () => true,
      scheduleDailyReminder: (h, m) => { scheduled = [h, m]; },
      cancelDailyReminder: () => {},
    },
  };
  // Default reminder time (07:30) when settings omit it.
  initNotifications(() => ({ currentWeek: '1', settings: { notificationsEnabled: true }, weeks: {} }));
  assert.deepEqual(scheduled, [7, 30]);
  // Reads the configured reminder time.
  scheduled = null;
  initNotifications(() => ({ currentWeek: '1', settings: { notificationsEnabled: true, reminderTime: { hour: 6, minute: 15 } }, weeks: {} }));
  assert.deepEqual(scheduled, [6, 15]);
  cancelReminders();
  if (saved === undefined) delete globalThis.window; else globalThis.window = saved;
});

test('a granted permission does not arm reminders when the stored switch is off', () => {
  const saved = globalThis.window;
  let scheduled = false;
  globalThis.window = { HybridNotifyBridge: {
    hasPermission: () => true,
    scheduleDailyReminder: () => { scheduled = true; },
  } };
  initNotifications(() => ({ settings: { notificationsEnabled: false } }));
  assert.equal(scheduled, false, 'the OS permission grant is not the preference');
  cancelReminders();
  if (saved === undefined) delete globalThis.window; else globalThis.window = saved;
});

test('cancelReminders cancels the native alarm', () => {
  const saved = globalThis.window;
  let cancelled = false;
  globalThis.window = { HybridNotifyBridge: {
    hasPermission: () => true,
    cancelDailyReminder: () => { cancelled = true; },
  } };
  cancelReminders();
  assert.equal(cancelled, true);
  if (saved === undefined) delete globalThis.window; else globalThis.window = saved;
});

// ── Missed-session catch-up (shares the morning slot) ─────────────────────────

function withReminderEnv(program, state, callback) {
  const savedWindow = globalThis.window;
  const savedLocal = globalThis.localStorage;
  const store = fakeStore();
  globalThis.localStorage = store;
  const { bridge, calls, notes } = recordingBridge();
  globalThis.window = { _hybridGetProgram: () => program, HybridNotifyBridge: bridge };
  // Arm nothing during init, then opt into the missed check inside the test.
  state.settings.notifMissedWorkout = false;
  initNotifications(() => state);
  state.settings.notifMissedWorkout = true;
  try {
    return callback({ calls, notes, store });
  } finally {
    cancelReminders();
    if (savedWindow === undefined) delete globalThis.window; else globalThis.window = savedWindow;
    if (savedLocal === undefined) delete globalThis.localStorage; else globalThis.localStorage = savedLocal;
  }
}

test('a missed planned session fires once and occupies the morning slot', () => {
  const state = { currentWeek: '1', settings: { notificationsEnabled: true }, weeks: {} };
  withReminderEnv(everyDayProgram(), state, ({ calls, notes }) => {
    checkMissedWorkout();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].title, 'Missed Session');
    assert.equal(notes.length, 1, 'the OS morning alarm is told to skip');
    checkMissedWorkout();
    assert.equal(calls.length, 1, 'a second app open the same day is silent');
  });
});

test('the missed alert requires the master switch, not just its sub-toggle', () => {
  const state = { currentWeek: '1', settings: { notificationsEnabled: false }, weeks: {} };
  withReminderEnv(everyDayProgram(), state, ({ calls }) => {
    state.settings.notifMissedWorkout = true;
    checkMissedWorkout();
    assert.equal(calls.length, 0, 'Reminders off is a preference, not a permission state');
  });
});

test('a rest day today never sends a missed-session training prompt', () => {
  const state = { currentWeek: '1', settings: { notificationsEnabled: true }, weeks: {} };
  withReminderEnv(restProgram(), state, ({ calls }) => {
    checkMissedWorkout();
    assert.equal(calls.length, 0);
  });
});

test('a rest day yesterday is not a missed session', () => {
  const todayKey = WEEKDAY_KEYS[new Date().getDay()];
  const yesterdayKey = WEEKDAY_KEYS[(new Date().getDay() + 6) % 7];
  const program = restProgram();
  program.days[todayKey] = { title: 'Today', lifts: ['Back Squat'] };
  assert.notEqual(todayKey, yesterdayKey);

  const state = { currentWeek: '1', settings: { notificationsEnabled: true }, weeks: {} };
  withReminderEnv(program, state, ({ calls }) => {
    checkMissedWorkout();
    assert.equal(calls.length, 0, `${yesterdayKey} is a planned rest day`);
  });
});

test('work already logged yesterday is not a missed session', () => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = WEEKDAY_KEYS[yesterday.getDay()];
  const yesterdayISO = localDayKey(yesterday);
  const state = {
    currentWeek: '1',
    settings: { notificationsEnabled: true },
    weeks: {
      '1': {
        lifts: { [yesterdayKey]: { 'Back Squat': [{ w: 100, r: 5, c: true }] } },
        dates: { [yesterdayKey]: yesterdayISO },
        sessionStatus: { [yesterdayKey]: 'finished' },
        runs: {},
      },
    },
  };
  withReminderEnv(everyDayProgram(), state, ({ calls }) => {
    checkMissedWorkout();
    assert.equal(calls.length, 0);
  });
});

test('app.js does not call checkMissedWorkout a second time at boot', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.equal(app.includes('checkMissedWorkout'), false, 'initNotifications owns the one boot check');
});

// ── Morning briefing reminder composition (pure — no DOM) ─────────────────────

test('composeMorningReminder: no active plan sends no reminder', () => {
  const now = new Date(2026, 6, 1, 7, 30); // Wednesday 07:30
  assert.equal(composeMorningReminder({ currentWeek: '1', settings: {}, weeks: {} }, null, now), null);
});

test('composeMorningReminder: a planned rest day sends no reminder', () => {
  const now = new Date(2026, 6, 1, 7, 30); // Wednesday 07:30
  const program = {
    totalWeeks: 12,
    days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' } },
  };
  assert.equal(composeMorningReminder({ currentWeek: '1', settings: {}, weeks: {} }, program, now), null);
});

test('composeMorningReminder: brand-new athlete with a plan gets a calibrating briefing', () => {
  const now = new Date(2026, 6, 1, 7, 30); // Wednesday 07:30
  const program = {
    totalWeeks: 12,
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest' },
      wed: { title: 'Day 3: Upper', lifts: ['Back Squat'] },
      thu: { title: 'Rest', lifts: [], runs: 'Rest' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest' },
    },
  };
  const { title, body } = composeMorningReminder({ currentWeek: '1', settings: {}, weeks: {} }, program, now);
  assert.equal(title, 'Morning Briefing');
  assert.match(body, /^Good morning\./);
  assert.match(body, /calibrating/);
  assert.match(body, /Mission:/);
  assert.match(body, /Today: Day 3: Upper\./);
});

test('composeMorningReminder: active athlete gets score + session + mission', () => {
  const now = new Date(2026, 6, 1, 7, 30); // Wednesday 07:30
  const state = {
    currentWeek: '2',
    weekStartedAt: '2026-06-29',
    settings: { name: 'Alex Carter', fitnessLevel: 'intermediate' },
    loadMetrics: { atl: 9, ctl: 10 },
    weeks: { '1': { lifts: {}, runs: { wed: { dist: '5', time: '25:00', rpe: '6' } }, dates: { wed: '2026-06-24' } }, '2': { lifts: {}, runs: {} } },
  };
  const program = {
    totalWeeks: 12,
    days: { wed: { title: 'Day 3: Tempo Run', lifts: ['Back Squat'], runs: '5k tempo' } },
  };
  const { body } = composeMorningReminder(state, program, now);
  assert.match(body, /^Good morning, Alex\./);
  // V2-3 — decisive, forward-looking voice: lead with the upside of training
  // today (falls back to the plain score line when there's no gain to promise).
  assert.match(body, /(\d+ today — train and it rises to \d+|Your Hybrid Score is \d+)/);
  assert.match(body, /Today: Day 3: Tempo Run\./);
  // The prescribed lift plus run make this a hybrid session.
  assert.match(body, /Mission: Complete today's hybrid session/);
});

test('notificationsGranted: falls back to Web Notification permission', () => {
  const savedWin = globalThis.window;
  const savedNotif = globalThis.Notification;
  // In a browser the global Notification IS window.Notification; mirror that.
  globalThis.Notification = { permission: 'granted' };
  globalThis.window = { Notification: globalThis.Notification };
  assert.equal(notificationsGranted(), true);
  globalThis.Notification = { permission: 'denied' };
  globalThis.window = { Notification: globalThis.Notification };
  assert.equal(notificationsGranted(), false);
  if (savedWin === undefined) delete globalThis.window; else globalThis.window = savedWin;
  if (savedNotif === undefined) delete globalThis.Notification; else globalThis.Notification = savedNotif;
});


test('notificationPermissionState names the browser/native state without prompting', () => {
  const savedWin = globalThis.window;
  const savedNotif = globalThis.Notification;
  globalThis.Notification = { permission: 'default' };
  globalThis.window = { Notification: globalThis.Notification };
  assert.equal(notificationPermissionState(), 'default');
  globalThis.Notification = { permission: 'denied' };
  globalThis.window = { Notification: globalThis.Notification };
  assert.equal(notificationPermissionState(), 'denied');
  globalThis.Notification = { permission: 'granted' };
  globalThis.window = { Notification: globalThis.Notification };
  assert.equal(notificationPermissionState(), 'granted');
  globalThis.window = { HybridNotifyBridge: { hasPermission: () => false } };
  assert.equal(notificationPermissionState(), 'default');
  globalThis.window = { HybridNotifyBridge: { hasPermission: () => true } };
  assert.equal(notificationPermissionState(), 'granted');
  if (savedWin === undefined) delete globalThis.window; else globalThis.window = savedWin;
  if (savedNotif === undefined) delete globalThis.Notification; else globalThis.Notification = savedNotif;
});
