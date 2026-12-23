// @ts-check
// =============================================================================
// DEMO SEEDING (js/demo/seed.js)
//
// Writes the deterministic sample athlete into the ISOLATED demo namespace and
// seeds its synthetic GPS routes and progress photos into the demo IndexedDB.
// Runs before the normal state loader. A failure leaves the demo uninitialised
// instead of letting the real app boot against the visitor's genuine data.
// =============================================================================
import { isDemoActive, clearDemoData, cleanupOrphanDemoNamespaces } from './isolation.js';
import {
  buildDemoState, buildDemoRouteRecords, stripDemoGeneratorMeta,
  DEMO_ATHLETE_NAME,
} from './dataset.js';
import { replaceRouteRecords, putPhotoBlob } from '../db.js';
import { addDaysISO, localDayKey, todayKey } from '../dates.js';

const STATE_KEY = 'hybrid_engine_v2_state';
const SAVED_AT_KEY = STATE_KEY + '_saved_at';

function readStoredDemoState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (!parsed._demoMeta || parsed._demoMeta.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function tinyFallbackPngBytes() {
  // 1×1 warm paper pixel; only used when canvas encoding is unavailable.
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Generate a deterministic, clearly synthetic progress-photo image entirely
 * in the browser. No real photos or external assets are used.
 * @param {string} label
 * @param {number} index
 */
async function makeDemoPhotoBlob(label, index) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return new Blob([tinyFallbackPngBytes()], { type: 'image/png' });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Blob([tinyFallbackPngBytes()], { type: 'image/png' });
  const token = (name, fallback) => {
    try {
      const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return value || fallback;
    } catch { return fallback; }
  };
  const grad = ctx.createLinearGradient(0, 0, 360, 480);
  grad.addColorStop(0, token('--surface-2', 'gainsboro'));
  grad.addColorStop(1, token('--surface-3', 'lightgray'));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 360, 480);
  // Abstract warm silhouette block — intentionally not a person or real photo.
  ctx.fillStyle = token('--accent', 'teal');
  ctx.beginPath();
  ctx.roundRect(70, 160, 220, 220, 28);
  ctx.fill();
  ctx.fillStyle = token('--surface-1', 'darkslategray');
  ctx.beginPath();
  ctx.roundRect(70, 160, 220, 74, 28);
  ctx.fill();
  ctx.fillStyle = token('--text', 'white');
  ctx.font = '700 26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('openHybrid demo', 92, 208);
  ctx.font = '500 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(label, 92, 238);
  ctx.fillStyle = token('--text-2', 'darkgray');
  ctx.font = '600 14px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('Synthetic progress image · not a real photo', 48, 430);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || new Blob([tinyFallbackPngBytes()], { type: 'image/png' })), 'image/jpeg', 0.82);
    } catch {
      resolve(new Blob([tinyFallbackPngBytes()], { type: 'image/png' }));
    }
  });
}

async function seedDemoPhotos(today) {
  const dates = [
    { date: addDaysISO(today, -42), note: 'Start of the strength block — demo snapshot' },
    { date: addDaysISO(today, -7), note: 'Week 12 check-in — demo snapshot' },
  ];
  const photos = [];
  for (let i = 0; i < dates.length; i += 1) {
    const info = dates[i];
    const blob = await makeDemoPhotoBlob(info.note || 'Progress snapshot', i);
    const id = `photo:${info.date}`;
    const stored = await putPhotoBlob(id, blob);
    if (!stored) continue;
    photos.push({
      date: info.date,
      note: info.note,
      width: 360,
      height: 480,
      bytes: blob.size || 0,
      updatedAt: Date.parse(`${info.date}T12:00:00Z`),
    });
  }
  return photos;
}

/**
 * Ensure the isolated demo namespace contains a complete, current dataset.
 * Never reads or writes real (unprefixed) storage; outside demo mode it is a
 * no-op.
 *
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ ok: boolean, seeded: boolean, reason?: string, athlete?: string }>}
 */
export async function ensureDemoData(options = {}) {
  if (!isDemoActive()) return { ok: false, seeded: false, reason: 'not-demo' };
  // Reclaim namespaces abandoned by closed tabs before adding another sample
  // payload, keeping real storage untouched and localStorage quota available.
  try { await cleanupOrphanDemoNamespaces(undefined, { nowMs: Date.now() }); } catch { /* best-effort */ }
  const now = options.now instanceof Date ? options.now : new Date();
  const today = localDayKey(now) || todayKey();
  const existing = readStoredDemoState();
  if (existing && existing._demoMeta?.generatedForDate === today
      && existing.activeProgramId && existing.weeks && Object.keys(existing.weeks).length > 0) {
    return { ok: true, seeded: false, athlete: DEMO_ATHLETE_NAME };
  }
  try {
    // Stale prior-day demo or corrupt root: clear ONLY the demo namespace.
    if (existing || localStorage.getItem(STATE_KEY) || localStorage.getItem(STATE_KEY + '_backup')) {
      await clearDemoData();
    }
    const photos = await seedDemoPhotos(today);
    const rawState = buildDemoState({ now, photos });
    const routeRecords = buildDemoRouteRecords(rawState);
    const routesResult = /** @type {any} */ (await replaceRouteRecords(routeRecords));
    if (!routesResult || routesResult.ok !== true) {
      return { ok: false, seeded: false, reason: 'route-seed-failed' };
    }
    const state = stripDemoGeneratorMeta(rawState);
    // Preserve the meta block for stale-day detection, but never the generator's
    // transient run hints.
    state._demoMeta = {
      version: 1,
      generatedForDate: today,
      athlete: DEMO_ATHLETE_NAME,
      activationId: state.activeActivationId,
    };
    const json = JSON.stringify(state);
    localStorage.setItem(STATE_KEY, json);
    try { localStorage.setItem(SAVED_AT_KEY, now.toISOString()); } catch { /* tie-breaker only */ }
    return { ok: true, seeded: true, athlete: DEMO_ATHLETE_NAME };
  } catch (error) {
    // Fail closed: remove any partial demo state so the app never runs on a
    // half-seeded dataset (and never falls back to real storage).
    try { await clearDemoData(); } catch { /* best-effort */ }
    return {
      ok: false,
      seeded: false,
      reason: error instanceof Error ? error.message.slice(0, 120) : 'seed-failed',
    };
  }
}
