// @ts-check
// =============================================================================
// CONNECTED SERVICES, PROVIDER DETAILS, ACTIVITY MATCHING & DIAGNOSTICS VIEWS
//
// Redesigned 2026-12-16 for progressive disclosure using the Settings Studio
// primitives. The primary Connected services leaf is a short list of services
// and destinations; dedicated detail pages own provider controls, matching and
// diagnostics. Credentials are never rendered back to the page.
// =============================================================================
import { settingsGroup, settingsRow, dangerRow, numberControl, escapeHTML as esc } from '../settings/components.js';
import { formatGroupedInteger } from '../settings/numeric.js';
import { icon } from '../ui/icons.js';
import { HEALTH_FIELDS, normalizeSyncFields } from './health-fields.js';
import { getGarminBridgeAvailability } from './garmin-bridge.js';
import { isHealthBridgeAvailable } from './health-bridge.js';
import {
  buildConnectedDiagnostics, describeProviderError, sanitizeDiagnosticsExport,
} from './connected-diagnostics.js';
import { formatHealthValue } from './health-sources.js';
import { buildActivityHistory } from '../activities/model.js';
import { todayKey } from '../dates.js';
import { formatRunDistance } from '../workout/run-units.js';
import { buildGarminSyncStatusModel } from './garmin-sync.js';

function formatWhen(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) return '';
  try {
    return new Date(value).toLocaleString(undefined, {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    });
  } catch { return ''; }
}

function formatDateTime(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) return '';
  try {
    return new Date(value).toLocaleString(undefined, {
      weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    });
  } catch { return ''; }
}

function formatDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return '';
  try {
    return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
      weekday: 'short', day: 'numeric', month: 'short',
    });
  } catch { return date; }
}

