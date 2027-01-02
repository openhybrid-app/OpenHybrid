# 16 — Milestone dependencies and implementation sequence

## 1. Current state

- **M0 — discovery/architecture/product design:** complete for independent
  review (this package). Schema v24, no production change.
- **M1–M7:** proposed only; do not start production implementation until owner
  approves M0 and decisions in `18-risks-and-owner-decisions.md`.

## 2. Recommended sequence

```mermaid
flowchart TD
  M0[M0 Discovery & design<br/>COMPLETE - review gate] --> F[Foundation gate<br/>owner decisions + branch reconciliation]
  F --> M1[M1 Personalisation<br/>schema v25]
  F --> M2[M2 Desktop & tablet<br/>possible shared prefs in v25]
  M1 --> M2
  M1 --> M4[M4 Nutrition<br/>schema v26]
  M2 --> M4
  M4 --> M5[M5 Coaching<br/>schema v27 optional nutrition inputs]
  M1 --> S[M3A Auth/server foundation<br/>optional, no client sync yet]
  M2 --> S
  M4 --> SYNC[M3B Sync protocol + backups<br/>entity sync after schemas stable]
  M5 --> SYNC
  S --> SYNC
  M1 --> M6[M6 Integration & quality]
  M2 --> M6
  M4 --> M6
  M5 --> M6
  SYNC --> M6
  M6 --> M7[M7 README & release prep<br/>only after stable + owner approval]
```

### Rationale and dependencies

| Milestone | Depends on | Why this order | Can overlap/parallelise |
| --- | --- | --- | --- |
| **Foundation gate** | M0 owner approval; reconcile 0.42.1 squash when it lands (`RECONCILIATION-0.42.1.md`); update canonical PRODUCT/ROADMAP/AGENTS scope via owner; approve dependencies/legal gates | Avoid implementing on unparked decisions or duplicate 0.42.1 history; confirm App architecture rules for new modules | none before M1 |
| **M1 Personalisation** | Foundation; Studio 3.0 existing owners; background storage/DB decision; icon design approval | v25 additive preferences/media needed before other surfaces can reuse presets/background; low cross-domain risk; validates new schema/merge/test process first | M1 and M2 can begin together if M2 uses existing settings.ui and shares one preference shape; better M1 schema design includes M2 layout prefs to avoid two migrations |
| **M2 Desktop/tablet** | Foundation; Studio tokens; existing dashboard/analytics/plans/workout owners | Establishes desktop shell/sidebar/focus-mode primitives that M4 diary/M5 review/M3 sync pages reuse; must not block mobile logging | Can run in parallel with M1 on different files; merge/coordinate shared settings shape and navigation destinations; M4 desktop diary can follow M2 shell |
| **M4 Nutrition** | Foundation; M1 settings/module pattern; M2 desktop shell for desktop diary; **food licensing/legal review**; storage strategy decision for diary slices; barcode dependency decision | Largest new domain/schema v26; creates reusable module pattern, settings, import/merge and food provenance before coaching consumes nutrition; must not destabilise M1/M2 | Food legal/licensing and data-pack preparation can happen during M1/M2; pure model work can begin after architecture approval; implementation merges after M2 shell if sharing layout components |
| **M5 Coaching** | Foundation; M1/M2 (surfaces); M4 schema/domain available for optional nutrition inputs; existing progression/readiness/load owners; rule thresholds approved | Needs nutrition targets/coverage only optionally; can implement core strength/recovery/schedule rules before M4 completes if interface contracts are frozen, but integrating nutrition rules/UI benefits from M4 complete | Can start core pure rules in parallel with M4 late stage; full M5 acceptance after M4 |
| **M3A Server/auth foundation** | Foundation (security threat model approval, stack/dependency approval); optional container/static serving; no client sync yet | Server/passkey/device/profile/backup scaffolding can be built/tested in isolation while M4/M5 schemas stabilise; reduces M3B risk | Parallel with M4/M5 after M0/security approval; must not change standalone runtime/precache |
| **M3B Sync/backups** | M3A; **entity schemas/IDs from M1/M4/M5 stable** (or codecs versioned); M2 desktop sync pages; M4/M5 domain implementations so all entity codecs exist | Sync protocol must map all synced domains; doing it after schema/domain shapes stabilise avoids repeated protocol/migration changes; backup/export coverage verified across all new domains; active-workout/conflict UX needs real workout/plan surfaces | M3A + protocol unit tests can be developed in parallel; client integration after M4/M5; sync optional/off by default so can be tested on synthetic profiles |
| **M6 Integration & quality** | M1, M2, M4, M5, M3 complete | End-to-end coherence, performance, accessibility, fixtures, cross-feature navigation, Android lifecycle, offline standalone vs server parity, backups, large data; no new feature scope unless bug/UX fix | Final hardening; may reveal fixes to any milestone (loop back with review) |
| **M7 README & release prep** | M6 stable; owner approval; physical/legal gates as applicable | User instruction defers README rewrite until product stable; final release identity/schema/versionCode then fixed; public README concise/accurate | Only after stability; docs/release notes/ledger/evidence; no earlier README rewrite |

