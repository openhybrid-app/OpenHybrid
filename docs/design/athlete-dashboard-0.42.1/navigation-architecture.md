# Navigation architecture corrections (0.42.1)

## Primary destinations

The New five-item experience is now genuinely symmetric:

| Destination | Rendering owner | View contract |
| --- | --- | --- |
| Home | `js/dashboard/view.js` + classic Home modules | `#view-home[data-dsh-next="1"]` shows `#dshHomeRoot`; classic Home DOM stays live underneath for modules/alerts and Classic rollback |
| Train | existing `js/train`/cockpit owners | Existing `#view-workout` landing/faces unchanged; full-width shell aligns the header gutter |
| History | `js/activities.js` | In New five-item mode `#activitiesScreen` is `position: static`, fills the available width and sits under the persistent dock (side rail on tablet/desktop). Root list hides the overlay-style Back; detail shows contextual Back to list |
| Analytics | `js/dashboard/view.js` + `js/analytics.js` owners | `#view-analytics[data-dsh-next="1"]` shows the New summary mount; explicit report contexts set `legacy` and render the complete canonical owner screen inside the same tab with Back to Analytics |
| Plans | existing `#view-program` owners | Existing Plans home/detail/editor/calendar unchanged; header gutter aligned in New shell |

## History ownership details

- `historyPrimaryMode()` is true only for the New experience with `nav !== 'four'`.
  Classic mode and the four-tab New alternative retain the original History
  overlay/Back behavior.
- Opening History in primary mode captures the previous active view and page
  scroll without marking `#app-root` or `.bottom-nav` inert. The previous
  `.view-container.active` loses `.active`; `#activitiesScreen` becomes a normal
  block view (`data-dashboard-history="open"` on `<html>`).
- `syncPrimaryNavigation()` marks History `aria-current="page"` and `.active`
  while no other primary tab is current. Closing History restores the previous
  active root and its focus/scroll.
- Browser Back/Forward uses the existing document-local navigation-history
  stack: Back closes History and restores the originating root; Forward
  re-presents History with its list state; detail Back returns to the list.
- Android Back (`__onAndroidBack` → `requestActivitiesBack`) closes menus,
  History detail or the primary History root in order.
- Tapping the selected History tab while already open returns to the exact-record
  list top without adding a duplicate history entry.
- Switching from History to another tab closes History without the overlay
  inerter; `switchGlobalAppTab` keeps per-tab scroll positions in the New shell
  and restores them when returning to a tab.
- Report/analytics detail views opened inside New also keep the persistent dock
  and Back navigation; Back from a legacy context restores the previous New
  Analytics or originating root through the same navigation stack.

## Legacy DOM preservation

New Home and Analytics mount into dedicated children (`#dshHomeRoot`,
`#dshAnalyticsRoot`) appended to the existing view containers. The original
classic DOM is never replaced by an HTML string. When New is active, CSS hides
classic siblings; when a detailed Analytics/report context is active,
`data-dsh-next="legacy"` shows the classic sections and hides the New mount.
Classic mode simply removes the dataset marker and shows the untouched DOM.
No duplicate IDs are created: canonical classic Home alert/reminder/first-run
and module nodes are moved between Classic parents and the New mount, and
restored before classic rendering.

## Final refinement pass (D)

- **History primary mode is isolated to the five-item New shell.** The
  remediation overrides are scoped with `html[data-dashboard-experience="next"][data-dashboard-nav="five"]`,
  so the four-tab New alternative and Classic keep the original History overlay
  and Back semantics. On mobile, History records begin immediately under the
  title (redundant hero hidden at root) and filters/source badges adapt via a
  container query at narrow widths and 200% text.
- **Analytics category navigation** is contextual: ≤900px uses the current-area
  button to expand the compact picker (`aria-expanded`, Escape closes and
  restores focus, outside click closes); ≥901px renders all nine categories as
  persistent tabs. Selecting a category preserves the exact selected range and
  dates; `Reports ↓` moves focus to the first detailed-report link.
- **Detailed reports keep one navigation stack.** Opening the Progress hub
  from an anchored, 180-day, completed-week or historical window passes the
  exact inclusive dates as `reportRange` without writing a preference; Back
  returns to the same New Analytics category and exact date selection.
- **Desktop History reading measure.** In list mode the topbar and list are
  capped at 1040px inside the content area; desktop detail retains the
  master-list + detail split.
