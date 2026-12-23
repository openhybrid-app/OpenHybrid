# Connected athlete architecture

*Implemented 2026-12-21 on the programme integration branch. Extends the
existing OpenHybrid local-first architecture; no backend, account, cloud sync or
runtime framework was added.*

## Consolidated 0.30.0 note

The consolidated 0.30.0 candidate consumes the same `buildActivityPhysiologyModel`
set-matching output; the compact linked-set table is presentation only. No
matching rule, calculation, storage owner, schema, bridge or permission changed
during the integration corrections. Rest intervals remain distinct from both
watch active-set durations and elapsed time between OpenHybrid completions.

## Flow

```mermaid
flowchart LR
  W[Garmin wearable] --> GC[Garmin Connect]
  GC -->|Official Personal API, on-device pull| GB[HybridGarminBridge]
  GC -->|One-way Android 14+ export| HC[Health Connect]
  GB -->|Keystore key + 24h bearer token| GP[GarminPersonalApiClient]
  GP -->|bounded health JSON| GM[js/health/garmin-model.js]
  GP -->|activity summary + original FIT| GI[js/activities/garmin-ingest.js]
  HC -->|HybridHealthBridge paged reads| HB[js/health/health-bridge.js]
  GM --> S[(appState.garmin + schema v22)]
  HB --> S2[(appState.healthConnect)]
  GI --> R[existing FIT engine + activityRecordings + IndexedDB streams]
  S --> HS[js/health/health-sources.js merged reader]
  S2 --> HS
  HS --> Ready[existing readiness/recovery owners]
  HS --> Diag[Connected services + diagnostics]
  R --> History[existing History / activity detail / load owners]
```

## Security and credential boundary

- The Garmin Personal API key and cached bearer token exist only inside the
  Android host. Both are encrypted with AES-256-GCM under a non-exportable
  Android Keystore key created with randomized encryption required; the
  provider generates each IV (`Cipher.init` without a caller IV, read back via
  `cipher.iv`), and decryption consumes the stored 12-byte IV in the existing
  `base64(iv).base64(ciphertext+tag)` envelope. Clearing credentials removes
  both SharedPreferences and the Keystore entry. Storage failures are reduced
  to fixed sanitised categories and token cache failures are reported
  explicitly; no credential, token, ciphertext or raw exception enters a
  result, log, diagnostic export or app state.
- The API key is passed once from the Settings password input to native
  (`saveApiKey`), validated against Garmin before storage, and cleared from the
  input immediately. Native never returns the key or token to JavaScript.
- App state, backup archives, CSV/JSON exports, the native state mirror,
  diagnostics and logs contain no credentials. Import validation strips
  credential-looking fields and resets connection claims; merge preserves only
  the current device's own connection flags.
- The Garmin bridge is registered only when `BuildConfig.GARMIN_PERSONAL_API` is
  true (`openhybrid.garminPersonal=true`); the public default build exposes no
  Garmin bridge. Existing trusted-origin, CSP, bridge-escaping and backup
  exclusion rules are unchanged.
- `allowBackup=false` and the existing data-extraction rules keep health data
  and credentials out of Android backups. The existing app-private atomic state
  mirror remains the durability layer.

## Storage and schema (v22)

- `appState.garmin` is additive:
  - `daily`: bounded map of `YYYY-MM-DD` → compact Garmin metrics (latest 400
    days), containing only valid plausible values; no raw provider payload,
    serial number, GPS coordinate or credential.
  - `activities`: bounded (500) provider activity metadata for matching/review,
    edit detection and source-deletion state. Normally this holds only review/
    error/ignored/deleted items; imported activities link through recording
    `provider` metadata.
  - `fieldStatus`, `lastSync`, `lastError`, sync-scope booleans and history
    bounds.
- `state.activityRecordings` gains optional bounded `provider` provenance:
  `{ provider, activityId, sourceDeleted, lastSeenAt, activityTypeKey }`,
  sanitized at every import/merge boundary and preserved in split storage.
- Activity streams remain in existing IndexedDB `activityStreams` storage; routes
  remain in `routes`; health daily summaries are compact and bounded.
- Existing `appState.healthConnect` keeps its four-field contract; sleep records
  may additionally carry `stages` (minutes) and per-field `source` metadata from
  Health Connect data origin. Old records remain readable.
- Schema migration v21→v22 seeds `garmin` without rewriting any existing week,
  set, run, recording, Health Connect row, route or photo. Backup validation
  sanitizes and bounds Garmin state; merge keeps the device connection and fills
  missing dates/activities only (local readings win on shared dates).

## Health source ownership