## 3. Milestone scope summary (implementation contract)

Each milestone begins with a written task spec per `ACCEPTANCE_CRITERIA.md`
including scope/non-goals, files/owners, acceptance criteria, evidence and
rollback plan. Each ends with reviewable commits, tests, visual inspection and
evidence.

### Foundation (between M0 and M1)

- **Owner decisions D1–D19 recorded/approved in M0 review corrections; D1 = modified Concept A preserving five-item default, optional four-item mode and Classic.** Canonical `PRODUCT.md`,
  `ROADMAP.md`, `AGENTS.md`, `docs/IMPROVEMENT_ROADMAP.md` updated to reflect
  approved scope (only after approval; not M0).
- Reconcile 0.42.1 squash per `RECONCILIATION-0.42.1.md`; retarget draft 0.43.0
  PR to `main`; branch hygiene.
- Approve dependencies/legal/food policy; establish new milestone branches.
- Decide schema v25 shared preference shape (M1+M2), nutrition storage strategy,
  desktop shell destination/route names, server stack, background/icon policy.

### M1 — Personalisation and visual customisation

Deliver: Studio 3.0 completion (modes/accents/contrast audit, seasons,
typography/density), Home background photo editor + local storage/backup opt-in,
Android launcher icon additions/adaptive/seasonal policy with safe switching,
dashboard reorder/visibility/compact-expanded/quick actions/greeting/
sport-presets/user presets/reset. Schema v25. Tests/visual evidence/Android
device gate for icons/photo picker. See doc 07.

### M2 — Desktop and tablet experience

Deliver: desktop shell/sidebar/focus mode, multi-column dashboard, desktop
calendar with drag+keyboard moves, multi-pane Plan → Week → Day editor reusing
existing models, master/detail History, larger analytics/comparisons, desktop
food layout (after/shared with M4), desktop coaching/weekly review, tablet/
landscape Android layouts, keyboard/mouse support/shortcut help, performance on
large data. Validate 320–2560 and 200% text. See doc 08.

### M3 — Optional self-hosting and synchronisation

**M3A:** threat model acceptance/security review, server stack/container static
PWA+API, SQLite migrations, first-run bootstrap, profiles/household isolation,
passkeys/password/Argon2id, sessions/devices/revoke, pairing (code/QR), server
backup schedule/retention/integrity/restore CLI, setup/status UI (desktop/
mobile), security tests/isolation/Docker multi-arch.
**M3B:** entity codecs/stable legacy IDs, client sync store/outbox/idempotent
operation log, field-level merge + explicit conflicts, tombstones/restore
epochs, active-workout protection, resumable content-addressed blobs, status/
receipt/pairing/conflict UI, disconnect/standalone, integration tests with
multiple browser contexts + Android emulator + synthetic large profile.
Deployment docs, backup/recovery docs, no owner production server contact.
See docs 12/19/13.

