# Studio 2.0 — screenshot gallery and responsive evidence

**How to reproduce:**

```bash
# after candidate (current tree)
node scripts/studio-2-capture.mjs --label=after
# before baseline (clean reconciled 4B main worktree at 8ba39cc3)
# set OPENHYBRID_BASELINE to a clean local reconciled 4B checkout at commit 8ba39cc3
node scripts/studio-2-capture.mjs --root="$OPENHYBRID_BASELINE" --out=docs/design/studio-2.0/screenshots/before --label=before
# responsive matrix + extension screenshots
node scripts/studio-2-capture.mjs --matrix --label=after
# regenerate this README
node scripts/studio-2-gallery-readme.mjs
```

All sessions use the fictional deterministic fixture in `scripts/lib/synthetic-athlete.mjs` (never real athlete data), reduced motion, isolated browser contexts, and fixed clock `2026-11-30T09:00+11:00`. Before images come from the clean 4B baseline commit (`8ba39cc3`, UI identical to the earlier 4B baseline `4647b2e8`); after images come from the Studio 2.0 working candidate. `before/manifest.json` and `after/manifest.json` record viewport, theme, measured page/screen overflow, sub-44px target list, active overlay, shell geometry and page errors.

**Scenes:** 67 after captures (67 matched before captures); **failures:** after 0, before 0.

**Responsive matrix:**

- 29 viewport/zoom entries × core surfaces, 353 measured records; max page/screen horizontal overflow: **0px**; failures: **0**.
- Evidence: [`../evidence/responsive-matrix-after.json`](../evidence/responsive-matrix-after.json).
- Dedicated responsive images: `after/responsive/` (Home at every required viewport in light/dark + key surfaces at shell breakpoints).

## Paired before / after gallery

