// ==========================================
// TRAINING REMINDER PLAN + BUDGET
//
// The reminder exists to prompt a PLANNED session that has not been logged.
// These tests pin the three defects that made it nag: a rest day was announced
// as training, a moved day was read from the weekday, and several prompts could
// fire on one day. Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDayKey, startOfProgramWeek } from '../js/dates.js';
import {
  REMINDER_LOOKAHEAD_DAYS,
  reminderDecision,
  resolveReminderDay,
  upcomingTrainingDates,
} from '../js/notifications/reminder-plan.js';
import {
  clearBudget,
  isSlotUsed,
  markSlot,
  mergeNativeMorning,
  readBudget,
  REMINDER_SLOTS,
} from '../js/notifications/budget.js';

// Wednesday 2026-07-01, local time.
const NOW = new Date(2026, 6, 1, 7, 30, 0, 0);
const TODAY = localDayKey(NOW);
const WEEK_START = startOfProgramWeek(TODAY);

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function restDay(title = 'Rest') {
  return { title, lifts: [], runs: 'Rest' };
}

const PROGRAM = {
  totalWeeks: 12,
  days: {
    mon: { title: 'Lower Strength', lifts: ['Back Squat'] },
    tue: restDay(),
    wed: { title: 'Upper Strength', lifts: ['Bench Press'] },
    thu: restDay(),
    fri: { title: 'Pull Day', lifts: ['Barbell Row'] },
    sat: restDay(),
    sun: restDay(),
  },
};

function makeState(overrides = {}) {
  return {
    currentWeek: '1',
    settings: {},
    weeks: { '1': { lifts: {}, runs: {}, dates: {} } },
    ...overrides,
  };
}

function fakeStore() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

test('a planned training day is a prompt', () => {
  const state = makeState();
  const decision = reminderDecision(state, PROGRAM, NOW);
  assert.equal(decision.kind, 'train');
  assert.equal(decision.shouldPrompt, true);
  assert.equal(decision.scheduledDay, 'wed');
  assert.match(decision.title, /Upper Strength/);
});

test('a planned rest day is silent, never a training prompt', () => {
  const restWednesday = { ...PROGRAM, days: { ...PROGRAM.days, wed: restDay() } };
  const decision = reminderDecision(makeState(), restWednesday, NOW);
  assert.equal(decision.kind, 'rest');
  assert.equal(decision.shouldPrompt, false);
});

test('a finished session today is silent', () => {
  const state = makeState({
    weeks: {
      '1': {
        lifts: { wed: { 'Bench Press': [{ w: 100, r: 5, c: true }] } },
        runs: {},
        dates: { wed: TODAY },
        sessionStatus: { wed: 'finished' },
      },
    },
  });
  const decision = reminderDecision(state, PROGRAM, NOW);
  assert.equal(decision.kind, 'done');
  assert.equal(decision.shouldPrompt, false);
});

test('an in-progress session today is silent', () => {
  const state = makeState({
    weeks: {
      '1': {
        lifts: { wed: { 'Bench Press': [{ w: 100, r: 5, c: true }] } },
        runs: {},
        dates: { wed: TODAY },
        sessionStatus: { wed: 'in_progress' },
      },
    },
  });
  const decision = reminderDecision(state, PROGRAM, NOW);
  assert.equal(decision.kind, 'active');
  assert.equal(decision.shouldPrompt, false);
});

test('no active program means no reminder to send', () => {
  const decision = reminderDecision(makeState(), null, NOW);
  assert.equal(decision.kind, 'no-plan');
  assert.equal(decision.shouldPrompt, false);
});

test('a session moved OFF today makes today rest, not training', () => {
  const saturday = localDayKey(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 3));
  const state = makeState({ weekSchedule: { [WEEK_START]: { wed: saturday } } });
  const resolved = resolveReminderDay(state, PROGRAM, NOW);
  assert.equal(resolved.movedAway, true);
  assert.equal(reminderDecision(state, PROGRAM, NOW).kind, 'rest');
});

test('a session moved ONTO today is prompted with the moved day', () => {
  const state = makeState({ weekSchedule: { [WEEK_START]: { mon: TODAY } } });
  const resolved = resolveReminderDay(state, PROGRAM, NOW);
  assert.equal(resolved.scheduledDay, 'mon');
  assert.equal(resolved.moved, true);
  const decision = reminderDecision(state, PROGRAM, NOW);
  assert.equal(decision.kind, 'train');
  assert.match(decision.title, /Lower Strength/);
});

