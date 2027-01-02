# OpenHybrid 0.43.0 — interactive design prototype

**Isolated · synthetic data only · no network · not production runtime.**

This stand-alone prototype supports M0 design review. It is deliberately outside
`js/`, the staged production web root and the service-worker precache. It
never writes to application storage. Open `index.html` for the launcher or
`prototype.html` directly (works from `file://` as classic scripts, or via any
local static server).

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Reviewer launcher linking all concepts, alternatives and theme/text variants |
| `prototype.html` | Shell page loading `../../../../css/tokens.css` and local prototype CSS/JS |
| `data.js` | Deterministic synthetic fixture (“Avery”, food catalogue, diary, week, programme, review, coaching, sync/conflicts, server wizard, appearance/navigation options) |
| `app.js` | Vanilla JS renderer/router, interactions, state, small SVG charts/icons/launcher previews |
| `prototype.css` | Studio-token-based layout and responsive CSS for phone/tablet/desktop/200% text |
| `assets/synthetic-backdrop.svg` | Procedurally authored synthetic dusk mountain/lake fixture used to represent a personal photo; no real photograph/licensed artwork |

## Routes (21)

| Route | Concept |
| --- | --- |
| `#/home` | 1 — Refined personalised mobile Home (five-item default dock; `?nav=four` for optional four-item) |
| `#/history` | R1 — Genuine History primary destination (five-item default, search/filters/calendar/detail/Back) |
| `#/home-photo` | 2 — Home with personal photographic background + controls |
| `#/desktop` | 3 — Desktop athlete dashboard |
| `#/calendar` | 4 — Desktop training calendar |
| `#/editor` | 5 — Desktop workout & programme editor |
| `#/food` | 6 — Mobile nutrition diary |
| `#/food-search` | 7 — Food search (offline, provenance, servings) |
| `#/food-scan` | 7 — Barcode scan + cached match |
| `#/recipe` | 8 — Recipe creation, ingredients, live totals |
| `#/nutrition-analytics` | 9 — Nutrition analytics/estimates (adaptive desktop/mobile) |
| `#/coaching` | 10 — Daily coaching |
| `#/weekly-review` | 11 — Weekly coaching review |
| `#/server` | 12 — Self-hosted server setup |
| `#/sync` | 13 — Device pairing & sync status |
| `#/conflicts` | 14 — Sync conflict resolution |
| `#/appearance` | 15 — Appearance & launcher icon settings |
| `#/navigation` | 16 — Integrated navigation concepts A/B/C (modified Concept A preserves five-item default) |
| `#/alternatives` | Design alternatives overview (decisions/rejected options) |
| `#/home-background-options` | Background treatment comparison |
| `#/desktop-food` | Extra M2 desktop food diary |

## Preview parameters

Append query parameters before the hash:

- `?theme=dark|light|black|system`
- `?accent=teal|blue|violet|sunset|crimson|forest|rose|amber`
- `?text=200` (true 200% root text)
- `?season=off|auto|on`
- `?photo=0|1|2` (synthetic backdrop variants)
- `?photo-enabled=0` (background removed state)
- `?dim=46&blur=2`
- `?icon=studio|christmas|...`
- `?q=yoghurt` (prefill food search)
- `?nav=four` (optional four-item New navigation; History becomes persistent header action)

Example: `prototype.html?theme=light#/appearance`.

## What actually works (interactive)

- Appearance: mode/accent/surface/season/text-size/density/icon selection,
  live derived contrast readout, reset; Mode and accent apply globally.
- Home photo: live dimming/blur/focus sliders, synthetic photo picker sheet,
  remove/restore; no persistent storage.
- Food: energy kcal/kJ display conversion, remove entry + Undo, water ±250 ml,
  meal Add → search → live filter → select serving/meal → add to diary updates
  totals; back to diary shows new entry; barcode manual lookup + cached match,
  online lookup consent toggle.
- Recipe: change servings/cooked weight/ingredient grams, add/remove
  ingredients, live per-serving and per-100 g totals, save increments version
  and explicitly preserves past diary snapshot note.
- Coaching: choose alternative, accept (preview only), dismiss, Undo; accepted/
  dismissed states visibly distinct.
- Weekly review: accept preview-only suggestion, dismiss, Undo.
- Conflicts: select candidate, Keep desktop/Android/both, resolved state with
  Undo, protected active-workout card; no destructive active-workout action.
- Sync: regenerate single-use synthetic pairing code, revoke/restore device,
  Sync now receipt toast, disconnect explanatory state.
- Server wizard: 4 steps, copy placeholder, simulated test connection, backup
  schedule, test backup action.
- Editor: edit sets/reps/target, add/remove exercise, unsaved draft badge, Save
  confirmation, Discard restores saved state.
- Calendar: day selection updates detail; modality filters narrow sessions.
- Navigation: switch A/B/C updates dock preview/details/tap paths.
- All primary buttons/small action controls use synthetic preserved-surface
  notices instead of faking production screens outside the concept scope.

## Isolation and privacy

- No fetch/XHR/WebSocket/remote fonts/images; the verification script confirms
  zero external network requests across 399 renders.
- `window.__athleteOsPrototype` exposes state only for the local verification
  script; it is not imported by production code.
- No real names (synthetic “Avery Chen”), no real health/location/nutrition
  data, no credentials, no real barcode/API lookups, non-routable example
  hostnames (`openhybrid.home.arpa`, `athlete.home.arpa`), synthetic pairing
  codes/barcodes/QR pattern.
- Backdrop/launcher glyphs are synthetic fixtures, not licensed/competitor
  artwork.
- Output verification writes only under
  `docs/design/athlete-os-0.43.0/verification/` and `gallery/`.
