// @ts-check
// =============================================================================
// ROUTE PORTABILITY — include GPS routes in export / import / backup
// -----------------------------------------------------------------------------
// GPS route coordinates live in IndexedDB (HybridTrainingDB → runMaps, keyed
// "week_day"), NOT in appState, so the plain JSON export used to silently drop
// them and import never restored them. This module makes routes portable:
//
//   • wrapExport(state, records) → versioned envelope { format, version, … }
//   • parseImport(parsed)        → state, routes and bounded route repair details
//   • sanitizeRoutes(raw)        → validated, size-capped routes + issue details
//
// Everything here is pure (no IndexedDB / DOM) so it is fully unit-tested. The
// IndexedDB read/write lives in js/db.js.
// =============================================================================
import { makeRouteRecord, isReservedRouteId } from './route-identity.js';
import { sanitizeGpsQuality } from '../gps/route-quality.js';
import { sanitizeActivityStreams } from './activity-stream-portability.js';
import { stripDeviceLocalMapConsentForExport } from '../map/map-preferences.js';

export const EXPORT_FORMAT = 'openhybrid-export';
export const EXPORT_VERSION = 4;

// Guards against malformed or maliciously huge route payloads on import.
export const ROUTE_LIMITS = {
  maxRoutes: 5000,            // far beyond a heavy user's logged runs
  maxPointsPerRoute: 200000,  // a marathon at 1 Hz ≈ 15k points
  maxKeyLength: 64,
  maxIdLength: 256,
  maxMetaLength: 256,
};

const KEY_RE = /^\d+_[A-Za-z0-9]+$/; // "week_day", e.g. "12_mon"
const MAX_REPORTED_ROUTE_ISSUES = 1000;

function isFiniteNum(n) { return typeof n === 'number' && Number.isFinite(n); }

function validPoint(p) {
  if (!Array.isArray(p) || p.length < 2) return null;
  const lat = p[0], lng = p[1];
  if (!isFiniteNum(lat) || !isFiniteNum(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  // Normalise to a bare [lat, lng] pair — that is all the maps consume, and it
  // avoids persisting any extra per-point fields we didn't validate.
  return /** @type {[number, number]} */ ([lat, lng]);
}

/** Keep an import log bounded even when a small file contains many bad keys. */
function addRouteIssue(issues, issue) {
  if (issues.length < MAX_REPORTED_ROUTE_ISSUES) {
    issues.push(issue);
    return;
  }
  const summary = issues[MAX_REPORTED_ROUTE_ISSUES];
  if (summary) summary.count = (Number(summary.count) || 1) + 1;
  else issues.push({
    kind: 'route',
    id: '',
    reason: 'Additional GPS route issues omitted from this log',
    count: 1,
  });
}

function sanitizePoints(raw, limits) {
  if (!Array.isArray(raw) || raw.length < 2) {
    return { points: null, invalid: 0, omitted: 0 };
  }
  const pts = [];
  let invalid = 0;
  let omitted = 0;
  for (let i = 0; i < raw.length; i++) {
    if (pts.length >= limits.maxPointsPerRoute) {
      omitted = raw.length - i;
      break;
    }
    const p = raw[i];
    const norm = validPoint(p);
    if (norm) pts.push(norm);
    else invalid++;
  }
  return {
    points: pts.length >= 2 ? pts : null,
    invalid,
    omitted,
  };
}

/**
 * Validate + normalise a raw routes object into safe, size-capped data.
 * Silently drops anything malformed (a bad file must never crash import) and
 * enforces hard caps. Returns the sanitized routes and bounded issue details.
 * @param {any} raw
 * @param {typeof ROUTE_LIMITS} [limits]
 * @returns {{ routes: Record<string, [number,number][]>, dropped: number, issues: Array<{kind:string,id:string,reason:string,count?:number}> }}
 */
export function sanitizeRoutes(raw, limits = ROUTE_LIMITS) {
  /** @type {Record<string, [number,number][]>} */
  const routes = {};
  /** @type {Array<{kind:string,id:string,reason:string,count?:number}>} */
  const issues = [];
  let dropped = 0;
  if (raw == null) return { routes, dropped, issues };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    addRouteIssue(issues, { kind: 'route', id: '', reason: 'GPS routes are not a route map' });
    return { routes, dropped: 1, issues };
  }

  let count = 0;
  for (const key of Object.keys(raw)) {
    if (count >= limits.maxRoutes) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: key.slice(0, 128), reason: 'GPS route limit exceeded' });
      continue;
    }
    if (key.length > limits.maxKeyLength || !KEY_RE.test(key)) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: key.slice(0, 128), reason: 'Invalid GPS route key' });
      continue;
    }
    const clean = sanitizePoints(raw[key], limits);
    if (!clean.points) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: key, reason: 'GPS route has fewer than two valid points' });
      continue;
    }
    routes[key] = clean.points;
    count++;
    if (clean.invalid || clean.omitted) {
      dropped++;
      addRouteIssue(issues, {
        kind: 'route',
        id: key,
        reason: [
          clean.invalid ? `${clean.invalid} invalid GPS point${clean.invalid === 1 ? '' : 's'} ignored` : '',
          clean.omitted ? `${clean.omitted} point${clean.omitted === 1 ? '' : 's'} omitted at the route limit` : '',
        ].filter(Boolean).join('; '),
      });
    }
  }
  return { routes, dropped, issues };
}

