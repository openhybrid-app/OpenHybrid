> **A.3 reviewer-direction addendum (2026-12-29):** R5 states the five-item
> navigation **Home / Train / History / Analytics / Plans is the preferred
> review candidate**, while the four-tab + prominent History option is retained
> as the comparison alternative. The A.3 preview defaults to five items with
> both options available in the Personalise sheet/workbench; no production
> navigation change is made. The A.2 recommendation below is preserved as
> historical review evidence and is superseded by the reviewer preference.
> See `docs/design/athlete-dashboard-0.42/phase-a3/04-navigation.md`.

# Phase A.2 — navigation, History and Today

## 1. Two navigation proposals (both implemented; fifth tab NOT assumed approved)

Preview controls (Personalise sheet + workbench/`nav=`):

| Option | Preview navigation | History access | Analytics access | Settings |
|---|---|---|---|---|
| **A · Five items** (`nav=five`) | Home · Train · History · Analytics · Plans | dedicated fifth-item destination | dedicated Analytics destination | Home gear + avatar Personalise |
| **B · Four tabs + prominent History** (`nav=four`) | Home · Train · Analytics · Plans (Analytics as Progress label) | prominent History action in header (always visible, active state) | Analytics tab opens the Analytics hub (internal Progress ID/deep links preserved) | Home gear + avatar Personalise |

Both preserve internal IDs and preview deep links (`?screen=progress` →
Analytics; `?screen=week` → History; `history/activities`, `progress/hub`,
`progress/strength`, etc. remain in the P0 baseline). No production destination
or action-intent registry entry is changed.

### Recommendation: **Option B — four tabs + prominent History**

Evidence:
1. It preserves the shipped/approved four-destination information architecture
   (Home, Train, Analytics, Plans) and existing internal Progress IDs/deep links,
   while still delivering the owner-preferred dedicated **Analytics** hub via the
   Progress destination (the tab is labelled Analytics and opens the nine-area Analytics screen).
2. History is one-tap and prominent in the header on every screen, so it does not
   lose discoverability versus the fifth-item option.
3. It avoids assuming a fifth-tab approval that is explicitly not granted; the
   five-item proposal is fully implemented and can be selected without rework if
   the owner approves it after review.
4. Browser evidence: 4 primary tabs + visible History + gear at 1440/390, deep
   links preserved, no document horizontal overflow at 320/390/412/768/1440 and
   200% text, 44px nav targets, mobile fixed bottom nav with safe-area padding.

**Decision requested from reviewer/owner:** approve Option B or explicitly
approve Option A. Until then the preview default is the five-item option for
review visibility only; it is not a production decision.

## 2. Back, sheets, scroll/date restoration and focus return

Implemented in `prototype/athlete-dashboard-0.42-a2/app.js` with History API +
native `<dialog>`:
- Opening a sheet pushes a URL with the sheet identity; browser/Android Back (or
  close/Esc) closes it. State changes made inside a sheet (theme, accent, nav,
  Today style/artwork, indicators/cards) are marked dirty and replace the page
  entry on close instead of being lost.
- Before opening a sheet the underlying History entry's current `scrollY` is
  updated; `popstate` restores that scroll position. Chart drilldown and History
  day sheet browser checks assert scroll restoration within 2px.
- Selected History date (`?date=YYYY-MM-DD`) and selected Today day (`?day=`) are
  stored in the URL; closing the day sheet via Back keeps the selected date
  highlighted and restores focus to that day bar.
- Focus returns to the triggering control via a stable `data-action`/dataset
  lookup (works after re-render); verified for Brief→Why and chart drilldown.
- Verified flows: Brief→Why→Back; History day→Back; chart point→drilldown→Back;
  range→previous/next/latest/custom; Settings gear; Train/Plans sheets;
  notification entry; active resume.
- **Notification entry (simulated local):** opens a read-only context sheet
  explaining that a local reminder opens Today at the existing decision/active
  resume; no permission request, notification storage, network or fake push. Back
  returns to Today.
- **Workout return:** active fixture offers Resume workout first (hero + Brief);
  resume opens a read-only Train sheet explaining the shipped logger lifecycle
  (pause/resume, offline save, finish/return). The preview never starts, records
  or mutates a session.

## 3. Today — information hierarchy and states

- **Three styles** (`todayStyle=performance|athletic|overview`): Performance is
  the editorial hero + readiness grid + Brief; Athletic uses a taller bold hero
  with compact readiness/last-7/phase stats; Overview is text-led with no hero
  artwork and Brief/readiness side by side. Activity artwork can be turned off
  independently (`art=off`).