- Provider stores stay separate (`garmin.daily`, `healthConnect.*`).
- `js/health/health-sources.js` is the single merged reader. It prefers the
  configured source (`settings.healthSourcePriority`, default `garmin`;
  alternative `health-connect`), falls back per date when the preferred source
  has no reading, never averages providers, labels provenance, marks conflicts
  when values differ beyond metric-specific tolerances, counts source switches,
  and reports freshness (`current`/`stale`/`missing`).
- Existing readiness/recovery owners remain the only score owners; future
  recovery work consumes this reader rather than creating a parallel score.

## Activity ingestion and reconciliation

1. Native sync fetches activity summaries (paged, up to a bounded cap) and
   health endpoints. The JS `syncGarminActivities` extracts bounded summaries
   and, for new/changed items, downloads the original activity ZIP.
2. Native unzips the first FIT entry with entry-count/name/size caps (20 MB FIT,
   24 entries) and never logs file content. The JS side decodes base64 bytes and
   feeds the existing comprehensive FIT parser/engine.
3. Deterministic recording identity + existing `findImportMatches`/alternate
   matching provides duplicate prevention. Provider metadata is attached to the
   recording so repeated syncs skip downloads.
4. **Strength recordings:** a unique strength workout candidate on the same date
   (or an exact/high-confidence match) is auto-attached/enriched through the
   existing supplementary attach path; sets/exercises/order/PR evidence stay
   byte-identical. Multiple candidates go to review. Unmatched strength
   recordings import as external activities with no fabricated exercises/sets.
5. **External activities:** new non-strength activities become standalone
   archived recordings (same owner as manual FIT import) with their original
   classification and sensor streams. High-confidence matches to an existing
   OpenHybrid activity attach/enrich rather than duplicate; ambiguous matches go
   to review.
6. **Review controls:** ignore, restore ignored, retry, link to the stored
   candidate, or import separately. Unlink provider metadata is available as a
   pure operation without deleting history (UI control added with the activity
   detail refinement).
7. **Edited/deleted source:** a changed Garmin summary (start/duration/distance)
   triggers a non-destructive `update` merge preserving local user
   classification/titles/links; a source activity missing from a complete
   fetched range is marked `sourceDeleted` in provider metadata while the
   OpenHybrid history record, recording and streams stay intact.

## Connected services UX

Settings → Notifications & integrations → **Connected services** is the single
surface for Garmin Connect, activity matching, Health Connect, FIT import and
source priority; **Data diagnostics** is a dedicated leaf with a privacy-safe
export. The Health Connect page keeps its existing four switches/step goal
controls and disabled reasons so existing settings/browser contracts hold.
Studio tokens only; no competing palette, card stack or primary navigation
change.

## Garmin-enabled build and compatibility

- Default local build: `GARMIN_PERSONAL_API=false`; no Garmin JS interface.
- Garmin-enabled release build: `-Popenhybrid.garminPersonal=true` compiles the
  same `app.openhybrid.android` application ID with the existing release signing
  configuration. `versionCode` = explicit `package.json` `androidVersionCode`
  (independent of the build commit, above the distributed-build ledger floor
  and above current main), `versionName` = public semantic version. No
  debug-only data, no production signing keys in the repo,
  no new Android permissions (internet already required).
- Existing OpenHybrid data is preserved by schema migration v22 and existing
  JSON/OHB backup compatibility; the app still loads the same local origin and
  storage keys.


## Recovery Intelligence and Unified Hybrid Load ownership (Milestones D + E)

- **One readiness score owner:** `js/analytics/readiness.js` +
  `js/analytics/scoring/readiness-scoring.js` remain the only readiness-score
  calculation. `js/analytics/recovery-baseline.js` attaches supporting personal-
  baseline evidence (`ready.recoveryEvidence`) and implications; it never
  computes a competing score.
- **One merged health source reader:** `js/health/health-sources.js` supplies
  Garmin-preferred / Health Connect-fallback series to readiness, readiness
  detail, recovery baselines and recovery metric detail. Conflicts are surfaced
  not averaged; missing/stale/insufficient states are never zero-filled.
- **One canonical dated load timeline:** `js/metrics/training-load.js`
  (`dailyLoadBreakdownTimeline`, `strengthSessionRpe`) owns dated strength/run
  sRPE, minutes and walk separation. `js/metrics/hybrid-load.js` consumes that
  timeline, `buildActivityHistory` and `buildVolumeGuideModel` to report
  distinct internal/external dimensions; it does not replace canonical load
  owners or create a composite score.
- **Strength stays authoritative:** muscle exposure comes only from logged
  strength sets via the volume-guide muscle-credit owner. Supplementary Garmin
  strength recordings enrich physiology once without adding sessions or
  changing logged sets.
