# openHybrid — product direction

*Approved direction, 2026-12-05; 0.43.0 consolidated scope approved by the owner 2 January 2027 (see [0.43.0 M0 decisions](docs/design/athlete-os-0.43.0/18-risks-and-owner-decisions.md)). Read with [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)
and [ROADMAP.md](ROADMAP.md). The detailed decisions and delivery evidence are
in [docs/IMPROVEMENT_ROADMAP.md](docs/IMPROVEMENT_ROADMAP.md).*

## Vision

openHybrid should be the most natural way to combine strength training and
running: a fast gym logger that understands the whole training picture, not a
dashboard of metrics looking for a use. The experience must be as confident,
calm and coherent as a dedicated training app. Studio is the maintainer-selected
visual direction; the app is not seeking another identity.

It answers three questions particularly well:

1. **What should I do today?** One decision, based on the actual schedule,
   unfinished work, completed activity and readiness.
2. **How do I log it without friction?** The current exercise, next set, real
   target and one-handed controls lead; the athlete never fights a form.
3. **Is my training working and what is next?** Exact completed work, genuine
   records and comparable history, then a prescription or recommendation only
   when evidence exists.

## Who uses it

| Person | Their job | Implication |
| --- | --- | --- |
| Hybrid athlete | Lift and run on the same weekly schedule; manage interference and recovery | Show both domains without double counting; split by honest comparable evidence. |
| Strength-focused athlete | Follow a planned day or reusable routine, get sets logged and improve progressively | Strength is first-class even with Running off; one-tap start, exact sets, progression and history matter more than decorative content. |
| Returning/independent athlete | Bring history from another app, manage equipment and build a personal plan | Validated import, clear plan/routine distinction, portable data, no compulsory account. |
| Privacy-conscious athlete | Keep a reliable record across interrupted/offline sessions | Local-first, explicit export/backup, recoverable edits and honest failure; no cloud dependency. |

Use ordinary gym language, explain technical metrics only when useful, and
support both casual and experienced lifters without exposing every advanced
control at the outset. The project currently prioritises strength; running
capabilities must remain reliable but new running features are deferred.

## Established information architecture and daily loop

| Destination | Purpose and contract |
| --- | --- |
| **Home** | Today first: single Start/Resume/Review or rest/no-plan decision; date-correct partial/completed state, complete workout disclosure, week rail, one insight, quick actions, then optional metrics. Gear opens Settings; sliders Customize Home. |
| **Train** | Planned-session preview, Choose another workout for a different or empty strength session, quick starts only Run/Walk/Fast as enabled, Exercise Library and recent History. Active workout is a live cockpit: current lift, honest suggestion/previous values, set input and rest. No competing second logger. |
| **Analytics / Progress** | New labels this destination **Analytics**; Classic labels it **Progress**. One range control and question-led bands; start with consistency and strength, then muscle/body/balance/endurance/fasting/reviews as relevant. Drill down to exact evidence without duplicating the overview. Every estimate labelled and every chart has usable text. |
| **Plans** | Active block overview (current week/phase, start date, week/block status, next sessions) with a visual training calendar, explained recommendations, your plans and reusable routines, then Browse all. One plan-detail/week surface; editor is Plan → Week → Day with week-scoped prescriptions, hybrid/conditioning day planning, plan analytics and reversible plan revisions. Routines are session templates, not activatable programs. |
| **History** | Exact record of real strength sessions and individual runs, calendar/list from the same rows, search/filter, edit/repeat/share/delete+Undo. Same-day activities remain distinct. History is a genuine primary destination in the New five-item default (`Home | Train | History | Analytics | Plans`) with persistent navigation; optional four-item mode keeps a persistent History header action; Classic keeps its overlay path. Do not duplicate the calendar elsewhere. |
| **Settings / Profile** | Full-screen route from the Home gear; one local search with synonyms and live value previews over the 14-page information architecture, led by a Profile summary card (name, goal/level, on-device status) that opens the dedicated Profile editor. Six category rows (Training, Connected apps, Notifications, Appearance, Data & privacy, About) group the leaves, and a quiet Your data panel links to Data & backup. Numeric settings use direct keyboard entry in the chosen unit with inline validation, not stepper-only controls; Progression is its own focused page. Deep links and search results reach the exact row or anchor; reset/Undo and module visibility keep their owners; active workout settings returns to the existing session. |

Home provides an explicit Empty workout quick action. openHybrid has no AI
provider, account or API key; the retired AI Coach route redirects to Data &
privacy, where the local manual training-context export lives. This is not
permission to add an AI integration or account.

Loop: **plan or quick start → exercise/next set → Finish review → saved Studio
receipt → exact History and/or Progress → next planned day.** Do not add a
mandatory screen to this path. The completed outcome is independent of perfect
prescription adherence; partial work remains valid history.

## What the app does today

- Strength: planned and one-off workouts, routines and folders, set types,
  reps/holds/carries, warm-ups, rest timers and circuit/superset group rest,
  exercise substitutions/favourites/custom names, equipment and plate hints,
  actual strength history, shape-aware personal records and progression.
- Running: live GPS/native Android service, manual entries/walks, FIT imports,
  pace/distance/time/GPS evidence, splits, best efforts and labelled estimates.
  Calendar-day aggregation and exact individual activities. No new running scope
  until explicitly reopened.