function relativeAge(date, today = todayKey()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return '';
  const a = Date.parse(`${date}T12:00:00Z`);
  const b = Date.parse(`${today}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
  const days = Math.max(0, Math.round((b - a) / 86400000));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  return formatDate(date);
}

function sourceBadge(source) {
  if (source === 'garmin') return 'Garmin Connect';
  if (source === 'health-connect') return 'Health Connect';
  return '';
}

function formatDuration(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return '';
  const minutes = Math.round(n / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function activityTypeLabel(type) {
  const labels = {
    running: 'Run', trail_running: 'Trail run', cycling: 'Ride', walking: 'Walk',
    strength_training: 'Strength', hiit: 'HIIT', motocross: 'Motocross', other: 'Activity',
  };
  return labels[String(type || '')] || String(type || 'Activity').replace(/_/g, ' ');
}

function garminFieldValue(field, row) {
  if (row == null || row.latestValue == null) return '—';
  const value = Number(row.latestValue);
  if (!Number.isFinite(value)) return '—';
  if (field === 'sleep') return `${value.toFixed(1)} h`;
  if (field === 'steps') return Math.round(value).toLocaleString('en-AU');
  if (field === 'distance') return `${value.toFixed(2)} km`;
  if (field === 'weight') return `${value.toFixed(1)} kg`;
  if (field === 'bodyFat' || field === 'spo2') return `${Math.round(value)}%`;
  if (field === 'restingHR') return `${Math.round(value)} bpm`;
  if (field === 'hrv') return `${Math.round(value)} ms`;
  if (field === 'vo2max') return value.toFixed(1);
  if (field === 'activeCalories' || field === 'totalCalories') return `${Math.round(value)} kcal`;
  if (field === 'intensityMinutes') return `${Math.round(value)} min`;
  if (field === 'sleepScore' || field === 'stress' || field === 'bodyBattery') return `${Math.round(value)}`;
  if (field === 'sleepStages') return 'Stages saved';
  return String(Math.round(value * 10) / 10);
}

function latestGarminField(diag, fieldId) {
  return (diag.providers.garmin.healthFields || []).find((field) => field.id === fieldId) || null;
}

const KEY_GARMIN_METRICS = [
  ['hrv', 'HRV'],
  ['restingHR', 'Resting heart rate'],
  ['sleep', 'Sleep'],
  ['bodyBattery', 'Body Battery'],
  ['steps', 'Steps'],
  ['stress', 'Stress'],
];

function garminMetricsHTML(diag) {
  const rows = KEY_GARMIN_METRICS.map(([id, label]) => {
    const field = latestGarminField(diag, id);
    const value = field && field.readings > 0 ? garminFieldValue(id, field) : 'No Garmin data yet';
    const meta = field && field.latestDate
      ? `${relativeAge(field.latestDate)}${field.error ? ' · last read failed' : ''}`
      : (field?.error ? 'Last read failed' : 'Not received');
    return `<div class="cs-metric${field && field.readings > 0 ? '' : ' is-empty'}">
      <span class="cs-metric__label">${esc(label)}</span>
      <span class="cs-metric__value">${esc(value)}</span>
      <span class="cs-metric__meta">${esc(meta)}</span>
    </div>`;
  }).join('');
  return `<div class="cs-metric-grid cs-metric-grid--compact" aria-label="Latest Garmin health metrics">${rows}</div>`;
}

function garminStatus(state) {
  const g = state?.garmin || {};
  const configured = g.configured === true || g.connected === true;
  if (g.lastError) {
    return {
      key: 'warn', label: configured ? 'Needs attention' : 'Not connected',
      copy: describeProviderError(g.lastError),
    };
  }
  if (g.connected && configured) {
    return { key: 'ok', label: 'Connected', copy: g.lastSync ? `Last sync ${formatWhen(g.lastSync)}` : 'Ready to sync' };
  }
  if (configured) return { key: 'warn', label: 'Key saved', copy: 'Sync to pull your Garmin health and activities.' };
  return { key: 'off', label: 'Not connected', copy: 'Add your own Garmin Connect Personal API key.' };
}

function garminConnected(state) {
  const g = state?.garmin || {};
  return g.connected === true || g.configured === true;
}

function connectedDiag(state) {
  return buildConnectedDiagnostics(state, {
    todayISO: todayKey(),
    garminBridge: { availability: getGarminBridgeAvailability(), ok: null },
    healthConnectAvailable: isHealthBridgeAvailable(),
    healthConnectAvailability: isHealthBridgeAvailable() ? 'AVAILABLE' : 'NOT_SUPPORTED',
    healthConnectBackground: state?.healthConnect?.background || {},
  });
}

function matchingCounts(state) {
  const meta = state?.garmin?.activities && typeof state.garmin.activities === 'object' ? state.garmin.activities : {};
  const values = Object.values(meta);
  return {
    review: values.filter((item) => item?.state === 'needs-review').length,
    deleted: values.filter((item) => item?.sourceDeleted === true || item?.state === 'source-deleted').length,
    ignored: values.filter((item) => item?.state === 'ignored').length,
    errors: values.filter((item) => item?.state === 'error').length,
  };
}

function importedCount(state) {
  try {
    return buildActivityHistory(state).filter((row) => row && row.origin === 'imported').length;
  } catch { return 0; }
}

/* --------------------------------------------------------------------------
   PRIMARY CONNECTED SERVICES PAGE (concise service list)
   -------------------------------------------------------------------------- */
export function renderConnectedServicesBody(state) {
  const diag = connectedDiag(state);
  const gStatus = garminStatus(state);
  const g = state?.garmin || {};
  const hc = state?.healthConnect || {};
  const hcConnected = hc.connected === true;
  const hcSelected = Object.values(normalizeSyncFields(hc.syncFields)).filter(Boolean).length;
  const counts = matchingCounts(state);
  const imported = importedCount(state);
  const garminAvailability = getGarminBridgeAvailability();
  const healthAvailable = isHealthBridgeAvailable();
  const garminPlatform = garminAvailability === 'DISABLED' ? 'Not enabled in this build' : 'Android app only';
  const garminSummary = gStatus.key === 'ok'
    ? `Connected${g.lastSync ? ` · Synced ${formatWhen(g.lastSync)}` : ''}`
    : garminAvailability !== 'AVAILABLE'
      ? (gStatus.key === 'warn' ? `${gStatus.label} · ${garminPlatform}` : `Not connected · ${garminPlatform}`)
      : gStatus.key === 'warn'
        ? gStatus.label
        : 'Not connected';
  const hcSummary = hcConnected
    ? `Connected${hc.lastSync ? ` · Synced ${formatWhen(hc.lastSync)}` : ''}`
    : healthAvailable ? 'Not connected' : 'Not connected · Android app only';
  const matchSummary = counts.review
    ? `${counts.review} activit${counts.review === 1 ? 'y needs' : 'ies need'} review`
    : counts.errors
      ? `${counts.errors} sync issue${counts.errors === 1 ? '' : 's'} to check`
      : 'All caught up';
  const preferred = state?.settings?.healthSourcePriority === 'health-connect' ? 'Health Connect' : 'Garmin Connect';
  const services = settingsGroup({
    label: 'Services',
    id: 'connectedServiceRows',
    rows: [
      settingsRow({
        id: 'garminConnectRow', label: 'Garmin Connect', icon: 'activity', tone: 'teal',
        summary: garminSummary, nav: true, action: 'open-settings-page', context: 'connections.garmin',
        ariaLabel: `Garmin Connect: ${garminSummary}`,
      }),
      settingsRow({
        id: 'healthConnectRow', label: 'Health Connect', icon: 'heart', tone: 'green',
        summary: hcSummary, nav: true, action: 'open-settings-page', context: 'connections.health-connect',
        ariaLabel: `Health Connect: ${hcSummary}`,
      }),
      settingsRow({
        id: 'activityMatchingRow', label: 'Activity matching', icon: 'check', tone: counts.review || counts.errors ? 'orange' : 'slate',
        summary: matchSummary, nav: true, action: 'open-settings-page', context: 'connections.matching',
        ariaLabel: `Activity matching: ${matchSummary}`,
      }),
    ],
  });
  const files = settingsGroup({
    label: 'Activities',
    id: 'connectedActivityRows',
    rows: [
      settingsRow({
        label: 'Import activity file', icon: 'download', tone: 'blue',
        summary: 'Garmin · Wahoo · Coros · Zwift · .fit', nav: true, action: 'import-fit-files',
        ariaLabel: 'Import activity file',
      }),
      settingsRow({
        label: 'Imported activities', icon: 'calendar', tone: 'slate',
        summary: imported ? `${imported} record${imported === 1 ? '' : 's'} · view in History` : 'No imported activities yet',
        nav: true, action: 'open-activities',
        ariaLabel: `Imported activities: ${imported ? `${imported} records` : 'none yet'}`,
      }),
    ],
  });
  const data = settingsGroup({
    label: 'Data',
    id: 'connectedDataRows',
    rows: [
      settingsRow({
        label: 'Data sources & diagnostics', icon: 'info', tone: 'teal',
        summary: `${preferred} preferred · field availability · export`, nav: true,
        action: 'open-settings-page', context: 'connections.diagnostics',
        ariaLabel: 'Data sources and diagnostics',
      }),
    ],
    footnote: 'Data stays on this phone. Garmin credentials are encrypted on-device and never appear in backups, exports or diagnostics.',
  });
  return `${services}${files}${data}
    <input type="file" id="settingsFitFiles" aria-label="Choose FIT activity files" accept=".fit" multiple class="hidden-input">`;
}

/* --------------------------------------------------------------------------
   GARMIN CONNECT DETAIL
   -------------------------------------------------------------------------- */
function garminSetupForm(configured) {
  return `<div class="cs-setup" id="garminSetup">
    <label class="cs-field" for="garminApiKeyInput">
      <span class="cs-field__label">${configured ? 'Replace Personal API key' : 'Personal API key'}</span>
      <input id="garminApiKeyInput" class="s-input cs-input" type="password" inputmode="text"
        autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="512"
        placeholder="Paste your Garmin Personal API key" aria-describedby="garminKeyHelp">
    </label>
    <p class="cs-help" id="garminKeyHelp">Create a key in Garmin Connect on the web. It is stored encrypted on this phone and is never shown again, included in backups or added to diagnostics.</p>
    <div class="cs-actions">
      <button type="button" class="cs-primary" id="garminConnectBtn" data-action="garmin-connect">${configured ? 'Save new key' : 'Connect Garmin'}</button>
      <a class="cs-link" href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener noreferrer">Open Garmin Connect keys <span aria-hidden="true">↗</span></a>
    </div>
  </div>`;
}

export function renderGarminDetailBody(state) {
  const availability = getGarminBridgeAvailability();
  if (availability !== 'AVAILABLE') {
    const disabled = availability === 'DISABLED';
    return `${settingsGroup({
      label: 'Connection',
      id: 'garminConnect',
      rows: [settingsRow({
        label: 'Garmin Connect', icon: 'activity', tone: 'teal',
        summary: disabled ? 'Not enabled in this build' : 'Android app only',
        footnote: disabled
          ? 'This build does not include the personal Garmin Personal API bridge. No Garmin credentials or data are handled here.'
          : 'Garmin Connect sync runs in the openHybrid Android app using your own Personal API key. This browser cannot connect, sync or import Garmin data.',
      })],
      footnote: disabled
        ? 'Choose an Android build with the Garmin bridge enabled to sync Garmin health and activities.'
        : 'Other on-device data and FIT imports remain available in this browser.',
    })}
    ${settingsGroup({
      label: 'Data',
      id: 'garminUnavailableData',
      rows: [settingsRow({
        label: 'Data sources & diagnostics', icon: 'info', tone: 'teal',
        summary: 'Field availability · export', nav: true,
        action: 'open-settings-page', context: 'connections.diagnostics',
      })],
    })}`;
  }
  const diag = connectedDiag(state);
  const g = state?.garmin || {};
  const status = garminStatus(state);
  const configured = garminConnected(state);
  const lastError = typeof g.lastError === 'string' && g.lastError
    ? `<p class="cs-error" role="alert" id="garminErrorCopy">${esc(describeProviderError(g.lastError))}</p>` : '';
  const syncStatus = buildGarminSyncStatusModel(state, { now: Date.now() });
  const syncCopy = g.lastError ? '' : [syncStatus.label, syncStatus.copy].filter(Boolean).join(' · ');
  const syncLine = syncCopy
    ? `<p class="cs-sync-status" id="garminSyncStatus" data-state="${esc(syncStatus.key)}" role="status">${esc(syncCopy)}</p>`
    : '';
  const headCopy = g.lastError ? 'Review the connection issue below, then sync again.' : status.copy;
  const statusHead = `<div class="cs-status-head" id="garminProviderCard" data-state="${esc(status.key)}">
    <span class="cs-dot cs-dot--${esc(status.key)}" aria-hidden="true"></span>
    <div class="cs-status-head__copy">
      <strong id="garminStatusLabel">${esc(status.label)}</strong>
      <small id="garminStatusCopy">${esc(headCopy)}</small>
    </div>
    ${configured
      ? '<button type="button" class="cs-primary" data-action="garmin-sync-now">Sync now</button>'
      : ''}
  </div>`;
  const connectionRows = configured
    ? [
      `${statusHead}${syncLine}${lastError}`,
      settingsRow({
        label: 'Historical import', icon: 'download', tone: 'blue',
        summary: 'Import up to 12 months', action: 'garmin-import-history', nav: true,
      }),
    ]
    : [`${statusHead}${syncLine}`, garminSetupForm(false)];
  const connection = settingsGroup({ label: 'Connection', id: 'garminConnect', rows: connectionRows });
  const scopeRows = [
    garminToggleRow(g, 'health', 'Health summaries', 'Daily sleep, HRV, resting heart rate, steps and other supported fields.'),
    garminToggleRow(g, 'activities', 'Garmin activities', 'Runs, rides, F45 and other recordings import their original FIT file; strength recordings enrich matching workouts once.'),
  ];
  const measurementSection = `<section class="s-group" id="garminMeasurements" aria-labelledby="garminMeasurementsTitle">
    <h2 class="s-group__label" id="garminMeasurementsTitle">Available measurements</h2>
    <div class="s-group__card cs-measure-card">${garminMetricsHTML(diag)}</div>
  </section>`;
  const credential = configured
    ? `<details class="cs-advanced" id="garminCredentialManage">
        <summary>Credential management</summary>
        <div class="cs-advanced__body">
          <p class="cs-help">Your Personal API key is stored encrypted on this phone only. It expires on the schedule you chose in Garmin Connect; save a new key here to replace it.</p>
          ${garminSetupForm(true)}
        </div>
      </details>`
    : '';
  const manage = settingsGroup({
    label: 'Manage data',
    id: 'garminManage',
    rows: [
      settingsRow({
        label: 'Stored health data', icon: 'heart', tone: 'red',
        summary: diag.providers.garmin.storedDays
          ? `${diag.providers.garmin.storedDays} day${diag.providers.garmin.storedDays === 1 ? '' : 's'}${g.historyFrom ? ` · from ${formatDate(g.historyFrom)}` : ''}`
          : 'No Garmin days stored',
        footnote: 'Bounded daily summaries stay on this phone. Imported activity recordings live in the same local activity history as FIT imports.',
        control: diag.providers.garmin.storedDays
          ? '<button type="button" class="s-action" data-action="garmin-delete-health-data">Delete</button>'
          : '',
      }),
      settingsRow({
        label: 'Activity matching', icon: 'check', tone: 'slate',
        summary: (() => { const c = matchingCounts(state); return c.review ? `${c.review} need review` : c.errors ? `${c.errors} sync issue${c.errors === 1 ? '' : 's'}` : 'All caught up'; })(),
        nav: true, action: 'open-settings-page', context: 'connections.matching',
      }),
    ],
    footnote: 'Garmin strength recordings enrich an OpenHybrid workout with heart rate, sensor streams and training effect — they never overwrite logged sets, order, RIR/RPE or progression.',
  });
  return `${connection}
    ${settingsGroup({ label: 'Sync scope', id: 'garminScope', rows: scopeRows, footnote: 'Health summaries and Garmin activities sync independently.' })}
    ${measurementSection}
    ${credential}
    ${manage}
    ${configured ? settingsGroup({
      label: 'Connection management',
      id: 'garminConnectionManage',
      rows: [settingsRow({
        label: 'Disconnect Garmin Connect', icon: 'activity', tone: 'slate',
        footnote: 'Removes the saved API key and cached token from this phone. Stored Garmin health readings and imported activities stay until you delete them separately.',
        control: '<button type="button" class="s-action s-action--danger" data-action="garmin-disconnect" aria-label="Disconnect Garmin Connect">Disconnect</button>',
      })],
    }) : ''}`;
}

function garminToggleRow(g, key, label, description) {
  const checked = key === 'health' ? g.syncHealth !== false : g.syncActivities !== false;
  return settingsRow({
    label, icon: key === 'health' ? 'heart' : 'activity', tone: key === 'health' ? 'red' : 'blue',
    footnote: description,
    control: `<label class="s-switch">
      <input type="checkbox" data-garmin-sync-toggle="${key}" ${checked ? 'checked' : ''} aria-label="${esc(label)}">
      <span class="s-switch__track"></span>
    </label>`,
  });
}

/* --------------------------------------------------------------------------
   HEALTH CONNECT DETAIL
   -------------------------------------------------------------------------- */
function healthConnectReceivedHTML(diag) {
  const fields = diag.providers.healthConnect.healthFields || [];
  const grid = fields.map((field) => {
    const value = field.latestValue != null
      ? (field.id === 'steps' ? Math.round(Number(field.latestValue)).toLocaleString('en-AU')
        : field.id === 'sleep' ? `${Number(field.latestValue).toFixed(1)} h`
          : field.id === 'hrv' ? `${Math.round(Number(field.latestValue))} ms`
            : `${Math.round(Number(field.latestValue))} bpm`)
      : 'No readings yet';
    const source = field.latestDate ? relativeAge(field.latestDate) : (field.permission === 'denied' ? 'Permission needed' : field.connected ? 'Not received' : 'Not connected');
    return `<div class="cs-metric${field.latestValue != null ? '' : ' is-empty'}">
      <span class="cs-metric__label">${esc(field.label)}</span>
      <span class="cs-metric__value">${esc(value)}</span>
      <span class="cs-metric__meta">${esc(source)}</span>
    </div>`;
  }).join('');
  return `<details class="cs-advanced" id="hcLatestReadings">
    <summary>Latest readings</summary>
    <div class="cs-advanced__body"><div class="cs-metric-grid cs-metric-grid--compact" aria-label="Latest Health Connect health metrics">${grid}</div></div>
  </details>`;
}

export function renderHealthConnectDetailBody(state) {
  const diag = connectedDiag(state);
  const hc = state?.healthConnect || {};
  const connected = hc.connected === true;
  const available = isHealthBridgeAvailable();
  const norm = normalizeSyncFields(hc.syncFields);
  const fieldStatus = hc.fieldStatus || {};
  const backgrounds = hc.background || {};
  const storedTotal = diag.providers.healthConnect.healthFields.reduce((sum, field) => sum + (Number(field.readings) || 0), 0);
  const bgText = backgrounds.syncedAt
    ? `Background check ${formatWhen(Date.parse(backgrounds.syncedAt)) || 'recent'}`
    : 'Background check has not run yet';
  const reason = connected ? '' : `<p class="cs-help cs-help--warn" id="hcConnectReason">${available ? 'Connect Health Connect first. Data types stay disabled until the phone grants permission.' : 'Connect Health Connect first. Health Connect sync runs in the openHybrid Android app; data types stay disabled until the phone grants permission.'}</p>`;
  const statusCopy = connected
    ? (hc.lastSync
      ? `Last sync ${formatWhen(hc.lastSync)}`
      : (available ? 'Android Health Connect reads the fields you enable.' : 'Stored connection metadata. Health Connect sync runs in the openHybrid Android app.'))
    : (available ? 'Android Health Connect reads the fields you enable.' : 'Health Connect sync runs in the openHybrid Android app.');
  const primaryControl = connected
    ? '<button type="button" class="cs-secondary" id="hcSyncNowBtn" data-action="hc-sync-now">Sync now</button>'
    : (available ? '<button type="button" class="cs-primary" id="hcConnectBtn" data-action="hc-toggle-connect">Connect</button>' : '');
  const statusHead = `<div class="cs-status-head" id="hcStatusCard" data-setting-key="healthConnect.connected" data-state="${connected ? 'ok' : 'off'}">
    <span class="cs-dot cs-dot--${connected ? 'ok' : 'off'}" id="hcStatusIndicator" aria-hidden="true"></span>
    <div class="cs-status-head__copy">
      <strong id="hcStatusLabel">${connected ? 'Connected' : 'Not connected'}</strong>
      <small id="hcLastSync">${esc(statusCopy)}</small>
    </div>
    ${primaryControl}
  </div>
  <p class="cs-help" id="hcBackgroundStatus">${esc(bgText)}</p>`;
  const connection = settingsGroup({
    label: 'Connection', id: 'healthConnect',
    rows: [statusHead, reason].filter(Boolean),
  });
  const fieldRows = HEALTH_FIELDS.map((field) => {
    const status = fieldStatus[field.id] || null;
    const selected = norm[field.id];
    let fieldNote = 'Off — not requested.';
    if (selected) {
      if (!connected) fieldNote = available ? 'Selected · requested after you connect.' : 'Selected · activates in the Android app after connecting.';
      else if (!status) fieldNote = 'No data returned yet.';
      else if (status.permission === 'denied') fieldNote = 'Permission needed.';
      else if (status.error) fieldNote = 'Last read failed; stored readings stay.';
      else if (status.days > 0) fieldNote = `${status.days} day${status.days === 1 ? '' : 's'} stored${status.lastDate ? ` · latest ${formatDate(status.lastDate)}` : ''}`;
      else fieldNote = 'No data returned yet.';
    }
    return settingsRow({
      id: `hcFieldRow_${field.id}`,
      label: field.label,
      icon: field.id === 'steps' ? 'activity' : field.id === 'sleep' ? 'clock' : 'heart',
      tone: field.id === 'steps' ? 'green' : field.id === 'sleep' ? 'blue' : field.id === 'hrv' ? 'purple' : 'red',
      footnote: fieldNote,
      disabled: !connected,
      control: `<label class="s-switch${connected ? '' : ' is-disabled'}">
        <input type="checkbox" id="hcSync_${field.id}" data-hc-field="${field.id}" ${selected ? 'checked' : ''} ${connected ? '' : 'disabled'} aria-label="Sync ${esc(field.label)}">
        <span class="s-switch__track"></span>
      </label>`,
    });
  });
  const measurements = settingsGroup({
    label: 'Measurements', id: 'hcMeasurements', anchor: 'health-connect-sync-fields', rows: fieldRows,
    footnote: 'Only enabled types are requested. Permission denial, read errors and missing data are reported separately.',
  });
  const management = settingsGroup({
    label: 'Manage data', id: 'hcManage',
    rows: [
      settingsRow({
        label: 'Imported Health Connect data', icon: 'download', tone: 'slate',
        summary: storedTotal > 0 ? `${storedTotal} reading${storedTotal === 1 ? '' : 's'} stored` : 'No stored readings',
        footnote: storedTotal > 0
          ? 'Deleting removes stored Health Connect readings from this phone. Logged workouts, Garmin data and activity recordings are not touched.'
          : (connected ? 'No Health Connect readings are stored on this phone yet.' : 'Readings appear here after the Android app connects and syncs.'),
        control: storedTotal > 0
          ? '<button type="button" class="s-action" data-action="hc-delete-data">Delete</button>'
          : '',
      }),
    ],
  });
  const advanced = settingsGroup({
    label: 'Advanced', id: 'hcAdvanced',
    rows: [
      settingsRow({
        settingKey: 'healthConnect.stepGoal',
        label: 'Daily step goal', icon: 'activity', tone: 'green',
        summary: 'Used by the Steps card only',
        control: numberControl({
          key: 'healthConnect.stepGoal',
          id: 'settingsStepGoal',
          label: 'Daily step goal',
          value: formatGroupedInteger(state?.healthConnect?.stepGoal ?? 10000),
          unit: 'steps',
          inputmode: 'numeric',
          integer: true,
          decimals: 0,
          kind: 'steps',
        }),
      }),
      settingsRow({
        label: 'Health Connect app', icon: 'info', tone: 'slate',
        summary: available ? 'Runs in this Android app · permission required' : 'Requires the openHybrid Android app.',
        footnote: 'Stored history stays on this phone until deleted. Only the types you enable are requested.',
      }),
    ],
  });
  const connectedManage = connected
    ? settingsGroup({
      label: 'Connection management', id: 'hcConnectionManage',
      rows: [settingsRow({
        label: 'Disconnect Health Connect', icon: 'heart', tone: 'slate',
        footnote: 'Stops reading Health Connect and clears the last-sync time. Stored readings and your selected types stay until you delete them.',
        control: '<button type="button" class="s-action s-action--danger" id="hcConnectBtn" data-action="hc-toggle-connect" aria-label="Disconnect Health Connect">Disconnect</button>',
      })],
    })
    : '';
  return `${connection}
    ${measurements}
    ${healthConnectReceivedHTML(diag)}
    ${management}
    ${advanced}
    ${connectedManage}`;
}

/* --------------------------------------------------------------------------
   ACTIVITY MATCHING DETAIL
   -------------------------------------------------------------------------- */
function candidateFor(state, item) {
  let rows = [];
  try { rows = buildActivityHistory(state) || []; } catch { rows = []; }
  const id = item?.candidateActivityId || item?.candidateId || null;
  const candidate = id ? rows.find((row) => row.id === id || row.activityId === id) : null;
  if (candidate) return { candidate, evidence: matchEvidence(item, candidate) };
  if (item?.candidateWeekKey && item?.candidateDay) {
    const bySlot = rows.find((row) => String(row.week) === String(item.candidateWeekKey) && String(row.day) === String(item.candidateDay) && row.kind === 'strength');
    if (bySlot) return { candidate: bySlot, evidence: matchEvidence(item, bySlot) };
  }
  return { candidate: null, evidence: 'No matching OpenHybrid workout was found — choose how to handle it.' };
}

function candidateStartTs(candidate) {
  const direct = Number(candidate?.startTs);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const run = candidate?.run || (Array.isArray(candidate?.runs) ? candidate.runs[0] : null);
  const runTs = Number(run?.startTs);
  if (Number.isFinite(runTs) && runTs > 0) return runTs;
  return null;
}

function formatClock(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) return '';
  try {
    return new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  } catch { return ''; }
}

function localDateOfTs(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) return '';
  try {
    const date = new Date(value);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  } catch { return ''; }
}

function matchEvidence(item, candidate) {
  const garminTs = Number(item?.startTs);
  const candidateTs = candidateStartTs(candidate);
  if (Number.isFinite(garminTs) && garminTs > 0 && candidateTs) {
    const minutes = Math.round((garminTs - candidateTs) / 60000);
    if (Math.abs(minutes) <= 15) return `Starts within ${Math.abs(minutes)} min of the OpenHybrid session`;
    if (Math.abs(minutes) < 60 * 24) return `Same day — starts ${Math.abs(minutes) >= 60 ? `${Math.round(Math.abs(minutes) / 60)} h` : `${Math.abs(minutes)} min`} ${minutes > 0 ? 'later' : 'earlier'}`;
  }
  return 'Same local day — confirm before linking';
}

function candidateTitle(candidate, fallback = '') {
  if (!candidate) return 'No matching OpenHybrid workout';
  const title = String(candidate.title || '').trim();
  if (title && title !== 'Strength Workout') return title;
  if (candidate.kind === 'strength') return fallback || 'Strength workout';
  return title || (candidate.kind === 'run' ? 'Run' : 'OpenHybrid activity');
}

function candidateMeta(candidate, state) {
  if (!candidate) return '';
  const bits = [];
  const distanceUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const date = candidate.localDate ? formatDate(candidate.localDate) : '';
  if (candidate.kind === 'strength') {
    if (Number(candidate.workingSets) > 0) bits.push(`${candidate.workingSets} working set${candidate.workingSets === 1 ? '' : 's'}`);
    if (candidate.subtitle && candidate.subtitle !== 'Logged activity') bits.push(candidate.subtitle);
  } else if (candidate.kind === 'run') {
    const run = candidate.run || (Array.isArray(candidate.runs) ? candidate.runs[0] : null) || {};
    bits.push(run.type === 'walk' ? 'Walk' : 'Run');
    const dist = Number(run.dist);
    if (dist > 0) bits.push(formatRunDistance(dist, distanceUnit));
    if (run.time) bits.push(String(run.time));
    if (Number(run.rpe) > 0) bits.push(`RPE ${run.rpe}`);
  } else {
    if (candidate.subtitle) bits.push(candidate.subtitle);
  }
  const start = candidateStartTs(candidate);
  if (start) bits.push(`Logged ${formatClock(start)}`);
  return bits.filter(Boolean).join(' · ');
}

function garminMeta(item) {
  return [
    activityTypeLabel(item.activityType),
    formatClock(item.startTs) ? `${formatClock(item.startTs)}` : '',
    formatDuration(item.durationSec),
    Number(item.avgHR) > 0 ? `${Math.round(Number(item.avgHR))} bpm avg` : '',
    Number(item.distanceM) > 0 ? formatRunDistance(Number(item.distanceM) / 1000, 'km') : '',
  ].filter(Boolean).join(' · ');
}

function matchingDate(item, candidate) {
  const date = candidate?.localDate || localDateOfTs(item?.startTs);
  return date ? formatDate(date) : 'Date not recorded';
}

export function renderActivityMatchingBody(state) {
  const g = state?.garmin || {};
  const meta = g.activities && typeof g.activities === 'object' ? g.activities : {};
  const values = Object.entries(meta);
  const review = values.filter(([, item]) => item?.state === 'needs-review');
  const deleted = values.filter(([, item]) => item?.sourceDeleted === true || item?.state === 'source-deleted');
  const ignored = values.filter(([, item]) => item?.state === 'ignored');
  const errors = values.filter(([, item]) => item?.state === 'error');

  const reviewCards = review.map(([activityId, item]) => {
    const { candidate, evidence } = candidateFor(state, item);
    const garminTitle = item.title || `${activityTypeLabel(item.activityType)} activity`;
    const combinedTitle = candidate
      ? (candidate.kind === 'run' && garminTitle && garminTitle !== 'Run' ? garminTitle : candidateTitle(candidate, garminTitle))
      : garminTitle;
    const dateLabel = matchingDate(item, candidate);
    const candidateDetail = candidateMeta(candidate, state);
    const gMeta = garminMeta(item);
    const linkPreserves = candidate
      ? (candidate.kind === 'strength'
        ? 'Keeps your logged sets, exercise order, RPE and notes. Adds the Garmin heart rate, duration and device recording to this same History entry.'
        : 'Keeps your logged run and its time. Adds the Garmin heart rate, route and device recording to this same History entry.')
      : 'Imports the Garmin recording as its own History activity. No OpenHybrid workout is changed.';
    const primaryLabel = candidate ? 'Link to workout' : 'Import as separate';
    return `<article class="cs-match" data-activity-id="${esc(activityId)}" aria-labelledby="csMatchTitle_${esc(activityId)}">
      <div class="cs-match__head">
        <div class="cs-match__heading">
          <p class="rc-kicker">Proposed combined workout · ${esc(dateLabel)}</p>
          <h2 class="cs-match__title" id="csMatchTitle_${esc(activityId)}">${esc(combinedTitle)}</h2>
          <p class="cs-match__status"><span class="cs-match__status-dot" aria-hidden="true"></span>Needs review</p>
        </div>
      </div>
      <div class="cs-match__compare" role="group" aria-label="Recorded by each source">
        <div class="cs-match__side">
          <span class="cs-match__provider">${icon('dumbbell', { size: 15 })} OpenHybrid recorded</span>
          <strong>${esc(candidate ? candidateTitle(candidate, combinedTitle) : 'No matching workout')}</strong>
          <small>${esc(candidate ? candidateDetail : 'No matching OpenHybrid session was found')}</small>
        </div>
        <div class="cs-match__side cs-match__side--garmin">
          <span class="cs-match__provider">${icon('activity', { size: 15 })} Garmin Connect recorded</span>
          <strong>${esc(garminTitle)}</strong>
          <small>${esc(gMeta || 'Time not recorded')}</small>
        </div>
      </div>
      <div class="cs-match__reason">
        <span class="cs-match__reason-label">Why this match</span>
        <p class="cs-match__evidence">${esc(evidence)}</p>
      </div>
      <div class="cs-match__preserve">
        <span class="cs-match__reason-label">${candidate ? 'If you link' : 'If you keep separate'}</span>
        <p class="cs-match__evidence">${esc(linkPreserves)}</p>
      </div>
      <div class="cs-match__actions">
        <button type="button" class="cs-primary" data-action="garmin-review-link" data-activity-id="${esc(activityId)}"${candidate ? '' : ' hidden'}>${primaryLabel}</button>
        <button type="button" class="cs-secondary" data-action="garmin-review-separate" data-activity-id="${esc(activityId)}">Keep separate</button>
        <button type="button" class="cs-quiet" data-action="garmin-review-ignore" data-activity-id="${esc(activityId)}">Ignore</button>
      </div>
    </article>`;
  }).join('');
  const errorRows = errors.map(([activityId, item]) => settingsRow({
    label: item.title || 'Garmin activity', icon: 'info', tone: 'orange',
    summary: 'Sync failed',
    footnote: `${describeProviderError(item.error)} OpenHybrid history was not changed.`,
    control: `<button type="button" class="s-action" data-action="garmin-review-retry" data-activity-id="${esc(activityId)}">Retry</button>`,
  })).join('');
  const deletedRows = deleted.map(([, item]) => settingsRow({
    label: item.title || 'Garmin activity', icon: 'activity', tone: 'slate',
    summary: 'Removed from Garmin Connect',
    footnote: 'The OpenHybrid activity history was kept. A removed source recording never deletes your logged workout.',
  })).join('');
  const ignoredRow = ignored.length
    ? settingsRow({
      label: `${ignored.length} ignored Garmin activit${ignored.length === 1 ? 'y' : 'ies'}`, icon: 'activity', tone: 'slate',
      summary: 'Skipped during sync',
      footnote: 'Ignored recordings are not re-downloaded on sync. Restore them to include them in the next sync.',
      control: '<button type="button" class="s-action" data-action="garmin-restore-ignored">Restore</button>',
    })
    : '';
  const reviewSection = reviewCards
    ? `<section class="cs-match-list" id="activityMatching" aria-label="Recordings waiting for review">${reviewCards}</section>`
    : settingsGroup({
      label: 'Review', id: 'activityMatching',
      rows: [settingsRow({
        label: 'No recordings need review', icon: 'check', tone: 'green',
        footnote: 'High-confidence recordings link or import automatically. Ambiguous matches wait here for your decision instead of double counting.',
      })],
    });
  const otherRows = [errorRows, ignoredRow, deletedRows].filter(Boolean).join('');
  const other = otherRows
    ? settingsGroup({ label: 'Other activity states', id: 'activityMatchingOther', rows: [otherRows] })
    : '';
  const counts = { review: review.length, errors: errors.length };
  const summaryStrip = counts.review || counts.errors
    ? `<div class="cs-match-summary-wrap"><p class="cs-match-summary" id="activityMatchingSummary">${counts.review ? `${counts.review} recording${counts.review === 1 ? '' : 's'} waiting for your decision` : ''}${counts.review && counts.errors ? ' · ' : ''}${counts.errors ? `${counts.errors} sync issue${counts.errors === 1 ? '' : 's'}` : ''}</p>${counts.review ? '<p class="cs-match-intro">Choose what happens to each proposed match. Nothing changes until you choose; leave it unresolved to review later.</p>' : ''}</div>`
    : '';
  return `${summaryStrip}${reviewSection}${other}
    <p class="s-page__footer">Each Garmin activity is counted at most once. Manual FIT imports, Health Connect and native runs share the same history.</p>`;
}

/* --------------------------------------------------------------------------
   SOURCE PRIORITY + DATA SOURCES & DIAGNOSTICS
   -------------------------------------------------------------------------- */
function sourcePriorityGroup(state) {
  const current = state?.settings?.healthSourcePriority === 'health-connect' ? 'health-connect' : 'garmin';
  const option = (value, label, hint) => `<button type="button" class="cs-source-option${current === value ? ' is-selected' : ''}" data-action="set-health-source-priority" data-source="${value}" aria-pressed="${current === value}">
    <span class="cs-source-option__dot" aria-hidden="true"></span>
    <span class="cs-source-option__copy"><strong>${esc(label)}</strong><small>${esc(hint)}</small></span>
    <span class="cs-source-option__check" aria-hidden="true">${current === value ? icon('check', { size: 16 }) : ''}</span>
  </button>`;
  return settingsGroup({
    label: 'Preferred source',
    id: 'sourcePriority',
    anchor: 'health-source-priority',
    rows: [
      option('garmin', 'Garmin Connect', 'Use Garmin Connect first; Health Connect fills missing days.'),
      option('health-connect', 'Health Connect', 'Use Health Connect first; Garmin fills missing days.'),
    ],
    footnote: 'OpenHybrid never averages two providers. When both report the same day, your preferred source is shown and any disagreement is recorded here.',
  });
}

function diagStatusRow(label, value, tone = 'slate', note = '') {
  return settingsRow({
    label,
    icon: tone === 'red' ? 'info' : tone === 'green' ? 'check' : 'activity',
    tone,
    summary: value,
    footnote: note,
  });
}

/** Data sources & diagnostics leaf body: prioritised summary + sanitized
 * export, with raw per-provider field availability in a secondary disclosure. */
export function renderConnectedDiagnosticsBody(state) {
  const diag = connectedDiag(state);
  const g = diag.providers.garmin;
  const hc = diag.providers.healthConnect;
  const preferred = state?.settings?.healthSourcePriority === 'health-connect' ? 'Health Connect' : 'Garmin Connect';
  const activityIssue = (g.activityStates['needs-review'] || 0) || (g.activityStates.error || 0);
  const summaryRows = [
    settingsRow({
      label: 'Garmin Connect', icon: g.connected ? 'check' : 'activity', tone: g.connected ? 'green' : 'slate',
      summary: g.lastError ? `Needs attention · ${describeProviderError(g.lastError)}` : (g.connected ? `Connected · ${g.storedDays} stored day${g.storedDays === 1 ? '' : 's'}` : (g.configured ? 'Key saved' : 'Not connected')),
    }),
    settingsRow({
      label: 'Health Connect', icon: hc.connected ? 'check' : 'heart', tone: hc.connected ? 'green' : 'slate',
      summary: hc.connected ? `Connected${hc.lastSync ? ` · synced ${formatWhen(hc.lastSync)}` : ''}` : 'Not connected',
    }),
    settingsRow({
      label: 'Activity sync', icon: activityIssue ? 'info' : 'check', tone: activityIssue ? 'orange' : 'slate',
      summary: `${g.activitiesTracked} tracked · ${g.activityStates['needs-review'] || 0} need review · ${g.activityStates.error || 0} error${g.sourceDeletedCount ? ` · ${g.sourceDeletedCount} removed at source` : ''}`,
    }),
  ];
  const exportGroup = settingsGroup({
    label: 'Export & privacy',
    id: 'diagnosticsExport',
    rows: [
      settingsRow({
        label: 'Download diagnostics (JSON)', icon: 'download', tone: 'teal',
        summary: 'Local only · no upload',
        control: '<button type="button" class="s-action" data-action="download-connected-diagnostics">Download</button>',
        footnote: 'Includes availability, dates, counts, sources and error codes only.',
      }),
      settingsRow({
        label: 'What is excluded', icon: 'info', tone: 'slate',
        footnote: 'No credentials, tokens, raw Garmin responses, activity titles or notes, precise GPS coordinates, routes, sensor streams or health values are included in the export.',
      }),
    ],
  });

  const unified = diag.unifiedFields.map((field) => {
    const has = field.readings > 0;
    const value = has && field.latestValue != null
      ? (field.id === 'sleepHours' ? `${Number(field.latestValue).toFixed(1)} h`
        : field.id === 'steps' ? Math.round(Number(field.latestValue)).toLocaleString('en-AU')
          : field.id === 'distanceKm' ? `${Number(field.latestValue).toFixed(2)} km`
            : field.id === 'weightKg' ? `${Number(field.latestValue).toFixed(1)} kg`
              : field.id === 'restingHR' ? `${Math.round(Number(field.latestValue))} bpm`
                : field.id === 'hrv' ? `${Math.round(Number(field.latestValue))} ms`
                  : field.id === 'vo2max' ? Number(field.latestValue).toFixed(1)
                    : formatHealthValue(field.id, Number(field.latestValue)))
      : 'Not received';
    const meta = has
      ? `${relativeAge(field.latestDate)} · ${field.latestSourceLabel || sourceBadge(field.latestSource)} · ${field.readings} reading${field.readings === 1 ? '' : 's'}`
      : 'No provider has returned this metric yet';
    const flags = [];
    if (field.freshness === 'stale') flags.push('stale');
    if (field.conflictDays > 0) flags.push(`${field.conflictDays} conflicting day${field.conflictDays === 1 ? '' : 's'}`);
    if (field.sourceSwitches > 0) flags.push(`${field.sourceSwitches} source switch${field.sourceSwitches === 1 ? '' : 'es'}`);
    return `<div class="cs-diag-metric${has ? '' : ' is-empty'}" data-metric-id="${esc(field.id)}">
      <div class="cs-diag-metric__head">
        <span class="cs-diag-metric__label">${esc(field.label)}</span>
        <span class="cs-diag-metric__value">${esc(value)}</span>
      </div>
      <div class="cs-diag-metric__meta">${esc(meta)}${flags.length ? `<span class="cs-flag">${esc(flags.join(' · '))}</span>` : ''}</div>
    </div>`;
  }).join('');
  const garminRows = g.healthFields.map((field) => settingsRow({
    label: field.label,
    icon: field.error ? 'info' : field.readings > 0 ? 'check' : 'activity',
    tone: field.error ? 'orange' : field.readings > 0 ? 'green' : 'slate',
    summary: field.readings > 0 ? `${garminFieldValue(field.id, field)} · ${field.latestDate || ''}` : (field.error ? 'Last read failed' : 'No data returned'),
    footnote: `${field.statusText} · endpoint ${field.endpoint}`,
  })).join('');
  const hcRows = hc.healthFields.map((field) => settingsRow({
    label: field.label,
    icon: field.error ? 'info' : field.readings > 0 ? 'check' : 'activity',
    tone: field.error ? 'orange' : field.readings > 0 ? 'green' : 'slate',
    summary: field.readings > 0 ? `${field.latestDate || ''} · ${field.readings} reading${field.readings === 1 ? '' : 's'}` : (field.permission === 'denied' ? 'Permission needed' : 'No readings stored'),
    footnote: `${field.selected ? 'Selected' : 'Off'} · permission ${field.permission}${field.error ? ' · last read failed' : ''}${Array.isArray(field.sources) && field.sources.length ? ` · sources ${field.sources.join(', ')}` : ''}`,
  })).join('');

  const secondary = `<details class="cs-advanced" id="diagnosticsFieldsDisclosure">
    <summary>Field availability · ${diag.unifiedFields.length} shared metrics, Garmin and Health Connect details</summary>
    <div class="cs-advanced__body">
      <div class="cs-diag-list" id="connectedDiagnosticsFields">${unified}</div>
      <h3 class="cs-advanced__title">Garmin fields</h3>
      <div class="cs-advanced__rows">${garminRows}</div>
      <p class="cs-help">Personal API fields are mapped only when Garmin returns a valid value. Unsupported or absent metrics are never estimated here.</p>
      <h3 class="cs-advanced__title">Health Connect fields</h3>
      <div class="cs-advanced__rows">${hcRows}</div>
      <p class="cs-help">Only enabled fields are requested. Permission denial, revocation and read errors are reported separately from missing data.</p>
    </div>
  </details>`;

  return `${sourcePriorityGroup(state)}
    ${settingsGroup({ label: 'Connection status', id: 'diagnosticsSummary', rows: summaryRows })}
    ${exportGroup}
    ${secondary}`;
}

export { buildConnectedDiagnostics, sanitizeDiagnosticsExport };
