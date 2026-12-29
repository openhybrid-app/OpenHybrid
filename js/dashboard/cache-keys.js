// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 Phase B.1 — dependency-aware cache tokens
// -----------------------------------------------------------------------------
// The original production cache key serialised the entire app state with
// JSON.stringify on every model call. That is unnecessary and expensive once
// appState contains many archived weeks or imported recording metadata/GPS
// tracks. Two complementary paths now provide reliable invalidation:
//
// 1. Live app state (marked through the central state write/adopt hooks) uses
//    a small monotonic revision token. Repeated UI interactions that do not
//    change persisted state therefore hit the cache in O(1) without traversing
//    or serialising history.
// 2. Detached/plain state objects (tests, previews, benchmark fixtures) use a
//    dependency-scoped signature that hashes only inputs the dashboard models
//    can read, skipping large unrelated/GPS/photo fields. This preserves exact
//    content-addressed invalidation for callers that mutate cloned state
//    without going through the app persistence layer.
// =============================================================================

const managedRevisions = new WeakMap();
let revisionSequence = 0;

/**
 * Mark a live state object as changed. Every central persistence/adopt path
 * calls this synchronously; callers never need to pass a token manually.
 * @param {any} state
 * @returns {number}
 */
export function markDashboardStateChanged(state) {
  revisionSequence += 1;
  if (state && typeof state === 'object' && !Array.isArray(state)) {
    managedRevisions.set(state, revisionSequence);
  }
  return revisionSequence;
}

export function isManagedDashboardState(state) {
  return !!(state && typeof state === 'object' && !Array.isArray(state) && managedRevisions.has(state));
}

export function dashboardStateRevision(state) {
  return managedRevisions.get(state) || 0;
}

// Fields that the dashboard read models never consume. They can be huge
// (avatars, photos, plan revision snapshots) or unrelated share-card presets.
const SKIPPED_KEYS = new Set([
  'avatarDataUrl',
  'progressPhotos',
  'shareStudio',
  'planRevisions',
  'activityStreams',
  'routeRecords',
  'dashboardTiles',
  'profileSections',
  'streakFreezes',
  'hybridScore',
  '_hadStoredState',
  '_justOnboarded',
  'lastBackupAt',
  'backupNudgeDismissedAt',
]);
// Recording metadata is compact and used by accounting; large stream/track
// payloads that may be present in synthetic or legacy imports are not.
const HEAVY_KEYS = new Set([
  'stream', 'streams', 'streamData', 'sensorStream', 'raw', 'rawData', 'fit', 'fitData',
  'track', 'tracks', 'trackPoints', 'trackData', 'gps', 'gpsTrack', 'gpsData',
  'route', 'routes', 'routePoints', 'points', 'samples', 'latlng', 'latlngs', 'coordinates',
]);
const HEAVY_ARRAY_KEY = /(stream|track|route|gps|point|sample|latlng|coordinates|polyline)/i;

function dependencyReplacer(key, value) {
  if (key && SKIPPED_KEYS.has(key)) return undefined;
  if (key && HEAVY_KEYS.has(key)) return undefined;
  if (key && Array.isArray(value) && HEAVY_ARRAY_KEY.test(key)) return undefined;
  return value;
}

function hashString(text) {
  // Two independent 32-bit FNV-1a-style accumulators give a compact, stable
  // 64-bit-ish digest without allocating another large string.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Dependency-scoped content signature for detached states. Large unrelated
 * fields (GPS tracks, photos, avatars, share presets) never enter the string.
 * @param {any} state
 * @returns {string|null}
 */
export function dashboardDependencySignature(state) {
  if (!state || typeof state !== 'object') return null;
  try {
    const json = JSON.stringify(state, dependencyReplacer);
    return json ? hashString(json) : null;
  } catch {
    return null;
  }
}

/**
 * Compact state token used in dashboard cache keys.
 * Managed live state: cheap revision token. Detached state: dependency hash.
 * @param {any} state
 * @returns {string|null}
 */
export function dashboardStateToken(state) {
  if (!state || typeof state !== 'object') return null;
  if (managedRevisions.has(state)) return `m:${managedRevisions.get(state)}`;
  const signature = dashboardDependencySignature(state);
  return signature ? `d:${signature}` : null;
}

/** Test/diagnostic helper: number of times the global revision advanced. */
export function dashboardRevisionSequence() {
  return revisionSequence;
}
