// =============================================================================
// TI3 — the block review presenter
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBlockReview } from '../js/analytics/block-review.js';
import { blockReviewHTML } from '../js/analytics/views/view-block-review.js';

const set = (w, r = 5, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const rep = (w) => set(w, 1, { tr: '1' });
const sum = (planned, completed, date) => ({ plannedSets: planned, completedSets: completed, finishedAt: `${date}T10:00:00Z` });
const program = {
  id: 'block_test', name: 'Synthetic Hybrid Build', totalWeeks: 8,
  days: {
    mon: { title: 'Upper', lifts: ['Bench Press', 'Back Squat'], runs: 'Rest', desc: 'Bench Press (4x5)' },
    tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    fri: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
  },
  weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' }])),
};

function stateFixture() {
  const weeks = {};
  const dates = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'];
  const bench = [90, 94, 96, 98];
  const squat = [120, 121, 119, 120];
  dates.forEach((date, index) => {
    weeks[String(index + 1)] = {
      activationId: 'act', programId: 'block_test',
      dates: { mon: date },
      lifts: { mon: { 'Bench Press': [rep(bench[index])], 'Back Squat': [rep(squat[index])] } },
      sessionStatus: { mon: 'finished' },
      sessionSummary: { mon: sum(2, 2, date) },
      runs: {}, runSessions: {}, gymStats: {}, liftMeta: {}, notes: {}, bodyWeight: {},
    };
  });
  return {
    currentWeek: '5', weekStartedAt: '2026-11-23',
    activeProgramId: 'block_test', activeActivationId: 'act',
    activations: [{ id: 'act', programId: 'block_test', startWeek: 1, startedAt: '2026-10-26T09:00:00Z', status: 'active' }],
    weeks,
    settings: { weightUnit: 'kg', weekStartDay: 'mon' },
  };
}

function model() {
  return buildBlockReview(stateFixture(), { todayISO: '2026-11-25', program, checks: [] });
}

test('the review states the block, the current plan and the three separate stories', () => {
  const html = blockReviewHTML(model(), { unit: 'kg', programId: 'block_test', currentWeek: '5' });
  assert.match(html, /class="pg-block"/);
  assert.match(html, /Block Review/);
  assert.match(html, /26 Oct – 22 Nov 2026 · 4 completed calendar weeks/);
  assert.match(html, /Synthetic Hybrid Build · Current activation/);
  assert.match(html, /Planned strength sessions/);
  assert.match(html, /4 of 4<\/strong> had strength work logged/);
  assert.match(html, /4 finished · 0 logged but not finished · 0 with no strength logged/);
  assert.match(html, /Compared with your current schedule for this plan/);
  assert.match(html, /Show scheduled sessions/);
  assert.match(html, /Working sets/);
  assert.match(html, /8 of 8<\/strong> planned sets logged in 4 saved workouts/);
  assert.match(html, /Set targets at finish/);
  assert.match(html, /8 working sets across 4 strength workouts in the block/);
  assert.match(html, /Comparable lifts/);
  assert.match(html, /Barbell Bench Press/);
  assert.match(html, /Back Squat/);
  assert.match(html, /Show comparison data/);
  assert.match(html, /What to review/);
  assert.match(html, /Some lifts had higher estimates in this block/);
  assert.match(html, /data-action="open-program-detail" data-program-id="block_test" data-week="5"/);
  assert.match(html, /data-coaching-return="1"/);
  assert.doesNotMatch(html, /On track|Needs a look|vs previous block|class="pg-block__status"/);
  assert.doesNotMatch(html, />PR</);
});

test('exact activity links are used for scheduled rows and comparison evidence', () => {
  const html = blockReviewHTML(model(), { unit: 'kg', programId: 'block_test', currentWeek: '5' });
  assert.match(html, /data-action="open-activity-detail" data-activity-id="strength:1:mon"/);
  assert.match(html, /id="blockSession-0"/);
  assert.match(html, /id="blockCompare-0-Earlier-0"/);
});

test('the unit converts only after comparison and keeps one decimal at most', () => {
  const html = blockReviewHTML(model(), { unit: 'lbs' });
  assert.match(html, /lbs estimated 1RM/);
  assert.doesNotMatch(html, /kg estimated 1RM/);
  assert.match(html, /202\.8/); // 92 kg bench median, displayed in lb
  assert.match(html, /lbs estimated 1RM/);
});

test('not enough comparable workouts is one honest state', () => {
  const sparse = stateFixture();
  delete sparse.weeks['4'].lifts.mon;
  delete sparse.weeks['4'].sessionSummary.mon;
  delete sparse.weeks['4'].dates.mon;
  const html = blockReviewHTML(buildBlockReview(sparse, { todayISO: '2026-11-25', program, checks: [] }), { unit: 'kg' });
  assert.match(html, /Not enough comparable workouts/);
  assert.match(html, /Log the same lift in at least two workouts in each half to compare/);
});

test('the lighter-week action uses the evidence decision, never the old direct label', () => {
  const base = model();
  const lighter = { eligible: true, nextWeek: 6, summary: '2 lifts had lower estimates and repeated hard sets in recent workouts.' };
  const editable = blockReviewHTML(base, {
    unit: 'kg', deload: { editable: true }, programId: 'block_test', currentWeek: '5', lighter,
  });
  assert.match(editable, /data-action="open-lighter-week" data-week="6"/);
  assert.match(editable, /Review a lighter week/);
  assert.match(editable, /2 lifts had lower estimates/);
  assert.doesNotMatch(editable, /data-action="apply-block-deload"|Deload week 6/);

  const shared = blockReviewHTML(base, { unit: 'kg', deload: { editable: false }, programId: 'block_test', currentWeek: '5', lighter });
  assert.match(shared, /A lighter week can be previewed on a personal plan/);
  assert.match(shared, /View plan/);

  const notEligible = blockReviewHTML(base, {
    unit: 'kg', deload: { editable: true }, programId: 'block_test', currentWeek: '5',
    lighter: { eligible: false, nextWeek: null, summary: '', lifts: [] },
  });
  assert.match(notEligible, /View this week’s plan/);

  const already = blockReviewHTML({ ...base, nextWeekIsDeload: true }, {
    unit: 'kg', deload: { editable: true }, programId: 'block_test', currentWeek: '5',
    lighter: { eligible: false, reason: 'already-deload', nextWeek: 6, summary: '', lifts: [] },
  });
  assert.match(already, /Week 6 is already a deload/);
});

test('a missing model renders nothing', () => {
  assert.equal(blockReviewHTML(null), '');
});
