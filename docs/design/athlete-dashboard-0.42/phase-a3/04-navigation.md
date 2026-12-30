# Phase A.3 — R5 navigation preservation

## Preferred review candidate

**Five-item navigation** is implemented as the default / preferred review
candidate:

`Home · Train · History · Analytics · Plans`

The **four-tab alternative** remains fully available in the Personalise sheet
and workbench (`nav=four`):

`Home · Train · Analytics (Progress label) · Plans` + prominent History action
in the header + Settings gear.

Both preserve internal destination IDs (`progress/hub`, `progress/strength`,
`sheet/edit-saved`, `history/activities`, etc.), exact-record History links,
notifications/reminder entry, Settings gear, Profile/Places and legacy preview
aliases (`screen=progress` → Analytics, `screen=week` → History). **No
production navigation, destination registry entry or app shell file was
changed.**

The A.2 navigation document recommendation (four tabs) is preserved as
historical A.2 evidence with an A.3 addendum recording that the reviewer
prefers the five-item candidate.

## Preservation and behaviour verified

- **Exact-record History:** planned vs recorded stays separate on the same day;
  day sheet, activity contribution/provenance sheet, week review and mix sheets
  retain Back return focus/scroll; filters (`filter=`) and search (`q=`) now
  persist into the URL on History, survive reload, and are restored after
  opening/closing an activity detail with browser Back.
- **Selected dates, filters, scroll and focus:** History day selection survives
  Back with scroll within 2px and focus returning to the selected day; filtered
  activity detail Back keeps filter/search state; Brief→Why and chart
  drilldown→Back restore scroll and trigger focus.
- **Android/browser Back:** native dialog + History API behaviour unchanged;
  state changes inside Personalise replace the current entry rather than losing
  changes.
- **Reminders:** local notification-entry sheet opens from Today, explains local
  context, makes no permission request/network/storage write, and Back closes.
- **Legacy routes:** `screen=progress` and `screen=week` aliases resolve to
  Analytics/History; all 140 destinations remain in the baseline register.
- **Responsive/accessibility:** five-item fixed bottom nav with safe-area
  clearance on phones, four-tab alternative with History action visible,
  44px controls, 200% text reflow, no horizontal overflow down to 320px.

## Files

- Navigation/preview UI: `prototype/athlete-dashboard-0.42-a2/app.js`,
  `dashboard.css`
- Browser verification: `scripts/athlete-dashboard-042-a2-browser-check.mjs`,
  `scripts/athlete-dashboard-042-a3-browser-check.mjs`
- Baseline entries: `preview:nav-five` (preferred review candidate),
  `preview:nav-four` (comparison alternative), both read-only simulated preview.
