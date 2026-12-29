# Phase B — interactive synthetic demo paths

The production candidate can be reviewed interactively without real athlete
data using either of the existing isolated synthetic contexts:

1. **Public/local demo mode (`/demo` or `/demo.html`).** The existing fictional
   athlete dataset runs inside the per-tab isolated `ohdemo:` namespace, with
   native bridges, backups/imports, network writes and real-profile storage
   isolated/blocked (`js/demo/isolation.js`, `docs/demo-mode.md`). `/demo`
   defaults to the **New dashboard** (`settings.ui.dashboard.experience='next'`)
   so review opens directly into Today, History and Analytics without a switch;
   Classic remains reachable through the reversible switch. Changes stay in the
   isolated demo tab and never touch a real profile.
2. **A.3.1 design preview (historical read-only workbench).**
   `node prototype/athlete-dashboard-0.42-a2/serve.mjs` remains available as the
   approved visual-direction preview with fixture/scenario query controls; it
   is never shipped/precached.
3. **Automated synthetic verification.** The permanent production regression
   check and screenshot gallery run the shipped app against synthetic fixture
   states (`experienced`, `active`, `empty`, `noplan`, `unrated`, `planning`,
   `reduced`, `stale`, `missed`, `rest`) and write only to ephemeral browser
   contexts:
   - `node scripts/athlete-dashboard-042-production-browser-check.mjs`
   - `node scripts/athlete-dashboard-042-b1-regression-browser-check.mjs`
   - `node scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs`
   - `node scripts/athlete-dashboard-042-production-capture.mjs`

No real athlete data, credentials, private migration evidence or remote service
are used by any demo path. Map tiles remain off/consent-gated; synthetic
provider physiology is read-only fixture data.
