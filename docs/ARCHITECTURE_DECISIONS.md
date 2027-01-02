# Architecture Decision Records — Hardening

Short, dated records of decisions taken during the production-hardening effort.
Format: context → decision → consequences.

---

## ADR-001 — Exact-origin trust check for the privileged WebView
**Date:** 2026-07-13 · **Status:** accepted · **Phase:** 2.1

**Context.** The Android shell runs the whole app from
`https://appassets.androidplatform.net/assets/www/` (served locally by
`WebViewAssetLoader`). This WebView owns three native JavaScript bridges (health,
GPS, notifications). "Is this the app origin?" was answered with
`url.startsWith("https://appassets.androidplatform.net")`, which also matches
`…androidplatform.net.attacker.example` and `…net@attacker.example` — different
origins that would then be treated as in-app and could reach the bridges.

**Decision.** Introduce a single pure helper `TrustedOrigin.isTrusted(url)` that
parses with `java.net.URI` and requires: scheme exactly `https` (case-insensitive),
host exactly `appassets.androidplatform.net` (case-insensitive), no user-info, and a
default/absent port. Fail closed on any parse error or non-strict host. Use it for
page navigation, geolocation grants, and external-link handoff.

**Consequences.** Off-origin navigation now leaves the WebView (opens in the system
browser); geolocation is refused for any non-app origin regardless of the OS
permission state. The helper is Android-dependency-free so it is JVM-unit-testable.
Marginal case-normalisation cost per navigation (negligible).

---

## ADR-002 — Disable Android backup for the app data directory
**Date:** 2026-07-13 · **Status:** accepted · **Phase:** 2.6

**Context.** Workout history, GPS routes and imported health data live in the WebView
data directory (localStorage + IndexedDB) and in the app-private state mirror
(`filesDir/state-mirror`). `android:allowBackup="true"` made all of it
eligible for Google Auto Backup (cloud) and device-to-device transfer, moving sensitive
health/location data off-device with no explicit user action.

**Decision.** Set `allowBackup="false"` and `fullBackupContent="false"`, and add
`res/xml/data_extraction_rules.xml` excluding every domain from both `cloud-backup` and
`device-transfer`. Users move data deliberately via in-app export and Android automatic backups.

**Alternatives considered.** *Selective backup rules* (keep backup, exclude the
sensitive stores) — rejected because the app has no data we actively want backed up by
the platform, and a blanket off is simpler to reason about and audit. Revisit if a
"restore on reinstall" feature is ever desired (then use encrypted, explicit rules).

**Consequences.** Reinstalling the app or switching phones does not carry data over
automatically; this is the intended privacy posture. Documented in the store-listing
data-safety section is required (`[You]` task).

---

## ADR-003 — External links leave the privileged WebView
**Date:** 2026-07-13 · **Status:** accepted · **Phase:** 2.3

**Context.** Untrusted navigations previously returned `true` from
`shouldOverrideUrlLoading` without launching anything, so external links did nothing.
Letting them load in-place would run third-party content next to the native bridges.

**Decision.** Untrusted `http(s)` URLs open via an explicit `ACTION_VIEW` intent
(system browser). Non-web schemes (`intent:`, custom app schemes, `javascript:`) are
dropped, not forwarded — the app is not a redirector. Missing-browser is handled with a
user-visible toast.

**Consequences.** External content can never execute in the bridged context. A rare
device with no browser shows a toast instead of silently failing.


---

## ADR-004 — Approve 0.43.0 consolidated Personal Athlete OS direction
**Date:** 2027-01-02 · **Status:** accepted (owner-approved scope; implementation gated by milestone reviews)

**Context.** The repository's 0.42.1 candidate is frozen pending physical owner acceptance. The owner reviewed the 0.43.0 M0 design package and approved a consolidated programme spanning personalisation, desktop/tablet, optional self-hosting/sync, opt-in nutrition and deterministic coaching, with all continuing local-first/privacy/feature-preservation rules.

**Decision.** Implement 0.43.0 through the gated sequence in `docs/design/athlete-os-0.43.0/16-milestone-dependencies-and-sequence.md` and decisions D1–D19 recorded in `docs/design/athlete-os-0.43.0/18-risks-and-owner-decisions.md` (owner review corrections R1–R4 in `M0-REVIEW-CORRECTIONS.md`). Preserve the New five-item navigation default `Home | Train | History | Analytics | Plans`, optional four-item mode and Classic; optional modules are opt-in/contextual with no sixth/seventh mobile tab. `settings.ui.home` is the canonical Home layout owner and `settings.studio3` the appearance owner (presets are saved snapshots, not a second authority). M1 additive preference fields do not require a schema version bump; schema v25+ activations each require their own migration/validation/recovery/review gate. No central backend/account; optional self-hosted sync is opt-in and standalone stays complete. The 0.42.1 candidate/PR #48 is not modified or merged by this ADR.

**Consequences.** Canonical PRODUCT/ROADMAP/AGENTS/DESIGN_SYSTEM and delivery ledger are reconciled with this approved direction. Milestone branches integrate into `opencode/0.43.0-athlete-os`; production release identity remains provisional 0.43.0 / Android 1667 until verified. Existing feature-preservation, privacy, verification and physical-device gates remain mandatory.


---

## ADR-005 — 0.43.0 M1 personalisation ownership and local background storage
**Date:** 2027-01-02 · **Status:** accepted (implemented on `opencode/0.43.0-m1-personalisation`)

**Context.** M1 adds personal Home backgrounds, dashboard presets/layout fields, density and seasonal launcher icons while preserving v24 profiles, feature ownership and the local-first privacy boundary.

**Decision.** Keep `settings.ui.home` (`js/ui/customize.js`) as the single Home layout owner (order/hidden/preview density/card size/greeting/quick actions/bounded presets/undo) and `settings.studio3` (`js/theme/tokens.studio3.js`) as the appearance owner (modes/accents/surface/density/season/icon + opt-in seasonal auto icon/background metadata). Presets and Undo are saved snapshots that apply through one validated `settingsStore.setMany({ ui, studio3 })` call; the existing `settings.ui.dashboard.cards` remains the New-dashboard card owner and is captured/restored by the same snapshots. Background binaries live only in the dedicated demo-namespaced IndexedDB `HybridAppearanceDB` store `backgrounds` (≤3, re-encoded to strip metadata, ≤1920 px, ≤2.5 MiB each); no `HybridTrainingDB` version bump and no schema v25 bump. Ordinary backups/exports carry bounded metadata only; an explicit validated background-pack file is the opt-in portable copy and missing blobs surface recovery. Android keeps direct `MainActivity` activity aliases and adds New Year/Easter/Birthday (12 total) plus an off-by-default seasonal automatic icon policy that preserves the base icon and uses the verified native switch.

**Consequences.** No second layout/theme store exists. `CURRENT_SCHEMA_VERSION` stays 24 for M1; any later schema activation still requires its own migration/validation/review gate. M2–M5 remain unimplemented. Physical Android launcher/adaptive behaviour remains a human device gate.
