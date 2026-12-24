// @ts-check
// =============================================================================
// HOME WEEK STRIP — a pure, calendar-aware model for the seven-day training
// strip. The UI renders it; this module decides done / today / missed / rest.
// =============================================================================
import { addDaysISO, indexSlotsByDate, localDayKey, weekStartOf } from '../analytics/weekly-aggregate.js';
import { dayCustomActivityTitle } from '../activities/titles.js';
import { resolveEffectiveDay } from '../coaching/effective-day.js';
import { plannedDayProgress } from '../analytics/plan-progress.js';

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

function orderedDays(weekStartDay) {
  const start = DAY_ORDER.indexOf(weekStartDay);
  if (start <= 0) return DAY_ORDER.slice();
  return [...DAY_ORDER.slice(start), ...DAY_ORDER.slice(0, start)];
}

function shortDate(dateISO) {
  const [y, m, d] = String(dateISO || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

/**
 * @param {{ state:any, program:any, days?:string[], today?:string, index?: ReturnType<typeof indexSlotsByDate> }} opts
 * @returns {{ days: Array<{day:string,label:string,date:string|null,status:string,planned:boolean,done:boolean,logged:boolean,finished:boolean,isToday:boolean,hasActivity:boolean,programDay:string|null,moved:boolean}>,
 *   doneCount:number, loggedCount:number, finishedCount:number, plannedCount:number, pct:number|null,
 *   weekStart:string, range:string, nextPlanned: { date: string, day: string, title: string }|null }}
 */
export function buildHomeWeekStrip({ state, program = null, days = DAY_ORDER, today, index }) {
  // Home is a CALENDAR surface. `state.currentWeek` is a program counter and can
  // point at a frozen week whose stamped dates are last week; the strip must still
  // show the seven real dates around today. Actual work is read from the same
  // date-strict, deduplicated index as the Home recap and every Progress chart,
  // so an imported/archived session on today's date counts as done.
  const todayISO = localDayKey(today) || localDayKey(new Date());
  // The rail is the athlete's CALENDAR week: Sunday-first when they chose it,
  // and the seven dates move with it (a Sunday-start week begins the previous
  // Sunday, not the Sunday at the end of a Monday week).
  const weekStartDay = state?.settings?.weekStartDay === 'sun' ? 'sun' : 'mon';
  const weekStart = weekStartOf(todayISO, weekStartDay);
  const slotIndex = index || indexSlotsByDate(state);
  const slotsByDate = slotIndex.allByDate;
  const weekOrder = orderedDays(weekStartDay);
  const order = weekOrder.filter((day) => days.includes(day));
  const cells = [];
  let loggedCount = 0;
  let finishedCount = 0;
  let plannedCount = 0;

  order.forEach((day) => {
    const date = addDaysISO(weekStart, weekOrder.indexOf(day));
    // One effective-day resolver for every rail cell: week overrides, moves,
    // skips and rotation agree with the Today card/coaching decision.
    const effective = program
      ? resolveEffectiveDay({ state, program, dateISO: date, todayISO, days: order, index: slotIndex })
      : null;
    const item = (effective?.items || []).find((entry) =>
      ['planned', 'in_progress', 'completed', 'unfinished_carryover'].includes(entry.state)
      && entry.carryover !== true
      && entry.weekKey != null && entry.source !== 'one-off'
      && entry.source !== 'manual-activity' && entry.source !== 'activity-only');
    const scheduled = item ? { day: item.day, moved: item.schedule?.moved === true } : null;
    const planned = !!item;
    const programTitle = item?.title || '';
    const dateSlots = slotsByDate?.get(date) || [];
    const progress = planned
      ? plannedDayProgress({ state, program, blueprint: item.parentBlueprint || item.blueprint || program?.days?.[item.day], scheduledDay: item.day, slots: dateSlots })
      : null;
    const logged = !!progress?.logged;
    const finished = !!progress?.finished;
    // `done` is the rail's status: required work exists. Finished is a stricter
    // count shown beside it; a ticked-but-not-Finish-ed session is done/logged.
    const done = logged;
    const isToday = date === todayISO;
    let status = 'rest';
    if (done) status = 'done';
    else if (isToday) status = planned ? 'today' : 'rest';
    else if (date > todayISO) status = planned ? 'planned' : 'rest';
    else if (date < todayISO) status = planned ? 'missed' : 'rest';
    else if (planned) status = 'planned';

    if (planned) plannedCount++;
    if (logged) loggedCount++;
    if (finished) finishedCount++;
    cells.push({
      day,
      label: DAY_LABELS[day] || day,
      date,
      status,
      planned,
      done,
      logged,
      finished,
      isToday,
      hasActivity: dateSlots.length > 0,
      programDay: scheduled?.day || null,
      programTitle,
      weekKey: effective?.programmeContext?.weekKey || null,
      moved: !!scheduled?.moved,
    });
  });

  // The next planned session AFTER today: the rail only shows a dot, so this is
  // the one line that answers "what's coming" without tapping a date. Today's
  // own session is deliberately excluded - the Today card owns it.
  let nextPlanned = null;
  for (const cell of cells) {
    if (!cell.date || cell.date <= todayISO || !cell.planned) continue;
    nextPlanned = {
      date: cell.date,
      day: cell.programDay,
      title: dayCustomActivityTitle(state, String(cell.weekKey || state?.currentWeek || '1'), cell.day) || cell.programTitle || '',
    };
    break;
  }

  const weekEnd = addDaysISO(weekStart, 6);
  return {
    days: cells,
    // `doneCount` is retained as the logged count for callers that predate the
    // distinction; new surfaces must choose logged or finished explicitly.
    doneCount: loggedCount,
    loggedCount,
    finishedCount,
    plannedCount,
    pct: plannedCount > 0 ? Math.round((loggedCount / plannedCount) * 100) : null,
    nextPlanned,
    weekStart,
    range: `${shortDate(weekStart)} – ${shortDate(weekEnd)}`,
  };
}

/**
 * The two Home labels, with their basis named. Kept here so a test and the DOM
 * cannot disagree about "logged" vs "finished".
 * @param {{ loggedCount?:number, finishedCount?:number, plannedCount?:number }|null} strip
 */
export function weekProgressLabels(strip) {
  const planned = Number(strip?.plannedCount) || 0;
  if (!planned) return { logged: 'Recovery week', finished: '' };
  const dayWord = planned === 1 ? 'day' : 'days';
  return {
    logged: `${Number(strip?.loggedCount) || 0} of ${planned} planned ${dayWord} logged`,
    finished: `${Number(strip?.finishedCount) || 0} of ${planned} planned ${dayWord} finished`,
  };
}
