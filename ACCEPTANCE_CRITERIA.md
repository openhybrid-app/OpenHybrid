# openHybrid — specification and acceptance gates

*Required for all agents, 2026-12-05. This is the definition of done, not a
menu of optional checks. Scope determines which checks are genuinely applicable;
record evidence for each applicable item and explain the others.*

## 1. Task specification (copy this for every future implementation)

Maintainers define the product/visual decisions; contributors implement and
verify against this spec. A bug fix can be
short, but never skip an unresolved decision. If a spec permits materially
different screen layouts, data semantics or navigation outcomes, ask for the
missing decision instead of inventing one. Prefer exact component names,
measured sizes and existing screenshot references to words such as "modern",
"intuitive" or "make it better".

```markdown
# [ID] — [one shippable feature / defect]
Status: PROPOSED | APPROVED | IN PROGRESS | REVIEW | MERGED | BLOCKED
Base: branch + exact commit; owner; reviewer; date
Roadmap: canonical section/item or an explicitly approved exception

## Objective and user problem
- User story / observable defect, evidence, why now.
- Expected outcome (observable, not implementation activity).

## Scope and non-goals
- In scope: exact screens/flows, actions, supported states.
- Out of scope: neighboring features, visual redesign, state/schema/network changes,
  and unrelated defects that do not block acceptance.
- Data/privacy impact: none or the explicitly approved change; rollback/Undo.

## Relevant files and existing components
- Model owner, mutation/persistence owner, renderer, UI classes, navigation intent.
- Existing tests/fixtures and screenshots; cite the reference paths and what to reuse.
- Allowed files/sections to change; explain any scope expansion before editing.

## Required layout and interaction
- Ordered screen content (top-to-bottom; show full hierarchy, primary/secondary action).
- Exact copy/icon, dimensions/spacing/token/component, states and responsive behaviour.
- Entry, each tap/gesture and result, focus/scroll/Back, close/cancel/save/error/offline.
- Empty, populated, invalid/partial and disabled module outcome; no data deletion.
- Reference existing Studio screenshot(s); show annotated wireframe or exact layout
  if no shipped component can express this design. No independent restyling.

## Technical requirements
- Input/source of truth, relevant function/state shape/units/date/session identity.
- Where validation, mutation, persistence, rendering, event/routing and caching belong.
- Compatibility, offline, security, imports/migrations; no new dependency unless approved.
- Perf/interaction budgets: preserve or improve measured before/after; no blind target.

## Edge cases
- Concrete case -> expected result (0/1/many, missing/partial, long values, kg/lb,
  320px/200%, light/dark, resume/reload, cancel/Undo, archived vs active, mixed date).
- Include domain-specific cases and meaningful failure/permission paths.

## Acceptance criteria
- AC1: GIVEN [fixture/state] WHEN [real action] THEN [visible AND stored result].
- AC2: ...; negative assertion (what must NOT happen).
- ACn: accessibility, no regressions and explicit data-integrity outcomes.
- Required evidence per criterion: test/assertion, real-browser screenshot/measurement,
  or owner device check. Define any unavoidable manual gate, don't pretend it passed.

## Required tests and deliverables
- Unit file(s) or added assertions; real-browser script(s) and fixture/viewport matrix.
- `npm run verify`, full `npm run preflight` before PR; device tests if relevant.
- Before/after tap/keystroke or performance evidence, screenshots inspected, diff review.
- Required docs/roadmap/handoff updates; implementation report in format below.
```

Spec acceptance means the lead and owner have settled every material product
choice. It does not authorize more features or a merge. Implementer should
not create a competing architecture or a second task tracker. Small agreed
tasks may live as an issue/PR description applying the same structure; the
canonical roadmap remains the delivery ledger.

## 2. Functional and interaction gates

| ID | Required acceptance | Evidence |
| --- | --- | --- |
| F1 | Every specified entry/action reaches its intended existing screen, sheet or mutation; no orphan, hidden/disabled or dead action. | Real tap and expected visible state; `tests/destination_registry.test.js`, relevant navigation browser gate. |
| F2 | One correct primary action, secondary controls remain reachable; Back/close restores actual originating screen/selection/focus. Modal roots use managed semantics and no gesture-only path. | Before/after flow, actual browser clicks/wheel/keyboard/Back. |
| F3 | Result is correct for empty/rest/new, populated, 0/1/many, partial, invalid, disabled module, offline/unavailable and error states where applicable. Honest loading, no fabricated demo/training. | Cases from spec and relevant empty/error assertions. |
| F4 | Train sets/targets/load, suggestion, tick, rest, finish/Undo, result and progression reflect actual work; set entry stays fast, no extra mandatory action. | Existing cockpit and finish contracts, exact stored values, before/after taps/characters/controls. |
| F5 | Exact History and Progress routes preserve session/date/exercise/range; plan/routine/library unchanged unless requested. Re-render never loses focused search, selected row or draft unnecessarily. | Same-date/archived and origin-specific tests. |
| F6 | Existing features remain accessible, including no account/offline start, modules and historical data. A shortcut edits the same setting or metric source. | Cross-surface tests and full runner. |

