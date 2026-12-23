# 10 — UX and product design proposal

## 10.1 Design intent

The proposed coaching experience uses the **existing OpenHybrid Studio**
visual language (`css/tokens.css`, warm paper/charcoal, teal primary action,
typography-led hierarchy, flat divider-separated sections). No new navigation
destination is added: Home, Train, Progress and Plans remain the four bottom
destinations, with History still the exact record destination and Settings the
Home gear. No card stacks, gauges, decorative gradients or competing
recommendation cards.

The redesign is primarily **removal of contradictions and noise**, not addition:

- One daily recommendation on Home.
- One short reason and, where useful, one quiet "why" disclosure.
- The existing recovery information, summarised once (no repeated readiness
  score or gauge).
- Optional adjustments only where the athlete is already used to them
  (Adjust / Fit to time / Move / Swap).
- No mandatory daily questionnaire, no chatbot interface, no generic
  motivational filler, no alarmist language.

## 10.2 Screen-specific proposal

### HOME

```text
Thursday, 24 December                      [gear]
Good morning, Sam
Week 5 of 8 · Build

Today's coaching
Follow your plan today
Your recovery signals are steady and your recent load is in its normal
range. Complete today's session as prescribed — no extra sets needed.
[ Start Upper Strength ]  [ Adjust ]
3 recovery signals · high confidence

Today's planned workout            [Gym]
Upper Strength
4 exercises · 14 sets · ~45 min · Bench press focus
  Bench Press      4 × 5–8 · 77.5 kg
  Barbell Row      4 × 8–10 · 70 kg
  Overhead Press   3 × 6–8 · 45 kg
  View full workout ›

Recovery                           Details ›
Steady
Sleep 7.6 h   HRV baseline   Resting HR 54 bpm

Next up
Friday · Lower Strength · ~45 min

[ Home ]  Train   Progress   Plans
```

Required behaviour:

| State | Single recommendation voice | Primary action |
|---|---|---|
| Normal train | "Follow your plan today" + one reason | Start workout |
| Deload | "Deload week — keep it light" (never "push", even at readiness 92) | Start (lighter) workout |
| Rest / moved-away | "Rest day" / "Upper Strength moved to Friday. Today is rest." | Wellness check-in or choose workout |
| Skipped | "Skipped for this week — not a missed session" | Optional choose workout / restore |
| Done | Acknowledge + recovery framing | Review workout |
| Ease-back / adapted | "Ease back in" / "Adapted session — progression held by design" | Start workout |
| High fatigue (independent signals) | "Fatigue is stacking — hold today at plan / consider easing" | Optional Adjust preview |
| Insufficient baseline | "Building your baseline — train as planned and keep logging" | Start workout |

The `Adjust` control opens the existing preview sheets (schedule move/skip,
Fit to time, swap); it is optional and never mutates without Apply/Undo.
Every card uses the single `DayDisposition`; the Home screen never reads
`program.days` directly.

### WORKOUT

```text
‹  Workout · 3 of 14 sets                 [In progress]
   Upper Strength
   Week 5 of 8 · Build

   EXERCISE 1 OF 4
   Bench Press

   TODAY'S TARGET      SUGGESTED LOAD
   4 × 5–8             77.5 kg

   Why: You hit 8 reps on all 4 sets at 75 kg last Wednesday with
   2 RIR, so the next step is 2.5 kg.

   1   77.5 kg × 8     ✓ Done
   2   77.5 kg × 8     ✓ Done
   3   77.5 kg × 7     Next
   4   77.5 kg         —
   [ Complete set ]  [ Swap ]  [ Fit to time ]
   Suggestions are advisory — your log is always yours.
```

- **One-line reason** for the suggested load, derived from
  `ProgressionContext` / evidence (source set, date, target, effort). No modal
  required.
- **No extra mandatory interaction**: recommendations are pre-filled like
  today; RIR remains optional; Swap/Fit are quiet secondary controls.