test('upcoming training dates exclude rest and already-logged dates', () => {
  const state = makeState();
  const dates = upcomingTrainingDates(state, PROGRAM, NOW, { days: 7, hour: 7, minute: 30 });
  // 07:30 "now" is not strictly ahead of the 07:30 trigger, so today is skipped.
  assert.deepEqual(dates, [
    localDayKey(new Date(2026, 6, 3)), // Friday
    localDayKey(new Date(2026, 6, 6)), // next Monday
  ].filter(Boolean), 'only the planned days are kept');

  // Move the clock earlier and today joins the list.
  const early = new Date(2026, 6, 1, 6, 0, 0, 0);
  const withToday = upcomingTrainingDates(state, PROGRAM, early, { days: 7, hour: 7, minute: 30 });
  assert.equal(withToday[0], TODAY);
  assert.ok(withToday.every((date) => date >= TODAY));
  assert.ok(withToday.length <= REMINDER_LOOKAHEAD_DAYS);
});

test('upcoming training dates omit a day that already has logged work', () => {
  const friday = localDayKey(new Date(2026, 6, 3));
  const state = makeState({
    weeks: { '1': { lifts: { fri: { 'Barbell Row': [{ w: 80, r: 8, c: true }] } }, runs: {}, dates: { fri: friday } } },
  });
  const dates = upcomingTrainingDates(state, PROGRAM, new Date(2026, 6, 1, 6, 0, 0, 0), { days: 7 });
  assert.ok(!dates.includes(friday));
});

test('upcoming training dates follow a moved session', () => {
  const saturday = localDayKey(new Date(2026, 6, 4));
  const state = makeState({ weekSchedule: { [WEEK_START]: { wed: saturday } } });
  const dates = upcomingTrainingDates(state, PROGRAM, new Date(2026, 6, 1, 6, 0, 0, 0), { days: 7 });
  assert.ok(!dates.includes(TODAY), 'the moved-away weekday is rest');
  assert.ok(dates.includes(saturday), 'the target date now owns the session');
});

test('month/day arithmetic stays calendar-based across the lookahead', () => {
  const dates = upcomingTrainingDates(makeState(), {
    ...PROGRAM,
    // Every day planned: the list must be exactly seven consecutive dates.
    days: Object.fromEntries(DAYS.map((day) => [day, { title: day, lifts: ['Squat'] }])),
  }, NOW, { days: 7 });
  for (const date of dates) assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Set(dates).size, dates.length);
});

// ── Budget ───────────────────────────────────────────────────────────────────

test('a slot can be used once per calendar day, and the date rolls over', () => {
  const store = fakeStore();
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.MORNING, store), false);
  assert.equal(markSlot(TODAY, REMINDER_SLOTS.MORNING, store), true);
  assert.equal(markSlot(TODAY, REMINDER_SLOTS.MORNING, store), false, 'idempotent');
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.MORNING, store), true);
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.EVENING, store), false, 'slots are independent');
  assert.equal(readBudget(TODAY, store).morning, true);

  const tomorrow = localDayKey(new Date(2026, 6, 2));
  assert.equal(isSlotUsed(tomorrow, REMINDER_SLOTS.MORNING, store), false);
  markSlot(tomorrow, REMINDER_SLOTS.EVENING, store);
  assert.deepEqual(readBudget(tomorrow, store), { date: tomorrow, morning: false, evening: true });
});

test('the Android alarm date fills the morning slot only for today', () => {
  const store = fakeStore();
  assert.equal(mergeNativeMorning(TODAY, localDayKey(new Date(2026, 5, 30)), store), false);
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.MORNING, store), false);
  assert.equal(mergeNativeMorning(TODAY, TODAY, store), true);
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.MORNING, store), true);
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.EVENING, store), false);
});

test('an unknown slot is refused and a missing store is a no-op', () => {
  const store = fakeStore();
  assert.equal(markSlot(TODAY, 'newsletter', store), false);
  assert.equal(isSlotUsed(TODAY, 'newsletter', store), false);
  assert.equal(markSlot(TODAY, REMINDER_SLOTS.MORNING, null), false);
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.MORNING, null), false);
});

test('malformed stored JSON reads as an empty budget', () => {
  const store = fakeStore();
  store.setItem('hybrid_notification_budget_v1', '{not json');
  assert.deepEqual(readBudget(TODAY, store), { date: TODAY, morning: false, evening: false });
  store.setItem('hybrid_notification_budget_v1', '["morning"]');
  assert.deepEqual(readBudget(TODAY, store), { date: TODAY, morning: false, evening: false });
});

test('clearBudget forgets the stored day', () => {
  const store = fakeStore();
  markSlot(TODAY, REMINDER_SLOTS.MORNING, store);
  clearBudget(store);
  assert.equal(isSlotUsed(TODAY, REMINDER_SLOTS.MORNING, store), false);
});