## 3. Visual and accessibility gates

| ID | Requirement | Evidence |
| --- | --- | --- |
| V1 | Studio only, one clear typographic hierarchy, existing components/tokens, one primary CTA, quiet secondary/dividers. No card stacks, decorative gradients, emoji chrome, fake image or unapproved restyling. | Side-by-side actual before/after at 390×844; compare against named reference in `DESIGN_SYSTEM.md`; inspect the actual files. |
| V2 | 320/390/412px mobile widths; at 320/390 and 200% root text, essential text and values wrap/reflow with no horizontal scrolling, clipping or overlap. Bound desktop max widths. | Real geometry: scrollWidth/clientWidth, element bounds, no overlapping controls; screenshots and relevant tests. |
| V3 | Light and Studio dark; for a colour change Slate/Forest/Ember too. Real AA (4.5:1 normal, 3:1 large and non-text), text-on-tint tokens, readable chart/empty states. | `scripts/contrast-audit.mjs`, `theme:guard`, theme visibility gate; concrete colours/measurements if changed. |
| V4 | All controls names/roles/current/pressed state appropriate, 44×44 minimum measured, primary sizes where designed. Keyboard and no gesture-only path, visible focus, managed modal/Back and no focus theft. | `touch-target-browser-check.mjs`, `modal-accessibility-check.mjs`, `core-ergonomics-check.mjs` and affected flow. |
| V5 | Safe areas, sticky nav/action, keyboard and viewport remain reachable; no nested scroll trap. Reduced motion works; no confetti/ornamental distraction covering actions. | `safe-area-browser-check.mjs`, `settings-scroll-browser-check.mjs`/`lg2-keyboard-browser-check.mjs` as relevant; real scroll, not programmatic-only. |
| V6 | Charts show range/unit/basis, honest empty/missing/estimate, meaningful text alternative. Data values read alike across surfaces. | Named pure owner and cross-surface evidence, no color-only meaning. |

Do not report "visual checked" without opening the rendered screenshots and
inspecting necessary states. Capture in an isolated synthetic context, not a
person's training profile. A screenshot is evidence of appearance, not proof
of a working tap or state. Use both.

## 4. Data, architecture and regression gates

| ID | Requirement | Evidence |
| --- | --- | --- |
| D1 | No data loss, unauthorized export or wrong-session writes. Cancel leaves state untouched; Save updates exactly intended identity; Undo restores original records. | Compare before/after state and existing lifecycle/edit/restore tests; reload. |
| D2 | Existing schema/state owner; archive active runs without overwriting history, retain metadata-only sessions; exact local dates, stable IDs and run/strength separation. No hidden store/metric/route. | Program isolation, activity/session/run/registry tests; same-date and program switches. |
| D3 | Canonical units, set shapes, load-basis and comparable records correct (kg/lbs; km/mi; cm/in; reps/holds/carries, warm-up). No fabricated PR/zero/measurement. | Pure numeric assertions and visible labels on affected UI. |
| D4 | A migration/import/backup change is additive/validated, recoverable, idempotent where intended, supports older and sparse state, and round-trips export/restore; no real user data in fixtures. | Existing import/migration/recovery/mirror tests and targeted browser file flow. |
| D5 | Same PWA and Android core, strict CSP/bridge boundaries, allowlisted staged web root, no unsolicited network, permissions, third-party material, credentials or insecure rendering. | `tests/web_root_allowlist.test.js`, module graph/security gates, static/Android/Cloudflare checks; approved notice/licence update if needed. |
| D6 | Offline install/launch/reload and saved state remain usable; precache generated; performance bounded with growing history. | `npm run precache:gen`/check (when runtime changes), `scripts/performance-baseline.mjs`, `tests/runtime_graph_hygiene.test.js`, relevant reload/offline assertions. |
| D7 | No unrelated changes or competing sources of truth; all instances of the agreed defect class handled; docs reflect source and tests. | Adversarial diff review, search for similar missed cases, doc facts/links, exact file list. |

## 5. Verification procedure and release rule

1. **Prepare:** clean branch or documented owned WIP; read spec/source/contracts.
   Use Node 20–22 and locked dependencies via `npm ci` if needed. Chromium
   must be installed; use the runner's real required mechanism (CI installs
   Playwright Chromium with dependencies). Do not open real athlete storage.