### M4 — Nutrition and food tracking

Deliver: Nutrition module opt-in, schema v26, food source strategy/legal
review/attribution, bundled/pack local data & custom foods/overrides, offline
search/favourites/recent, barcode flow (permission/dependency decision), diary
(meals/custom groups/water/alcohol/quick/copy/undo/kJ), recipes versions/
per-serving/per-100g, targets/goals/training-rest day/weekly averages, body
trend + guarded expenditure estimate, insights, desktop diary, integration with
Home/Analytics/Progress/Body/Fasting/Recovery/Coaching/Calendar/Sync/Backup, disabled
module behavior. Full accessibility/visual evidence. See doc 09.

### M5 — Intelligent coaching

Deliver: coaching contract/pure model, decision store v27, rule catalogue with
owner-approved thresholds, daily coaching, weekly review, Home/Analytics/Progress coach
entries, confidence/missing/evidence/alternatives/actions, preview-only
acceptance + reversible decisions, no-wearable/no-nutrition graceful behavior,
tests with synthetic fixtures/invariants, accessibility/visuals. See doc 10.

### M6 — Cross-feature integration and quality

Deliver: coherent navigation/IA/settings, shared terminology/components,
accessibility/200% audit, offline/standalone parity with/without server,
Android lifecycle/notification/battery/memory review, import/export/backups,
sync/restore/disconnect, performance/memory on large multi-year datasets,
13 deterministic synthetic fixtures with fixtures committed, regression coverage
(all existing + new browser checks), full `preflight` + Android checks + visual
inspection, remaining limitations documented. See docs 17/20.

### M7 — README and release preparation (deferred)

Only after M6 stable + owner approval: shorten public README per owner's
structure (branding/concise description; Try/Download/Self-host; selected high-
quality screenshots; key capabilities; privacy/data ownership; quick start;
optional self-hosting; docs/contributions/support/licence), move technical
detail to appropriate docs, accurate feature availability, no internal
terminology/over-claiming. Release identity/schema/versionCode/tags/artifacts/
notes/physical gates/owner approval follow existing protected process. No
production deploy/tag/publish without explicit approval.

## 4. Branch and commit strategy

- `opencode/0.43.0-athlete-os` remains integration branch from frozen 0.42.1
  head until reconciled with `main` after PR #48 squash.
- After reconciliation, create milestone branches from the current integration
  head:
  - `opencode/0.43.0-m1-personalisation`
  - `opencode/0.43.0-m2-desktop`
  - `opencode/0.43.0-m4-nutrition`
  - `opencode/0.43.0-m5-coaching`
  - `opencode/0.43.0-m3-server-sync` (or split m3a/m3b)
  - `opencode/0.43.0-m6-integration`
- Each milestone merges via reviewed PR into the integration branch only when
  scope/acceptance/tests/visual evidence/privacy checks are ready; final 0.43.0
  release PR merges integration branch to `main` after all gates/owner approval
  (squash/linear history per repository rules).
- Reviewable commits within milestones: schema/pure model+tests, migration/
  portability+tests, UI components, integration, docs/evidence; never commit
  secrets, personal data or generated exhaustive captures outside conventions.
- Do not create endless parallel branches competing with the integration branch;
  preserve frozen 0.42.1/privacy/release branches/tags untouched.

## 5. Definition of done summary per milestone

A milestone is **not done** until:

- owner-approved scope/spec exists and feature preservation checked;
- production files implement the outcome (no placeholder/partial settings);
- automated unit/migration/portability/browser/service/Android/security tests
  added and passing locally + CI on exact head;
- real rendered visual inspection in Light/Dark/AMOLED, required widths/states/
  200% text, with screenshots committed and inspected;
- performance measured where relevant; privacy/security review complete;
  documentation/limitations updated;
- reviewable commits pushed, local privacy hooks passed, no frozen branch
  modified;
- status accurately recorded as implemented/verified, not claimed released until
  release process/owner gates complete.
