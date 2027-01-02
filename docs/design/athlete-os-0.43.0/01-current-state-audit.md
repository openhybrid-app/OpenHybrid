# 01 — Current-state audit (M0)

*Audit of the frozen 0.42.1 candidate at
`0827d841694b0147b6b4b31fb982fa2066897589`, read alongside the public 0.42.0
baseline and repository contracts. Read-only inspection; no production file was
modified.*

## 1. Repository and release baseline

| Fact | Value at audit | Source |
| --- | --- | --- |
| Integration base | `0827d841694b0147b6b4b31fb982fa2066897589` (`opencode/remediation-0.42.1`, draft PR #48) | git, `docs/design/athlete-dashboard-0.42.1/README.md` |
| Public release on `main` | 0.42.0, commit `b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a`, Android `versionCode` 1665 | git, `AGENTS.md`, `docs/release-0.42.0/README.md` |
| Candidate identity | 0.42.1, `androidVersionCode` 1666, schema v24 | `package.json`, candidate docs |
| Provisional 0.43.0 identity | version 0.43.0, `versionCode` 1667 (subject to verification; not applied in M0) | proposal; see public/private code ledger in `docs/versioning.md` |
| Runtime | Vanilla ES modules + plain CSS; no runtime bundler/framework; one `appState`; PWA and Android WebView load the same staged assets | `ARCHITECTURE.md`, `jsconfig.json` |
| Module graph scale | 3,426 tracked files in candidate; 140 declared destinations; 552 action intents; 14 canonical settings leaves (plus Profile and compatibility routes); 104 real-Chromium checks | `js/navigation/destinations.js`, `tests/athlete_dashboard_a2_baseline.test.js`, baseline docs |
| Runtime dependencies | None. `devDependencies` only: Playwright, jsdom, fake-indexeddb, fit-file-parser, esbuild, leaflet, buffer, TypeScript | `package.json` |
| Local storage | `hybrid_engine_v2_state` in localStorage, compact tokens in `HybridStateSlicesDB` for archived weeks/recordings, `HybridTrainingDB` v5 in IndexedDB for routes/photos/streams, Android atomic app-private mirror | `js/state.js`, `js/state/split-storage.js`, `js/db.js` |
| Existing portability | JSON full backup + validated merge/replace/undo, CSV exports/imports, FIT import, plan JSON/OpenGym plan import, encrypted backup container (`OPENHYBRIDENC` v1, AES-256-GCM/PBKDF2-SHA256, chunked), Android chosen-folder auto-backup, existing WebDAV/Nextcloud backup client, Android mirror | `js/state/import-*`, `js/portability/*`, `js/settings/backup-sheets.js` |
| Network surfaces already present | Optional user-consented OSM map tiles; Garmin Connect Personal API credentials on device; Health Connect on Android; no analytics, account, cloud sync or backend | `ARCHITECTURE.md`, `docs/security/webview-threat-model.md` |

The candidate is the result of a large remediation pass (A/B/C feature parity,
restored detailed reports, Navigation/Analytics picker/200% text fixes, History
as a primary destination, Android notification return fixes). The M0
architect keeps all of it as the mandatory baseline; see
[02-feature-preservation-matrix.md](02-feature-preservation-matrix.md).

## 2. Existing architecture relevant to 0.43.0

### 2.1 Pure-model and persistence pattern

- `appState` (`js/state.js`) is the single mutable state. Feature code calls
  pure models and existing mutation owners; renderers consume plain model data.
- Migrations are append-only (`js/state/migrations.js`, currently 24). Each
  step is cloned/validated; recovery gates and pre-migration snapshots protect
  failure paths. Import validation, merge, split-storage and restore-category
  paths have dedicated modules and tests.
- `js/state/split-storage.js` moves unbounded data (archived weeks, recording
  metadata) out of the ~5M-character localStorage quota into a tokenised
  IndexedDB slice DB. A new token is written completely before the compact
  localStorage snapshot points at it.
- `HybridTrainingDB` v5 stores routes, progress photos and FIT sensor streams.
  Photo capture downsizes before storage (~150–250 KB per photo at 1200 px edge).
- Android adds `StateMirrorBridge` (atomic app-private copy plus timestamp
  comparison/recovery), `HybridAutoBackupBridge` (optional chosen-folder
  backup), trusted-origin WebView asset loader (`https://appassets.androidplatform.net`)
  and narrow bridges for GPS, notifications, files, Health Connect, Garmin
  Personal API and Studio 3.0 launcher icons.
- Navigation is a single declared registry: 140 destinations in
  `js/navigation/destinations.js` with parent/back/module gates (live,
  compatibility, declared orphan) and 552 `ACTION_INTENTS`. Browser state lives
  in `js/navigation/history.js` with Android/system Back integration.

### 2.2 Existing personalisation and appearance (M1 baseline)

| Area | Already shipped in 0.42.1 | Gap for 0.43.0 |
| --- | --- | --- |
| Themes | Studio 3.0 `settings.studio3.appearance.mode`: system / light / dark / AMOLED black; surface style neutral/tinted; legacy `theme`/`palette` mirrors retained | No background photos, no dashboard presets, no typography/density tier beyond existing `textSize`; verify all new surfaces inherit tokens |
| Accents | 12 curated accents + validated custom hex, derived semantic tokens via `js/theme/tokens.studio3.js`, live preview, recent colours, `ensureReadable`-style contrast derivation | M0 proposal keeps this single owner; no second accent store; needs automated contrast audit on new surfaces |
| Typography/accessibility | `headings/body` system font; root text sizes Default/Large/Extra large (`js/ui/text-size.js`), reduced motion (`js/ui/motion.js`), 200% text fixes in 0.42.1 | Density is not a preference; new desktop density needs to respect ≥44 px targets; prototype must prove reflow |
| Seasonal themes | Christmas, Halloween, New Year, Easter, optional Birthday; automatic windows, intensity, animations, `showDuringWorkouts` opt-out; local art (`js/studio3/art.js`) | M1 should audit consistency and keep off-by-default/seasonal opt-in; no new remote art |
| Launcher icons | 9 Android activity-alias entries (original, studio, midnight, arctic, signature-teal, performance-blue, stealth, christmas, halloween), adaptive icons, `Studio3LauncherIconBridge` verified switching/rollback and launch-time `repair()`; web preview-only | Additional light/dark/monochrome/themed adaptive variants, seasonal icon options policy, and upgrade/duplicate-entry guarantees need explicit review + tests |
| Home customisation | `HOME_CARDS` catalogue (11 cards), grouped Studio 3.0 sections, pinned week strip, `orderedCards`/`moveCard`/`resetSurface`, existing Classic Home and New dashboard experience toggle, quick action restoration in 0.42.1 | Drag-and-drop ordering, visibility/preset UI, compact/expanded card style, widget sizing, personalised greeting, sport-specific presets, restore/reset; build on same `settings.ui` + card catalogue |
| Background assets | No personal backgrounds | Full M1 design: photo picker/crop/focus/dimming/blur/overlay, contrast checks, EXIF strip, size caps, IndexedDB storage, backup opt-in, no sync by default |
| Design system | Studio tokens, `css/brand-consistency.css`, semantic colours, chart tokens, existing accessibility rules | Documentation inconsistency: `DESIGN_SYSTEM.md` §1 still says “No independent accent picker” though Studio 3.0 (shipped 0.40.0) includes 12 accents + custom. Flag for owner/doc reconciliation (see `18-risks-and-owner-decisions.md`) |

### 2.3 Existing desktop/tablet behaviour (M2 baseline)

- `.view-container` max-width 600 px is the default mobile column; `data-dashboard-experience="next"` has a wider `.dsh` layout up to 1440 px (added in 0.42, corrected in 0.42.1).
- Analytics at ≤900 px uses the compact expandable category picker; at desktop all nine categories are a persistent segmented bar. Desktop dashboard and History have been measured at 320–1440 px and fixed for gutters/width.
- There is **no** persistent desktop sidebar, no multi-column desktop app shell, no master/detail History layout, no desktop training calendar week grid with drag/keyboard scheduling, no multi-pane Plan → Week → Day editor, no desktop nutrition/coaching surfaces. Existing desktop support is responsive scaling of the mobile app plus the wide dashboard/analytics work.
- Bottom dock is fixed 4 destinations in Classic and optional four-item New mode; the New experience default is **five items** (Home, Train, History, Analytics, Plans) with `navHistoryItem` shown by default and reversible to four items via `settings.ui.dashboard.presentation.nav`. Active workout cockpit hides/suppresses competing chrome.
- Touch-target, focus, reduced-motion, Back and 200% text checks exist in the 104-check browser inventory and Node tests.

### 2.4 Existing sync, backup and identity (M3 baseline)

- **No sync protocol, server, account, authentication or multi-device merge of athlete state.** Local-first is per origin/device; moving data requires explicit backup/export/restore.
- Existing **backup** features must not be confused with sync:
  - JSON backup wraps `appState` + IndexedDB routes/photos/streams; validated import/merge/replace with Undo snapshots; `MAX_IMPORT_BYTES` 60 MB guard.
  - Encrypted backup container `OPENHYBRIDENC v1` (chunked AES-256-GCM, PBKDF2-SHA256 600k iterations default, limits up to 4 GB streams); password never stored.
  - Android chosen-folder auto-backup bridge; Android state mirror; WebDAV/Nextcloud backup client (`js/portability/webdav.js`) with HTTPS-only URL, app-password session handling (browser session-only; automatic encrypted remote backups Android).
- Existing **identities** useful for sync design: stable activation IDs (`act_*`), occurrence-keyed `sessionOccurrenceId`, `runSessions` session IDs, canonical activity rows keyed by stable source identity, recording IDs, routine/folder IDs (`rtn_*`/`fld_*`), program IDs, training-max records, timestamped bodyweight/measurement entries. Some legacy rows rely on date/slot keys rather than explicit IDs and need deterministic IDs at migration (see `11-shared-data-model-and-schema-evolution.md`).
- Existing credential storage pattern: Garmin credentials in Android Keystore-backed `GarminCredentialStore`; WebDAV/backup passwords never stored on server; backups exclude credentials. This is the precedent for sync tokens.
- Existing schema migration/snapshot/recovery machinery is directly reusable for additive 0.43.0 schema steps.

### 2.5 Existing nutrition/food/fasting (M4 baseline)

- **Fasting** is a real module (`fasting` in `js/modules.js`): sessions, stages, insights, optional notifications; must be preserved and integrated with nutrition.
- **Bodyweight, body measurements (cm/kg canonical), body fat, progress photos** exist with models, edit/delete/undo and Progress reports.
- **No nutrition domain exists**: no food database, diary, recipes, water, alcohol, targets, calories/macros, food search or barcode scanning. `js/modules.js` has four module switches only (`running`, `fasting`, `health`, `recovery`); nutrition must be added carefully without changing the other four.
- Fasting nutrition references in Home/dashboard are thresholds/notes only, not food logging.
- No external food API integration, no Open Food Facts/USDA/AFCD client, no recipe schema.
- Existing data portability means any new chronic health data (nutrition diary, targets, recipes) needs export/import/merge/restore coverage from its first milestone, not later.

### 2.6 Existing coaching/intelligence (M5 baseline)

| Existing owner | What it already does | Gap for 0.43.0 |
| --- | --- | --- |
| `js/coaching/effective-day.js` | One read-only model of what exists on a date (programme, overrides, schedule, one-off, completion); multiple sessions per day | Reuse as canonical “what is planned” input; never re-derive |
| `js/brain/recommendations.js`, `js/home/strength-insight.js`, `js/home/today-card.js`, `js/analytics/readiness.js` / `recovery-*` | Readiness bands/confidence, training brief/why, strength insight, load/recovery context | Existing insights are presentation/domain-specific. A unified coaching recommendation contract with evidence/confidence/missing/alternatives and stored reversible decisions does not exist |
| Progression/prescription owners (`js/progression/*`, `js/prescription/*`, `js/engine.js`) | Deterministic targets, progression/deload rules, Why explanations, session-scoped overrides that expire | Reuse evaluator; coaching must not silently rewrite prescriptions. Suggestions should link to existing preview/override flows |
| Training load (`js/metrics/training-load.js`), hybrid balance/volume guide, running detail, conditioning/F45 and motorsport classification, wellness/check-in | Canonical calculations, modality-separated load, unrated/unknown handling | New coaching rules must compose these models only; no second calculation owner |
| Health Connect/Garmin/wearables | Optional, field-by-field status, provider units, no fabricated scores | Coaching must degrade confidence when data is missing, not punish/disallow |
| Nutrition inputs | None yet | New nutrition domain (M4) becomes optional coaching input; must not be required |
| Stored user decisions on suggestions | Not modelled as a domain; existing plan overrides are session-scoped | Add additive `coaching.decisions` store keyed by recommendation fingerprint + decision + reversal; no automatic programme/target mutation |

Existing “AI Coach” route was retired and redirects to Data & privacy. There is
no AI provider, account or API key; M5 explicitly keeps deterministic local
models and treats optional AI presentation as a separate, non-dependency
decision.

### 2.7 Existing design-system constraints and documentation conflicts

- **Studio is the approved visual language** (`DESIGN_SYSTEM.md`): warm paper/charcoal, teal action, system font, flat/divider content, no new palette/framework/glow/card stacks, Settings is Home gear, History is exact-record destination, 44 px targets, accessibility and 200% text. New defaults to five items (Home/Train/History/Analytics/Plans); optional four-item and Classic four-item modes are preserved. M0 concepts conform.
- **Conflicts flagged rather than silently resolved** (per AGENTS.md):
  1. `PRODUCT.md` non-goals, `ROADMAP.md` non-goals and AGENTS active direction exclude backend/cloud sync, new platform scope and several modules unless a new product/privacy/security decision is made. The 0.43.0 programme is that proposed decision; maintainers must explicitly record approval and update the owning canonical documents before implementation. M0 does not edit those canonical files.
  2. `DESIGN_SYSTEM.md` §1 says no independent accent picker/paper palette is implemented, but shipped 0.42.1 has Studio 3.0 12 accents + custom hex (`JS tokens.studio3.js`, `appearance-page.js`). The M0 proposal extends the shipped Studio 3.0 model; docs should be reconciled before M1 implementation.
  3. `ROADMAP.md` still names current release 0.41.0 while `AGENTS.md`/package/candidate docs name public 0.42.0 and candidate 0.42.1. `docs/IMPROVEMENT_ROADMAP.md` is the canonical ledger, so this is a documentation-sync issue, not an architecture ambiguity.
  4. The public roadmap (stable 1.24.0 “Log food simply”, 1.15.0 “one useful recommendation”, 1.17.0 desktop planning) already anticipates nutrition, coaching and desktop — but as post-1.0 items. Moving these into 0.43.0 is a scope pull-forward requiring owner approval.
- No runtime dependency may be added without product/security review; vanilla runtime constraint applies to the PWA; the optional server is a separate deployable component and must not become a runtime dependency of standalone use.
- Precache is generated from the module graph and allowlisted staging root; docs/design prototypes are excluded by design. New feature CSS/JS must be registered through normal module graph and precache generation, with budgets in `14-performance-and-storage-budgets.md`.
- Current browser inventory: 104 checks, with 0.42.1 adding the remediation suite and Android WebView checks. M0 adds no production browser check entry; its own check script is documentation tooling and not part of the shipped runtime.

## 3. Audit conclusions

1. **The foundation is strong for 0.43.0.** Studio 3.0 appearance/personalisation, the pure model architecture, migration/backup/merge system, navigation registry and deterministic progression/readiness models already provide the right seams. The programme should extend these owners, not build parallel stores.
2. **Largest technical gaps are sync, nutrition and unified coaching contracts** — none exist today; each needs an additive schema/domain design and thorough tests before activation.
3. **Desktop is currently responsive extension, not a designed large-screen shell.** The M2 work is real layout/IA work (sidebar, multi-pane, calendar/editor, master/detail), not just wider CSS.
4. **Personalisation already exceeds what the design-system doc describes.** M1 should be framed as Studio 3.0 completion (backgrounds, presets, icon variants) rather than a new theme system.
5. **Licensing is a first-class architecture input for nutrition.** Food data cannot be treated like ordinary API content; attribution, share-alike, rate limits and API-key boundaries drive the offline/proxy design.
6. **Existing backup features are not sync.** M3 must complement them with entity-level sync while preserving WebDAV/encrypted/JSON backup/restore and never turning sync into a requirement.
7. **Scope requires explicit owner approval** because it reopens parked product/architecture decisions. M0 exists to give the owner enough evidence to make or reject those decisions before any production change.