| Before (4B baseline) | After (Studio 2.0) | Scene | Viewport / theme | Intentional visual change |
|---|---|---|---|---|
| [before](before/home-light-390.png) | [after](after/home-light-390.png) | `home-light-390` (home) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/home-dark-390.png) | [after](after/home-dark-390.png) | `home-dark-390` (home) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/home-dark-320.png) | [after](after/home-dark-320.png) | `home-dark-320` (home) | 320x760 · dark | mobile typography + target hierarchy |
| [before](before/home-dark-412.png) | [after](after/home-dark-412.png) | `home-dark-412` (home) | 412x915 · dark | mobile typography + target hierarchy |
| [before](before/home-dark-390-200pct.png) | [after](after/home-dark-390-200pct.png) | `home-dark-390-200pct` (home) | 390x1200 · dark · 200% text | mobile typography + target hierarchy; 200% text reflow |
| [before](before/home-dark-768.png) | [after](after/home-dark-768.png) | `home-dark-768` (home) | 768x1024 · dark | tablet rail / two-lane layout |
| [before](before/home-dark-1024.png) | [after](after/home-dark-1024.png) | `home-dark-1024` (home) | 1024x768 · dark | tablet rail / two-lane layout |
| [before](before/home-light-1280.png) | [after](after/home-light-1280.png) | `home-light-1280` (home) | 1280x900 · light | desktop sidebar / bounded responsive canvas; light theme tokens |
| [before](before/home-dark-1440.png) | [after](after/home-dark-1440.png) | `home-dark-1440` (home) | 1440x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/home-dark-1920.png) | [after](after/home-dark-1920.png) | `home-dark-1920` (home) | 1920x1080 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/today-deload-dark-390.png) | [after](after/today-deload-dark-390.png) | `today-deload-dark-390` (home) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/empty-home-dark-390.png) | [after](after/empty-home-dark-390.png) | `empty-home-dark-390` (empty) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/train-dark-390.png) | [after](after/train-dark-390.png) | `train-dark-390` (train) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/train-light-390.png) | [after](after/train-light-390.png) | `train-light-390` (train) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/train-dark-768.png) | [after](after/train-dark-768.png) | `train-dark-768` (train) | 768x1024 · dark | tablet rail / two-lane layout |
| [before](before/train-dark-1280.png) | [after](after/train-dark-1280.png) | `train-dark-1280` (train) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/train-light-1440.png) | [after](after/train-light-1440.png) | `train-light-1440` (train) | 1440x900 · light | desktop sidebar / bounded responsive canvas; light theme tokens |
| [before](before/cockpit-draft-dark-1280.png) | [after](after/cockpit-draft-dark-1280.png) | `cockpit-draft-dark-1280` (cockpit-draft) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; active workout rail/logging/overview hierarchy |
| [before](before/cockpit-active-dark-390.png) | [after](after/cockpit-active-dark-390.png) | `cockpit-active-dark-390` (cockpit-active) | 390x844 · dark | mobile typography + target hierarchy; active workout rail/logging/overview hierarchy |
| [before](before/cockpit-active-light-390.png) | [after](after/cockpit-active-light-390.png) | `cockpit-active-light-390` (cockpit-active) | 390x844 · light | mobile typography + target hierarchy; active workout rail/logging/overview hierarchy; light theme tokens |
| [before](before/cockpit-active-dark-390-200pct.png) | [after](after/cockpit-active-dark-390-200pct.png) | `cockpit-active-dark-390-200pct` (cockpit-active) | 390x1200 · dark · 200% text | mobile typography + target hierarchy; active workout rail/logging/overview hierarchy; 200% text reflow |
| [before](before/cockpit-active-dark-1280.png) | [after](after/cockpit-active-dark-1280.png) | `cockpit-active-dark-1280` (cockpit-active) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; active workout rail/logging/overview hierarchy |
| [before](before/cockpit-active-light-1280.png) | [after](after/cockpit-active-light-1280.png) | `cockpit-active-light-1280` (cockpit-active) | 1280x900 · light | desktop sidebar / bounded responsive canvas; active workout rail/logging/overview hierarchy; light theme tokens |
| [before](before/cockpit-active-dark-1920.png) | [after](after/cockpit-active-dark-1920.png) | `cockpit-active-dark-1920` (cockpit-active) | 1920x1080 · dark | desktop sidebar / bounded responsive canvas; active workout rail/logging/overview hierarchy |
| [before](before/cockpit-paused-dark-390.png) | [after](after/cockpit-paused-dark-390.png) | `cockpit-paused-dark-390` (cockpit-paused) | 390x844 · dark | mobile typography + target hierarchy; active workout rail/logging/overview hierarchy |
| [before](before/finish-review-dark-390.png) | [after](after/finish-review-dark-390.png) | `finish-review-dark-390` (finish-review) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/finish-review-dark-1280.png) | [after](after/finish-review-dark-1280.png) | `finish-review-dark-1280` (finish-review) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/progress-dark-390.png) | [after](after/progress-dark-390.png) | `progress-dark-390` (progress) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/progress-light-390.png) | [after](after/progress-light-390.png) | `progress-light-390` (progress) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/progress-dark-1280.png) | [after](after/progress-dark-1280.png) | `progress-dark-1280` (progress) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/progress-light-1440.png) | [after](after/progress-light-1440.png) | `progress-light-1440` (progress) | 1440x900 · light | desktop sidebar / bounded responsive canvas; light theme tokens |
| [before](before/progress-dark-1920.png) | [after](after/progress-dark-1920.png) | `progress-dark-1920` (progress) | 1920x1080 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/progress-running-dark-1280.png) | [after](after/progress-running-dark-1280.png) | `progress-running-dark-1280` (progress-context) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/progress-recovery-dark-1280.png) | [after](after/progress-recovery-dark-1280.png) | `progress-recovery-dark-1280` (progress-context) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/progress-monthly-dark-1280.png) | [after](after/progress-monthly-dark-1280.png) | `progress-monthly-dark-1280` (progress-context) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/plans-dark-390.png) | [after](after/plans-dark-390.png) | `plans-dark-390` (plans) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/plans-light-390.png) | [after](after/plans-light-390.png) | `plans-light-390` (plans) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/plans-dark-1280.png) | [after](after/plans-dark-1280.png) | `plans-dark-1280` (plans) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/plans-detail-dark-1280.png) | [after](after/plans-detail-dark-1280.png) | `plans-detail-dark-1280` (plans-detail) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/plans-calendar-dark-390.png) | [after](after/plans-calendar-dark-390.png) | `plans-calendar-dark-390` (plans-calendar) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/plans-calendar-dark-1280.png) | [after](after/plans-calendar-dark-1280.png) | `plans-calendar-dark-1280` (plans-calendar) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/plans-editor-dark-390.png) | [after](after/plans-editor-dark-390.png) | `plans-editor-dark-390` (plans-editor) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/plans-editor-dark-1280.png) | [after](after/plans-editor-dark-1280.png) | `plans-editor-dark-1280` (plans-editor) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/library-dark-390.png) | [after](after/library-dark-390.png) | `library-dark-390` (library) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/library-light-390.png) | [after](after/library-light-390.png) | `library-light-390` (library) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/library-detail-dark-390.png) | [after](after/library-detail-dark-390.png) | `library-detail-dark-390` (library-detail) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/library-detail-dark-1280.png) | [after](after/library-detail-dark-1280.png) | `library-detail-dark-1280` (library-detail) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; persistent master-detail library |
| [before](before/library-detail-light-1440.png) | [after](after/library-detail-light-1440.png) | `library-detail-light-1440` (library-detail) | 1440x900 · light | desktop sidebar / bounded responsive canvas; persistent master-detail library; light theme tokens |
| [before](before/history-dark-390.png) | [after](after/history-dark-390.png) | `history-dark-390` (history) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/history-light-390.png) | [after](after/history-light-390.png) | `history-light-390` (history) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/history-dark-1280.png) | [after](after/history-dark-1280.png) | `history-dark-1280` (history) | 1280x900 · dark | desktop sidebar / bounded responsive canvas |
| [before](before/history-detail-dark-390.png) | [after](after/history-detail-dark-390.png) | `history-detail-dark-390` (history-detail) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/history-detail-light-390.png) | [after](after/history-detail-light-390.png) | `history-detail-light-390` (history-detail) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/history-detail-dark-1280.png) | [after](after/history-detail-dark-1280.png) | `history-detail-dark-1280` (history-detail) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; persistent master-detail list |
| [before](before/history-detail-light-1280.png) | [after](after/history-detail-light-1280.png) | `history-detail-light-1280` (history-detail) | 1280x900 · light | desktop sidebar / bounded responsive canvas; persistent master-detail list; light theme tokens |
| [before](before/history-detail-dark-1920.png) | [after](after/history-detail-dark-1920.png) | `history-detail-dark-1920` (history-detail) | 1920x1080 · dark | desktop sidebar / bounded responsive canvas; persistent master-detail list |
| [before](before/settings-dark-390.png) | [after](after/settings-dark-390.png) | `settings-dark-390` (settings) | 390x844 · dark | mobile typography + target hierarchy; Settings category rail on tablet/desktop |
| [before](before/settings-light-390.png) | [after](after/settings-light-390.png) | `settings-light-390` (settings) | 390x844 · light | mobile typography + target hierarchy; Settings category rail on tablet/desktop; light theme tokens |
| [before](before/settings-dark-1024.png) | [after](after/settings-dark-1024.png) | `settings-dark-1024` (settings) | 1024x768 · dark | tablet rail / two-lane layout; Settings category rail on tablet/desktop |
| [before](before/settings-light-1280.png) | [after](after/settings-light-1280.png) | `settings-light-1280` (settings) | 1280x900 · light | desktop sidebar / bounded responsive canvas; Settings category rail on tablet/desktop; light theme tokens |
| [before](before/settings-profile-dark-1280.png) | [after](after/settings-profile-dark-1280.png) | `settings-profile-dark-1280` (settings-page) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; Settings category rail on tablet/desktop |
| [before](before/settings-training-dark-1280.png) | [after](after/settings-training-dark-1280.png) | `settings-training-dark-1280` (settings-page) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; Settings category rail on tablet/desktop |
| [before](before/settings-data-dark-1280.png) | [after](after/settings-data-dark-1280.png) | `settings-data-dark-1280` (settings-page) | 1280x900 · dark | desktop sidebar / bounded responsive canvas; Settings category rail on tablet/desktop |
| [before](before/onboarding-dark-390.png) | [after](after/onboarding-dark-390.png) | `onboarding-dark-390` (onboarding) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/onboarding-light-390.png) | [after](after/onboarding-light-390.png) | `onboarding-light-390` (onboarding) | 390x844 · light | mobile typography + target hierarchy; light theme tokens |
| [before](before/onboarding-step1-dark-390.png) | [after](after/onboarding-step1-dark-390.png) | `onboarding-step1-dark-390` (onboarding-step1) | 390x844 · dark | mobile typography + target hierarchy |
| [before](before/sexgate-dark-390.png) | [after](after/sexgate-dark-390.png) | `sexgate-dark-390` (sexgate) | 390x844 · dark | mobile typography + target hierarchy |

