// @ts-check
// =============================================================================
// VERSIONED BACKUP RETENTION
//
// Retention is a pure set operation over positively identified OpenHybrid
// backup filenames. A single automatic backup can occupy a daily, weekly and
// monthly retention slot at once: we keep the newest backup of the latest N
// distinct days, of the latest N ISO weeks, and of the latest N calendar
// months. Files that are not the newest in any kept period are deleted only
// after a newer backup has been written and verified.
//
// Manual and protected backups are never deleted automatically, and unrelated
// remote files are never candidates regardless of their name.
// =============================================================================

export const RETENTION_DEFAULTS = Object.freeze({ daily: 7, weekly: 4, monthly: 12 });
export const RETENTION_LIMITS = Object.freeze({ daily: 1, weekly: 1, monthly: 1, maximum: 365 });

const REMOTE_NAME = /^openhybrid-(auto|manual|protected)-(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z(?:-([1-9][0-9]{0,5}))?\.ohb$/;

function pad(n) { return String(n).padStart(2, '0'); }

/** UTC ISO timestamp token used in remote filenames, e.g. 2026-12-21T084200Z. */
export function backupTimestampToken(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/**
 * Generate a safe remote backup filename. `kind` is 'auto' (managed by
 * retention), 'manual' (never auto-deleted) or 'protected'.
 * @param {{ kind?: 'auto'|'manual'|'protected', now?: Date }} [options]
 */
export function remoteBackupFilename({ kind = 'auto', now = new Date() } = {}) {
  const safeKind = kind === 'manual' || kind === 'protected' ? kind : 'auto';
  return `openhybrid-${safeKind}-${backupTimestampToken(now)}.ohb`;
}

/** Add a numeric suffix if the chosen second already exists in the folder. */
export function disambiguateBackupFilename(name, existingNames = []) {
  const existing = new Set((Array.isArray(existingNames) ? existingNames : []).filter((item) => typeof item === 'string'));
  if (!existing.has(name)) return name;
  const match = /^(openhybrid-(?:auto|manual|protected)-\d{4}-\d{2}-\d{2}T\d{6}Z)(?:-[1-9][0-9]{0,5})?(\.ohb)$/.exec(name);
  if (!match) return null;
  for (let i = 2; i < 100000; i += 1) {
    const candidate = `${match[1]}-${i}${match[2]}`;
    if (!existing.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Parse a remote filename. Only exact openHybrid backup names are positively
 * identified; everything else returns null and can never be deleted.
 * @param {unknown} name
 */
export function parseRemoteBackupName(name) {
  if (typeof name !== 'string' || !name || name.length > 128 || name.includes('/') || name.includes('\\') || name.includes('..')) return null;
  const match = REMOTE_NAME.exec(name);
  if (!match) return null;
  const [, kind, year, month, day, hour, minute, second, suffix] = match;
  const y = Number(year), mo = Number(month), d = Number(day);
  const hh = Number(hour), mm = Number(minute), ss = Number(second);
  if (y < 2000 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
  const timestamp = Date.UTC(y, mo - 1, d, hh, mm, ss);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  const dateKey = `${year}-${month}-${day}`;
  return {
    name,
    kind,
    managed: kind === 'auto',
    protected: kind !== 'auto',
    timestamp,
    at: date,
    dateKey,
    monthKey: `${year}-${month}`,
    weekKey: isoWeekKey(date),
    suffix: suffix ? Number(suffix) : 1,
  };
}

/** ISO-8601 week key (Monday start, week 1 contains the first Thursday). */
export function isoWeekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad(week)}`;
}

/** Normalize retention settings, clamping to safe bounds and defaults. */
export function normalizeRetentionSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const clamp = (value, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.min(RETENTION_LIMITS.maximum, Math.max(1, Math.trunc(n)));
  };
  return {
    daily: clamp(source.daily, RETENTION_DEFAULTS.daily),
    weekly: clamp(source.weekly, RETENTION_DEFAULTS.weekly),
    monthly: clamp(source.monthly, RETENTION_DEFAULTS.monthly),
  };
}

/**
 * Select positively identified automatic backups that fall outside all kept
 * daily/weekly/monthly periods. Never returns manual/protected/unrelated names.
 *
 * @param {string[]} names
 * @param {{ daily?: number, weekly?: number, monthly?: number }} [settings]
 * @returns {{ keep: string[], delete: string[], protected: string[], ignored: string[], counts: { managed: number, keep: number, delete: number, protected: number } }}
 */
export function planRetention(names, settings = {}) {
  const limits = normalizeRetentionSettings(settings);
  const identified = [];
  const keepSet = new Set();
  const protectedNames = [];
  const ignored = [];
  for (const name of Array.isArray(names) ? names : []) {
    const parsed = parseRemoteBackupName(name);
    if (!parsed) { ignored.push(String(name)); continue; }
    if (!parsed.managed) { protectedNames.push(parsed.name); keepSet.add(parsed.name); continue; }
    identified.push(parsed);
  }
  identified.sort((a, b) => b.timestamp - a.timestamp || b.suffix - a.suffix || a.name.localeCompare(b.name));

  const keepNewestFor = (keyField, limit) => {
    const seen = new Set();
    for (const entry of identified) {
      if (seen.size >= limit) break;
      const key = entry[keyField];
      if (seen.has(key)) continue;
      seen.add(key);
      keepSet.add(entry.name);
    }
  };
  keepNewestFor('dateKey', limits.daily);
  keepNewestFor('weekKey', limits.weekly);
  keepNewestFor('monthKey', limits.monthly);

  // Also always keep at least the newest managed backup even if a clock moved
  // backwards or a single file sits outside every period.
  if (identified.length) keepSet.add(identified[0].name);

  const keep = identified.filter((entry) => keepSet.has(entry.name)).map((entry) => entry.name);
  const toDelete = identified.filter((entry) => !keepSet.has(entry.name)).map((entry) => entry.name);
  return {
    keep,
    delete: toDelete,
    protected: protectedNames,
    ignored,
    counts: {
      managed: identified.length,
      keep: keep.length,
      delete: toDelete.length,
      protected: protectedNames.length,
    },
  };
}

/** Describe the deletion plan for a confirmation dialog / status line. */
export function describeRetentionPlan(plan, limits = RETENTION_DEFAULTS) {
  if (!plan || !plan.delete?.length) return 'No older automatic backups need to be removed.';
  const normalized = normalizeRetentionSettings(limits);
  return `${plan.delete.length} older automatic backup${plan.delete.length === 1 ? '' : 's'} will be removed after the new backup is verified (keeping the latest ${normalized.daily} daily, ${normalized.weekly} weekly and ${normalized.monthly} monthly backups). Manual and protected backups are never removed.`;
}

/**
 * Retention for Android SAF folder-style names (chronicle copies), used by the
 * Android AutoBackupBridge to mirror the same multi-period policy. Names are
 * `openhybrid-auto-YYYY-MM-DD.ohb` (daily copy) and no longer need separate
 * week files because a single dated file is retained by all applicable periods.
 */
export function planDatedRetention(names, settings = {}) {
  const limits = normalizeRetentionSettings(settings);
  const dailyRe = /^openhybrid-auto-(\d{4})-(\d{2})-(\d{2})\.ohb$/;
  const identified = [];
  for (const name of Array.isArray(names) ? names : []) {
    if (typeof name !== 'string') continue;
    const m = dailyRe.exec(name);
    if (!m) continue;
    const timestamp = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) continue;
    identified.push({ name, timestamp, dateKey: `${m[1]}-${m[2]}-${m[3]}`, weekKey: isoWeekKey(d), monthKey: `${m[1]}-${m[2]}` });
  }
  identified.sort((a, b) => b.timestamp - a.timestamp || a.name.localeCompare(b.name));
  const keep = new Set();
  const keepNewestFor = (keyField, limit) => {
    const seen = new Set();
    for (const entry of identified) {
      if (seen.size >= limit) break;
      if (seen.has(entry[keyField])) continue;
      seen.add(entry[keyField]);
      keep.add(entry.name);
    }
  };
  keepNewestFor('dateKey', limits.daily);
  keepNewestFor('weekKey', limits.weekly);
  keepNewestFor('monthKey', limits.monthly);
  if (identified.length) keep.add(identified[0].name);
  return identified.filter((entry) => !keep.has(entry.name)).map((entry) => entry.name);
}