- **Presentation only:** `recovery-intelligence-model.js`,
  `hybrid-load-view.js` and the Recovery view consume pure models. No new
  schema migration (stays v22), storage key, dependency or network call.

## UX redesign ownership (0.28.0)

- **Recovery presentation:** `js/analytics/recovery-overview-model.js` is the
  pure brief/usual-range/sparkline/practical-sentence adapter over the existing
  one readiness owner and recovery evidence. `js/analytics/views/view-recovery.js`
  renders one unified Progress detail; `view-recovery-metric.js` renders metric
  drilldowns from `recovery-detail.js`. No second readiness score is created;
  `buildReadinessTrend` lives in `readiness.js` and uses today's authoritative
  snapshot value.
- **Training load presentation:** `js/analytics/views/view-training-load.js` is
  the dedicated Progress detail reached from Recovery’s Training load
  overview; it consumes `buildHybridTrainingLoad` and its chart series. The
  usual-week tolerance compares the recent 7 days with the previous 4 weeks
  before them (no overlap).
- **Home/Train:** `js/home/today-card.js` renders the compact Recovery brief
  from the same brief model; Home module order/composition is unchanged.
  `js/train/train-landing.js` + `view-train-landing.js` add Recovery context to
  the existing Preparation & targets disclosure and reserve a hidden
  `#trainAdjustmentSlot` for future Milestone F logic without implementing it.
- **Settings/Connected Services:** `SETTINGS_SUBPAGES` +
  `SETTINGS_SUBPAGE_DESTINATIONS` declare Garmin Connect, Health Connect and
  Activity matching as subpages (not extra category leaves) reached from the
  concise Connected services leaf. Existing sync/permission/source-priority/
  diagnostics actions and bridge gates are unchanged.

## Programme 3.0 ownership — refinement, automatic sync, reconciliation and enriched recap (0.29.0)

*Implemented as part of the 0.33.0 release baseline; see `HANDOFF.md` for
current verification and device gates.*

### R — experience-first refinement

- **Presentation and navigation only:** `css/progress.css`, `css/home-train.css`,
  `css/brand-consistency.css`, `js/analytics/views/view-recovery.js`,
  `view-recovery-metric.js`, `view-recovery-metrics.js`, `view-training-load.js`,
  `view-train-landing.js`, `js/health/connected-services-view.js` and the
  Settings header/back-label helpers consume the existing canonical owners
  (readiness snapshot/brief, hybrid load, recovery detail, Home/Train models).
  No second readiness score, load timeline or health reader is created.
- **Home order:** `js/ui/customize.js` defines the new default order Recovery
  under Today, then This week and weekly performance. Only the exact legacy
  default order is migrated; a deliberately customised order is preserved.
  `js/home.js` mounts Recovery either in the default `#homeRecoveryMount`
  position or inside `#homeModules` when customised, never both. The coach
  module and its grounded chips stay available when Recovery owns the daily
  recommendation; the duplicate insight line is suppressed instead.
- **Recovery/stale/all-metrics:** stale readings remain in “Your usual range”
  with “Last reading … ago” state and the refresh empty panel; secondary
  metrics (soreness/mood) move behind the explicit All metrics route instead of
  being hidden. Metric detail interpretation uses the existing
  `humanInterpretation` copy.

### H1 — automatic Garmin synchronisation

- **Native durable owner:** `android/app/src/main/java/app/openhybrid/android/GarminSyncPlan.kt`
  is pure JVM-testable policy (bounded local-date window, scope/activity/page
  clamps, coalescing intervals, retryable error classes, 4 MiB staged-payload
  limit). `GarminSyncScheduler.kt` uses network-gated WorkManager one-time work
  and 6-hour periodic work with no foreground service or polling loop;
  `GarminSyncWorker.kt` calls the existing whitelisted Personal API client,
  stores only non-sensitive metadata (`GarminSyncMetadataStore.kt`) and stages
  the bounded result encrypted (`GarminStagedSyncStore.kt`) in
  `noBackupFilesDir` with the AndroidKeyStore AES-GCM key via
  `GarminCredentialStore` staging helpers. Plaintext responses, credentials
  and raw exceptions never enter preferences, logs, JS or backups.
- **Bridge/handoff:** `GarminPersonalBridge.kt` adds `scheduleSync`,
  `cancelScheduledSync`, `configureSync`, `getSyncStatus`, `readStagedSync` and
  `ackStagedSync`; `MainActivity` schedules periodic work and dispatches
  `app:foreground` on resume. `js/health/garmin-bridge.js` drains a staged
  payload through the same `applyGarminSyncPayload` path as direct sync, acks
  only after successful application (idempotent retry on failure) and never
  stores credentials or raw bodies.