- **Adapted/substitution/environment states** replace the reason line with the
  specific honest reason ("Adapted to 20 min — progression held", "Swapped to
  Dumbbell Bench Press — no load transferred", "Different gym — no comparable
  history; choose a starting load").
- Only the active exercise shows the full "why"; completed exercises collapse
  to an achieved summary. Existing cockpit controls and 44px targets remain.

### FINISH

```text
SESSION COMPLETE · THURSDAY
Nice work, Sam
Upper Strength · 18 working sets · 46 min

WHAT TODAY CHANGED
Bench Press                                [Up]
You hit 8 reps on all 4 sets at 77.5 kg. Next: 80 kg × 5–8.
Barbell Row                                [Hold]
Last set fell short of 8 reps. Hold 70 kg × 8 next time.
Overhead Press                             [Up]
Target met at 45 kg × 6. Next: 47.5 kg × 5–6.

RECOVERY
Steady — no adjustment needed
Sleep and recent load are within your usual range. Reassess tomorrow
before adding anything extra.

Keep a change for future workouts?          Optional ›
[ Done ]  [ Share ]
```

- Meaningful feedback = **what changed, next target, why**, not a wall of
  metrics. Planned deload shows "progression paused — deload week".
- Recovery line is one sentence from the shared disposition/risk evidence.
- Retention ("Keep a change…") stays optional and collapsed by default, using
  the existing Phase 3 preview/apply/Undo; no new mandatory step.
- Adapted/substituted sessions say "Session saved as adapted / substituted"
  and never imply failed prescription.

### PROGRESS

```text
PROGRESS · WEEK 5 OF 8 · BUILD
Your training this week
Monday 21 – Sunday 27 December

Sessions 4 of 4 · Lifted 18,240 kg (+4%)
Running 12.4 km · Sleep 7.4 h

WHAT IT MEANS
Strength is moving; running is holding steady
Two of three main lifts improved this week. Running volume stayed
close to your recent base — that is the right place for it in a build.

[weekly volume bars: W1..Now]

GOAL PROGRESS
Bench Press · 100 kg                    est. 1RM 92 kg
[progress bar]
8 kg to go. Trend is not consistent enough to project a date yet.
Edit goals ›

NEXT WEEK'S FOCUS
Add 2.5 kg to Bench Press and keep Saturday's long run easy.
No other changes suggested.
Read weekly review ›
```

- Progress is where detailed evidence, trends, weekly review and goal progress
  live; Home stays decision-first.
- Goal progress never fabricates a completion date; weak trends show "not
  enough consistent data" and a rough range when statistically justified
  (existing R²/horizon gating reused).
- Weekly review action is one focus from the same recommendation logic, not a
  second competing engine.
- No repeated readiness gauge; recovery evidence is a normal band detail.

## 10.3 Rendered mockups and visual evidence

Source: [`mockups/mockup.html`](mockups/mockup.html) (self-contained, uses the
repository's `css/tokens.css`, no external network assets). Renderer:
[`mockups/render-mockups.mjs`](mockups/render-mockups.mjs) using the
repository's Playwright/Chromium resolution. Screenshots:
[`screenshots/`](screenshots/) with `manifest.json`.

### Dark and Light, 390 px

| Screen | Dark | Light |
|---|---|---|
| Home — normal | ![](screenshots/home-dark-390.png) | ![](screenshots/home-light-390.png) |
| Home — deload | ![](screenshots/home-deload-dark-390.png) | ![](screenshots/home-deload-light-390.png) |
| Workout | ![](screenshots/workout-dark-390.png) | ![](screenshots/workout-light-390.png) |
| Finish | ![](screenshots/finish-dark-390.png) | ![](screenshots/finish-light-390.png) |
| Progress | ![](screenshots/progress-dark-390.png) | ![](screenshots/progress-light-390.png) |

### Narrow (320 px) and 200% text

| Case | Image |
|---|---|
| Home 320 px dark | ![](screenshots/home-dark-320.png) |
| Home 320 px light | ![](screenshots/home-light-320.png) |
| Home 390 px 200% text | ![](screenshots/home-dark-390-200pct.png) |
| Home deload 320 px 200% text | ![](screenshots/home-deload-dark-320-200pct.png) |

### Visual inspection record

All 14 screenshots were rendered in real Chromium and inspected:

- **No horizontal overflow:** measured `documentElement.scrollWidth ===
  viewport width` for every capture (390/320 included).
- **No sub-44px interactive targets:** renderer audits every button/link/tab/
  collapsible; all ≥ 44×44 CSS px at the captured sizes.
- **Dark and Light:** both themes use `css/tokens.css` semantic tokens; no
  literal palette values are introduced in the mockup components except
  transparent overlays/backgrounds inherited from tokens.
- **Narrow 320 px:** Home stacks the primary/secondary actions, session rows
  wrap compactly, recovery meta wraps without clipping; full content remains
  readable without horizontal scrolling.
- **200% text:** headings and body reflow; nav labels are constrained with
  ellipsis so they cannot overlap; content remains vertical and scrollable.
- **Visual issues found and corrected during review:** initial capture had a
  wrapped `View full workout` link and stretched Finish status pills; both were
  fixed in the mockup CSS and recaptured. The final screenshots show single-line
  links, compact status pills, flat divider sections, teal primary actions and
  readable contrast.
- The mockups are design prototypes only; no production CSS/HTML was changed in
  Phase 4A.

## 10.4 Interaction and accessibility requirements for implementation

- Four bottom destinations unchanged; History remains the record source.
- Every interactive element has an accessible name, 44×44 minimum target,
  focus-visible style using existing token, and keyboard/non-gesture path.
- Safe-area padding for fixed bottom nav; no content hidden behind it.
- `prefers-reduced-motion` respected; sheets use existing managed-modal
  focus/Back/Escape behavior.
- Copy: consequence-first, short, no jargon by default; evidence is progressive
  disclosure. No generic "crush it" filler. No alarmist/medical claims.
- No mandatory questionnaire: wellness check-in stays optional and short.
- No chatbot: "Ask the coach" remains a small deterministic Q&A set if kept,
  routed through `DayDisposition`.
- Navigation/back/undo return focus to the triggering element (existing app
  contract).
