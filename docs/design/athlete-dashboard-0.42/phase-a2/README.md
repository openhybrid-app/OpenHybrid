# Athlete Dashboard 0.42 — Phase A.2 deliverables

*Isolated preview, tests, design docs and visual evidence for Phase A.2. Stop point:
independent review before any production integration. Nothing here is shipped,
imported by the runtime, precached, merged, deployed, tagged or published.*

## Deliverables

| Requirement | Deliverable |
|---|---|
| **P0** machine baseline + readable feature parity matrix + diff guard | [`baseline.json`](baseline.json), [`feature-parity-matrix.md`](feature-parity-matrix.md), generator `scripts/athlete-dashboard-042-a2-baseline.mjs`, tests `tests/athlete_dashboard_a2_baseline.test.js`; narrative [`01-baseline-and-parity.md`](01-baseline-and-parity.md) |
| **P0 / P5** reference availability & visual evidence (before/reference/after) | [`02-reference-and-visual-evidence.md`](02-reference-and-visual-evidence.md), [`previews/index.html`](previews/index.html), [`previews/manifest.json`](previews/manifest.json), 68 A.2 captures + linked A.1 before context |
| **P1 / P2** navigation, Back/restoration, Today styles/Brief/readiness/states/history semantics | [`03-navigation-and-today.md`](03-navigation-and-today.md), preview in `prototype/athlete-dashboard-0.42-a2/`, browser checks 1–8 |
| **P3** nine working Analytics areas, expanded ranges, ranges/charts/coherence | [`04-analytics-and-ranges.md`](04-analytics-and-ranges.md), browser checks 9–14, analytics tests |
| **P4** canonical read-only projection, independent calculation/golden verification, owner-observation resolution, additive persistence proposal | [`05-calculations-and-owners.md`](05-calculations-and-owners.md), `tests/athlete_dashboard_a2_analytics.test.js`, `tests/athlete_dashboard_a2_model.test.js` |
| **P5** verification, privacy/isolation, CI, untested/blocked/deferred | [`06-verification.md`](06-verification.md), [`07-phase-b-plan.md`](07-phase-b-plan.md) |
| Traceability P0–P5 → evidence | [`08-traceability.md`](08-traceability.md) |
| Preview app | [`prototype/athlete-dashboard-0.42-a2/`](../../../prototype/athlete-dashboard-0.42-a2/README.md) |
| Preserved Phase A.1 preview/docs | [`../phase-a/`](../phase-a/), [`../previews/`](../previews/) |

## Non-negotiable status

- **No production changes:** production JS/CSS/HTML/precache/version/schema/signing
  remains at the verified baseline (0.41.2 / schema v24 / Android versionCode 1664 /
  596 shipped assets, guarded by SHA-256 in `baseline.json`).
- **Reference blocked / unverified:** `OpenHybrid-042-Reference.zip` was not
  supplied (missing from uploads/filesystem search) and the live URL returns HTTP 401.
  Visual parity to the new A.2 reference is therefore **blocked**, not claimed.
- **Deferred by design:** production integration, schema v24 activation/goal
  persistence, indicator/navigation preference persistence, physical Android/live
  provider gates, release and store publication.
- **Stop:** independent review is required before Phase B; no merge/deploy/tag.

## Commands

```bash
node scripts/athlete-dashboard-042-a2-baseline.mjs            # regenerate P0 files
node scripts/athlete-dashboard-042-a2-baseline.mjs --check    # diff guard
node --test tests/athlete_dashboard_a2_analytics.test.js tests/athlete_dashboard_a2_model.test.js tests/athlete_dashboard_a2_baseline.test.js
node scripts/athlete-dashboard-042-a2-browser-check.mjs       # real Chromium visible-UI journeys
node scripts/athlete-dashboard-042-a2-capture.mjs             # regenerate gallery + 68 PNGs
node prototype/athlete-dashboard-0.42-a2/serve.mjs            # local interactive preview
```
