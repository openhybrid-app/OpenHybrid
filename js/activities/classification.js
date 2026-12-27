// @ts-check
// =============================================================================
// ACTIVITY CLASSIFICATION — extensible, evidence-led activity type model
//
// FIT sport / sub-sport (recorded separately, never overwritten) plus reliable
// recording evidence classify an activity. Unknown/missing sport stays `other`
// and can be corrected by the athlete. Distance alone never makes a cycling,
// swimming, motorised or functional recording a run.
// =============================================================================

/** @typedef {'strength'|'run'|'activity'} ActivityKind */

/**
 * Every supported canonical activity type. `kind` is the History row family
 * used by existing analytics; `motorized` keeps motorised distance out of
 * human-powered totals; `conditioning` marks functional conditioning work.
 */
export const ACTIVITY_TYPES = Object.freeze({
  strength: { label: 'Strength training', shortLabel: 'Strength', kind: 'strength', group: 'strength', conditioning: false, motorized: false, humanDistance: false, runType: null, icon: 'dumbbell' },
  functional: { label: 'Functional training', shortLabel: 'Functional', kind: 'activity', group: 'conditioning', conditioning: true, motorized: false, humanDistance: false, runType: null, icon: 'activity' },
  hiit: { label: 'HIIT', shortLabel: 'HIIT', kind: 'activity', group: 'conditioning', conditioning: true, motorized: false, humanDistance: false, runType: null, icon: 'bolt' },
  cardio: { label: 'Cardio', shortLabel: 'Cardio', kind: 'activity', group: 'conditioning', conditioning: true, motorized: false, humanDistance: false, runType: null, icon: 'heart' },
  circuit: { label: 'Circuit training', shortLabel: 'Circuit', kind: 'activity', group: 'conditioning', conditioning: true, motorized: false, humanDistance: false, runType: null, icon: 'shuffle' },
  cross_training: { label: 'Cross-training', shortLabel: 'Cross-training', kind: 'activity', group: 'conditioning', conditioning: true, motorized: false, humanDistance: false, runType: null, icon: 'shuffle' },
  running: { label: 'Running', shortLabel: 'Run', kind: 'run', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: 'run', icon: 'run' },
  trail_running: { label: 'Trail running', shortLabel: 'Trail run', kind: 'run', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: 'run', icon: 'run' },
  treadmill_running: { label: 'Treadmill running', shortLabel: 'Treadmill', kind: 'run', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: 'run', icon: 'run' },
  walking: { label: 'Walking', shortLabel: 'Walk', kind: 'run', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: 'walk', icon: 'walk' },
  hiking: { label: 'Hiking', shortLabel: 'Hike', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'mountain' },
  cycling: { label: 'Cycling', shortLabel: 'Cycling', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'activity' },
  indoor_cycling: { label: 'Indoor cycling', shortLabel: 'Indoor bike', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'activity' },
  mountain_biking: { label: 'Mountain biking', shortLabel: 'MTB', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'mountain' },
  swimming: { label: 'Swimming', shortLabel: 'Swim', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'activity' },
  rowing: { label: 'Rowing', shortLabel: 'Rowing', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'activity' },
  elliptical: { label: 'Elliptical', shortLabel: 'Elliptical', kind: 'activity', group: 'conditioning', conditioning: true, motorized: false, humanDistance: false, runType: null, icon: 'activity' },
  mobility: { label: 'Mobility', shortLabel: 'Mobility', kind: 'activity', group: 'mind-body', conditioning: false, motorized: false, humanDistance: false, runType: null, icon: 'activity' },
  yoga: { label: 'Yoga', shortLabel: 'Yoga', kind: 'activity', group: 'mind-body', conditioning: false, motorized: false, humanDistance: false, runType: null, icon: 'activity' },
  pilates: { label: 'Pilates', shortLabel: 'Pilates', kind: 'activity', group: 'mind-body', conditioning: false, motorized: false, humanDistance: false, runType: null, icon: 'activity' },
  multisport: { label: 'Multisport', shortLabel: 'Multisport', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'activity' },
  skiing: { label: 'Skiing', shortLabel: 'Skiing', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'mountain' },
  snowboarding: { label: 'Snowboarding', shortLabel: 'Snowboard', kind: 'activity', group: 'endurance', conditioning: false, motorized: false, humanDistance: true, runType: null, icon: 'mountain' },
  motocross: { label: 'Motocross', shortLabel: 'Motocross', kind: 'activity', group: 'motorised', conditioning: false, motorized: true, humanDistance: false, runType: null, icon: 'mountain' },
  motorcycling: { label: 'Motorcycling', shortLabel: 'Motorcycling', kind: 'activity', group: 'motorised', conditioning: false, motorized: true, humanDistance: false, runType: null, icon: 'mountain' },
  enduro: { label: 'Enduro', shortLabel: 'Enduro', kind: 'activity', group: 'motorised', conditioning: false, motorized: true, humanDistance: false, runType: null, icon: 'mountain' },
  other: { label: 'Other activity', shortLabel: 'Activity', kind: 'activity', group: 'other', conditioning: false, motorized: false, humanDistance: false, runType: null, icon: 'activity' },
});

