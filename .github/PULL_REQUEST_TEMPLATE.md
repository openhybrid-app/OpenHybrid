## Summary

- What user-visible problem does this change solve?
- Relevant `ACCEPTANCE_CRITERIA.md`, `DESIGN_SYSTEM.md` and source owners:
- Explicit non-goals / unrelated findings (reported, not silently implemented):

## Evidence

| Gate | Result | Evidence (test, screenshot, measurement) |
| --- | --- | --- |
| Functional / interaction | | |
| Visual / accessibility | | |
| Data / architecture / regression | | |

- [ ] Existing Studio components and tokens reused; no competing UI, route, setting or metric; no copied third-party assets.
- [ ] Empty/partial/error/offline states and units/date/session identity checked where relevant.
- [ ] 320/390/412px, Light/dark, 200% text, 44px targets and safe areas checked; screenshots inspected with synthetic data.
- [ ] No data loss/history rewrite, unauthorised network/permission/account surface or weakened verification; cancel/Undo/restore tested where relevant.
- [ ] Version/versionCode updated for production changes (`package.json` `version` and `androidVersionCode`).

## Verification

- Targeted tests:
- `npm run verify`:
- `npm run preflight`:
- Real-device checks not run / required:

## Data and compatibility

- State/schema, migration, import/export and Undo impact:
- Android mirror/bridges, PWA offline assets and update impact:
- Dependencies, licensing, security or permissions:

## Handoff

- Residual risks / decisions needed:
- `HANDOFF.md` and `docs/IMPROVEMENT_ROADMAP.md` updated when status changed:

**Do not merge until every required GitHub check is green and maintainers have reviewed the exact head.**