function safeMeta(value, maxLength = ROUTE_LIMITS.maxMetaLength) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > maxLength) return null;
  return value;
}

/** A bounded label for an import error row; never coerce arbitrary objects. */
function routeIssueId(value, fallback) {
  const id = value?.id;
  return typeof id === 'string' || typeof id === 'number'
    ? String(id).slice(0, 128)
    : String(fallback);
}

/**
 * Validate rich IndexedDB route records without collapsing same-day sessions.
 * Record ids are preserved so importing the same backup is idempotent.
 * @param {any} raw
 * @param {typeof ROUTE_LIMITS} [limits]
 * @returns {{ routeRecords: any[], dropped: number, issues: Array<{kind:string,id:string,reason:string,count?:number}> }}
 */
export function sanitizeRouteRecords(raw, limits = ROUTE_LIMITS) {
  const routeRecords = [];
  /** @type {Array<{kind:string,id:string,reason:string,count?:number}>} */
  const issues = [];
  let dropped = 0;
  if (raw == null) return { routeRecords, dropped, issues };
  if (!Array.isArray(raw)) {
    addRouteIssue(issues, { kind: 'route', id: '', reason: 'GPS route records are not a list' });
    return { routeRecords, dropped: 1, issues };
  }
  const seen = new Set();
  for (let index = 0; index < raw.length; index++) {
    const value = raw[index];
    if (routeRecords.length >= limits.maxRoutes) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: routeIssueId(value, index), reason: 'GPS route limit exceeded' });
      continue;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: String(index), reason: 'GPS route record is not an object' });
      continue;
    }
    const id = safeMeta(value.id, limits.maxIdLength);
    const week = typeof value.week === 'number' ? String(value.week) : safeMeta(value.week);
    const day = safeMeta(value.day, 16);
    const clean = sanitizePoints(value.coordinates, limits);
    if (id && isReservedRouteId(id)) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: id.slice(0, 128), reason: 'Reserved GPS route id' });
      continue;
    }
    if (!id || seen.has(id) || !week || week.length > 160 || !/^(?:\d+|arch:[A-Za-z0-9._:-]+|[A-Za-z][A-Za-z0-9._:-]*)$/.test(week) || !day || !/^[A-Za-z0-9]+$/.test(day) || !clean.points) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: routeIssueId(value, index), reason: 'Invalid or duplicate GPS route record' });
      continue;
    }
    const sessionId = safeMeta(value.sessionId, limits.maxIdLength);
    if (sessionId && id !== `route:${sessionId}`) {
      dropped++;
      addRouteIssue(issues, { kind: 'route', id: id.slice(0, 128), reason: 'GPS route session id does not match its record id' });
      continue;
    }
    const activationId = safeMeta(value.activationId) || 'legacy';
    const programId = safeMeta(value.programId);
    const localDate = safeMeta(value.localDate, 32);
    const startTs = Number(value.startTs);
    const updatedTs = Number(value.updatedTs);
    routeRecords.push(makeRouteRecord({
      id,
      sessionId: sessionId || undefined,
      activationId,
      programId: programId || undefined,
      week,
      day,
      localDate: localDate || undefined,
      startTs: Number.isFinite(startTs) && startTs > 0 ? startTs : undefined,
      updatedTs: Number.isFinite(updatedTs) && updatedTs > 0 ? updatedTs : undefined,
      legacyKey: safeMeta(value.legacyKey, limits.maxKeyLength) || undefined,
      quality: sanitizeGpsQuality(value.quality),
      coordinates: clean.points,
    }));
    seen.add(id);
    if (clean.invalid || clean.omitted) {
      dropped++;
      addRouteIssue(issues, {
        kind: 'route',
        id: id.slice(0, 128),
        reason: [
          clean.invalid ? `${clean.invalid} invalid GPS point${clean.invalid === 1 ? '' : 's'} ignored` : '',
          clean.omitted ? `${clean.omitted} point${clean.omitted === 1 ? '' : 's'} omitted at the route limit` : '',
        ].filter(Boolean).join('; '),
      });
    }
  }
  return { routeRecords, dropped, issues };
}