export const ACTIVITY_TYPE_IDS = Object.freeze(Object.keys(ACTIVITY_TYPES));

/** Optional class/subtype focus for conditioning-family activities (e.g. F45). */
export const ACTIVITY_SUBTYPES = Object.freeze(['cardio', 'resistance', 'hybrid', 'other']);
export const ACTIVITY_SUBTYPE_LABELS = Object.freeze({
  cardio: 'Cardio focus',
  resistance: 'Resistance focus',
  hybrid: 'Hybrid strength + cardio',
  other: 'Other focus',
});

/** @param {unknown} value */
export function normalizeActivitySubtype(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  return ACTIVITY_SUBTYPES.includes(raw) ? raw : null;
}

export function activitySubtypeLabel(value) {
  const normalized = normalizeActivitySubtype(value);
  return normalized ? ACTIVITY_SUBTYPE_LABELS[normalized] : '';
}

const ALIASES = Object.freeze({
  strength_training: 'strength', strength: 'strength', weights: 'strength', weight_training: 'strength', free_weights: 'strength', lifting: 'strength',
  functional_training: 'functional', functional: 'functional', functional_strength: 'functional', metcon: 'functional', boot_camp: 'functional', bootcamp: 'functional', f45: 'functional',
  hiit: 'hiit', high_intensity_interval_training: 'hiit', interval_training: 'hiit', intervals: 'hiit', amrap: 'hiit', emom: 'hiit', tabata: 'hiit',
  cardio_training: 'cardio', cardio: 'cardio', aerobic: 'cardio', aerobic_training: 'cardio',
  circuit_training: 'circuit', circuit: 'circuit', crossfit: 'cross_training', cross_training: 'cross_training', crosstraining: 'cross_training', cross_training_2: 'cross_training',
  running: 'running', run: 'running', street_running: 'running', track_running: 'running', road_running: 'running', generic_running: 'running',
  trail: 'trail_running', trail_running: 'trail_running', trail_run: 'trail_running',
  treadmill: 'treadmill_running', treadmill_running: 'treadmill_running', indoor_running: 'treadmill_running',
  walking: 'walking', walk: 'walking', casual_walking: 'walking',
  hiking: 'hiking', hike: 'hiking', mountaineering: 'hiking', backpacking: 'hiking',
  cycling: 'cycling', bike: 'cycling', biking: 'cycling', road_cycling: 'cycling', outdoor_cycling: 'cycling', generic_cycling: 'cycling',
  indoor_cycling: 'indoor_cycling', spin: 'indoor_cycling', spinning: 'indoor_cycling', stationary_bike: 'indoor_cycling', virtual_ride: 'indoor_cycling',
  mountain_biking: 'mountain_biking', mountain_bike: 'mountain_biking', mountainbiking: 'mountain_biking', mtb: 'mountain_biking', enduro_mountain_biking: 'mountain_biking',
  swimming: 'swimming', swim: 'swimming', lap_swimming: 'swimming', open_water: 'swimming', pool_swimming: 'swimming',
  rowing: 'rowing', row: 'rowing', indoor_rowing: 'rowing', water_rowing: 'rowing', ergometer: 'rowing',
  elliptical: 'elliptical', ellip: 'elliptical', cross_trainer: 'elliptical',
  mobility: 'mobility', stretching: 'mobility', stretch: 'mobility', mobility_training: 'mobility', recovery: 'mobility', flexibility_training: 'mobility',
  yoga: 'yoga', pilates: 'pilates',
  multisport: 'multisport', multi_sport: 'multisport', triathlon: 'multisport', duathlon: 'multisport', brick: 'multisport', swim_run: 'multisport', adventure_race: 'multisport',
  skiing: 'skiing', alpine_skiing: 'skiing', nordic_skiing: 'skiing', cross_country_skiing: 'skiing', backcountry_skiing: 'skiing', downhill_skiing: 'skiing', indoor_skiing: 'skiing', snowshoeing: 'skiing',
  snowboarding: 'snowboarding', snowboard: 'snowboarding',
  motocross: 'motocross', moto: 'motocross', moto_x: 'motocross', enduro_motocross: 'motocross',
  motorcycling: 'motorcycling', motorcycle: 'motorcycling', motorcycling_generic: 'motorcycling', motorcycle_riding: 'motorcycling', street_motorcycling: 'motorcycling', motor_sports: 'motorcycling', motorsports: 'motorcycling',
  enduro: 'enduro', enduro_riding: 'enduro',
  generic: '', unknown: '', other: 'other', sport: '', trucker_workout: 'functional', obstacle: 'functional', breathing: 'mobility',
});

