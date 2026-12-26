// @ts-check
// =============================================================================
// M3 — INTENTIONAL DIFFERENCE REGISTER FROM 0.40.0
// (docs/design/advanced-programming-0.41/m3/src/differences.js)
//
// Machine-readable register consumed by docs/tests/evidence. Differences are
// deliberate contract improvements or documented compatibility boundaries; any
// new difference requires updating this register, tests and M3 docs together.
// =============================================================================
export const INTENTIONAL_DIFFERENCES = Object.freeze([
  Object.freeze({
    id: 'D-01',
    area: 'Evidence comparability — environment and setup',
    baseline: '0.40.0 adaptive progression could compare machine loads across different gyms/equipment profiles and setup changes.',
    m3: 'Environment/setup identity is part of evidence compatibility; a mismatched row is excluded and the destination is a baseline or needs-input. Same-profile history remains comparable.',
    evidence: ['tests/m1_scenarios.test.js', 'tests/m3_progression_parity_performance.test.js'],
  }),
  Object.freeze({
    id: 'D-02',
    area: 'Technique/support rows and mixed-load evidence',
    baseline: 'Drop/technique rows or mixed-load history could make completed anchors uncomparable or contaminate anchor evidence.',
    m3: 'Warm-ups and structured support/technique rows are excluded from progression anchors by default; mixed-load/convention anchor rows fail closed with explicit anchor-evidence warnings instead of guessing.',
    evidence: ['tests/m1_rounding_effort_accounting.test.js', 'tests/m1_extended_edge_audit.test.js', 'tests/m3_progression_simulations.test.js'],
  }),
  Object.freeze({
    id: 'D-03',
    area: 'Unified effort normalizer',
    baseline: 'Barbell and adaptive effort readers disagreed on malformed/out-of-range imported RIR/RPE values.',
    m3: 'One half-step validator treats malformed, out-of-range, conflicting and RIR-above-failure values as neutral (never 0 RIR); valid RIR/RPE aliases normalize to canonical RIR range.',
    evidence: ['tests/m1_rounding_effort_accounting.test.js', 'tests/m3_progression_recommendation.test.js'],
  }),
  Object.freeze({
    id: 'D-04',
    area: 'Return staging and adapted/reduced sessions',
    baseline: 'Time-adapted/return-reduced history was not explicitly marked as non-progression evidence; return thresholds and recovery interplay were incidental.',
    m3: 'Fixed transparent 15/41-day thresholds (>=42 restart needs starting load), adapted/reduced sessions excluded from progression evidence, and guard precedence is deload > return > stall > recovery > hard effort > base.',
    evidence: ['tests/m1_scenarios.test.js', 'tests/m3_progression_simulations.test.js'],
  }),
  Object.freeze({
    id: 'D-05',
    area: 'Guarded step policy and rounding explanation',
    baseline: 'Adaptive step guard used a legacy 10% reference/20% ceiling on added load and could block owned 2.5 kg ladder steps; rounding explanations were incomplete.',
    m3: 'Explicit policy-owned step guard modes: legacy-ratio compatibility, absolute owned rung/step, total-load-ratio using known bodyweight; time/distance/reps-only steps bypass load guards; requested/applied/rule records are always emitted.',
    evidence: ['tests/m1_scenarios.test.js', 'tests/m3_progression_parity_performance.test.js'],
  }),
  Object.freeze({
    id: 'D-06',
    area: 'Training-max resolution and percentage loads',
    baseline: 'J&T labels exposed percentage targets without wired dated training-max records or explicit fail-closed missing-TM state.',
    m3: 'Dated immutable training-max records resolve with exact exercise/setup/environment/program scope and effective date; missing/stale/mismatched TM produces needs-training-max, never 0 kg or an e1RM guess.',
    evidence: ['tests/m1_scenarios.test.js', 'tests/m3_progression_simulations.test.js'],
  }),
  Object.freeze({
    id: 'D-07',
    area: 'Unified action vocabulary',
    baseline: 'Separate TI1/adaptive/legacy paths returned inconsistent names (load-up/rep-up/hold etc.) and duplicate diagnostics.',
    m3: 'One deterministic NextSessionRecommendation envelope uses canonical actions/status/rule/policy/evidence/explanation; compatibility adapters map to the legacy shape only at the boundary.',
    evidence: ['tests/m3_progression_recommendation.test.js', 'tests/m3_progression_parity_performance.test.js'],
  }),
  Object.freeze({
    id: 'D-08',
    area: 'Structured override preservation and identity',
    baseline: 'No single per-session override object preserving the complete original automatic recommendation, warnings and equipment verification.',
    m3: 'Session-scoped override validates exact occurrence/block/set/field compatibility, preserves complete original recommendation and warnings, reports honest equipmentVerified, and never changes history/policy/TM.',
    evidence: ['tests/m1_scenarios.test.js', 'tests/m3_progression_recommendation.test.js'],
  }),
  Object.freeze({
    id: 'D-09',
    area: 'Repeated exercise blocks and canonical identities',
    baseline: 'Program data keyed lifts by exercise name could not represent repeated exercise blocks independently.',
    m3: 'Blocks/sets keep distinct canonical blockId/setId identities; repeated blocks are evaluated separately with no positional identity merge.',
    evidence: ['tests/m3_progression_simulations.test.js', 'tests/m3_progression_parity_performance.test.js'],
  }),
  Object.freeze({
    id: 'D-10',
    area: 'Legacy rows and schema compatibility',
    baseline: 'Legacy straight-set rows had no canonical block/set snapshots.',
    m3: 'Legacy rows remain read-only and unchanged; M1 legacy adapter/golden parity handles uncomplicated straight-set evidence; schema v24 persistence remains disabled and no data migration is performed in M3.',
    evidence: ['tests/m1_legacy_adapter_and_resolution.test.js', 'tests/m3_progression_parity_performance.test.js'],
  }),
  Object.freeze({
    id: 'D-11',
    area: 'Progression actions for stalled non-weighted modes',
    baseline: 'Old adaptive path mixed stall/recovery handling and could occasionally hold/reduce inconsistently.',
    m3: 'Repeated stall is three comparable misses over 14–56 days with no >1% e1RM improvement: hard/recovery chooses one equipment step down if feasible; otherwise reduces one working set, never auto-deloads, changing TM or removing history.',
    evidence: ['tests/m3_progression_simulations.test.js'],
  }),
  Object.freeze({
    id: 'D-12',
    area: 'Loading-convention volume/e1RM contract',
    baseline: 'Metadata-only entries could zero weighted work; ambiguous dumbbells could be blindly doubled; partial independent sides lacked separate reported work.',
    m3: 'Uses the consolidated 0.41 production/M1 loading contract: explicit implement/weight/rep/side dimensions, no blind doubling or zeroing, partial sides separate, added-load/bodyweight/assisted/banded/time/distance never fabricate external tonnage.',
    evidence: ['tests/release_041_load_classification.test.js', 'tests/release_041_accounting_parity.test.js', 'tests/m3_progression_parity_performance.test.js'],
  }),
]);

export function differencesByArea(area) {
  return INTENTIONAL_DIFFERENCES.filter((entry) => entry.area === area);
}