/** True when an envelope is newer than this app knows how to read. */
export function isUnsupportedExportVersion(parsed) {
  return parsed?.format === EXPORT_FORMAT
    && Number.isInteger(parsed.version)
    && parsed.version > EXPORT_VERSION;
}

/**
 * Wrap appState + routes in the versioned export envelope.
 *
 * Two versions travel with every file: `version` is the ENVELOPE shape (which
 * section this is), `schemaVersion` is the STATE shape the importer must migrate
 * from. They are deliberately separate — a v4 envelope can carry a v12 state,
 * and the migration chain, not the envelope, decides how to read it.
 *
 * `meta.routeRead` must come from the owner of a successful, complete route-store
 * read (currently buildCompleteBackup). Without that evidence, the envelope
 * explicitly records incomplete coverage and can never authorise a destructive
 * GPS replacement.
 *
 * @param {any} state
 * @param {Record<string, [number,number][]>|any[]} [routePayload]
 * @param {{ appVersion?: string, routeRead?: { complete: boolean, count: number }, activityStreams?: any[], streamRead?: { complete: boolean, count: number } }} [meta]
 */
export function wrapExport(state, routePayload = {}, meta = {}) {
  const recordInput = Array.isArray(routePayload) ? routePayload : [];
  const routeInput = Array.isArray(routePayload) ? {} : routePayload;
  const recordResult = sanitizeRouteRecords(recordInput);
  const routeResult = sanitizeRoutes(routeInput);
  const { routeRecords } = recordResult;
  const { routes } = routeResult;
  const streamInput = Array.isArray(meta.activityStreams) ? meta.activityStreams : [];
  const streamResult = sanitizeActivityStreams(streamInput);
  const streamRead = meta.streamRead;
  const streamComplete = !!streamRead
    && streamRead.complete === true
    && Number.isInteger(streamRead.count)
    && streamRead.count === streamInput.length
    && streamResult.streams.length === streamInput.length
    && streamResult.dropped === 0
    && streamResult.issues.length === 0;
  const recordCount = routeRecords.length;
  const routeCount = Object.keys(routes).length;
  const source = recordCount > 0 || routeCount === 0 ? 'records' : 'routes';
  const count = source === 'records' ? recordCount : routeCount;
  // Completeness is affirmative evidence from the caller's route-store read,
  // not an assumption from the sanitized payload. Any sanitizer drop, count
  // mismatch, missing read result or failed read makes the marker false.
  const read = meta.routeRead;
  const complete = !!read
    && read.complete === true
    && Number.isInteger(read.count)
    && read.count === count
    && recordResult.dropped === 0
    && routeResult.dropped === 0;
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    schemaVersion: Number.isInteger(state?.schemaVersion) ? state.schemaVersion : null,
    exportedAt: new Date().toISOString(),
    appVersion: meta.appVersion || null,
    state: stripDeviceLocalMapConsentForExport(state),
    routeRecords,
    routes,
    routeCoverage: {
      complete,
      source,
      count,
      reason: complete ? 'complete-route-read' : 'route-read-unverified',
    },
    activityStreams: streamResult.streams,
    activityStreamsCoverage: {
      complete: streamComplete,
      count: streamResult.streams.length,
      reason: streamComplete ? 'complete-stream-read' : 'stream-read-unverified',
    },
  };
}