export const LEGACY_ALIASES = Object.freeze({
  strength: 'strength', gym: 'strength', run: 'running', walk: 'walking', ride: 'cycling', cycle: 'cycling',
});

/** Normalize a key or display string for alias lookup. */
function keyOf(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
}

/** Numeric FIT sport values (official profile) for callers where enums arrive raw. */
const FIT_SPORT_NUM = Object.freeze({
  0: 'generic', 1: 'running', 2: 'cycling', 3: 'transition', 4: 'fitness_equipment', 5: 'swimming',
  6: 'basketball', 7: 'soccer', 8: 'tennis', 9: 'american_football', 10: 'training', 11: 'walking',
  12: 'cross_country_skiing', 13: 'alpine_skiing', 14: 'snowboarding',
  15: 'rowing', 16: 'mountaineering', 17: 'hiking', 18: 'multisport', 21: 'e_biking',
  22: 'motorcycling', 47: 'boxing', 62: 'hiit', 81: 'motor_sports', 86: 'mobility',
});
const FIT_SUBSPORT_NUM = Object.freeze({
  0: 'generic', 1: 'treadmill', 2: 'street', 3: 'trail', 4: 'track', 5: 'spin', 6: 'indoor_cycling',
  7: 'road', 8: 'mountain', 10: 'recumbent', 11: 'cyclocross', 12: 'hand_cycling', 13: 'track_cycling',
  14: 'indoor_rowing', 15: 'elliptical', 16: 'stair_climbing', 17: 'lap_swimming', 18: 'open_water',
  19: 'flexibility_training', 20: 'strength_training', 21: 'warm_up', 23: 'exercise', 25: 'indoor_skiing',
  26: 'cardio_training', 27: 'indoor_walking', 28: 'e_bike_fitness', 29: 'bmx', 30: 'casual_walking',
  31: 'speed_walking', 32: 'bike_to_run_transition', 33: 'run_to_bike_transition', 34: 'swim_to_bike_transition',
  35: 'atv', 36: 'motocross', 42: 'skate_skiing', 43: 'yoga', 44: 'pilates', 45: 'indoor_running',
  46: 'gravel_cycling', 47: 'e_bike_mountain', 48: 'commuting', 49: 'mixed_surface', 59: 'obstacle',
  62: 'breathing', 68: 'indoor_climbing', 69: 'bouldering', 70: 'hiit', 73: 'amrap', 74: 'emom', 75: 'tabata',
  78: 'triathlon', 79: 'duathlon', 80: 'brick', 81: 'swim_run', 82: 'adventure_race', 83: 'trucker_workout',
  124: 'rucking', 123: 'enduro',
});

function normalizeRawSport(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return FIT_SPORT_NUM[value] || '';
  }
  const key = keyOf(value);
  if (/^\d+$/.test(key)) return FIT_SPORT_NUM[Number(key)] || '';
  return key;
}
function normalizeRawSubSport(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return FIT_SUBSPORT_NUM[value] || '';
  }
  const key = keyOf(value);
  if (/^\d+$/.test(key)) return FIT_SUBSPORT_NUM[Number(key)] || '';
  return key;
}

const VALID_IDS = new Set(ACTIVITY_TYPE_IDS);

/** Coerce a stored/requested override to a canonical activity type. */
export function normalizeActivityType(value, fallback = 'other') {
  if (value && VALID_IDS.has(value)) return value;
  const key = keyOf(value);
  if (VALID_IDS.has(key)) return key;
  if (ALIASES[key]) return ALIASES[key];
  if (LEGACY_ALIASES[key]) return LEGACY_ALIASES[key];
  return VALID_IDS.has(fallback) ? fallback : 'other';
}

