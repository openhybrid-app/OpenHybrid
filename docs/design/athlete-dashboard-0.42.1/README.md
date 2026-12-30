# OpenHybrid 0.42.1 — Critical UX remediation and feature restoration

**Status:** **DRAFT — independent visual and functional review required.** Branch
`opencode/remediation-0.42.1` from public `main`
`f2dc9a42da3a3fd538859f6a95a479787df5ae84`. Target version **0.42.1**, Android
`versionCode` **1666**, schema **v24 unchanged**. No merge, deployment, tag or
public release has been performed.

This directory is the canonical evidence index for the corrective release
authorised after owner use of the published 0.42.0 application. It records the
independent audit, defects, A/B/C feature parity, navigation/layout corrections,
Analytics restoration, visual comparison gallery, real-browser journeys,
calculation-integrity evidence, Android candidate verification and honest
remaining limitations.

## Deliverables

| Deliverable | Record |
| --- | --- |
| Complete defect register | [defect-register.md](defect-register.md) |
| Previous/current/corrected feature-parity matrix | [feature-parity-matrix.md](feature-parity-matrix.md) |
| Restored and previously inaccessible features | [feature-parity-matrix.md](feature-parity-matrix.md#restored-and-previously-inaccessible-features) |
| Navigation architecture corrections | [navigation-architecture.md](navigation-architecture.md) |
| Layout measurements before/after | [layout-measurements.md](layout-measurements.md) and [layout-measurements.json](layout-measurements.json) |
| Complete Analytics restoration report | [analytics-restoration.md](analytics-restoration.md) |
| Indexed visual comparison gallery (A 0.41.2 / B 0.42.0 / C 0.42.1) | [gallery/index.html](gallery/index.html) — includes empty/no-plan and partial/unrated states, Light/Dark/AMOLED, 200% text, full-page and Android WebView captures |
| Real user journey results | [user-journeys.md](user-journeys.md) |
| Calculation integrity evidence | [calculation-integrity.md](calculation-integrity.md) |
| Android candidate verification | [android-candidate.md](android-candidate.md) |
| Verification and exact-head CI results | [verification.md](verification.md) |
| Remaining limitations and unresolved defects | [remaining-limitations.md](remaining-limitations.md) |

## What changed

1. **Full-width New shell.** The New Today and Analytics mounts are no longer
   destroyed/recreated by replacing the classic DOM; classic DOM stays intact
   as the canonical renderer for detailed owner screens. The New views use the
   full available content area with 14px mobile gutters (12–16px contract),
   full-bleed mobile hero artwork, aligned desktop gutters and charts that use
   the available width. The 600px mobile shell and cumulative `.view-container`
   + `.dsh` padding no longer constrain the New experience.
2. **History is a genuine fifth primary destination.** In the five-item New
   shell `#activitiesScreen` is a static view surface under the persistent dock,
   never a fixed overlay covering/inerting navigation. It has active-tab
   semantics, list/detail contextual Back, per-tab scroll memory, Android Back,
   browser Back/Forward and predictable re-tap-to-top behaviour. Classic and the
   four-item alternative keep the original overlay behavior.
3. **Detailed Analytics restored inside New.** `renderDashboardAnalytics` no
   longer collapses legacy contexts into generic categories. New Analytics has
   one coherent range system (`1W 1M 3M 6M 1Y All Custom` plus a clearly
   labelled **Completed weeks** selector), and explicit report links open the
   complete canonical Progress hub, Week/Month/Year reviews, Strength, Running,
   Recovery, Body, Measures and other detailed screens inside the New shell
   without switching to Classic.
4. **Home modules and shortcuts restored.** New Today keeps the new decision
   hero, Brief, readiness, week strip, indicators and upcoming/context cards,
   and also surfaces quick actions (weigh-in, check-in, empty workout, log
   activity, log past, live fast) plus the canonical classic Home modules,
   alerts, backup reminder and classic Customise Home access. `Choose another`
   exposes alternative workouts from Today.
5. **Calmer, flatter analytical surfaces and 200% reflow.** Nested chart/readout
   cards are flattened into dividers and a single plot surface; secondary
   controls are compact rows; at 200% text action buttons wrap instead of
   clipping. Studio tokens, Light/Dark/AMOLED, themes, accents and reduced
   motion remain the visual system.

## Stop boundary

This work is delivered as a **draft PR for independent review** only. It must
not be merged to `main`, deployed to Cloudflare, tagged, or published to GitHub
Releases until owner visual/functional review and separate release approval.
Physical Pixel 8 Pro acceptance and live Garmin/Health Connect validation remain
manual owner gates and are not claimed complete.
