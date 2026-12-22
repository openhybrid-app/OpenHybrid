// @ts-check
// =============================================================================
// DATA-LOSS GUARD FOR AUTOMATIC BACKUPS
//
// Automatic backups must never quietly copy a catastrophic local loss (an
// unexpected empty record, a failed migration scaffold, an unreadable stream
// store) over the last known-good remote history. This pure decision compares
// the new snapshot's statistics with the last successfully verified backup.
//
// A user-directed deletion is never blocked forever: the caller can pass
// `allowReduction: true` after an explicit confirmation for that one backup.
// =============================================================================

export const BACKUP_GUARD_RULES = Object.freeze({
  workoutDropMin: 5,
  workoutDropRatio: 0.25,
  activityDropMin: 5,
  activityDropRatio: 0.35,
  routeDropMin: 5,
  routeDropRatio: 0.5,
  streamDropMin: 5,
  streamDropRatio: 0.5,
});

const int = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : null);

function pickStats(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const stats = {
    workouts: int(raw.workouts),
    activities: int(raw.activities),
    routes: int(raw.routes),
    streams: int(raw.streams),
    recordings: int(raw.recordings ?? raw.recordingCount ?? raw.recordings),
    sets: int(raw.sets),
  };
  if (Object.values(stats).some((value) => value == null)) return null;
  if (raw.dateRange && typeof raw.dateRange === 'object') {
    stats.dateRange = {
      from: typeof raw.dateRange.from === 'string' ? raw.dateRange.from : null,
      to: typeof raw.dateRange.to === 'string' ? raw.dateRange.to : null,
    };
  }
  return stats;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Decide whether an automatic backup may replace the remote/local history as
 * the newest known-good snapshot.
 *
 * @param {{
 *   current?: any,
 *   previous?: any,
 *   allowReduction?: boolean,
 *   completeRead?: boolean,
 *   stateValid?: boolean,
 *   missingStreamRefs?: number,
 *   failedMigration?: boolean,
 *   backupKind?: 'compact'|'comprehensive',
 * }} input
 * @returns {{
 *   allow: boolean,
 *   blocked: boolean,
 *   override: boolean,
 *   code: string,
 *   reasons: Array<{ code: string, message: string }>,
 *   message: string,
 *   previous: any,
 *   current: any,
 *   deltas: { workouts: number, activities: number, routes: number, streams: number, recordings: number },
 * }}
 */
export function assessDataLossGuard(input = {}) {
  const current = pickStats(input.current);
  const previous = pickStats(input.previous);
  /** @type {Array<{ code: string, message: string }>} */
  const reasons = [];
  const deltas = { workouts: 0, activities: 0, routes: 0, streams: 0, recordings: 0 };
  /** @type {any} */
  const empty = {
    allow: false, blocked: true, override: false, code: 'invalid', reasons, message: '',
    previous, current, deltas,
  };

  if (input.failedMigration === true) {
    reasons.push({ code: 'migration-failed', message: 'The last data upgrade did not complete. Restore or resolve it before a new automatic backup is written.' });
  }
  if (input.stateValid === false || !current) {
    reasons.push({ code: 'invalid-snapshot', message: 'Training data could not be read as a complete snapshot, so no automatic backup was written.' });
  }
  if (input.completeRead === false) {
    reasons.push({ code: 'incomplete-read', message: 'GPS routes or sensor streams could not be read completely, so no automatic backup was written.' });
  }
  if (int(input.missingStreamRefs) > 0) {
    reasons.push({ code: 'incomplete-stream-references', message: 'A saved activity references sensor data that could not be found. No automatic backup was written until it is repaired.' });
  }
  if (reasons.length) {
    return { ...empty, allow: false, blocked: true, code: reasons[0].code, message: reasons[0].message };
  }
  if (!previous) {
    return {
      allow: true, blocked: false, override: false, code: 'first-backup', reasons: [], message: '',
      previous: null, current, deltas,
    };
  }

  deltas.workouts = previous.workouts - current.workouts;
  deltas.activities = previous.activities - current.activities;
  deltas.routes = previous.routes - current.routes;
  deltas.streams = previous.streams - current.streams;
  deltas.recordings = previous.recordings - current.recordings;

  if (previous.workouts > 0 && current.workouts === 0) {
    reasons.push({
      code: 'history-emptied',
      message: `The previous backup held ${plural(previous.workouts, 'workout', 'workouts')}, but this snapshot holds none. If you intentionally deleted your history, confirm this backup once.`,
    });
  } else if (previous.workouts >= 1) {
    const drop = deltas.workouts;
    const threshold = Math.max(BACKUP_GUARD_RULES.workoutDropMin, Math.ceil(previous.workouts * BACKUP_GUARD_RULES.workoutDropRatio));
    if (drop > 0 && drop >= threshold && current.workouts <= previous.workouts - threshold) {
      reasons.push({
        code: 'workout-reduction',
        message: `This snapshot has ${current.workouts} workouts compared with ${previous.workouts} in the last successful backup (${drop} fewer). Confirm once if you intentionally removed them.`,
      });
    }
  }

  if (previous.activities > 0 && current.activities === 0 && previous.activities >= 2) {
    reasons.push({
      code: 'activities-emptied',
      message: `The previous backup held ${plural(previous.activities, 'activity', 'activities')}, but this snapshot holds none. Confirm once if you intentionally deleted them.`,
    });
  } else if (previous.activities >= BACKUP_GUARD_RULES.activityDropMin) {
    const drop = deltas.activities;
    const threshold = Math.max(BACKUP_GUARD_RULES.activityDropMin, Math.ceil(previous.activities * BACKUP_GUARD_RULES.activityDropRatio));
    if (drop >= threshold) {
      reasons.push({
        code: 'activity-reduction',
        message: `This snapshot has ${current.activities} activities compared with ${previous.activities} in the last successful backup. Confirm once if you intentionally removed them.`,
      });
    }
  }

  const comprehensive = input.backupKind !== 'compact';
  if (comprehensive && previous.routes > 0 && current.routes === 0) {
    reasons.push({
      code: 'gps-routes-emptied',
      message: `The previous backup held ${plural(previous.routes, 'GPS route', 'GPS routes')}, but this snapshot holds none. If routes were cleared intentionally, confirm this backup once.`,
    });
  } else if (comprehensive && previous.routes >= BACKUP_GUARD_RULES.routeDropMin && deltas.routes >= Math.max(BACKUP_GUARD_RULES.routeDropMin, Math.ceil(previous.routes * BACKUP_GUARD_RULES.routeDropRatio))) {
    reasons.push({
      code: 'gps-route-reduction',
      message: `This snapshot has ${current.routes} GPS routes compared with ${previous.routes} in the last successful backup. Confirm once if you intentionally removed them.`,
    });
  }

  if (comprehensive && previous.streams > 0 && current.streams === 0) {
    reasons.push({
      code: 'sensor-streams-emptied',
      message: `The previous backup held ${plural(previous.streams, 'sensor stream', 'sensor streams')}, but this snapshot holds none. Confirm once if you intentionally removed them.`,
    });
  } else if (comprehensive && previous.streams >= BACKUP_GUARD_RULES.streamDropMin && deltas.streams >= Math.max(BACKUP_GUARD_RULES.streamDropMin, Math.ceil(previous.streams * BACKUP_GUARD_RULES.streamDropRatio))) {
    reasons.push({
      code: 'sensor-stream-reduction',
      message: `This snapshot has ${current.streams} sensor streams compared with ${previous.streams} in the last successful backup. Confirm once if you intentionally removed them.`,
    });
  }

  if (previous.recordings > 0 && current.recordings === 0) {
    reasons.push({
      code: 'recordings-emptied',
      message: `The previous backup held ${plural(previous.recordings, 'recording summary', 'recording summaries')}, but this snapshot holds none. Confirm once if you intentionally removed them.`,
    });
  }

  if (reasons.length) {
    if (input.allowReduction === true) {
      return {
        allow: true, blocked: false, override: true, code: 'user-confirmed', reasons,
        message: 'User confirmed a reduced or cleared history for this backup.',
        previous, current, deltas,
      };
    }
    return {
      allow: false, blocked: true, override: false, code: reasons[0].code, reasons,
      message: reasons[0].message, previous, current, deltas,
    };
  }
  return {
    allow: true, blocked: false, override: false, code: 'ok', reasons: [], message: '',
    previous, current, deltas,
  };
}

/** Plain-language description of a blocked automatic backup for Settings. */
export function describeDataLossGuard(result) {
  if (!result?.blocked) return '';
  return result.message || 'Automatic backup paused because this snapshot looks incomplete or much smaller than the last one.';
}
