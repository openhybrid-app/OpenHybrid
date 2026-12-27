# Athlete Dashboard 0.42 — concept comparison

| Dimension | A — Daily Brief | B — Signal Deck | C — Week Canvas |
| --- | --- | --- | --- |
| First impression | Editorial briefing | Modular control deck | Training week canvas |
| Primary user | Athlete wanting one calm answer | Athlete wanting custom signals | Multi-sport athlete planning the week |
| Key strength | Clear hierarchy and narrative | Configurable, explicit provenance | Unified calendar, day drill-down |
| Risk | Could feel text-heavy if charts absent | Could become a card wall if unconstrained | Week grid needs careful 320px reflow |
| Interaction shown | Day ledger, 7/28/90 ranges, theme | Widget show/hide, reorder, ranges, modal | Modality filters, day selection, week review |
| Best 0.42 path | Default mobile/Home overview | Optional desktop/advanced dashboard | Default week/calendar drill-down |

## Recommendation

Combine **A's briefing hierarchy** as the default Home dashboard with **C's
week canvas** as the training-week detail route. Offer **B's configurable
widget catalogue** as the desktop/athlete customisation layer over the same
view-model, reusing the existing `settings.ui` ordering/hiding pattern rather
than introducing another preference store.

This sequence keeps one calm default, answers the six core questions, and
preserves local-first/offline behaviour.
