# Athlete Dashboard 0.42 — synthetic data and isolation

All three concepts read `concepts/concept-data.js`, a deterministic fictional
athlete ("Avery Synthetic") and mixed training week:

- Monday upper strength 60 min RPE 8 = 480 sRPE
- Tuesday F45 45 min RPE 8 = 360 sRPE (conditioning, zero running)
- Wednesday recovery walk 30 min, unrated
- Thursday lower strength 55 min RPE 8 = 440 sRPE
- Friday run 35 min RPE 5 = 175 sRPE
- Saturday enduro 90 min, unrated, motorised separately
- Sunday rest

No real athlete data, credentials, GPS routes, photos, device serials or health
records are included. Values are consistent with the 0.41.2 golden mixed-week
test.

Isolation:

- Files live only under `docs/design/athlete-dashboard-0.42/`.
- No file is imported by `js/` or referenced by `index.html`, `sw.js` or the
  staged production allowlist.
- Concepts load only local CSS (`css/tokens.css`, `concept.css`) and local data;
  no network request, remote font, analytics or CDN.
- Design concepts are excluded from `npm run precache:gen` output by the existing
  docs exclusion and module-graph boundary.