## Measured before/after differences

| Scene | Before overflow / small targets / shell | After overflow / small targets / shell |
|---|---|---|
| `home-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-dark-320` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-dark-412` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-dark-390-200pct` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-dark-768` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-dark-1024` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `home-light-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `home-dark-1440` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `home-dark-1920` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `today-deload-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `empty-home-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `train-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `train-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `train-dark-768` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `train-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `train-light-1440` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `cockpit-draft-dark-1280` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `cockpit-active-dark-390` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `cockpit-active-light-390` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `cockpit-active-dark-390-200pct` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `cockpit-active-dark-1280` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `cockpit-active-light-1280` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `cockpit-active-dark-1920` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `cockpit-paused-dark-390` | 0/0px · 1 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `finish-review-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `finish-review-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `progress-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `progress-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `progress-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `progress-light-1440` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `progress-dark-1920` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `progress-running-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `progress-recovery-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `progress-monthly-dark-1280` | 0/0px · 20 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `plans-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `plans-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `plans-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `plans-detail-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `plans-calendar-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `plans-calendar-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `plans-editor-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `plans-editor-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `library-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master yes | 0/0px · 0 small · brand no · settings rail no · History master no · Library master yes |
| `library-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master yes | 0/0px · 0 small · brand no · settings rail no · History master no · Library master yes |
| `library-detail-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `library-detail-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master yes |
| `library-detail-light-1440` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master yes |
| `history-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `history-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `history-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master no · Library master no |
| `history-detail-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `history-detail-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `history-detail-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master yes · Library master no |
| `history-detail-light-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master yes · Library master no |
| `history-detail-dark-1920` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail no · History master yes · Library master no |
| `settings-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `settings-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `settings-dark-1024` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail yes · History master no · Library master no |
| `settings-light-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail yes · History master no · Library master no |
| `settings-profile-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail yes · History master no · Library master no |
| `settings-training-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail yes · History master no · Library master no |
| `settings-data-dark-1280` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand yes · settings rail yes · History master no · Library master no |
| `onboarding-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `onboarding-light-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `onboarding-step1-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |
| `sexgate-dark-390` | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no | 0/0px · 0 small · brand no · settings rail no · History master no · Library master no |