export function activityTypeDefinition(type) {
  return ACTIVITY_TYPES[normalizeActivityType(type)] || ACTIVITY_TYPES.other;
}
export function activityTypeLabel(type) {
  return activityTypeDefinition(type).label;
}
export function activityTypeKind(type) {
  return activityTypeDefinition(type).kind;
}
export function isMotorizedActivityType(type) {
  return activityTypeDefinition(type).motorized;
}
export function isConditioningActivityType(type) {
  return activityTypeDefinition(type).conditioning;
}
export function isStrengthActivityType(type) {
  return normalizeActivityType(type) === 'strength';
}
export function isRunLikeActivityType(type) {
  return activityTypeDefinition(type).kind === 'run';
}
export function runTypeForActivityType(type) {
  return activityTypeDefinition(type).runType || null;
}
export function activityTypeIconName(type) {
  return activityTypeDefinition(type).icon || 'activity';
}

export function activityTypeOptions() {
  return ACTIVITY_TYPE_IDS.map((id) => ({ value: id, label: ACTIVITY_TYPES[id].label }));
}

/**
 * Map a recorded FIT sport/sub-sport plus available recording evidence to a
 * canonical activity type. Returns the neutral `other` when evidence is absent
 * or contradictory, and never overlays user custom names.
 *
 * @param {{
 *   sport?: unknown, subSport?: unknown,
 *   hasDistance?: boolean, hasGps?: boolean, hasSets?: boolean, hasReps?: boolean,
 *   hasIntervals?: boolean, hasPower?: boolean, hasElevation?: boolean,
 *   sourceName?: string,
 * }} input
 */