2. **Targeted development:** add unit tests to the closest existing file;
   run `node --test tests/<file>.js`, `npm run typecheck`, and
   `node scripts/<check>.mjs --required` as relevant. For browser debugging,
   use actual interaction and pin fixture/clock (`scripts/browser-runtime.mjs`,
   `scripts/lib/synthetic-athlete.mjs`). Do not add duplicate inventory items
   just to make a count look bigger.
3. **Static full gate:** `npm run verify` before commit. Regenerate precache
   (`npm run precache:gen`) for shipped content changes; check `git diff --check`.
   Do not edit generated caches or test expectations just to suppress a real failure.
4. **Browser full gate:** `npm run preflight` before opening/updating a PR. It
   includes static plus the entire inventory; three workers by default and
   bounded per-check/timeout retry. Debug isolated failing script and record
   evidence; re-run after a fix. If a timeout does not reproduce on the unchanged
   isolated gate, report initial failure and rerun evidence explicitly; never
   call the original invocation clean. All required remote checks must also pass.
5. **CI gate:** verify static (`Web static verification`), all three browser
   shards and aggregate coverage (`Required verification`), Android, CodeQL,
   Semgrep security scan and dependency review as configured on the public
   canonical repository. Do not merge while pending/red or on incomplete
   reports. No force, bypass or disable check, no direct push to `main`.
   Maintainer authorization and review apply to the exact head.
6. **Post-merge:** check merge commit and, for an approved web release, follow
   the manual production deployment procedure in `docs/DEPLOYMENT.md`; prove
   the deployed build identity and test fresh/offline and installed-PWA upgrade.
   Report physical-device checks not done as such. A preview is not production
   evidence.

Real Android hardware gates (the human's): permission grant/denial, GPS in
foreground/background, native notifications and cancellation, Health Connect,
file providers/export and mirror/force-stop/relaunch, accessibility/system Back.
Follow the six existing [device checklists](docs/IMPROVEMENT_ROADMAP.md#real-device-gate),
record device/OS/build/observed outcome. Do not equate Android CI with hardware
success. Closed-app rest alert remains backlog; no unearned release claim.

## 6. Definition of done by surface

These are separate claims; passing one never implies another. State exactly which
were met.

| Surface | Done means | Evidence that counts |
| --- | --- | --- |
| **PR verification** | The code is mergeable. | All required GitHub checks green on the final PR head: web static, three browser shards, aggregate coverage, Android debug verification (`testDebugUnitTest lintDebug assembleDebug`), Semgrep, preview. Local `npm run preflight` is supporting evidence, not a substitute. |
| **Production web deployment** | The web app at the canonical origin runs the merged revision. | Cloudflare production deploy complete; served `sw.js`/`index.html` digests match the merged tree (compare content, not `CACHE_NAME`); root 200, `/index.html` resolves to the canonical root, `www` redirects, `manifest.json` 200; a fresh Chromium install hydrates and both launch URLs hydrate offline. A PR preview is not production. |
| **Android APK generation** | A signed, installable APK exists for the merged commit. | `Release` workflow succeeded on `main` for that commit; the signed universal APK and `SHA256SUMS.txt` were downloaded; the AAB is verified in the workflow for store-preparation safeguards but never uploaded or published; `apksigner verify` passes; certificate SHA-256 matches the previous release; package id unchanged and `versionCode` strictly increased; bundled `assets/www` digests match the merged web root. |
| **Physical Android release** | The build is proven on hardware. | The owner's device checklist: install/upgrade over an existing build with real data, offline cold launch, permissions, GPS, Health Connect, reminders, export/restore/mirror, Back/keyboard. CI cannot substitute. |

A merge may be claimed once PR verification is green; the web and APK claims
follow their own evidence, and the hardware claim is maintainers's alone.

## 7. Implementer handoff / reviewer completeness table

Every task/PR ends with this report (facts only):

```markdown
## Outcome
- Spec ID, branch/base/head, PR status (local/open/merged), concise change.
- User-visible behaviour and exact routes; files and model owners.
- Data/schema/migration/permissions/network impact (none or explicit).

## Acceptance evidence
| AC / gate | DONE / BLOCKED / N/A | Evidence (test, actual screenshot, command/output, measurement) |
| --- | --- | --- |
| AC1 | | |
| F1…F6 | | |
| V1…V6 | | |
| D1…D7 | | |

## Verification
- Commands actually run, exit status, failure/retry diagnostics (do not omit the first failure).
- Screenshots inspected and widths/theme/data states; before/after interaction metrics.
- CI link and status; exact deployed commit/worker if checked.

## Remaining / handoff
- Known issues, missing hardware/licensing/approval, what is not done and why.
- Next bounded task and any decisions required from maintainers.
- Canonical roadmap / handoff updates and clean worktree status.
```

Reviewers check the diff against the original spec, code ownership and
Studio screenshots; challenges edge cases, missing tests and unsupported
claims; can request scoped follow-up. "Looks good" without verified acceptance
and all required checks is not a definition of done.