- **Activity artwork:** deterministic local vector ridge/forest composition with
  topic label/motif for strength/running/cycling/conditioning/recovery/motorsport;
  no remote image, no fabricated photo. Hidden when artwork off or Overview style.
- **Training Brief:** answers scheduled (`Upper A is today’s session` for a ready
  day), completed, changed/reduced (explicit banner), why (dated reasons with
  source + provenance), programme target (Hybrid Build 8 · Week 5 of 8 · Build),
  today target (`6 exercises · ~60 min`), next planned session (Lower A · 31 Dec),
  local deterministic provenance (`No AI service...`). The Why sheet adds state,
  training mode, freshness/sync/source and missing/active context.
- **Active resume:** active workout fixture shows Resume workout CTA and Brief
  action; resume sheet explains the production logger contract.
- **Reduced training:** existing `returnPlan` drives `Reduced training` mode,
  reason note and recovery artwork topic; no plan or stored data is rewritten.
- **Readiness:** score/confidence/freshness/missing state from canonical owner;
  provenance block shows last recovery reading, **last provider sync**, sources
  (Garmin Connect preferred over Health Connect, conflicts named) and missing
  inputs (excluded, never scored poor). Stale/partial/empty never fabricate a score.
- **Last 7 completed days strip:** rolling completed days excluding today;
  planned, recorded, completed, rest, missed, in-progress/unfinished states are
  labelled and date-derived; unrelated recorded sessions never hide outstanding
  planned sessions. Selecting a day opens the day sheet.
- **Performance indicators (optional/configurable):** add, remove, reorder,
  show/hide, switch lift/goal reference in Personalise; cards/chart follow the
  configuration; defaults derive dynamically (no fixed bench/5K slot);
  in-memory only.
- **Today cards (optional):** existing `settings.ui.home` order/hidden lists are
  reused in memory; hiding/restoring never deletes data.
- **Modules & disabled module state:** recent activity, PRs, muscle exposure,
  running/conditioning, hybrid balance, bodyweight and volume guide are
  preserved; disabling modules shows explicit gate notices and removes gated
  modules from Today without deleting stored data; Analytics areas gate likewise.
- **States covered:** experienced, partial, empty, stale, planning, unrated,
  active, reduced, disabled, noplan, rest, missed (12 synthetic fixtures).
- **Phone first view:** at 390×844 and 412×915 the default Performance Today
  places the primary action, readiness and the complete seven-day strip above
  the fixed bottom navigation (strip bottom 758px vs nav top 779px at 390×844).
  On phones the duplicate Today intro style/tab switches are hidden; style remains
  available in Personalise and the workbench, and bottom navigation handles screens.
  Strip tiles use short state labels (Done/Rec/Live/Open/Miss/Plan/Rest/Skip/Move)
  while the accessible day name/aria and day sheet carry the full state wording.
  A 200% text mode prioritises readable reflow over first-view fit.

## 4. History — planned vs recorded and week semantics

- Rolling/last-7 vs calendar weeks are explicit; week labels use real date-derived
  weekdays and boundary/DST/leap/year tests from Phase A.1 remain passing.
- Week navigation: previous/next/This week (sets the current calendar week start,
  not the previous-week default); current/preview plan labels shown.
- Training time bars, modality mix, session load with coverage/unknown wording,
  unified history search/filter (modality + text), duplicate review note.
- Planned vs recorded: canonical recorded sessions and EffectiveDay planned items
  stay separate; a recorded activity never hides an outstanding planned session
  (verified `Morning walk` recorded + `Upper A` planned on 28 Dec 2026); missed,
  skipped, moved and substituted remain distinct; day sheet shows facts, recorded
  sessions and planned sessions.
- Activity detail sheet shows canonical contribution, source/provenance, missing
  evidence, motorised distance limitation and duplicate review flag; read-only,
  linking to shipped History edit/delete+Undo/share/rename behaviour as preserved.

## 5. Deep links and legacy compatibility

Preview accepts `?screen=progress` (Analytics) and `?screen=week`/`screen=history`
(History) without changing production IDs. `?area=`, `?range=`, `?start/end=`,
`?offset=`, `?exercise=`, `?muscle=`, `?recoveryMetric=`, `?chart=` and sheet
parameters make review states linkable; old/invalid values fail closed to safe
defaults. No production route table is edited by Phase A.2.