- **JS coordinator:** `js/health/garmin-sync.js` owns pure trigger/coalescing
  decisions (`shouldAutoSync`), bounded failure backoff, honest relative-status
  copy, post-workout durable expectations, retry/prune limits and the
  foreground/stage drain. `js/app.js`, `js/settings.js` and
  `js/health/connected-services-view.js` wire cold-start, foreground, online,
  visibility/background scheduling, stale surface entry, finish events,
  scope/connect/disconnect configuration and status copy. Manual Sync now and
  12-month historical import continue to use the existing direct bounded sync
  owner with the native bridge.

### H2 — deterministic workout reconciliation

- **One matching owner:** `js/activities/garmin-match.js` (rules v2) scores
  compatible recordings against OpenHybrid candidates using local date,
  activity compatibility, trustworthy start-time delta, overlap, duration
  (including forgot-to-stop tolerances), conditioning overlay and logged set
  timestamps. Thresholds are high 9, medium 2 and competition margin 3; a
  same-day workout without timestamp evidence is at most medium/review, ties
  or near-ties are review, incompatible/low evidence is separate. Explicit
  user decisions take precedence.
- **Ingestion/reconciliation:** `js/activities/garmin-ingest.js` and
  `recordings.js` use the shared decision for automatic ingestion and manual
  FIT preview; unmatched strength recordings import as standalone activities,
  later OpenHybrid workouts reconcile one History row (removing the superseded
  standalone row only when explicitly confirmed), source edits merge
  non-destructively, source deletion requires a complete fetched range and
  never deletes OpenHybrid history, and duplicate provider ids never re-attach
  twice. `unlinkGarminWorkoutRecording` / `prepareGarminRelink` convert an
  attached recording to standalone / back, with `manualSeparate` and
  `manualUnlink` provider flags preserved through the backup sanitizer so
  automatic sync never reverses a user choice. `resolveGarminReview` handles
  link/separate/ignore/restore/retry; ignored/separate decisions persist.
- **Contextual UI:** `js/activities.js` renders the History Garmin card for
  review, linked (with explicit unlink), ignored (restore), previously
  unlinked/relink suggestions and post-workout waiting; continuous recording
  enrichment uses the existing supplementary attach owner and never changes
  logged sets/order/load/RIR/RPE/progression.

### H3 — enriched recap, History detail, physiology and share privacy

- **Pure physiology adapter:** `js/activities/activity-physiology.js` joins the
  authoritative OpenHybrid strength or run performance with the one genuinely
  linked recording. Strength performance (exercises, working sets, volume, avg
  RIR, duration) comes only from logged sets; recording summary/samples supply
  heart rate, active/total calories, training effect, gaps and device labels.
  Set completion timestamps (`completedAt`, `gymStats.startTs/finishedAt`) are
  captured only when a set is newly completed live and round-trip through
  import validation (`set c === true` + finite positive bound); historical
  workouts without them show the honest “not captured” state and never receive
  invented boundaries, intervals or rest measurements. HR near sets uses the
  nearest sample within ±90 seconds with sampling/lag disclaimer; between-set
  gaps are labelled elapsed completion gaps, not measured rest.
- **Detail/recap/share:** `js/activities/activity-detail.js` shows the linked
  strength performance section once (sensor metrics keep their existing single
  primary/Training effect/chart owners), OpenHybrid workout context, HR-near-sets
  table, conservative session physiology details and logged-set timestamps
  disclosure, plus set markers and matched point context on the interactive HR
  chart (`interactive-chart.js`). `js/session-recap.js` shows a linked/waiting
  Garmin summary and repaints on `app:garmin-synced`; it never fabricates a
  wait for historical/unlinked workouts. `js/activities/activity-share.js`
  keeps extra recording measurements off by default and adds an explicit
  opt-in checkbox/copy (provider-aware label) with privacy defaults unchanged.

### Data, state and compatibility

- Schema remains **v22**; no new persistence database/table, permission,
  dependency, backend, telemetry or remote AI. Additive Garmin state fields
  (`lastAutoAttemptAt`, `lastAutoSuccessAt`, `nextAutoSyncAt`,
  `consecutiveFailures`, `lastAutoTrigger`, bounded `pendingRecordings`) are
  validated/sanitized by `js/health/garmin-model.js`; backups strip credentials
  and live connection/pending claims, while same-device `preserveConnection`
  keeps bounded pending state. `provider.manualSeparate/manualUnlink` survive
  sanitizer round-trips as booleans. Existing weeks/sets/Health Connect/
  recordings/routes/photos and JSON/OHB backups remain compatible.
