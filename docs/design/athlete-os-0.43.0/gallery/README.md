# OpenHybrid 0.43.0 — M0 visual evidence gallery

**Open [`index.html`](index.html) offline in any browser.** No development
environment or network is required for review.

- **89 real Chromium prototype screenshots** + **4 comparison sheets**
  (17.32 MiB) captured by `scripts/athlete-os-043-capture.mjs` from the
  isolated prototype using deterministic synthetic data only.
- Every one of the **16 required concepts** has at least one capture (enforced
  by the capture script and the M0 docs test).
- Machine-readable index: [`manifest.json`](manifest.json) (file, title,
  caption, concept, section, route, width/height, theme/accent/text scale,
  full-page flag, bytes).
- Companion verification:
  [`../verification/interaction-checks.json`](../verification/interaction-checks.json)
  (93/93 checks), [`../verification/layout-measurements.json`](../verification/layout-measurements.json)
  (399 renders, 0 failures, including R4 stricter clipping/truncation/SVG-text/dock-keyboard detector + regression fixtures).

## Comparison sheets

| Sheet | Content |
| --- | --- |
| `comparison-current-vs-proposed.png` | Frozen 0.42.1 candidate Home & Settings captures (from `docs/design/athlete-dashboard-0.42.1/gallery/d/`) beside the proposed 0.43.0 Home & Appearance prototype |
| `comparison-themes-home.png` | Studio dark, Light, AMOLED black and Violet accent for the same Home |
| `comparison-responsive-dashboard.png` | Desktop dashboard at 768 tablet, 1024 small laptop, 1440 desktop and 1920 wide (2560 also captured in the gallery) |
| `comparison-text-200.png` | Normal vs true 200% text for Home, Food diary and Appearance |

## Concept index

| # | Concept | Captures |
| --- | --- | --- |
| 1 | Refined personalised mobile Home | `01-home-mobile-*` (dark/full/light/AMOLED/violet/320/200%/768) |
| 2 | Home with personal photograph | `02-home-photo-*` (dark/light/320/removed) |
| 3 | Desktop athlete dashboard | `03-desktop-dashboard-*` (1440/light/AMOLED/768/1024/1920/2560/390/200%) |
| 4 | Desktop training calendar | `04-desktop-calendar-*` (dark/light/1024/Tuesday-selected) |
| 5 | Desktop workout & programme editor | `05-desktop-editor-*` (dark/light/draft state) |
| 6 | Mobile nutrition diary | `06-food-mobile-*` (dark/full/light/AMOLED/320/200%/kJ/added food) |
| 7 | Barcode & food search | `07-food-search-*`, `07-food-scan-*` |
| 8 | Recipe creation | `08-recipe-*` (dark/light/saved version) |
| 9 | Nutrition analytics | `09-nutrition-analytics-*` (desktop dark/light, mobile, 200%) |
| 10 | Daily coaching | `10-coaching-*` (dark/full/light/320/200%/accepted) |
| 11 | Weekly coaching review | `11-weekly-review-*` (dark/light/accepted) |
| 12 | Self-hosted server setup | `12-server-setup-*` (install/access/backup steps, light) |
| 13 | Device pairing & sync status | `13-sync-status-*` (desktop/light/1024/mobile/regenerated code) |
| 14 | Sync conflict resolution | `14-conflict-*` (dark/light/mobile/resolved) |
| 15 | Appearance & launcher icons | `15-appearance-*` (dark/light/full/320/200%/violet+icon+season) |
| 16 | Integrated navigation | `16-navigation-*` (A/B/C/light/mobile), `16-history-mobile-dark-390.png`, `16-history-calendar-mobile-dark-390.png`, `16-history-exact-detail-mobile-dark-390.png`, `16-home-four-item-mobile-dark-390.png` |
| — | Alternatives & supporting | `alt-alternatives-*`, `alt-background-options-*`, `alt-desktop-food-*` |

## Evidence limits (do not over-claim)

- These are real browser captures of the **isolated design prototype**, not
  production screens. No production UI, schema, server, sync or Android change
  exists from M0.
- Current 0.42.1 reference captures are reused from the frozen PR #48 gallery
  and are labelled accordingly; they are not new physical-device captures.
- Values, foods, roster/schedule, server health, pairing codes, conflicts and
  backup stats are synthetic demonstration fixtures. Example hostnames use
  non-routable `.home.arpa`; nothing contacts a real server or food API.
- Android launcher icons, camera barcode scanning, server deployment, WebAuthn,
  notifications and physical-device acceptance remain future implementation and
  physical gates, not claims of this gallery.

Regenerate with `node scripts/athlete-os-043-capture.mjs` (from repo root; real
Chromium required). Layout/interaction verification with
`node scripts/athlete-os-043-prototype-check.mjs`.