- Progress and recovery: dated summaries, main exercises, muscle credits,
  bodyweight/tape/body fat/photos, consistency, load/recovery, hybrid balance,
  weekly/monthly/year reviews and evidence-gated deload on a personal plan.
- Plans and exercises: catalogue, recommended and personal plans, plan import/export,
  program editor/prescriptions, reusable routines; one searchable exercise catalogue
  with reviewed **written** instructions and safety where available. Old exercise
  photo animations were retired in UX3; no replacement movement media ships.
- Settings/data: equipment profiles, units, optional modules and hybrid presentation,
  reminders, appearance and accessibility, local JSON/CSV/FIT portability and
  Android read-only Health Connect/native backup, GPS and reminder bridges.

These are capabilities evidenced in the repository and tests, not claims of
physical-device validation, a new platform or guaranteed outcomes.

## 0.43.0 owner-approved direction (in development)

The owner approved the consolidated **0.43.0 — The Personal Athlete OS**
programme on 2 January 2027 while keeping the existing 0.42.1 candidate frozen:

1. **Personalisation and visual customisation** building on Studio 3.0: themes
   and accents, optional seasonal themes, personal backgrounds (local binary
   storage, metadata removal, bounded storage, explicit opt-in backup), adaptive
   launcher icons with optional seasonal auto-switch off by default, and named
   dashboard layout presets/curated starting layouts (layout only; never alters
   programmes, history, goals or calculations).
2. **Desktop and tablet optimisation**: persistent/collapsible sidebar,
   multi-column dashboard, desktop calendar/master-detail History, multi-pane
   planning, keyboard/mouse support and deliberate 320–2560 px layouts.
3. **Optional self-hosting and cross-device synchronisation**: a self-hosted
   home-server deployment (Docker Compose/SQLite, multi-arch) with isolated
   household profiles, secure auth/pairing/sessions, entity-level offline-first
   sync with explicit conflicts and protected active workouts, and verified
   backups/restore. It is optional; standalone PWA/APK remains complete.
4. **Nutrition and food tracking** (opt-in): offline-first diary, recipes,
   targets, water/optional alcohol, provenance/food-data licensing gates,
   evidence-gated expenditure estimates and explicit user control (no automatic
   target changes, no double-counting exercise).
5. **Intelligent coaching**: deterministic, explainable local recommendations
   with evidence/confidence/missing-data/alternatives and explicit reversible
   decisions; no AI dependency, no medical claims and no silent changes.
6. **Integration and quality** plus deferred README/release preparation.

All continuing local-first, privacy, data-ownership, offline and
feature-preservation requirements remain in force. Optional modules stay off or
quiet by default for existing profiles; disabling them never deletes data.
Standalone navigation preserves the New five-item default, optional four-item
mode and Classic. M0 research/architecture/prototypes live in
[`docs/design/athlete-os-0.43.0/`](docs/design/athlete-os-0.43.0/README.md);
implementation is staged under the milestone gates there.

## Product philosophy and decisions

- Coherence gates capability. Prioritise depth and speed of common workflows over
  adding more cards, filters, tabs or metrics. Show an answer before its detail.
- Follow Studio: editorial type, warm paper/charcoal, clear teal action, quiet
  dividers, compact rows and honest empty states. Design the information hierarchy
  before changing CSS. The user approved Studio, required the whole Today workout
  to be expandable, and rejected the former tacky photographic form animations.
- One action at a time: suggest, do not auto-log or silently change a plan.
  Compare like with like, name period/units/basis, label estimated strength,
  fitness and race results; never fabricate duration, PRs or completion.
- The athlete owns their records. Local data survives activation switches, import,
  expiry and disabled modules. Destructive edits identify the exact target and
  offer Undo where available. No invisible data deletion or unrequested migration.
- Privacy and portability are the product, not future add-ons. The hosted PWA has
  no first-party analytics, account or backend; the Android host is a thin native
  capability shell. GPS map tiles are an existing optional network surface, not
  permission to add remote code or data services. Under the approved 0.43.0
  direction, self-hosted sync and consented online food lookup are optional,
  opt-in, user-owned/consented surfaces only; no central backend or account is
  introduced.

## Explicit non-goals / parked decisions

- No accounts, central cloud backend, social feed, leaderboards, ads,
  billing/paywall, telemetry/crash SDK, auto-upload, remote AI coach or
  third-party connectors without a new product, privacy and security decision.
  Optional self-hosted sync is approved only under the 0.43.0 M0 constraints
  (user-owned server, opt-in, local-first, no central service).
- No framework migration, app-wide rewrite, new visual identity, iOS/Capacitor,
  watch app, Android widgets/live activity expansion or Play Store launch work
  without maintainer approval. Actual Android device checks precede release.
- No independent replacement movement media because it resembles a competitor.
  Evaluate source, rights, motion clarity, size/offline cost, safety and coverage;
  approve the result separately. Never copy openGym's code or separately licensed
  artwork. Retain written instruction until a deliberate decision replaces it.
- No extra running feature work while strength-first scope is active. Preserve
  the shipped running behaviour and shared-data regression coverage.
- No new metric family, new settings-store owner, duplicate library/calendar or
  second plan/week/History surface to solve presentation issues.

Where a new task crosses these decisions, have maintainers agree a scoped design and acceptance criteria before implementation. 0.43.0 scope changes are recorded in [`docs/design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md`](docs/design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md).