## Inspected surfaces

- `home` — 11 capture(s)
- `empty` — 1 capture(s)
- `train` — 5 capture(s)
- `cockpit-draft` — 1 capture(s)
- `cockpit-active` — 6 capture(s)
- `cockpit-paused` — 1 capture(s)
- `finish-review` — 2 capture(s)
- `progress` — 5 capture(s)
- `progress-context` — 3 capture(s)
- `plans` — 3 capture(s)
- `plans-detail` — 1 capture(s)
- `plans-calendar` — 2 capture(s)
- `plans-editor` — 2 capture(s)
- `library` — 2 capture(s)
- `library-detail` — 3 capture(s)
- `history` — 3 capture(s)
- `history-detail` — 5 capture(s)
- `settings` — 4 capture(s)
- `settings-page` — 3 capture(s)
- `onboarding` — 2 capture(s)
- `onboarding-step1` — 1 capture(s)
- `sexgate` — 1 capture(s)

The rendered PNGs were opened and visually inspected (not merely generated): Home/Train/cockpit/Progress/Plans/History/Library/Settings at phone/tablet/desktop/ultrawide in Studio dark and light, onboarding/sex gate, empty/deload states, finish review, pause, 200% text, and the responsive Home/surface extensions. Issues found during inspection were corrected before the final capture: the Home week rail full-width mobile fit, desktop cockpit grid scoped to active sessions with margin reset, 44px workout inputs/RPE, History screen width/sidebar clearance and master-detail overflow, Settings overlay false-positive clipped-panel overflow detection, and 200% active-sticky reflow.

## Known exceptions / device-dependent items

- **Anatomy SVG regions:** the thirty small SVG muscle shapes on library/anatomy figures are tappable `role=button` graphic regions; their hit shapes are intrinsically below 44×44px in places. They are supplementary pointer shortcuts alongside the adjacent ≥44px muscle-region button list and are reported separately from rectangular controls in manifests (`graphicRegionCount`). This is documented in `../ACCESSIBILITY.md` and `../COMPONENTS.md` rather than claimed as 44px rectangular coverage.
- **Real Android/Garmin permissions, sensors, alarms, physical-device acceptance and signed APK publication** were not performed; no signing credentials/keystore were available. The private announcement/signing artifacts remain owner-controlled.