/**
 * Parse an imported file into state + route payloads, accepting:
 *   • v4 envelope: rich routeRecords + GPS quality audit metadata
 *   • v3 envelope: rich routeRecords (same-day sessions preserved)
 *   • v2 envelope: legacy { "week_day": coordinates } route map
 *   • legacy: a raw appState object (has currentWeek + weeks) — no routes
 * Returns null when the payload isn't a recognisable openHybrid export or its
 * envelope version is newer than this app supports. Route repairs travel with
 * the parsed state so the import result can report omitted or changed tracks.
 *
 * `meta` carries the envelope's own facts (export date, app and schema version)
 * so the preview can state them without re-reading the file. A missing
 * schemaVersion is not a failure: the state's own version is the authority and
 * `migrateState` upgrades from any earlier one.
 * @param {any} parsed
 * @returns {{ state: any, routeRecords: any[], routes: Record<string, [number,number][]>, routeDrops?: Array<{kind:string,id:string,reason:string,count?:number}>, routeDropCount?: number, routeScope: { verified: boolean, source: 'records'|'routes'|'none', count: number, reason: string }, activityStreams: any[], activityStreamIssues: Array<{kind:string,id:string,reason:string,count?:number}>, activityStreamDropCount: number, activityStreamScope: { present: boolean, verified: boolean, complete: boolean, count: number, reason: string }, legacy: boolean, meta: { schemaVersion: number|null, appVersion: string|null, exportedAt: string|null, formatVersion: number|null } } | null}
 */