export function classifyFitActivity(input = {}) {
  const sport = normalizeRawSport(input.sport);
  const subSport = normalizeRawSubSport(input.subSport);
  const subKey = keyOf(subSport);
  const sportKey = keyOf(sport);
  const subType = ALIASES[subKey] || (VALID_IDS.has(subKey) ? subKey : '');
  const subIsGeneric = !subKey || subKey === 'generic' || subKey === 'unknown';

  // Explicit sub-sport is the strongest classification evidence, except when
  // it describes a terrain/equipment variant of a sport (handled below).
  if (subKey) {
    if (['strength_training', 'strength', 'weights', 'weight_training'].includes(subKey)) return 'strength';
    if (['hiit', 'high_intensity_interval_training', 'amrap', 'emom', 'tabata'].includes(subKey)) return 'hiit';
    if (['functional_training', 'functional', 'boot_camp', 'bootcamp'].includes(subKey)) return 'functional';
    if (['cardio_training', 'cardio', 'aerobic'].includes(subKey)) return 'cardio';
    if (['circuit_training', 'circuit'].includes(subKey)) return 'circuit';
    if (['cross_training', 'crossfit', 'crosstraining'].includes(subKey)) return 'cross_training';
    if (['mobility', 'stretching'].includes(subKey)) return 'mobility';
    if (subKey === 'yoga') return 'yoga';
    if (subKey === 'pilates') return 'pilates';
    if (['trail'].includes(subKey)) return 'trail_running';
    if (['treadmill', 'indoor_running'].includes(subKey)) return 'treadmill_running';
    if (['indoor_cycling', 'spin', 'stationary_bike', 'spin_class'].includes(subKey)) return 'indoor_cycling';
    if (['mountain', 'mountain_biking', 'mtb', 'enduro_mountain_biking'].includes(subKey)) return sportKey === 'cycling' || sportKey === '' ? 'mountain_biking' : (sportKey === 'motorcycling' || sportKey === 'motorcycle' ? 'motocross' : 'mountain_biking');
    if (['elliptical', 'cross_trainer'].includes(subKey)) return 'elliptical';
    if (['indoor_rowing', 'water_rowing', 'row'] .includes(subKey)) return 'rowing';
    if (subKey === 'lap_swimming' || subKey === 'open_water') return 'swimming';
    if (subKey === 'hiking' || subKey === 'mountaineering' || subKey === 'backpacking') return 'hiking';
    if (subKey === 'walking' || subKey === 'casual_walking' || subKey === 'speed_walking' || subKey === 'indoor_walking') return 'walking';
    if (subKey === 'motocross' || subKey === 'motocross_enduro' || subKey === 'moto') return 'motocross';
    if (subKey === 'enduro' || subKey === 'enduro_riding') return 'enduro';
    if (['motorcycling', 'motorcycle_riding', 'street_motorcycling'].includes(subKey)) return 'motorcycling';
    if (['multi_sport', 'triathlon', 'duathlon'].includes(subKey)) return 'multisport';
    if (subKey === 'road_cycling' || subKey === 'road' && sportKey === 'cycling') return 'cycling';
    if (subKey === 'gravel_cycling' || subKey === 'commuting' || subKey === 'mixed_surface') return 'cycling';
  }

  // Primary FIT sport.
  if (sportKey === 'running' || sportKey === 'run') {
    if (subKey === 'trail') return 'trail_running';
    if (subKey === 'treadmill' || subKey === 'indoor_running') return 'treadmill_running';
    return 'running';
  }
  if (sportKey === 'walking' || sportKey === 'walk') {
    if (subKey === 'hiking' || subKey === 'mountaineering') return 'hiking';
    return 'walking';
  }
  if (sportKey === 'hiking' || sportKey === 'mountaineering') return 'hiking';
  if (sportKey === 'cycling' || sportKey === 'biking' || sportKey === 'bike') {
    if (subKey === 'spin' || subKey === 'indoor_cycling' || subKey === 'spin_class') return 'indoor_cycling';
    if (subKey === 'mountain' || subKey === 'mountain_biking' || subKey === 'mtb') return 'mountain_biking';
    return 'cycling';
  }
  if (sportKey === 'swimming' || sportKey === 'swim') return 'swimming';
  if (sportKey === 'rowing' || sportKey === 'row' || sportKey === 'rowing_indoor') return 'rowing';
  if (sportKey === 'multisport' || sportKey === 'multi_sport' || sportKey === 'triathlon') return 'multisport';
  if (sportKey === 'skiing' || sportKey === 'alpine_skiing' || sportKey === 'cross_country_skiing' || sportKey === 'nordic_skiing' || sportKey === 'indoor_skiing' || sportKey === 'snowshoeing') return 'skiing';
  if (sportKey === 'snowboarding' || sportKey === 'snowboard') return 'snowboarding';
  if (sportKey === 'hiit' || sportKey === 'high_intensity_interval_training') return 'hiit';
  if (sportKey === 'mobility' || sportKey === 'flexibility_training') return 'mobility';
  if (sportKey === 'motorcycling' || sportKey === 'motorcycle' || sportKey === 'motorsports' || sportKey === 'motorcycle_riding') {
    if (subKey === 'motocross') return 'motocross';
    if (subKey === 'enduro') return 'enduro';
    return 'motorcycling';
  }
  if (sportKey === 'hiking' || sportKey === 'mountaineering' || sportKey === 'backpacking') return 'hiking';
  if (sportKey === 'fitness_equipment') {
    if (subKey === 'elliptical') return 'elliptical';
    if (subKey === 'indoor_cycling' || subKey === 'spin') return 'indoor_cycling';
    if (subKey === 'indoor_rowing') return 'rowing';
    if (subKey === 'stair_climbing') return 'cardio';
    if (subKey === 'strength_training') return 'strength';
    if (subKey === 'hiit') return 'hiit';
    if (subKey === 'functional_training') return 'functional';
    return 'cardio';
  }
  if (sportKey === 'training' || sportKey === 'fitness' || sportKey === 'workout') {
    if (input.hasReps || input.hasSets) return 'strength';
    if (subType && subType !== 'other') return subType;
    if (subKey === 'warm_up' || subKey === 'exercise') return 'functional';
    if (input.hasIntervals || input.hasPower) return 'hiit';
    return 'functional';
  }
  if (sportKey === 'generic' || sportKey === '') {
    if (input.hasReps || input.hasSets) return 'strength';
    if (subKey === 'strength_training') return 'strength';
    if (subKey === 'hiit') return 'hiit';
    if (subKey === 'functional_training') return 'functional';
    if (subKey === 'cardio_training') return 'cardio';
    if (subKey === 'mobility') return 'mobility';
    if (subKey === 'yoga') return 'yoga';
    if (subKey === 'pilates') return 'pilates';
    return 'other';
  }
  if (subType && subType !== 'other') return subType;
  // e-bike / unusual sports are still human-powered activity types unless
  // explicitly motorised; fall back to other so the user can override.
  return 'other';
}

/**
 * Resolve a stored activity type override, else the original classification,
 * else a legacy activity's natural type.
 */
export function resolveActivityType(recording, fallbackKind = 'activity', fallbackRun = null) {
  if (recording?.activityType && VALID_IDS.has(recording.activityType)) return recording.activityType;
  if (recording?.recordedSport || recording?.recordedSubSport) {
    return classifyFitActivity({ sport: recording.recordedSport, subSport: recording.recordedSubSport });
  }
  if (fallbackKind === 'strength') return 'strength';
  if (fallbackKind === 'run') return fallbackRun?.type === 'walk' ? 'walking' : 'running';
  return 'other';
}
