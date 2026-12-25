// @ts-check
// Typed helper placeholder imported by simulation for deterministic clones.
export function cloneRecommendation(recommendation) {
  return recommendation == null ? recommendation : JSON.parse(JSON.stringify(recommendation));
}