export function parseImport(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;

  // Versioned envelope. Sanitise both fields so malformed extras never reach DB.
  if (parsed.format === EXPORT_FORMAT && parsed.state && typeof parsed.state === 'object') {
    if (isUnsupportedExportVersion(parsed)) return null;
    if (!isAppState(parsed.state)) return null;
    const legacyRoutes = sanitizeRoutes(parsed.routes);
    const records = sanitizeRouteRecords(parsed.routeRecords);
    const routeDropCount = legacyRoutes.dropped + records.dropped;
    const streamFieldPresent = Object.hasOwn(parsed, 'activityStreams') && parsed.activityStreams !== undefined;
    const streamResult = sanitizeActivityStreams(parsed.activityStreams);
    const streamIssueCount = streamResult.dropped + streamResult.issues.length;
    const streamCoverage = parsed.activityStreamsCoverage;
    const streamCoverageComplete = !!streamCoverage && typeof streamCoverage === 'object'
      && !Array.isArray(streamCoverage)
      && streamCoverage.complete === true
      && Number.isInteger(streamCoverage.count)
      && streamCoverage.count === streamResult.streams.length;
    const streamVerified = streamFieldPresent && Array.isArray(parsed.activityStreams)
      && streamIssueCount === 0 && streamCoverageComplete;
    const streamScope = {
      present: streamFieldPresent,
      verified: streamVerified,
      complete: streamVerified && streamCoverage.complete === true,
      count: streamResult.streams.length,
      reason: !streamFieldPresent
        ? 'absent'
        : !Array.isArray(parsed.activityStreams)
          ? 'invalid-payload'
          : streamIssueCount
            ? 'stream-repairs'
            : !streamCoverageComplete ? 'missing-coverage' : 'complete-stream-read',
    };
    // Destructive GPS scope needs ALL of: a supported version, the fields that
    // version requires, exactly one non-empty payload, a complete coverage
    // marker whose count matches, and zero repairs. Historical state-only copies
    // were wrapped as empty v4 envelopes without this marker and therefore stay
    // in the preserve-routes path.
    const formatVersion = Number.isInteger(parsed.version) ? parsed.version : 0;
    const hasRouteRecords = Object.hasOwn(parsed, 'routeRecords');
    const hasRoutes = Object.hasOwn(parsed, 'routes');
    const richField = (formatVersion === 3 || formatVersion === 4)
      && hasRouteRecords && Array.isArray(parsed.routeRecords);
    const mapField = hasRoutes && parsed.routes && typeof parsed.routes === 'object' && !Array.isArray(parsed.routes);
    const recordCount = records.routeRecords.length;
    const mapCount = Object.keys(legacyRoutes.routes).length;
    const supportedVersion = formatVersion === 2 || formatVersion === 3 || formatVersion === 4;
    const coverage = parsed.routeCoverage;
    const coverageShape = !!coverage && typeof coverage === 'object' && !Array.isArray(coverage)
      && coverage.complete === true
      && (coverage.source === 'records' || coverage.source === 'routes')
      && Number.isInteger(coverage.count) && coverage.count >= 0;
    const ambiguous = recordCount > 0 && mapCount > 0;
    let shapeOk = false;
    /** @type {'records'|'routes'|'none'} */
    let expectedSource = 'none';
    if (formatVersion === 2) {
      // v2 is a legacy week/day map only.
      shapeOk = mapField && recordCount === 0;
      expectedSource = 'routes';
    } else if (formatVersion === 3) {
      // v3 is rich records only.
      shapeOk = richField && mapCount === 0;
      expectedSource = 'records';
    } else if (formatVersion === 4) {
      // v4 always carries both fields; exactly one may be populated.
      shapeOk = richField && mapField;
      expectedSource = recordCount > 0 ? 'records' : mapCount > 0 ? 'routes' : 'records';
    }
    const coverageMatches = coverageShape && coverage.source === expectedSource
      && coverage.count === (coverage.source === 'records' ? recordCount : mapCount);
    let reason = '';
    if (routeDropCount) reason = 'route-repairs';
    else if (!supportedVersion) reason = 'unsupported-version';
    else if (!coverageShape) reason = 'missing-coverage';
    else if (ambiguous) reason = 'ambiguous-payload';
    else if (!shapeOk) reason = 'incomplete-payload';
    else if (!coverageMatches) reason = 'coverage-mismatch';
    /** @type {{ verified: boolean, source: 'records'|'routes'|'none', count: number, reason: string }} */
    const routeScope = reason
      ? { verified: false, source: 'none', count: 0, reason }
      : {
          verified: true,
          source: expectedSource,
          count: expectedSource === 'records' ? recordCount : mapCount,
          reason: expectedSource === 'records' ? 'rich-records' : 'legacy-route-map',
        };
    return {
      state: parsed.state,
      routeRecords: records.routeRecords,
      routes: legacyRoutes.routes,
      routeDrops: [...legacyRoutes.issues, ...records.issues],
      routeDropCount,
      routeScope,
      activityStreams: streamResult.streams,
      activityStreamIssues: streamResult.issues,
      activityStreamDropCount: streamIssueCount,
      activityStreamScope: streamScope,
      legacy: false,
      meta: {
        schemaVersion: Number.isInteger(parsed.schemaVersion) ? parsed.schemaVersion : null,
        appVersion: typeof parsed.appVersion === 'string' && parsed.appVersion ? parsed.appVersion : null,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
        formatVersion: Number.isInteger(parsed.version) ? parsed.version : null,
      },
    };
  }

  // Legacy raw-appState export (pre-routes). Keep importing these verbatim.
  if (isAppState(parsed)) {
    return {
      state: parsed,
      routeRecords: [],
      routes: {},
      routeScope: { verified: false, source: 'none', count: 0, reason: 'legacy-state' },
      activityStreams: [],
      activityStreamIssues: [],
      activityStreamDropCount: 0,
      activityStreamScope: { present: false, verified: false, complete: false, count: 0, reason: 'legacy-state' },
      legacy: true,
      meta: {
        schemaVersion: Number.isInteger(parsed.schemaVersion) ? parsed.schemaVersion : null,
        appVersion: null,
        exportedAt: null,
        formatVersion: null,
      },
    };
  }
  return null;
}

/**
 * A recognisable state. `currentWeek` may legitimately be 0 or the string '0'
 * (a program that has not started), so this tests PRESENCE, not truthiness —
 * the old `o.currentWeek &&` refused a perfectly valid backup whose current
 * week happened to be zero. An EMPTY `weeks` map is allowed too: it is what a
 * freshly set-up device exports, and refusing it made "export, then import on
 * the new phone" fail for anyone who had not logged yet. Whether an empty state
 * may replace anything is the import UI's decision (Replace needs the word);
 * this function only answers "is this an openHybrid state at all?".
 */
function isAppState(o) {
  if (!o || typeof o !== 'object') return false;
  if (o.currentWeek == null) return false;
  return !!o.weeks && typeof o.weeks === 'object' && !Array.isArray(o.weeks);
}
