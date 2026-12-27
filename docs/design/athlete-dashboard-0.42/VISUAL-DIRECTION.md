# Athlete Dashboard 0.42 — Studio 3.0 visual direction

## Principles

- **Answers before widgets.** The first viewport states recovery context,
  today's training decision and one meaningful progress headline. Detail follows
  in flat, divider-separated sections.
- **Studio 3.0 only.** Warm paper/charcoal tones, teal primary action, semantic
  tokens from `css/tokens.css`, sentence-case hierarchy, calm type scale, no
  gradients as decoration, no new palette, no card stack.
- **Editorial density.** One strong headline, compact lede, tabular numerals
  for metrics, small uppercase labels only for eyebrows/keys. Avoid jargon such
  as EWMA/ACWR in primary copy; explain in progressive disclosure.
- **Honest visual grammar.** Solid fill = measured; dashed outline/`est.`
  label = estimated; neutral chip = user-entered; muted dash = missing. Never
  use colour alone to carry status.

## Layout

| Width | Direction |
| --- | --- |
| 320–430px | Single column. Briefing headline + decision first; week as stacked ledger or horizontal calendar; bottom safe-area padding; 44px controls; no horizontal overflow at 200% text. |
| 431–979px (tablet) | Two-column grid or 7-column week canvas; persistent left rail optional; widgets span 1–2 columns. |
| ≥980px | 12-column grid, max readable width ~1240–1320px; sticky context sidecar optional; week canvas can become full 7 columns. |

## Typography

- Headline: 1.7–3rem, tight tracking, short sentence.
- Section title: 1.05–1.2rem, sentence case.
- Eyebrow: 0.66–0.70rem, uppercase, wide tracking, accent or secondary text.
- Metrics: tabular numerals, 1.0–2.2rem, unit smaller and muted.
- Supporting copy: 0.72–0.82rem, line-height 1.4–1.5, max 62–70ch.

## Component rules

- **Panels:** `surface-1`, 1px `divider`, `radius-xl`; use flat sections with
  top dividers for long lists rather than nested cards.
- **Status chips:** Strength uses `--domain-strength`, running
  `--domain-endurance`, conditioning/F45 `--accent`, recovery
  `--domain-recovery`, motorised `--data-6`. Same chip in every concept/surface.
- **Charts:** always title + basised/unit label + text data table/disclosure +
  accessible `role="img"` label. Preserve gaps and zero values; no smoothing
  across missing samples.
- **Provenance chips:** measured / estimated / user-entered / missing are
  textual plus dot, never colour-only.
- **Primary action:** one filled teal action per view (e.g. Start today's
  session or Open daily briefing). Secondary actions are quiet text/ghost.
- **Dialogs:** managed modal semantics, Escape/Back close, focus returns to
  trigger, 44px targets, scroll within dialog.

## Accessibility and themes

- Studio dark and Light (`data-theme`), AA contrast for text and non-text
  controls.
- 200% text reflow with no clipped values; charts have textual summaries.
- Reduced motion respected; no essential information conveyed by animation.
- Touch targets ≥44×44px; keyboard path for calendar days, filters, widget
  customisation and dialogs.
- Safe areas for mobile bottom navigation.

## Concept differences

- **A — Daily Brief:** most editorial and calm; ledger rows; best for a single
  primary screen that answers "what now?".
- **B — Signal Deck:** most configurable and information-dense; widgets carry
  source chips; best for athletes who want their own dashboard composition.
- **C — Week Canvas:** calendar-first; best for hybrid/multi-sport athletes who
  think in weeks and sessions.
