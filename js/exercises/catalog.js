// @ts-check
import { OPENGYM_EXERCISES } from './opengym-catalogue.js';
// Canonical exercise identity and muscle-volume attribution.
//
// Stored workouts intentionally keep their original display-name keys. This
// catalogue resolves those keys at read time so aliases share history without
// a destructive migration of the local state blob.

export const MUSCLES = Object.freeze([
  'chest', 'upper_chest', 'lats', 'upper_back', 'traps', 'erectors',
  'quads', 'hamstrings', 'glutes', 'adductors', 'calves',
  'front_delts', 'side_delts', 'rear_delts',
  'biceps', 'triceps', 'brachialis', 'forearms', 'core',
]);

export const MOVEMENT_PATTERNS = Object.freeze([
  'squat', 'hinge', 'lunge', 'horizontal_push', 'vertical_push',
  'horizontal_pull', 'vertical_pull', 'shoulder_isolation',
  'elbow_flexion', 'elbow_extension', 'knee_extension', 'knee_flexion',
  'calf_raise', 'core', 'carry', 'conditioning', 'mobility',
  'isometric', 'grip',
]);

export const MOVEMENT_PATTERN_LABELS = Object.freeze({
  squat: 'Squat', hinge: 'Hinge', lunge: 'Lunge',
  horizontal_push: 'Horizontal push', vertical_push: 'Vertical push',
  horizontal_pull: 'Horizontal pull', vertical_pull: 'Vertical pull',
  shoulder_isolation: 'Shoulder isolation', elbow_flexion: 'Elbow flexion',
  elbow_extension: 'Elbow extension', knee_extension: 'Knee extension',
  knee_flexion: 'Knee flexion', calf_raise: 'Calf raise', core: 'Core',
  carry: 'Carry', conditioning: 'Conditioning', mobility: 'Mobility',
  isometric: 'Isometric', grip: 'Grip',
});

export function movementLabel(key) {
  return MOVEMENT_PATTERN_LABELS[key] || String(key || '').replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const EQUIPMENT = Object.freeze([
  'barbell', 'ezBar', 'rack', 'bench', 'dumbbells', 'bands', 'cables', 'machine',
  'pullupBar', 'kettlebells', 'sled', 'sandbag', 'erg', 'bodyweight', 'other',
  'smith', 'suspension', 'abWheel', 'plates',
]);

export const EXERCISE_CATEGORIES = Object.freeze(['push', 'pull', 'legs', 'core', 'conditioning']);
export const EXERCISE_DIFFICULTIES = Object.freeze(['beginner', 'intermediate', 'advanced']);
export const EXERCISE_CATEGORY_LABELS = Object.freeze({
  push: 'Push', pull: 'Pull', legs: 'Legs', core: 'Core', conditioning: 'Conditioning',
});
export const EXERCISE_TYPES = Object.freeze([
  'compound', 'isolation', 'unilateral', 'bilateral', 'bodyweight', 'weighted', 'isometric',
]);
export const EXERCISE_TYPE_LABELS = Object.freeze({
  compound: 'Compound', isolation: 'Isolation', unilateral: 'Unilateral',
  bilateral: 'Bilateral', bodyweight: 'Bodyweight', weighted: 'External load',
  isometric: 'Isometric / hold',
});

// ── Muscle groups (Phase 4D browsing) ────────────────────────────────────────
//
// `MUSCLES` holds 19 anatomical keys, which is exactly the "anatomical clutter"
// 4D asks browsing NOT to expose — a picker with nineteen chips is worse than no
// muscle filter at all. These six are the training words an athlete would
// actually use, and every anatomical key belongs to exactly one of them.
//
// This is a browsing vocabulary only. The per-muscle credits that volume
// analytics depends on are untouched.
export const MUSCLE_GROUPS = Object.freeze({
  chest: { label: 'Chest', muscles: ['chest', 'upper_chest'] },
  back: { label: 'Back', muscles: ['lats', 'upper_back', 'traps', 'erectors'] },
  shoulders: { label: 'Shoulders', muscles: ['front_delts', 'side_delts', 'rear_delts'] },
  arms: { label: 'Arms', muscles: ['biceps', 'triceps', 'brachialis', 'forearms'] },
  legs: { label: 'Legs', muscles: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'] },
  core: { label: 'Core', muscles: ['core'] },
});

/** Anatomical muscle key → its browsing group id. */
const MUSCLE_TO_GROUP = Object.freeze(Object.fromEntries(
  Object.entries(MUSCLE_GROUPS).flatMap(([id, group]) => group.muscles.map((m) => [m, id])),
));

/**
 * The groups an exercise TRAINS DIRECTLY.
 *
 * Full credit (>= 1) only, which is what makes this "primary-muscle" browsing
 * rather than "anything that involves". Filtering on any involvement returns 21
 * exercises for glutes against 8 that actually train them, and a list that
 * answers "what can I do for glutes" with Bench Press is not a filter.
 *
 * @param {{ muscles?: Record<string, number> }} exercise
 * @returns {string[]} group ids
 */
export function primaryMuscleGroups(exercise) {
  const found = new Set();
  for (const [muscle, credit] of Object.entries(exercise?.muscles || {})) {
    if (Number(credit) >= 1 && MUSCLE_TO_GROUP[muscle]) found.add(MUSCLE_TO_GROUP[muscle]);
  }
  return [...found];
}

// Human-readable labels for the canonical exercise-equipment keys. Used by the
// exercise picker and anywhere an equipment token is shown to the athlete, so a
// camelCase key like `ezBar` never leaks to the UI as "ezBar".
export const EQUIPMENT_LABELS = Object.freeze({
  barbell: 'Barbell', ezBar: 'EZ bar', rack: 'Rack', bench: 'Bench',
  dumbbells: 'Dumbbells', bands: 'Bands', cables: 'Cables', machine: 'Machine',
  pullupBar: 'Pull-up bar', kettlebells: 'Kettlebells', sled: 'Sled',
  sandbag: 'Sandbag', erg: 'Erg', bodyweight: 'Bodyweight', other: 'Other',
  smith: 'Smith machine', suspension: 'Suspension trainer', abWheel: 'Ab wheel',
  plates: 'Weight plates',
});

/** Readable label for an exercise-equipment key (falls back to the raw key). */
export function equipmentLabel(key) {
  return EQUIPMENT_LABELS[key] || String(key || '');
}

/** @param {string} id @param {string} name @param {any} options */
function exercise(id, name, options) {
  return Object.freeze({
    id,
    name,
    aliases: Object.freeze(options.aliases || []),
    movement: options.movement,
    equipment: Object.freeze(options.equipment || []),
    category: options.category || 'strength',
    muscles: Object.freeze(options.muscles || {}),
    compound: !!options.compound,
    unilateral: !!options.unilateral,
    bodyweight: !!options.bodyweight,
    volumeEligible: options.volumeEligible !== false,
    instructions: Object.freeze(options.instructions || []),
    difficulty: options.difficulty || null,
    safetyNotes: Object.freeze(options.safetyNotes || []),
  });
}

const P = (id, name, aliases, muscles, extra = {}) => exercise(id, name, {
  aliases, muscles, category: 'push', ...extra,
});
const L = (id, name, aliases, muscles, extra = {}) => exercise(id, name, {
  aliases, muscles, category: 'pull', ...extra,
});
const G = (id, name, aliases, muscles, extra = {}) => exercise(id, name, {
  aliases, muscles, category: 'legs', ...extra,
});
const C = (id, name, aliases, muscles = { core: 1 }, extra = {}) => exercise(id, name, {
  aliases, muscles, category: 'core', ...extra,
});
const X = (id, name, aliases, extra = {}) => exercise(id, name, {
  aliases, muscles: {}, category: 'conditioning', movement: 'conditioning',
  equipment: ['other'], volumeEligible: false, compound: true, ...extra,
});
// The reviewed-metadata block. Named for what it is, not for the batch that
// happened to come first: instructions, difficulty and safety notes are authored
// per exercise and reviewed before shipping, a batch at a time (Phase 4D).
const REVIEWED = (instructions, difficulty, safetyNotes) => ({
  instructions, difficulty, safetyNotes,
});

// A credit is an estimate, not an anatomical involvement list: 1.0 dominant,
// 0.5 meaningful secondary, 0.25 minor contribution, stabilisers omitted.
export const CORE_EXERCISES = Object.freeze([
  // Chest and pressing
  P('barbell_bench_press', 'Barbell Bench Press', ['Bench Press'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['barbell', 'bench'], compound: true,
    ...REVIEWED(
      ['Set your eyes under the bar, plant both feet, and grip a little wider than shoulder width.', 'Lower to the lower chest with the elbows tucked, then press back over the shoulders.'],
      'intermediate',
      ['Use a spotter or safety pins — a failed rep traps the bar across your chest.', 'Keep the wrists stacked over the elbows, and never bounce the bar off the ribs.'],
    ),
  }),
  P('paused_barbell_bench_press', 'Paused Barbell Bench Press', ['Paused Bench Press', 'Paused Bench'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['barbell', 'bench'], compound: true,
    ...REVIEWED(
      ['Use your normal bench setup and lower the bar under control to a consistent touch point.', 'Hold the bar motionless on the chest, then press while keeping the upper back and feet firmly set.'],
      'intermediate',
      ['Use a spotter or correctly positioned safety pins because the pause removes momentum from the hardest part of the lift.', 'Keep the pause controlled without relaxing the torso or letting the bar sink into the chest.'],
    ),
  }),
  P('incline_barbell_bench_press', 'Incline Barbell Bench Press', ['Incline Barbell Press', 'Incline Bench Press'], { upper_chest: 1, front_delts: .5, triceps: .5 }, { movement: 'horizontal_push', equipment: ['barbell', 'bench'], compound: true,
    ...REVIEWED(
      ['Set the bench to about 30 degrees, plant both feet, and grip a little wider than shoulder width.', 'Lower to the upper chest with the elbows tucked, then press back over the shoulders.'],
      'intermediate',
      ['Use a spotter or safety pins — a failed rep on an incline traps the bar across your throat rather than your chest.', 'A steeper bench turns this into a shoulder press; keep it near 30 degrees to stay on the chest.'],
    ),
  }),
  P('dumbbell_bench_press', 'Dumbbell Bench Press', ['DB Bench Press', 'Dumbbell Bench', 'DB Bench'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['dumbbells', 'bench'], compound: true,
    ...REVIEWED(
      [
      'Sit on the end of the bench with the dumbbells on your thighs, then lie back and kick them to your shoulders.',
      'Lower until the upper arms are just below the bench, then press up and slightly together.',
      ],
      'intermediate',
      [
      'Kick the dumbbells into position with your knees instead of pressing them up from the floor.',
      'Keep the shoulder blades set back and the wrists over the elbows through the press.',
      ],
    ),
  }),
  P('incline_dumbbell_press', 'Incline Dumbbell Press', ['Incline DB Press', 'Incline Dumbbell Bench Press'], { upper_chest: 1, front_delts: .5, triceps: .5 }, { movement: 'horizontal_push', equipment: ['dumbbells', 'bench'], compound: true,
    ...REVIEWED(
      ['Set the bench to about 30 degrees and start with the dumbbells at your shoulders.', 'Press up and slightly together, then lower until the upper chest stretches.'],
      'intermediate',
      ['Use your knees to kick the dumbbells into position rather than pressing them from the floor.', 'Keep the shoulder blades set back — a steeper bench shifts the work to the front delts.'],
    ),
  }),
  P('dumbbell_floor_press', 'Dumbbell Floor Press', ['DB Floor Press'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      [
      'Lie on the floor with the dumbbells at your chest and the elbows at about 45 degrees.',
      'Lower until the upper arms touch the floor, pause, then press without rolling the shoulders forward.',
      ],
      'beginner',
      [
      'Keep the load light enough to move into position without dropping it on yourself.',
      'Do not bounce the elbows off the floor; let them touch and press away.',
      ],
    ),
  }),
  P('barbell_floor_press', 'Barbell Floor Press', ['Barbell Floor Presses'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Sit with the bar across your hips, roll back carefully, and set it over your chest with straight arms.',
      'Lower until the upper arms touch the floor, pause, then press to straight arms.',
      ],
      'intermediate',
      [
      'Use a load you can move into position without a rack and a clear floor area.',
      'Do not let the elbows crash into the floor; touch lightly and press.',
      ],
    ),
  }),
  P('dumbbell_fly', 'Dumbbell Fly', ['DB Fly', 'Dumbbell Flye'], { chest: 1 }, { movement: 'horizontal_push', equipment: ['dumbbells', 'bench'],
    ...REVIEWED(
      [
      'Lie on a flat bench with the dumbbells over your chest and a soft bend in the elbows.',
      'Open the arms in a wide arc until the chest stretches, then bring them back together over the chest.',
      ],
      'intermediate',
      [
      'Keep the elbows softly bent; straightening them turns the fly into a risky lever.',
      'Use a load you can control at the stretched position rather than at the top.',
      ],
    ),
  }),
  P('cable_fly', 'Cable Fly', ['Cable Flye'], { chest: 1 }, { movement: 'horizontal_push', equipment: ['cables'],
    ...REVIEWED(
      [
      'Set the pulleys at chest height, take a handle in each hand, and step forward with one foot.',
      'Bring the handles together in front of the chest in a wide arc, then let them open under control.',
      ],
      'intermediate',
      [
      'Keep the elbows softly bent and stop the stretch before the shoulders roll forward.',
      'Stand clear of the stack and do not let the cables snap the arms back.',
      ],
    ),
  }),
  P('machine_chest_fly', 'Machine Chest Fly', ['Machine Flye', 'Pec Dec Fly', 'Pec Deck Fly'], { chest: 1 }, { movement: 'horizontal_push', equipment: ['machine'],
    ...REVIEWED(
      [
      'Adjust the seat so the handles sit at chest height, then sit with your back against the pad.',
      'Bring the handles together in front of the chest, pause, then let them open under control.',
      ],
      'beginner',
      [
      'Set the range stop so the stretch stops before the shoulders are forced back.',
      'Keep the back against the pad instead of arching to move more weight.',
      ],
    ),
  }),
  P('band_chest_press', 'Band Chest Press', [], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['bands'], compound: true,
    ...REVIEWED(
      [
      'Anchor the band behind you at chest height and take a handle in each hand.',
      'Press the handles forward until the arms are straight, then return under control.',
      ],
      'beginner',
      [
      'Check the anchor is secure before you press away from it.',
      'Keep the wrists straight and the elbows slightly below shoulder height.',
      ],
    ),
  }),
  P('push_up', 'Push-Up', ['Push-Ups'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      ['Set the hands a little wider than the shoulders with a straight line from head to heels.', 'Lower until the chest is just off the floor, then press back up without letting the hips drop.'],
      'beginner',
      ['Raise the hands onto a bench rather than letting the hips sag through the set.', 'Keep the elbows angled back rather than flared straight out to the sides.'],
    ),
  }),
  P('feet_elevated_push_up', 'Feet-Elevated Push-Up', ['Decline Push-Up'], { upper_chest: 1, triceps: .5, front_delts: .5 }, { movement: 'horizontal_push', equipment: ['bodyweight', 'bench'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Set the hands under the shoulders and the feet on a bench with a straight line from head to heels.',
      'Lower until the chest is just off the floor, then press back up without letting the hips sag.',
      ],
      'intermediate',
      [
      'Raise the feet only as high as you can hold the plank position.',
      'Keep the elbows angled back rather than flared straight out.',
      ],
    ),
  }),
  P('diamond_push_up', 'Diamond Push-Up', ['Diamond Push-Ups', 'Close-Grip Push-Up', 'Close-Grip Push-Ups'], { triceps: 1, chest: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Set the hands close together under the chest with the index fingers and thumbs forming a diamond.',
      'Lower until the chest touches the hands, then press back up without letting the elbows flare.',
      ],
      'intermediate',
      [
      'Raise the hands onto a bench if the elbows or wrists complain.',
      'Keep the body in one line rather than piking the hips to make it easier.',
      ],
    ),
  }),
  P('dip', 'Dip', ['Dips', 'Chest Dip', 'Chest Dips'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      ['Support yourself on the bars with the arms long and the shoulders down.', 'Lower until the upper arms are about parallel, then press back to the top.'],
      'advanced',
      ['Only go as deep as your shoulders allow comfortably — the bottom is where they are most exposed.', 'Use a band or an assisted machine rather than dropping into the bottom position.'],
    ),
  }),
  P('bench_dip', 'Bench Dip', ['Tricep Dip', 'Tricep Dips'], { triceps: 1, chest: .25 }, { movement: 'elbow_extension', equipment: ['bodyweight', 'bench'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Sit on the edge of a bench with the hands beside the hips and slide the hips forward.',
      'Lower until the upper arms are about parallel, then press back up without shrugging.',
      ],
      'beginner',
      [
      'Keep the shoulders down away from the ears through the dip.',
      'Do not go deeper than a comfortable shoulder range, and use a band if needed.',
      ],
    ),
  }),
  P('close_grip_bench_press', 'Close-Grip Bench Press', ['Close-Grip Bench'], { triceps: 1, chest: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['barbell', 'bench'], compound: true,
    ...REVIEWED(
      ['Lie on a flat bench and grip about shoulder width, not narrower.', 'Lower with the elbows close to your sides, then press back over the shoulders.'],
      'intermediate',
      ['Use a spotter or safety pins — a failed rep traps the bar across your chest.', 'A grip narrower than shoulder width strains the wrists without adding triceps work.'],
    ),
  }),
  P('ez_bar_close_grip_bench_press', 'EZ-Bar Close-Grip Bench Press', ['Close-Grip EZ-Bar Bench Press', 'Close Grip EZ Bar Press', 'EZ-Bar Close-Grip Press', 'EZ Curl Bar Close-Grip Bench Press'], { triceps: 1, chest: .5, front_delts: .25 }, {
    movement: 'horizontal_push', equipment: ['ezBar', 'bench'], compound: true,
    ...REVIEWED(
      ['Lie on a flat bench and hold the inner angled grips above your chest.', 'Lower the bar with elbows close to your sides, then press to full control without snapping the elbows.'],
      'intermediate',
      ['Use a load you can lift safely into position; many EZ bars do not fit a standard rack.', 'Keep wrists stacked over elbows and stop if the grip angle causes wrist or elbow pain.'],
    ),
  }),
  P('ez_bar_floor_press', 'EZ-Bar Floor Press', ['EZ Bar Floor Press', 'EZ Curl Bar Floor Press'], { chest: 1, triceps: .5, front_delts: .25 }, {
    movement: 'horizontal_push', equipment: ['ezBar'], compound: true,
    ...REVIEWED(
      ['Sit with the bar across your hips, roll back carefully, and position it over your chest with arms straight.', 'Lower until the upper arms gently touch the floor, pause, and press without bouncing the elbows.'],
      'intermediate',
      ['Keep the load light enough to move into and out of position without a rack.', 'Use a clear floor area and do not let the elbows crash into the ground.'],
    ),
  }),

  // Shoulders and triceps
  P('barbell_overhead_press', 'Barbell Overhead Press', ['Standing Barbell OHP', 'Standing OHP', 'Standing Barbell Overhead Press', 'Standing Overhead Press', 'Press', 'OHP', 'BB OHP', 'Overhead Press'], { front_delts: 1, triceps: .5, upper_chest: .25 }, { movement: 'vertical_push', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      ['Hold the bar at the front of the shoulders with the elbows just ahead of it.', 'Press overhead, moving your head back out of the path, and finish with the bar over mid-foot.'],
      'intermediate',
      ['Squeeze the glutes and brace so the press does not become a standing back extension.', 'Stop the set if the shoulder pinches at the top.'],
    ),
  }),
  P('dumbbell_shoulder_press', 'Dumbbell Shoulder Press', ['DB Shoulder Press', 'Seated DB Shoulder Press', 'Seated Dumbbell Shoulder Press'], { front_delts: 1, triceps: .5, side_delts: .25 }, { movement: 'vertical_push', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      ['Start seated or standing with the dumbbells at shoulder height and the palms forward.', 'Press overhead until the arms are long, then lower to the shoulders under control.'],
      'beginner',
      ['Brace the trunk so the press does not turn into a standing back extension.', 'Lower only to shoulder height if going deeper pinches the front of the shoulder.'],
    ),
  }),
  P('arnold_press', 'Arnold Press', [], { front_delts: 1, side_delts: .5, triceps: .25 }, { movement: 'vertical_push', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      [
      'Start with the dumbbells at chin height and the palms facing you.',
      'Rotate the palms outward as you press overhead, then reverse the path on the way down.',
      ],
      'intermediate',
      [
      'Use a load you can control through the rotation rather than a press-only weight.',
      'Stop the rotation if the shoulder pinches; a straight press is a fine substitute.',
      ],
    ),
  }),
  P('kettlebell_press', 'Kettlebell Press', ['KB Press'], { front_delts: 1, triceps: .5 }, { movement: 'vertical_push', equipment: ['kettlebells'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Clean the bell to the rack position at the shoulder with the elbow close to the body.',
      'Press overhead until the arm is straight, then lower back to the rack under control.',
      ],
      'intermediate',
      [
      'Keep the wrist straight and the bell over the forearm rather than the hand.',
      'Brace the torso so the press does not turn into a side bend.',
      ],
    ),
  }),
  P('push_press', 'Push Press', [], { front_delts: 1, triceps: .5, quads: .25 }, { movement: 'vertical_push', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Hold the bar at the shoulders with the feet about hip width and the torso braced.',
      'Dip a few centimetres, drive with the legs, and press the bar overhead to straight arms.',
      ],
      'advanced',
      [
      'Use a rack and clear the area overhead; the bar can travel further than a strict press.',
      'Keep the dip short and vertical, and never let the knees cave inward.',
      ],
    ),
  }),
  P('pike_push_up', 'Pike Push-Up', ['Pike Push-Ups'], { front_delts: 1, triceps: .5 }, { movement: 'vertical_push', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Start in a push-up position, then walk the feet in until the hips are high and the torso is near vertical.',
      'Lower the head toward the floor between the hands, then press back to the start.',
      ],
      'intermediate',
      [
      'Raise the hands onto a bench if the shoulders or lower back complain.',
      'Keep the neck neutral and stop the descent before the head touches the floor.',
      ],
    ),
  }),
  P('dumbbell_lateral_raise', 'Dumbbell Lateral Raise', ['DB Lateral Raise', 'Lateral Raise'], { side_delts: 1 }, { movement: 'shoulder_isolation', equipment: ['dumbbells'],
    ...REVIEWED(
      ['Stand tall with a slight bend in the elbows and the dumbbells at your sides.', 'Raise out to about shoulder height with the palms down, then lower slowly.'],
      'beginner',
      ['Lead with the elbows rather than the hands, and stay below shoulder height if it pinches.', 'These are small muscles — swinging a heavier weight just moves the work to the traps.'],
    ),
  }),
  P('band_lateral_raise', 'Band Lateral Raise', [], { side_delts: 1 }, { movement: 'shoulder_isolation', equipment: ['bands'],
    ...REVIEWED(
      [
      'Stand on the middle of the band with a handle in each hand and the arms at your sides.',
      'Raise the arms out to shoulder height, then lower them slowly against the band.',
      ],
      'beginner',
      [
      'Use a band light enough to raise the arms without leaning or shrugging.',
      'Keep the elbows soft and stop at shoulder height rather than swinging overhead.',
      ],
    ),
  }),
  P('front_raise', 'Front Raise', [], { front_delts: 1 }, { movement: 'shoulder_isolation', equipment: ['dumbbells'],
    ...REVIEWED(
      [
      'Stand with a dumbbell in each hand in front of the thighs and the torso braced.',
      'Raise the weights forward to eye level, then lower them under control.',
      ],
      'beginner',
      [
      'Use a light load and avoid leaning back to lift the weight.',
      'Stop the raise at eye level; higher turns it into a shoulder-driven swing.',
      ],
    ),
  }),
  P('ez_bar_front_raise', 'EZ-Bar Front Raise', ['EZ Bar Front Raise', 'EZ Curl Bar Front Raise'], { front_delts: 1 }, {
    movement: 'shoulder_isolation', equipment: ['ezBar'],
    ...REVIEWED(
      ['Stand tall with the bar at your thighs and a comfortable angled grip.', 'Raise the bar to about shoulder height with soft elbows, then lower slowly without swinging.'],
      'beginner',
      ['Use a light load and keep the ribs down; momentum shifts stress away from the shoulders.', 'Stop below shoulder height if raising higher causes pinching.'],
    ),
  }),
  P('upright_row', 'Upright Row', [], { side_delts: 1, traps: .5 }, { movement: 'shoulder_isolation', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Hold the bar with a shoulder-width grip in front of the thighs and the arms straight.',
      'Pull the bar up to the lower chest with the elbows leading, then lower under control.',
      ],
      'intermediate',
      [
      'Stop at the lower chest; pulling to the chin can pinch the shoulder.',
      'Use a lighter load than a row and keep the wrists relaxed.',
      ],
    ),
  }),
  P('ez_bar_upright_row', 'EZ-Bar Upright Row', ['EZ Bar Upright Row', 'EZ-Bar Upright Rows', 'EZ Curl Bar Upright Row', 'Ezy Bar Upright Row'], { side_delts: 1, traps: .5 }, {
    movement: 'shoulder_isolation', equipment: ['ezBar'], compound: true,
    ...REVIEWED(
      ['Hold the angled grips in front of your thighs and stand tall.', 'Lead with the elbows and pull only as high as is comfortable, then lower under control.'],
      'intermediate',
      ['Do not force a high pull; stop if the movement causes shoulder pinching.', 'Keep the bar close and avoid shrugging or swinging the torso.'],
    ),
  }),
  P('band_triceps_pushdown', 'Band Triceps Pushdown', ['Band Tricep Pushdown', 'Tricep Band Pushdown'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['bands'],
    ...REVIEWED(
      ['Anchor the band above head height and hold it with the elbows at your sides.', 'Straighten the elbows against the band, then return slowly without letting them drift forward.'],
      'beginner',
      ['Check the anchor before every set — a band that slips releases at speed.', 'The band is the load here; your body weight is not part of it.'],
    ),
  }),
  P('band_overhead_triceps_extension', 'Band Overhead Triceps Extension', ['Band Overhead Tricep Extension', 'Banded Overhead Triceps Extension'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['bands'],
    ...REVIEWED(
      [
      'Anchor the band behind you at waist height and hold it overhead with both hands.',
      'Bend the elbows to lower the hands behind the head, then straighten the arms.',
      ],
      'beginner',
      [
      'Check the anchor holds before you pull against it.',
      'Keep the elbows pointing forward rather than letting them flare wide.',
      ],
    ),
  }),
  P('cable_triceps_pushdown', 'Cable Triceps Pushdown', ['Tricep Pushdown', 'Triceps Pushdown', 'Pushdown', 'Rope Pushdown', 'Triceps Pushdowns'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['cables'],
    ...REVIEWED(
      [
      'Stand facing the stack with the rope or bar at chest height and the elbows pinned to your sides.',
      'Press the handle down to straight arms, then let it rise until the forearms are just above parallel.',
      ],
      'beginner',
      [
      'Keep the elbows still; letting them drift forward turns the press into a chest movement.',
      'Do not lean over the stack or use the body to drive the handle down.',
      ],
    ),
  }),
  P('skull_crusher', 'Skull Crusher', ['Skull Crushers', 'Dumbbell Skull Crusher', 'Lying DB Tricep Extension'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['dumbbells', 'bench'],
    ...REVIEWED(
      ['Lie on a bench and hold the dumbbells or bar over your chest with the arms long.', 'Bend at the elbows to lower toward your forehead, then extend back without moving the upper arms.'],
      'intermediate',
      ['Lower behind the head rather than straight onto your face, and never load this heavier than you can control at the bottom.', 'Stop if the elbows ache — this movement is the usual first sign of elbow tendon irritation.'],
    ),
  }),
  // EZ-bar skull crusher is a distinct equipment identity from the dumbbell one —
  // its "Lying EZ-Bar Triceps Extension" aliases stay OFF the dumbbell skull_crusher.
  P('ez_bar_skull_crusher', 'EZ-Bar Skull Crusher', ['EZ Bar Skull Crusher', 'EZ Bar Skull Crushers', 'EZ-Bar Skull Crushers', 'E-Z Bar Skull Crusher', 'E-Z Bar Skull Crushers', 'Ezy Bar Skull Crusher', 'Ezy Bar Skull Crushers', 'EZ Curl Bar Skull Crusher', 'Lying EZ-Bar Triceps Extension', 'Lying EZ Bar Triceps Extension', 'EZ-Bar Lying Triceps Extension', 'EZ Bar Lying Tricep Extension', 'Lying EZ Curl Bar Triceps Extension'], { triceps: 1 }, {
    movement: 'elbow_extension', equipment: ['ezBar', 'bench'],
    ...REVIEWED(
      ['Lie on a bench with the bar above your shoulders and elbows pointing forward.', 'Bend only the elbows to lower behind the forehead or toward the top of the head, then extend smoothly.'],
      'intermediate',
      ['Choose a load you can control away from your face and use a spotter when appropriate.', 'Keep the upper arms steady and stop if the elbows become painful.'],
    ),
  }),
  P('overhead_triceps_extension', 'Overhead Triceps Extension', ['Overhead Tricep Extension', 'Dumbbell Overhead Triceps Extension', 'Tricep Extension'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['dumbbells'],
    ...REVIEWED(
      ['Hold one dumbbell overhead with both hands and the arms long.', 'Lower behind your head by bending the elbows, then extend back to the top.'],
      'beginner',
      ['Use a weight you can control behind your head — this is the position where a dropped dumbbell lands on your neck.', 'Keep the ribs down; letting the back arch to reach overhead moves the strain to the lower back.'],
    ),
  }),
  P('ez_bar_overhead_triceps_extension', 'EZ-Bar Overhead Triceps Extension', ['EZ Bar Overhead Triceps Extension', 'EZ-Bar Overhead Tricep Extension', 'Overhead EZ-Bar Triceps Extension', 'EZ Curl Bar Overhead Extension', 'Ezy Bar Overhead Triceps Extension'], { triceps: 1 }, {
    movement: 'elbow_extension', equipment: ['ezBar'],
    ...REVIEWED(
      ['Hold the inner angled grips overhead with the ribs stacked over the pelvis.', 'Bend the elbows to lower the bar behind your head, then extend without flaring the elbows wide.'],
      'intermediate',
      ['Start light and lift the bar into position carefully, especially when training alone.', 'Keep the neck neutral and stop if shoulder or elbow range feels restricted.'],
    ),
  }),
  P('dumbbell_triceps_kickback', 'Dumbbell Triceps Kickback', ['Tricep Kickback'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['dumbbells'],
    ...REVIEWED(
      [
      'Hinge forward with a dumbbell in one hand and the upper arm held against your side.',
      'Straighten the elbow until the arm is long, then return to the bent position.',
      ],
      'beginner',
      [
      'Keep the upper arm still; swinging from the shoulder removes the triceps work.',
      'Use a light load and stop if the elbow aches at full extension.',
      ],
    ),
  }),

  // Back and pulling
  L('barbell_row', 'Barbell Row', ['Barbell Bent-Over Row', 'Bent-Over Barbell Row'], { upper_back: 1, lats: .5, rear_delts: .5, biceps: .25, erectors: .25 }, { movement: 'horizontal_pull', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      ['Hinge to roughly 45 degrees with a braced torso and let the bar hang at arm\'s length.', 'Row to the lower ribs, then lower under control until the arms are long.'],
      'intermediate',
      ['Keep the spine neutral; if the torso rises to move the bar, the load is too heavy.', 'Brace before every rep — this position loads the lower back even when done well.'],
    ),
  }),
  L('ez_bar_bent_over_row', 'EZ-Bar Bent-Over Row', ['EZ Bar Bent-Over Row', 'EZ Bar Row', 'EZ Curl Bar Row'], { upper_back: 1, lats: .5, rear_delts: .5, biceps: .25, erectors: .25 }, {
    movement: 'horizontal_pull', equipment: ['ezBar'], compound: true,
    ...REVIEWED(
      ['Hinge at the hips with a braced torso and let the bar hang below the shoulders.', 'Row toward the lower ribs, pause without jerking, and lower until the arms are long.'],
      'intermediate',
      ['Keep the spine neutral and reduce the load if the torso cannot stay still.', 'Check that the shorter bar clears your knees throughout the pull.'],
    ),
  }),
  L('pendlay_row', 'Pendlay Row', [], { upper_back: 1, lats: .5, rear_delts: .25, biceps: .25, erectors: .25 }, { movement: 'horizontal_pull', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Set the bar on the floor, hinge until the torso is close to parallel, and grip just outside the legs.',
      'Pull the bar to the lower chest, return it to the floor, and reset the position before the next rep.',
      ],
      'advanced',
      [
      'Keep the back flat and the bar close; a rounded pull under load is how the lower back gets hurt.',
      'Reset each rep rather than bouncing the bar off the floor.',
      ],
    ),
  }),
  L('one_arm_dumbbell_row', 'One-Arm Dumbbell Row', ['One Arm Dumbbell Row', 'Single-Arm DB Row', 'Single Arm DB Row', 'DB Row', 'Dumbbell Row'], { lats: 1, upper_back: .5, biceps: .25, rear_delts: .25 }, { movement: 'horizontal_pull', equipment: ['dumbbells'], compound: true, unilateral: true,
    ...REVIEWED(
      ['Brace a hand and knee on a bench with a flat back and the dumbbell hanging at arm\'s length.', 'Row toward the hip, then lower until the arm is long.'],
      'beginner',
      ['Keep the shoulders square — twisting the torso to finish a rep loads the lower back.', 'Support your weight properly on the bench rather than hanging off the working side.'],
    ),
  }),
  L('chest_supported_dumbbell_row', 'Chest-Supported Dumbbell Row', ['Chest Supported Dumbbell Row', 'Chest Supported Row'], { upper_back: 1, lats: .5, rear_delts: .5, biceps: .25 }, { movement: 'horizontal_pull', equipment: ['dumbbells', 'bench'], compound: true,
    ...REVIEWED(
      ['Set an incline bench to about 45 degrees and lie chest-down with the dumbbells hanging at arm\'s length.', 'Row toward your hips with the elbows close, then lower until the arms are long.'],
      'beginner',
      ['Keep your chest on the pad — pushing off it to move a heavier weight puts the load back on your lower back, which is what this variation exists to avoid.', 'Set the dumbbells down beside the bench rather than dropping them while your head is below your chest.'],
    ),
  }),
  L('cable_row', 'Cable Row', ['Seated Cable Row'], { upper_back: 1, lats: .5, rear_delts: .25, biceps: .25 }, { movement: 'horizontal_pull', equipment: ['cables'], compound: true,
    ...REVIEWED(
      ['Sit tall with a slight knee bend and take the handle with the arms long.', 'Row toward your stomach with the elbows close, then return until the arms are long.'],
      'beginner',
      ['Let the weight stack stop the stretch, not your lower back — do not round forward to reach further.', 'Return the handle under control; letting the stack pull you forward at speed is where backs get tweaked.'],
    ),
  }),
  L('inverted_row', 'Inverted Row', ['Inverted Rows'], { upper_back: 1, lats: .5, biceps: .25 }, { movement: 'horizontal_pull', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Set a bar or handles at about hip height, lie underneath, and grip slightly wider than the shoulders.',
      'Pull the chest to the bar with the body straight, then lower under control.',
      ],
      'beginner',
      [
      'Raise the bar or bend the knees to make the row easier rather than sagging the hips.',
      'Check the rack or bar is locked before you hang your bodyweight from it.',
      ],
    ),
  }),
  L('renegade_row', 'Renegade Row', [], { lats: 1, upper_back: .5, core: .5, biceps: .25 }, { movement: 'horizontal_pull', equipment: ['dumbbells'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Start in a plank with a dumbbell under each hand and the feet wider than the hips.',
      'Row one dumbbell to the hip while the torso stays square, then repeat on the other side.',
      ],
      'advanced',
      [
      'Keep the hips level and the load light; twisting to row is how the lower back complains.',
      'Widen the feet and use flat dumbbells so the plank does not tip.',
      ],
    ),
  }),
  L('kettlebell_row', 'Kettlebell Row', ['KB Row'], { lats: 1, upper_back: .5, biceps: .25 }, { movement: 'horizontal_pull', equipment: ['kettlebells'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Hinge forward with the bell in one hand and the free hand on a bench for support.',
      'Row the bell to the hip with the elbow close to the body, then lower under control.',
      ],
      'beginner',
      [
      'Keep the back flat and the neck in line with the spine.',
      'Let the bell hang under control rather than dropping it at the bottom.',
      ],
    ),
  }),
  L('pull_up', 'Pull-Up', ['Pull-Ups', 'Pullups', 'Pull Ups', 'Pullup', 'Pull Up'], { lats: 1, upper_back: .5, biceps: .5 }, { movement: 'vertical_pull', equipment: ['pullupBar'], compound: true, bodyweight: true,
    ...REVIEWED(
      ['Hang from the bar with an overhand grip a little wider than your shoulders.', 'Pull the elbows down until the chin clears the bar, then lower until the arms are long.'],
      'advanced',
      ['Start from a controlled dead hang rather than kipping the first rep up.', 'Use a band or the assisted machine instead of swinging to finish reps.'],
    ),
  }),
  L('chin_up', 'Chin-Up', ['Chin-Ups', 'Chinups', 'Chin Ups', 'Chinup', 'Chin Up'], { lats: 1, biceps: .5, upper_back: .25 }, { movement: 'vertical_pull', equipment: ['pullupBar'], compound: true, bodyweight: true,
    ...REVIEWED(
      ['Hang from the bar with an underhand grip about shoulder width.', 'Pull until the chin clears the bar, then lower until the arms are long.'],
      'intermediate',
      ['Start from a controlled dead hang rather than kipping the first rep up.', 'Use a band or the assisted machine instead of dropping out of the bottom.'],
    ),
  }),
  L('lat_pulldown', 'Lat Pulldown', [], { lats: 1, biceps: .5, upper_back: .25 }, { movement: 'vertical_pull', equipment: ['cables'], compound: true,
    ...REVIEWED(
      ['Set the thigh pad so you stay seated, and take a grip a little wider than shoulder width.', 'Pull the bar to the upper chest with the elbows driving down, then return until the arms are long.'],
      'beginner',
      ['Pull to the front of the chest — behind the neck forces the shoulder into a poor position.', 'Lean back slightly and hold it; rocking to move the stack loads the lower back instead.'],
    ),
  }),
  L('band_lat_pulldown', 'Band Lat Pulldown', ['Band Pulldown'], { lats: 1, biceps: .5, upper_back: .25 }, { movement: 'vertical_pull', equipment: ['bands'], compound: true,
    ...REVIEWED(
      [
      'Anchor the band overhead, kneel or sit, and take a handle in each hand.',
      'Pull the handles down toward the upper chest and let them rise under control.',
      ],
      'beginner',
      [
      'Check the anchor holds your bodyweight before you pull.',
      'Keep the torso upright and avoid leaning back to add range.',
      ],
    ),
  }),
  L('dumbbell_pullover', 'Dumbbell Pullover', ['DB Pullover'], { lats: 1, chest: .25 }, { movement: 'vertical_pull', equipment: ['dumbbells', 'bench'],
    ...REVIEWED(
      [
      'Lie on a flat bench with both hands under one dumbbell held over the chest.',
      'Lower the weight behind the head until the ribcage stretches, then pull it back over the chest.',
      ],
      'intermediate',
      [
      'Use both hands on the dumbbell and a load you can stop behind the head.',
      'Keep the ribcage down; arching to reach further stresses the lower back.',
      ],
    ),
  }),
  L('ez_bar_pullover', 'EZ-Bar Pullover', ['EZ Bar Pullover', 'EZ Curl Bar Pullover'], { lats: 1, chest: .25 }, {
    movement: 'vertical_pull', equipment: ['ezBar', 'bench'],
    ...REVIEWED(
      ['Lie lengthwise on a bench and hold the angled grips above the chest with soft elbows.', 'Lower the bar in an arc behind the head only as far as the shoulders allow, then pull it back over the chest.'],
      'intermediate',
      ['Use a conservative range and load; do not chase a deep stretch through the shoulders.', 'Keep the ribs down and secure the bar before lying back or sitting up.'],
    ),
  }),
  L('rear_delt_fly', 'Rear-Delt Fly', ['Rear Delt Fly', 'Rear Delt Flye', 'DB Rear Delt Fly', 'Dumbbell Rear Delt Raise'], { rear_delts: 1, upper_back: .25 }, { movement: 'shoulder_isolation', equipment: ['dumbbells'],
    ...REVIEWED(
      ['Hinge forward with a flat back and let the dumbbells hang below your chest.', 'Raise out to the sides with soft elbows, then lower slowly.'],
      'beginner',
      ['Use a light weight — heavy loads turn this into a row and skip the rear delts.', 'Rest your chest on an incline bench if the hinged position bothers your lower back.'],
    ),
  }),
  L('face_pull', 'Face Pull', ['Face Pulls'], { rear_delts: 1, upper_back: .5 }, { movement: 'horizontal_pull', equipment: ['cables'], compound: true,
    ...REVIEWED(
      ['Set the cable at about face height and take the rope with your thumbs pointing back.', 'Pull toward your forehead, opening the elbows wide, then return under control.'],
      'beginner',
      ['Keep the weight light enough that the shoulders stay down and the torso stays still.', 'Pull to the face, not past the neck — travelling too far pinches the shoulder.'],
    ),
  }),
  L('band_face_pull', 'Band Face Pull', [], { rear_delts: 1, upper_back: .5 }, { movement: 'horizontal_pull', equipment: ['bands'], compound: true,
    ...REVIEWED(
      ['Anchor the band at about face height and hold one end in each hand.', 'Pull toward your forehead, opening the elbows wide, then return under control.'],
      'beginner',
      ['Check the anchor before every set — a band that slips releases at speed and at eye level.', 'Keep the shoulders down; shrugging moves the work from the rear delts to the traps.'],
    ),
  }),
  L('band_pull_apart', 'Band Pull-Apart', ['Band Pull-Aparts'], { rear_delts: 1, upper_back: .5 }, { movement: 'horizontal_pull', equipment: ['bands'],
    ...REVIEWED(
      [
      'Hold the band in front of the chest with the arms straight and the hands about shoulder width.',
      'Pull the hands apart until the band touches the chest, then return under control.',
      ],
      'beginner',
      [
      'Use a band light enough to keep the ribs down and the neck relaxed.',
      'Avoid shrugging; the pull comes from the upper back, not the shoulders.',
      ],
    ),
  }),
  L('dumbbell_shrug', 'Dumbbell Shrug', ['Shrug', 'Shrugs'], { traps: 1 }, { movement: 'shoulder_isolation', equipment: ['dumbbells'],
    ...REVIEWED(
      [
      'Stand with a dumbbell in each hand at your sides and the arms straight.',
      'Lift the shoulders straight up toward the ears, pause, then lower under control.',
      ],
      'beginner',
      [
      'Do not roll the shoulders or bend the elbows to add range.',
      'Keep the load light enough that the neck stays relaxed.',
      ],
    ),
  }),
  L('barbell_shrug', 'Barbell Shrug', ['Barbell Shrugs'], { traps: 1 }, { movement: 'shoulder_isolation', equipment: ['barbell'],
    ...REVIEWED(
      [
      'Hold the bar in front of the thighs with a grip just outside the legs and the arms straight.',
      'Shrug the shoulders straight up, pause at the top, then lower under control.',
      ],
      'beginner',
      [
      'Use straps or a load you can hold without the grip failing first.',
      'Do not roll the shoulders or bounce the bar off the thighs.',
      ],
    ),
  }),
  L('ez_bar_shrug', 'EZ-Bar Shrug', ['EZ Bar Shrug', 'EZ Bar Shrugs', 'EZ Curl Bar Shrug'], { traps: 1 }, {
    movement: 'shoulder_isolation', equipment: ['ezBar'],
    ...REVIEWED(
      ['Stand with the bar at arm’s length and shoulders relaxed.', 'Lift the shoulders straight toward the ears, pause briefly, and lower without rolling them.'],
      'beginner',
      ['Keep the neck neutral and avoid circling the shoulders.', 'Use straps only if you already understand how to release the bar safely.'],
    ),
  }),
  L('band_row', 'Band Row', ['Band Rows', 'Resistance Band Row', 'Seated Band Row'], { upper_back: 1, lats: .5, biceps: .25, rear_delts: .25 }, { movement: 'horizontal_pull', equipment: ['bands'], compound: true,
    ...REVIEWED(
      [
      'Anchor the band at waist height, sit or stand tall, and take a handle in each hand.',
      'Pull the handles to the ribs with the elbows close, then return under control.',
      ],
      'beginner',
      [
      'Check the anchor holds before you row against it.',
      'Keep the torso still instead of leaning back to add range.',
      ],
    ),
  }),
  // A landmine is a barbell anchored at one end — represented honestly as a
  // barbell movement (no separate landmine equipment token is claimed).
  L('landmine_row', 'Landmine Row', ['Landmine Rows'], { upper_back: 1, lats: .5, biceps: .25, rear_delts: .25 }, { movement: 'horizontal_pull', equipment: ['barbell'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Set the bar in a landmine or corner and stand over it with the end in one hand.',
      'Row the end to the hip with the elbow close, then lower under control.',
      ],
      'intermediate',
      [
      'Keep the back flat and the chest up through the row.',
      'Use a plate or collar so the bar end cannot slide out of the pivot.',
      ],
    ),
  }),
  L('dead_hang', 'Dead Hang', [], { forearms: 1 }, { movement: 'vertical_pull', equipment: ['pullupBar'], bodyweight: true,
    ...REVIEWED(
      [
      'Hang from a pull-up bar with a shoulder-width grip and the arms straight.',
      'Hold the position while breathing steadily, then step down rather than dropping.',
      ],
      'beginner',
      [
      'Use a box or step to get on and off the bar safely.',
      'Stop if the shoulders or grip feel painful rather than hanging through it.',
      ],
    ),
  }),

  // Biceps and forearms
  L('barbell_curl', 'Barbell Curl', ['Barbell Curl (Heavy)', 'Barbell Biceps Curl (Light)', 'Bicep Curl'], { biceps: 1, brachialis: .25 }, { movement: 'elbow_flexion', equipment: ['barbell'],
    ...REVIEWED(
      ['Stand with the bar at arm\'s length, hands about shoulder width, elbows at your sides.', 'Curl to the front of the shoulders, then lower until the arms are long.'],
      'beginner',
      ['Keep the elbows still — leaning back to finish a rep loads the lower back.', 'Switch to an EZ bar if the straight bar bothers your wrists.'],
    ),
  }),
  L('dumbbell_curl', 'Dumbbell Curl', ['DB Curl', 'Alternating Dumbbell Curl'], { biceps: 1, brachialis: .25 }, { movement: 'elbow_flexion', equipment: ['dumbbells'],
    ...REVIEWED(
      ['Stand with the dumbbells at your sides and the elbows close to your ribs.', 'Curl without swinging, then lower under control until the arms are long.'],
      'beginner',
      ['Keep the torso still; heaving the weight up with your back is how a curl becomes a lower-back movement.', 'Lower fully but without yanking at the bottom, which is where the biceps tendon is most exposed.'],
    ),
  }),
  L('hammer_curl', 'Hammer Curl', ['Dumbbell Hammer Curl'], { brachialis: 1, biceps: .5, forearms: .25 }, { movement: 'elbow_flexion', equipment: ['dumbbells'],
    ...REVIEWED(
      ['Stand with the dumbbells at your sides and the palms facing in.', 'Curl without rotating the wrists, then lower under control.'],
      'beginner',
      ['Keep the elbows still — swinging turns this into a shoulder movement.', 'Stop if the elbow aches; the neutral grip is meant to be the kinder option.'],
    ),
  }),
  L('incline_dumbbell_curl', 'Incline Dumbbell Curl', ['Incline DB Curl'], { biceps: 1 }, { movement: 'elbow_flexion', equipment: ['dumbbells', 'bench'],
    ...REVIEWED(
      ['Sit back on an incline bench and let the dumbbells hang behind the line of your body.', 'Curl without moving the upper arms, then lower fully.'],
      'beginner',
      ['The stretched start is the point, so use a lighter weight than a standing curl.', 'Stop if the front of the shoulder or the elbow complains in the bottom position.'],
    ),
  }),
  // EZ-bar work is a distinct equipment identity from the straight barbell — the
  // stable id is kept so historical data still resolves, but equipment is now
  // ezBar (not barbell). "Barbell Curl" stays a separate straight-bar exercise.
  L('ez_bar_curl', 'EZ-Bar Curl', ['EZ Bar Curl', 'EZ Bar Curls', 'EZ-Bar Curls', 'E-Z Bar Curl', 'E-Z Bar Curls', 'EZ Curl Bar Curl', 'EZ Curl Bar Curls', 'Ezy Bar Curl', 'Ezy Bar Curls', 'EZ-Bar Biceps Curl'], { biceps: 1, brachialis: .25 }, {
    movement: 'elbow_flexion', equipment: ['ezBar'],
    ...REVIEWED(
      ['Stand tall with the angled underhand grip and the bar at your thighs.', 'Curl without moving the upper arms, squeeze briefly, and lower to full control.'],
      'beginner',
      ['Keep wrists aligned with the angled grip and avoid leaning back to move the load.', 'Reduce the load if the elbows drift forward or the lower back extends.'],
    ),
  }),
  L('ez_bar_drag_curl', 'EZ-Bar Drag Curl', ['EZ Bar Drag Curl', 'EZ Bar Drag Curls', 'EZ Curl Bar Drag Curl'], { biceps: 1, brachialis: .25 }, {
    movement: 'elbow_flexion', equipment: ['ezBar'],
    ...REVIEWED(
      ['Stand with the bar at your thighs and shoulders set down.', 'Pull the elbows behind you while dragging the bar close to the torso, then lower along the same path.'],
      'intermediate',
      ['Use less load than a regular curl and keep the shoulders from rolling forward.', 'Do not force the elbows far behind the body if it causes shoulder discomfort.'],
    ),
  }),
  L('ez_bar_reverse_curl', 'EZ-Bar Reverse Curl', ['EZ Bar Reverse Curl', 'EZ Bar Reverse Curls', 'EZ-Bar Reverse Curls', 'E-Z Bar Reverse Curl', 'Ezy Bar Reverse Curl', 'Reverse EZ-Bar Curl', 'EZ Curl Bar Reverse Curl'], { brachialis: 1, forearms: .5, biceps: .25 }, {
    movement: 'elbow_flexion', equipment: ['ezBar'],
    ...REVIEWED(
      ['Hold the outer angled grips with palms facing down and elbows by your sides.', 'Curl while keeping the wrists neutral, then lower slowly until the elbows are straight.'],
      'beginner',
      ['Use a lighter load than an underhand curl to avoid wrist or elbow strain.', 'Do not let the wrists fold forward as the bar rises.'],
    ),
  }),
  L('ez_bar_spider_curl', 'EZ-Bar Spider Curl', ['EZ Bar Spider Curl', 'EZ-Bar Spider Curls', 'Incline Bench EZ-Bar Spider Curl', 'EZ Curl Bar Spider Curl'], { biceps: 1, brachialis: .25 }, {
    movement: 'elbow_flexion', equipment: ['ezBar', 'bench'],
    ...REVIEWED(
      ['Set an incline bench and lie chest-down with the arms hanging toward the floor.', 'Curl the bar without lifting the upper arms, pause, and lower to a controlled stretch.'],
      'intermediate',
      ['Make sure the bench is stable and the bar clears its frame.', 'Start light because the hanging-arm position removes momentum and can stress the elbows.'],
    ),
  }),
  L('cable_curl', 'Cable Curl', [], { biceps: 1 }, { movement: 'elbow_flexion', equipment: ['cables'],
    ...REVIEWED(
      [
      'Stand facing the stack with the bar at thigh height and the elbows close to your sides.',
      'Curl the bar to chest height, then lower it until the arms are straight.',
      ],
      'beginner',
      [
      'Keep the elbows still and the torso upright instead of swinging the weight.',
      'Do not let the stack pull the arms down faster than you can control.',
      ],
    ),
  }),
  L('band_curl', 'Band Curl', [], { biceps: 1 }, { movement: 'elbow_flexion', equipment: ['bands'],
    ...REVIEWED(
      [
      'Stand on the middle of the band with a handle in each hand and the palms facing up.',
      'Curl the handles to the shoulders, then lower under control.',
      ],
      'beginner',
      [
      'Use a band light enough to keep the elbows still.',
      'Keep the wrists straight rather than letting them bend back under tension.',
      ],
    ),
  }),
  L('concentration_curl', 'Concentration Curl', [], { biceps: 1 }, { movement: 'elbow_flexion', equipment: ['dumbbells'], unilateral: true,
    ...REVIEWED(
      [
      'Sit on a bench with the elbow braced against the inner thigh and a dumbbell in the hand.',
      'Curl to the shoulder, then lower until the arm is long.',
      ],
      'beginner',
      [
      'Keep the back flat instead of rounding to reach the bottom.',
      'Use a light load and avoid swinging the free arm for momentum.',
      ],
    ),
  }),
  L('reverse_curl', 'Reverse Curl', [], { brachialis: 1, forearms: .5, biceps: .25 }, { movement: 'elbow_flexion', equipment: ['barbell'],
    ...REVIEWED(
      [
      'Hold the bar with the palms facing down and the elbows close to your sides.',
      'Curl to chest height, then lower under control without letting the wrists drop.',
      ],
      'beginner',
      [
      'Use a lighter load than a normal curl; the reversed grip is weaker.',
      'Stop if the wrists or elbows ache rather than forcing the range.',
      ],
    ),
  }),

  // Squat, lunge and knee-dominant work
  G('back_squat', 'Back Squat', ['Squat'], { quads: 1, glutes: .5, adductors: .25, erectors: .25 }, { movement: 'squat', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      ['Set the bar across your upper back, brace, and unrack with the feet about shoulder width.', 'Sit down between your hips to at least parallel, then drive up without letting the chest drop.'],
      'intermediate',
      ['Squat inside a rack with the safety pins set at the bottom of your range.', 'Let the knees track over the toes, and end the set if the lower back starts to round.'],
    ),
  }),
  G('front_squat', 'Front Squat', [], { quads: 1, glutes: .5, core: .25 }, { movement: 'squat', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      ['Rack the bar across the front delts with the elbows high and the fingers under the bar.', 'Sit straight down keeping the elbows up, then drive back to standing.'],
      'advanced',
      ['Squat inside a rack with the safety pins set — a dropped front rack goes forward, fast.', 'If the elbows drop the bar will roll off; end the set rather than fighting it.'],
    ),
  }),
  G('dumbbell_front_squat', 'Dumbbell Front Squat', ['DB Front Squat', 'Dumbbell Front Squats'], { quads: 1, glutes: .5, core: .25 }, { movement: 'squat', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      [
      'Hold a dumbbell at each shoulder with the elbows high and the torso upright.',
      'Squat until the thighs are parallel, then stand by driving through the floor.',
      ],
      'intermediate',
      [
      'Keep the elbows up so the chest does not drop forward.',
      'Use a load you can hold at the shoulders without rounding the back.',
      ],
    ),
  }),
  G('zercher_squat', 'Zercher Squat', ['Zercher Squats'], { quads: 1, glutes: .5, core: .25 }, { movement: 'squat', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      [
      'Set the bar in the crook of the elbows with the hands clasped in front of the chest.',
      'Squat between the hips until the thighs are parallel, then stand.',
      ],
      'advanced',
      [
      'Use a towel or pad on the bar; the elbows take the load.',
      'Keep the chest tall and the elbows up rather than letting the bar roll forward.',
      ],
    ),
  }),
  G('ez_bar_zercher_squat', 'EZ-Bar Zercher Squat', ['EZ Bar Zercher Squat', 'EZ Curl Bar Zercher Squat'], { quads: 1, glutes: .5, core: .25 }, {
    movement: 'squat', equipment: ['ezBar'], compound: true,
    ...REVIEWED(
      ['Hold the centre of the bar securely in the crooks of your elbows and brace your trunk.', 'Sit between the hips to a controlled depth, keep the bar close, and stand by driving through the whole foot.'],
      'intermediate',
      ['Use padding if needed and start from a safe raised surface when available; do not attempt loads you cannot pick up safely.', 'Keep the knees tracking with the toes and stop if elbow pressure or back position cannot be controlled.'],
    ),
  }),
  G('pin_squat', 'Pin Squat', ['Pin Squats'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'squat', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      [
      'Set the pins just below the bottom of your squat and start with the bar on them.',
      'Drive up from the pins, then lower until the bar touches them again.',
      ],
      'intermediate',
      [
      'Set the pins so the start is a real squat depth, not a quarter rep.',
      'Keep the back flat and the bar on the upper back.',
      ],
    ),
  }),
  G('tempo_squat', 'Tempo Squat', ['Tempo Squats', '3-Second Squat'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'squat', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      [
      'Lower over three to five seconds under control to full depth.',
      'Stand at a normal speed without bouncing out of the bottom.',
      ],
      'intermediate',
      [
      'Use less load than a normal squat; the longer time under tension is the point.',
      'Keep the knees tracking over the toes throughout the slow descent.',
      ],
    ),
  }),
  G('paused_squat', 'Paused Squat', [], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'squat', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      [
      'Lower to full depth and hold for two to three seconds without relaxing.',
      'Stand by driving through the floor while keeping the chest tall.',
      ],
      'intermediate',
      [
      'Use a load you can hold at the bottom without the back rounding.',
      'Keep the brace through the pause rather than letting the chest drop.',
      ],
    ),
  }),
  G('goblet_squat', 'Goblet Squat', ['DB Goblet Squat'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'squat', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      [
      'Hold a dumbbell or kettlebell at your chest with both hands and set the feet about shoulder width.',
      'Sit down between the hips until the thighs are parallel, then stand by driving through the floor.',
      ],
      'beginner',
      [
      'Keep the chest tall and the knees tracking over the toes rather than caving in.',
      'Use a load you can hold at the chest without rounding the upper back.',
      ],
    ),
  }),
  G('dumbbell_sumo_squat', 'Dumbbell Sumo Squat', ['DB Sumo Squat'], { quads: 1, glutes: .5, adductors: .5 }, { movement: 'squat', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      [
      'Hold one dumbbell between the legs with both hands and set the feet wide.',
      'Squat until the thighs are parallel, then stand tall.',
      ],
      'beginner',
      [
      'Keep the knees tracking over the toes in the wide stance.',
      'Use a load you can hold without rounding the upper back.',
      ],
    ),
  }),
  G('bodyweight_squat', 'Bodyweight Squat', [], { quads: 1, glutes: .5 }, { movement: 'squat', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Stand with the feet about shoulder width and the arms out for balance.',
      'Sit down between the hips until the thighs are parallel, then stand tall.',
      ],
      'beginner',
      [
      'Keep the knees tracking over the toes rather than caving inward.',
      'Hold a doorframe or squat to a box if balance is the limit.',
      ],
    ),
  }),
  G('bulgarian_split_squat', 'Bulgarian Split Squat', ['Dumbbell Bulgarian Split Squat', 'BSS', 'Bulgarian Split Squats'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'lunge', equipment: ['dumbbells', 'bench'], compound: true, unilateral: true,
    ...REVIEWED(
      ['Rest the rear foot on a bench and stand about a stride\'s length in front of it.', 'Lower straight down until the front thigh is near parallel, then drive through the front foot.'],
      'intermediate',
      ['Find your stance with body weight first — too short a stance loads the front knee.', 'Hold a rack or wall for balance while you are learning the position.'],
    ),
  }),
  G('barbell_bulgarian_split_squat', 'Barbell Bulgarian Split Squat', ['Barbell Bulgarian Split Squats'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'lunge', equipment: ['barbell', 'bench'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Place the back foot on a bench and stand tall with the bar across the upper back.',
      'Lower until the front thigh is parallel, then drive through the front foot to stand.',
      ],
      'advanced',
      [
      'Start with bodyweight or dumbbells before loading a barbell.',
      'Keep the front knee tracking over the foot and the torso upright.',
      ],
    ),
  }),
  G('reverse_lunge', 'Reverse Lunge', ['DB Lunge', 'Dumbbell Lunge'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'lunge', equipment: ['dumbbells'], compound: true, unilateral: true,
    ...REVIEWED(
      ['Stand tall holding the dumbbells and step back into a lunge, lowering the back knee toward the floor.', 'Drive through the front heel to return to standing, then change legs.'],
      'beginner',
      ['Step back rather than forward — the reverse direction is easier on the front knee, which is the point of this variation.', 'Keep the front shin roughly vertical and stop the set when balance starts to go rather than fighting it.'],
    ),
  }),
  G('barbell_reverse_lunge', 'Barbell Reverse Lunge', ['Barbell Reverse Lunges'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'lunge', equipment: ['barbell'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Stand with the bar across the upper back and step one foot backward.',
      'Lower until the back knee is near the floor, then drive through the front foot to stand.',
      ],
      'advanced',
      [
      'Use a rack and a clear space; stepping back with a bar needs room.',
      'Keep the torso upright and the front knee over the foot.',
      ],
    ),
  }),
  G('walking_lunge', 'Walking Lunge', ['Walking Lunges'], { quads: 1, glutes: .5, adductors: .25 }, { movement: 'lunge', equipment: ['bodyweight'], compound: true, unilateral: true, bodyweight: true,
    ...REVIEWED(
      [
      'Stand tall with a dumbbell in each hand, then step forward and lower the back knee toward the floor.',
      'Push through the front foot to stand and step through into the next lunge.',
      ],
      'intermediate',
      [
      'Take a shorter step if the front knee or lower back complains.',
      'Keep the torso upright and the front knee tracking over the foot.',
      ],
    ),
  }),
  G('step_up', 'Step-Up', ['DB Step-Up', 'Dumbbell Step-Up'], { quads: 1, glutes: .5 }, { movement: 'lunge', equipment: ['dumbbells', 'bench'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Stand facing a stable box or bench at about knee height with a dumbbell in each hand.',
      'Step up with one foot and stand tall, then lower under control.',
      ],
      'beginner',
      [
      'Use a box that cannot slide and step down rather than jumping off.',
      'Drive through the whole foot instead of pushing off the back leg.',
      ],
    ),
  }),
  G('barbell_step_up', 'Barbell Step-Up', ['Barbell Step-Ups'], { quads: 1, glutes: .5 }, { movement: 'lunge', equipment: ['barbell', 'bench'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Set the bar across the upper back and place one foot on a stable box.',
      'Step up until the leg is straight, then lower under control.',
      ],
      'advanced',
      [
      'Use a box that cannot slide and a rack to get under the bar.',
      'Start lighter than a lunge; stepping up with a bar is harder to balance.',
      ],
    ),
  }),
  G('leg_press', 'Leg Press', [], { quads: 1, glutes: .5 }, { movement: 'squat', equipment: ['machine'], compound: true,
    ...REVIEWED(
      ['Sit with your back flat against the pad and the feet about shoulder width on the platform.', 'Lower until the knees reach roughly 90 degrees, then press back without locking out hard.'],
      'beginner',
      ['Your depth limit is where the lower back lifts off the pad — do not go past it.', 'Never snap the knees straight under a loaded sled.'],
    ),
  }),
  G('leg_extension', 'Leg Extension', [], { quads: 1 }, { movement: 'knee_extension', equipment: ['machine'],
    ...REVIEWED(
      [
      'Sit with the pad on the shins just above the ankles and the knees aligned with the machine pivot.',
      'Straighten the knees, pause, then lower under control without letting the stack drop.',
      ],
      'beginner',
      [
      'Set the range stop so the knees are not snapped straight at the top.',
      'Keep the back against the pad and avoid lifting the hips to move more weight.',
      ],
    ),
  }),
  G('band_hip_abduction', 'Band Hip Abduction', [], { glutes: 1 }, { movement: 'lunge', equipment: ['bands'],
    ...REVIEWED(
      [
      'Place a loop band above the knees or around the ankles and stand tall.',
      'Step or press the legs apart against the band, then return under control.',
      ],
      'beginner',
      [
      'Use a band light enough to keep the torso still.',
      'Keep the knees pointing forward rather than rolling inward.',
      ],
    ),
  }),

  // Hinge and posterior chain
  G('conventional_deadlift', 'Conventional Deadlift', ['Deadlift'], { glutes: 1, hamstrings: .5, erectors: .5, traps: .25 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      ['Set mid-foot under the bar, grip outside the knees, and pull the slack out with the chest up.', 'Push the floor away to stand tall, then return the bar down the same path.'],
      'advanced',
      ['Keep the bar against your body; letting it drift forward loads the lower back sharply.', 'End the set the moment the back rounds — the last rep is where most injuries happen.'],
    ),
  }),
  G('paused_conventional_deadlift', 'Paused Conventional Deadlift', ['Paused Deadlift'], { glutes: 1, hamstrings: .5, erectors: .5, traps: .25 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      ['Set up as for a conventional deadlift, pull the slack from the bar, and begin the lift without jerking.', 'Pause motionless for one to two seconds just off the floor or around lower-shin height, then finish the lift while keeping the bar close.'],
      'advanced',
      ['Use a load you can hold in position without the back rounding or the bar drifting away from the legs.', 'Do not relax during the pause; end the set if you cannot maintain the same braced position.'],
    ),
  }),
  G('sumo_deadlift', 'Sumo Deadlift', [], { glutes: 1, quads: .5, adductors: .5, erectors: .25 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Set the feet wide with the toes turned out and grip the bar inside the legs.',
      'Brace, push the floor away, and stand tall with the bar close to the body.',
      ],
      'advanced',
      [
      'Keep the knees tracking over the toes and the back flat off the floor.',
      'Start lighter than a conventional deadlift while the wide stance feels new.',
      ],
    ),
  }),
  G('deficit_deadlift', 'Deficit Deadlift', [], { glutes: 1, hamstrings: .5, quads: .5, erectors: .5 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Stand on a low plate or platform and set up over the bar as usual.',
      'Pull the bar from the deficit, then lower it under control.',
      ],
      'advanced',
      [
      'Start with a small deficit and a lighter load than your normal deadlift.',
      'Keep the back flat; the extra range is where it becomes exposed.',
      ],
    ),
  }),
  G('rack_pull', 'Rack Pull', ['Rack Pulls', 'Block Pull'], { erectors: 1, traps: .5, glutes: .5, hamstrings: .25 }, { movement: 'hinge', equipment: ['barbell', 'rack'], compound: true,
    ...REVIEWED(
      [
      'Set the bar on pins just below or at knee height and stand over it.',
      'Pull the bar to lockout, then lower it back to the pins.',
      ],
      'intermediate',
      [
      'Do not bounce the bar off the pins or drop it from lockout.',
      'Keep the bar close and the back flat; a rack pull is still a pull.',
      ],
    ),
  }),
  G('romanian_deadlift', 'Romanian Deadlift', ['RDL', 'RDLs', 'Romanian Deadlifts'], { hamstrings: 1, glutes: .5, erectors: .25 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      ['Start standing with the bar at the hips and a soft bend in the knees.', 'Push the hips back with the bar grazing your legs until the hamstrings load, then stand.'],
      'intermediate',
      ['This is a hip hinge, not a squat: the knees stay soft and the shins stay near vertical.', 'Stop at the end of your hamstring range rather than forcing the bar to the floor.'],
    ),
  }),
  G('dumbbell_romanian_deadlift', 'Dumbbell Romanian Deadlift', ['DB Romanian Deadlift'], { hamstrings: 1, glutes: .5, erectors: .25 }, { movement: 'hinge', equipment: ['dumbbells'], compound: true,
    ...REVIEWED(
      ['Stand with the dumbbells in front of your thighs and a soft bend in the knees.', 'Push the hips back to lower the weights down your legs, then drive the hips forward to stand.'],
      'beginner',
      ['Stop lowering when your hamstrings stop the movement, not when the dumbbells reach the floor.', 'Keep the weights close to your legs; letting them drift forward loads the lower back instead of the hamstrings.'],
    ),
  }),
  G('ez_bar_romanian_deadlift', 'EZ-Bar Romanian Deadlift', ['EZ Bar Romanian Deadlift', 'EZ Bar RDL', 'EZ Curl Bar Romanian Deadlift'], { hamstrings: 1, glutes: .5, erectors: .25 }, {
    movement: 'hinge', equipment: ['ezBar'], compound: true,
    ...REVIEWED(
      ['Stand with the bar close to the thighs, soften the knees, and brace the trunk.', 'Push the hips back while keeping the bar close, stop when hamstring tension limits the hinge, then stand tall.'],
      'intermediate',
      ['Keep a neutral spine and do not reach for the floor at the expense of position.', 'Make sure plates and collars are secure before each set.'],
    ),
  }),
  G('band_romanian_deadlift', 'Band Romanian Deadlift', ['Band RDL', 'Banded Romanian Deadlift'], { hamstrings: 1, glutes: .5, erectors: .25 }, { movement: 'hinge', equipment: ['bands'], compound: true,
    ...REVIEWED(
      [
      'Stand on the band with a handle in each hand and the knees softly bent.',
      'Hinge until the hamstrings stretch, then stand tall.',
      ],
      'beginner',
      [
      'Use a band that lets you hinge without leaning back at the top.',
      'Keep the back flat and the handles close to the legs.',
      ],
    ),
  }),
  G('stiff_leg_deadlift', 'Stiff-Leg Deadlift', ['Stiff-Legged Deadlift'], { hamstrings: 1, glutes: .5, erectors: .25 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Stand with the bar at the thighs and the knees almost straight.',
      'Hinge at the hips until the hamstrings stretch, then stand tall.',
      ],
      'intermediate',
      [
      'Keep a small knee bend and stop when the back wants to round.',
      'Use less load than a conventional deadlift.',
      ],
    ),
  }),
  G('single_leg_romanian_deadlift', 'Single-Leg Romanian Deadlift', ['DB Single-Leg Deadlift', 'Single-Leg RDL'], { hamstrings: 1, glutes: .5, erectors: .25 }, { movement: 'hinge', equipment: ['dumbbells'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Stand on one leg with a dumbbell in the opposite hand.',
      'Hinge forward as the free leg reaches back, then return to standing.',
      ],
      'intermediate',
      [
      'Keep the hips square rather than opening to the side.',
      'Start with a light load and a wall nearby for balance.',
      ],
    ),
  }),
  G('good_morning', 'Good Morning', ['Good Mornings'], { hamstrings: 1, glutes: .5, erectors: .5 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Set the bar across the upper back and stand with soft knees and a braced torso.',
      'Hinge at the hips until the torso is near parallel, then stand by driving the hips forward.',
      ],
      'advanced',
      [
      'Start light; the lower back holds the load at the bottom.',
      'Keep the spine neutral and the bar tight to the back.',
      ],
    ),
  }),
  G('band_good_morning', 'Band Good Morning', ['Band Good Mornings', 'Banded Good Morning'], { hamstrings: 1, glutes: .5, erectors: .5 }, { movement: 'hinge', equipment: ['bands'], compound: true,
    ...REVIEWED(
      [
      'Stand on the band with it across the upper back and the ends in each hand.',
      'Hinge at the hips until the torso is near parallel, then stand.',
      ],
      'beginner',
      [
      'Keep the band on the upper back rather than the neck.',
      'Use a band light enough to keep the spine neutral.',
      ],
    ),
  }),
  G('band_pull_through', 'Band Pull-Through', ['Band Pull-Throughs', 'Banded Pull-Through', 'Resistance Band Pull-Through'], { glutes: 1, hamstrings: .5 }, { movement: 'hinge', equipment: ['bands'], compound: true,
    ...REVIEWED(
      [
      'Anchor the band behind you at waist height and face away with the band between the legs.',
      'Hinge forward, then drive the hips forward to stand against the band.',
      ],
      'beginner',
      [
      'Keep the arms relaxed; the hips do the work, not a pull.',
      'Check the anchor before you load the band.',
      ],
    ),
  }),
  G('hip_hinge', 'Hip Hinge', [], { hamstrings: 1, glutes: .5 }, { movement: 'hinge', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Stand with soft knees and a dowel or broomstick along the spine.',
      'Push the hips back until the torso is near parallel, then stand.',
      ],
      'beginner',
      [
      'Keep the dowel touching the head, upper back and sacrum.',
      'Stop the hinge where the lower back would have to round.',
      ],
    ),
  }),
  G('barbell_hip_thrust', 'Barbell Hip Thrust', [], { glutes: 1, hamstrings: .25 }, { movement: 'hinge', equipment: ['barbell', 'bench'], compound: true,
    ...REVIEWED(
      [
      'Sit on the floor with the upper back against a bench and the bar across your hips.',
      'Drive through the heels to lift the hips until the torso is level, then lower under control.',
      ],
      'intermediate',
      [
      'Use a pad on the bar and keep the ribs down instead of arching the lower back.',
      'Set the bench against a wall or have it stable before you load the bar.',
      ],
    ),
  }),
  G('dumbbell_hip_thrust', 'Dumbbell Hip Thrust', ['DB Hip Thrust'], { glutes: 1, hamstrings: .25 }, { movement: 'hinge', equipment: ['dumbbells', 'bench'], compound: true,
    ...REVIEWED(
      [
      'Sit with the upper back against a bench and a dumbbell across the hips.',
      'Drive through the heels to lift the hips until the torso is level.',
      ],
      'beginner',
      [
      'Use a pad and a stable bench before you load the hips.',
      'Keep the ribs down instead of arching the lower back.',
      ],
    ),
  }),
  G('glute_bridge', 'Glute Bridge', [], { glutes: 1, hamstrings: .25 }, { movement: 'hinge', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Lie on your back with the knees bent and the feet flat near the hips.',
      'Drive through the heels to lift the hips, pause, then lower under control.',
      ],
      'beginner',
      [
      'Keep the ribs down instead of arching the lower back at the top.',
      'Stop if the lower back feels the work more than the glutes.',
      ],
    ),
  }),
  G('barbell_glute_bridge', 'Barbell Glute Bridge', ['Barbell Glute Bridges'], { glutes: 1, hamstrings: .25 }, { movement: 'hinge', equipment: ['barbell'], compound: true,
    ...REVIEWED(
      [
      'Sit with the upper back against a bench and the bar across the hips over a pad.',
      'Drive through the heels to lift the hips until the torso is level, then lower.',
      ],
      'intermediate',
      [
      'Use a pad and a stable bench before loading the bar.',
      'Keep the ribs down rather than arching to lift higher.',
      ],
    ),
  }),
  G('ez_bar_glute_bridge', 'EZ-Bar Glute Bridge', ['EZ Bar Glute Bridge', 'EZ Bar Glute Bridges', 'EZ Curl Bar Glute Bridge'], { glutes: 1, hamstrings: .25 }, {
    movement: 'hinge', equipment: ['ezBar'], compound: true,
    ...REVIEWED(
      ['Sit with the bar over the hips, lie back, and plant the feet about hip-width apart.', 'Brace the bar, drive through the feet to extend the hips, pause, and lower without over-arching the back.'],
      'beginner',
      ['Use a pad or folded towel over the pelvis and hold the bar so it cannot roll.', 'Finish with the glutes rather than the lower back and keep the ribs down.'],
    ),
  }),
  G('back_extension', 'Back Extension', ['Back Raises'], { erectors: 1, glutes: .5, hamstrings: .25 }, { movement: 'hinge', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Set the pad just below the hips and hook the ankles.',
      'Lower the torso under control, then lift back to a straight line.',
      ],
      'beginner',
      [
      'Stop at a straight body; hyperextending the back is not the goal.',
      'Use bodyweight before holding a plate.',
      ],
    ),
  }),
  G('leg_curl', 'Leg Curl', ['Hamstring Curl'], { hamstrings: 1 }, { movement: 'knee_flexion', equipment: ['machine'],
    ...REVIEWED(
      ['Set the pad just above the heels and lie or sit as the machine intends.', 'Curl the heels toward the hips, pause, then return without letting the weight slam.'],
      'beginner',
      ['Adjust the pad so it sits above the heel and not on the Achilles.', 'Keep the hips against the pad rather than lifting them to move a heavier stack.'],
    ),
  }),
  G('dumbbell_lying_leg_curl', 'Dumbbell Lying Leg Curl', ['Dumbbell Lying Hamstring Curl'], { hamstrings: 1 }, { movement: 'knee_flexion', equipment: ['dumbbells', 'bench'],
    ...REVIEWED(
      ['Lie face down and hold a dumbbell between the feet with the legs straight.', 'Curl the heels toward the hips, then lower slowly until the legs are long.'],
      'intermediate',
      ['Have someone hand you the dumbbell rather than trying to grip it from the floor.', 'Keep the hips down on the bench; lifting them turns this into a back movement.'],
    ),
  }),
  G('band_leg_curl', 'Band Leg Curl', [], { hamstrings: 1 }, { movement: 'knee_flexion', equipment: ['bands'],
    ...REVIEWED(
      ['Anchor the band low and hook it around your ankles while lying face down.', 'Curl the heels toward the hips, then lower slowly against the band\'s pull.'],
      'beginner',
      ['Check the anchor before every set — a band that slips at ankle height snaps back at speed.', 'Keep the hips on the floor; lifting them turns this into a lower-back movement.'],
    ),
  }),
  G('nordic_curl', 'Nordic Curl', ['Nordic Curl Progression'], { hamstrings: 1 }, { movement: 'knee_flexion', equipment: ['bodyweight'], compound: true, bodyweight: true,
    ...REVIEWED(
      [
      'Kneel on a pad with the ankles anchored and the body in a straight line.',
      'Lower forward as slowly as you can, then pull back with the hamstrings or catch with the hands.',
      ],
      'advanced',
      [
      'Use your hands to catch the fall until you can control the lowering.',
      'Keep the hips extended rather than bending at the waist.',
      ],
    ),
  }),
  // The generic "Calf Raise"/"Calf Raises" legacy keys resolve here (the
  // dumbbell/loaded-standing variation) so historical workout data keeps a
  // single deterministic identity. The barbell variation below is a distinct
  // exercise (different equipment + loading), NOT an alias of this one.
  G('standing_calf_raise', 'Standing Calf Raise', ['Calf Raise', 'Calf Raises', 'Standing Calf Raises', 'Dumbbell Calf Raise', 'Dumbbell Calf Raises', 'Standing Dumbbell Calf Raise', 'Standing Dumbbell Calf Raises'], { calves: 1 }, { movement: 'calf_raise', equipment: ['dumbbells'],
    ...REVIEWED(
      ['Stand with the balls of your feet on a step or the floor and the knees straight.', 'Rise as high as you can, pause, then lower until you feel a stretch.'],
      'beginner',
      ['Hold something for balance and move slowly rather than bouncing out of the bottom.', 'Ease into the full stretch if the Achilles feels tight.'],
    ),
  }),
  G('barbell_standing_calf_raise', 'Barbell Standing Calf Raise', ['Barbell Calf Raise', 'Barbell Calf Raises', 'Standing Barbell Calf Raise', 'Standing Barbell Calf Raises', 'Rack Barbell Calf Raise'], { calves: 1 }, { movement: 'calf_raise', equipment: ['barbell', 'rack'],
    ...REVIEWED(
      ['Set the bar across your upper back in a rack and stand with the balls of your feet on a raised edge.', 'Rise onto your toes, pause, then lower until you feel a stretch.'],
      'intermediate',
      ['Balancing a loaded bar on your toes is the risk here — use a rack with the pins set, and keep the raised edge low.', 'Move slowly at both ends; a fast bounce out of the stretch is how Achilles tendons get strained.'],
    ),
  }),
  G('single_leg_calf_raise', 'Single-Leg Calf Raise', [], { calves: 1 }, { movement: 'calf_raise', equipment: ['bodyweight'], unilateral: true, bodyweight: true,
    ...REVIEWED(
      [
      'Stand on one foot with the ball of the foot on a step and the heel off.',
      'Rise onto the toes, pause, then lower the heel under control.',
      ],
      'beginner',
      [
      'Hold something for balance so the set is not a wobble.',
      'Keep the knee straight but not locked.',
      ],
    ),
  }),
  G('single_leg_dumbbell_calf_raise', 'Single-Leg Dumbbell Calf Raise', ['Single Leg Dumbbell Calf Raise', 'Single-Leg Standing Calf Raise', 'Dumbbell Single-Leg Calf Raise'], { calves: 1 }, { movement: 'calf_raise', equipment: ['dumbbells'], unilateral: true,
    ...REVIEWED(
      [
      'Hold a dumbbell on the working side and stand on one foot on a step.',
      'Rise onto the toes, then lower the heel under control.',
      ],
      'intermediate',
      [
      'Hold a rail with the free hand and use a load you can control.',
      'Keep the ankle tracking straight rather than rolling out.',
      ],
    ),
  }),
  G('seated_calf_raise', 'Seated Calf Raise', ['Seated Dumbbell Calf Raise', 'Seated Dumbbell Calf Raises', 'Dumbbell Seated Calf Raise', 'Dumbbell Seated Calf Raises'], { calves: 1 }, { movement: 'calf_raise', equipment: ['dumbbells', 'bench'],
    ...REVIEWED(
      ['Sit with the dumbbells resting on your knees and the balls of your feet on a raised edge.', 'Rise onto your toes, pause, then lower until you feel a stretch.'],
      'beginner',
      ['Hold the dumbbells against your thighs rather than balancing them, so a slip lands them on the floor and not your feet.', 'Control the lowering phase — bouncing out of the bottom strains the Achilles.'],
    ),
  }),

  // Core and carries. A unilateral set is one set credit; the logger stores a
  // set row for the exercise, not one row per side.
  C('plank', 'Plank', ['Core/Plank', 'Plank Hold'], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      ['Set your forearms under the shoulders with the legs straight and the feet together.', 'Squeeze the glutes and hold a straight line from head to heels for the target time.'],
      'beginner',
      ['Stop the moment the hips sag — extra seconds in a broken position train nothing useful.', 'Breathe normally throughout; holding your breath spikes blood pressure for no benefit.'],
    ),
  }),
  C('hollow_body_hold', 'Hollow Body Hold', ['Hollow Body'], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      [
      'Lie on your back and press the lower back into the floor.',
      'Lift the shoulders and legs slightly and hold while breathing.',
      ],
      'intermediate',
      [
      'Bend the knees or keep the feet higher if the lower back lifts.',
      'Stop the hold when the back arches rather than pushing through it.',
      ],
    ),
  }),
  C('side_plank', 'Side Plank', [], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], unilateral: true, bodyweight: true,
    ...REVIEWED(
      [
      'Lie on one side with the elbow under the shoulder and the feet stacked.',
      'Lift the hips into a straight line and hold while breathing.',
      ],
      'beginner',
      [
      'Drop to the knee if the hips sag or the shoulder aches.',
      'Keep the neck in line rather than letting the head drop.',
      ],
    ),
  }),
  C('dead_bug', 'Dead Bug', [], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      [
      'Lie on your back with the hips and knees at 90 degrees and the arms up.',
      'Lower one arm and the opposite leg, then return and switch sides.',
      ],
      'beginner',
      [
      'Keep the lower back pressed down through the whole movement.',
      'Move slowly; speed turns it into a back-arching exercise.',
      ],
    ),
  }),
  C('bird_dog', 'Bird Dog', [], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], unilateral: true, bodyweight: true,
    ...REVIEWED(
      [
      'Start on hands and knees with the spine neutral.',
      'Reach one arm and the opposite leg out, then return and switch.',
      ],
      'beginner',
      [
      'Keep the hips level rather than rotating to reach further.',
      'Stop the reach where the back stays still.',
      ],
    ),
  }),
  C('ab_wheel_rollout', 'Ab Wheel Rollout', ['Ab Wheel Rollouts', 'Ab Rollout'], { core: 1 }, { movement: 'core', equipment: ['abWheel'], bodyweight: true,
    ...REVIEWED(
      ['Kneel with the wheel under your shoulders and your hips tucked slightly under.', 'Roll out only as far as you can hold the ribs down, then pull back with the abs.'],
      'advanced',
      ['Stop the moment your lower back starts to arch — that arch, not the distance, is what injures people on this movement.', 'Start from a wall a few inches away so you cannot roll further than you can return from.'],
    ),
  }),
  C('hanging_leg_raise', 'Hanging Leg Raise', ['Hanging Leg Raises'], { core: 1 }, { movement: 'core', equipment: ['pullupBar'], bodyweight: true,
    ...REVIEWED(
      ['Hang from the bar with the shoulders active and the legs together.', 'Raise the legs by curling the pelvis up, then lower slowly without swinging.'],
      'advanced',
      ['Build up with bent knees first; straight legs are a big jump in leverage.', 'Control the way down — dropping out of the top is what strains the hip flexors.'],
    ),
  }),
  C('hanging_knee_raise', 'Hanging Knee Raise', [], { core: 1 }, { movement: 'core', equipment: ['pullupBar'], bodyweight: true,
    ...REVIEWED(
      [
      'Hang from a pull-up bar with the arms straight and the shoulders down.',
      'Raise the knees toward the chest, then lower under control.',
      ],
      'intermediate',
      [
      'Use a box to get on and off the bar safely.',
      'Avoid swinging; if the hips move, the abs are not doing the work.',
      ],
    ),
  }),
  C('lying_leg_raise', 'Lying Leg Raise', [], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      [
      'Lie on your back with the legs straight and the hands beside the hips.',
      'Raise the legs to vertical, then lower until just above the floor.',
      ],
      'intermediate',
      [
      'Keep the lower back pressed down; bend the knees if it lifts.',
      'Do not let the feet touch the floor between reps.',
      ],
    ),
  }),
  C('weighted_crunch', 'Weighted Crunch', [], { core: 1 }, { movement: 'core', equipment: ['other'],
    ...REVIEWED(
      [
      'Lie on your back with a plate or dumbbell held at the chest.',
      'Curl the shoulders off the floor, hold briefly, then lower under control.',
      ],
      'intermediate',
      [
      'Hold the load securely and keep the chin off the chest.',
      'Use a load you can control; a jerking crunch strains the neck.',
      ],
    ),
  }),
  C('cable_crunch', 'Cable Crunch', ['Cable Crunches'], { core: 1 }, { movement: 'core', equipment: ['cables'],
    ...REVIEWED(
      [
      'Kneel facing the stack with the rope behind your head and the hips still.',
      'Curl the ribs toward the hips, then return under control.',
      ],
      'intermediate',
      [
      'Move at the waist, not by pulling with the arms.',
      'Keep the hips over the knees rather than sitting back.',
      ],
    ),
  }),
  // The band equivalent of a cable crunch — kept a distinct identity because the
  // equipment differs and a home-gym athlete's load is not comparable to a
  // cable stack's.
  C('band_kneeling_crunch', 'Band Kneeling Crunch', ['Band Kneeling Crunches', 'Banded Kneeling Crunch'], { core: 1 }, { movement: 'core', equipment: ['bands'],
    ...REVIEWED(
      [
      'Anchor the band overhead and kneel with the ends held behind the head.',
      'Curl the ribs down, then return under control.',
      ],
      'beginner',
      [
      'Check the anchor holds before you pull.',
      'Keep the hips still and the neck relaxed.',
      ],
    ),
  }),
  C('weighted_sit_up', 'Weighted Sit-Up', [], { core: 1 }, { movement: 'core', equipment: ['other'],
    ...REVIEWED(
      [
      'Lie on your back with a plate at the chest and the feet anchored.',
      'Sit up under control, then lower back down.',
      ],
      'intermediate',
      [
      'Use a load you can control; momentum with a plate is hard to stop.',
      'Keep the chin off the chest and stop if the neck aches.',
      ],
    ),
  }),
  C('bicycle_crunch', 'Bicycle Crunch', ['Bicycle Crunches'], { core: 1 }, { movement: 'core', equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      [
      'Lie on your back with the hands by the head and the knees bent.',
      'Bring one elbow toward the opposite knee while extending the other leg, then switch.',
      ],
      'beginner',
      [
      'Keep the lower back down and move slowly.',
      'Do not pull on the neck with the hands.',
      ],
    ),
  }),
  C('ab_work', 'Ab Work', [], { core: 1 }, { movement: 'core', equipment: ['other'],
    ...REVIEWED(
      [
      'Pick one abdominal exercise and set a target of controlled reps.',
      'Keep the lower back supported and breathe through each rep.',
      ],
      'beginner',
      [
      'Stop when the back arches or the neck takes over.',
      'Treat this as a placeholder label and log the actual movement when you can.',
      ],
    ),
  }),
  C('pallof_press', 'Pallof Press', [], { core: 1 }, { movement: 'core', equipment: ['bands'], unilateral: true,
    ...REVIEWED(
      [
      'Stand side-on to an anchored band with the handle at the chest.',
      'Press the handle straight out and resist the twist, then return.',
      ],
      'intermediate',
      [
      'Use a band light enough to keep the hips and shoulders square.',
      'Brace the ribs down rather than leaning away from the band.',
      ],
    ),
  }),
  C('farmer_carry', 'Farmer Carry', ['Farmers Carry', 'Dumbbell Farmer Carry', 'KB Farmer Carry', 'KB Farmers Carry'], { forearms: 1, traps: .5, core: .25 }, { movement: 'carry', equipment: ['dumbbells', 'kettlebells'], compound: true,
    ...REVIEWED(
      ['Stand tall between the dumbbells, take a firm grip, and stand up with a flat back.', 'Walk at a controlled pace with the shoulders down and the ribs stacked over the hips.'],
      'beginner',
      ['Set the weights down deliberately with a hip hinge when your grip fades — dropping them from standing is how toes and floors get broken.', 'Walk a clear path; this is the one lift where you cannot see your feet or stop quickly.'],
    ),
  }),
  C('suitcase_carry', 'Suitcase Carry', ['KB Single-Arm Farmers Carry', 'Single-Arm Farmer Carry'], { core: 1, forearms: .5, traps: .25 }, { movement: 'carry', equipment: ['dumbbells'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Pick up one dumbbell or kettlebell at your side and stand tall.',
      'Walk with the load while keeping the shoulders level.',
      ],
      'beginner',
      [
      'Start light; the point is resisting the side bend.',
      'Keep the free arm relaxed and the ribs down.',
      ],
    ),
  }),
  C('turkish_get_up', 'Turkish Get-Up', [], { core: 1, front_delts: .25, glutes: .25 }, { movement: 'carry', equipment: ['kettlebells'], compound: true, unilateral: true,
    ...REVIEWED(
      [
      'Lie on your back holding a kettlebell above one shoulder and roll to the elbow.',
      'Move through the seated, kneeling and standing positions, then reverse the path.',
      ],
      'advanced',
      [
      'Learn the sequence with a shoe or light bell before loading it.',
      'Keep the loaded arm vertical and the eyes on the bell.',
      ],
    ),
  }),

  // Program station/conditioning items resolve for identity and search, but do
  // not masquerade as hypertrophy working sets.
  X('kettlebell_swing', 'Kettlebell Swing', ['KB Swing'], { equipment: ['kettlebells'],
    ...REVIEWED(
      [
      'Stand with the bell in front of you and hinge to grab the handle.',
      'Hike the bell back, then drive the hips forward to swing it to chest height.',
      ],
      'intermediate',
      [
      'The swing is a hip hinge, not a squat or a front raise.',
      'Keep the back flat and stop if the lower back takes over.',
      ],
    ),
  }),
  X('kettlebell_clean', 'Kettlebell Clean', ['KB Clean'], { equipment: ['kettlebells'],
    ...REVIEWED(
      [
      'Hike the bell back between the legs, then drive the hips and guide it to the rack.',
      'Let the bell roll around the forearm into the shoulder rack, then lower it back.',
      ],
      'intermediate',
      [
      'Start light; a heavy clean lands hard on the forearm.',
      'Keep the bell close to the body rather than letting it swing out.',
      ],
    ),
  }),
  X('kettlebell_snatch', 'Kettlebell Snatch', ['KB Snatch'], { equipment: ['kettlebells'],
    ...REVIEWED(
      [
      'Hike the bell back, drive the hips, and pull it overhead in one motion.',
      'Punch through at the top so the bell settles over the forearm, then lower.',
      ],
      'advanced',
      [
      'Learn the clean and press first; the snatch is the hardest bell skill.',
      'Keep the bell close and stop if the wrist or shoulder complains.',
      ],
    ),
  }),
  X('kettlebell_windmill', 'Kettlebell Windmill', ['KB Windmill'], { equipment: ['kettlebells'],
    ...REVIEWED(
      [
      'Hold a bell overhead and stand with the feet wide and the same-side toe turned out.',
      'Hinge toward the opposite foot while keeping the bell overhead, then return.',
      ],
      'advanced',
      [
      'Keep the loaded arm vertical and the eyes on the bell.',
      'Use a light bell and a wall for balance while learning.',
      ],
    ),
  }),
  X('burpee_broad_jump', 'Burpee Broad Jump', [], { equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      ['Drop to a push-up, stand back up, then jump forward as far as you can control.', 'Land on both feet with soft knees and reset before the next repetition.'],
      'advanced',
      ['Land with bent knees and stop the set when your landings get sloppy — a fatigued landing is where ankles and knees go.', 'Check you have clear floor ahead; this movement travels further than people expect.'],
    ),
  }),
  X('rowing', 'Rowing', [], { equipment: ['erg'],
    ...REVIEWED(
      [
      'Set the damper to a moderate setting and strap the feet in.',
      'Drive with the legs, then swing the torso and pull the handle to the ribs.',
      ],
      'beginner',
      [
      'Keep the back flat rather than rounding at the catch.',
      'Build pace gradually; rowing rewards technique over a hard pull.',
      ],
    ),
  }),
  X('ski_erg', 'SkiErg', [], { equipment: ['erg'],
    ...REVIEWED(
      ['Stand tall holding the handles high, then hinge and drive them down past the hips.', 'Return to full height under control and let the hips lead the next stroke.'],
      'beginner',
      ['Drive with the hips and trunk rather than yanking with the arms and lower back.', 'Build the stroke rate up gradually — this gets breathless faster than it feels.'],
    ),
  }),
  X('sled_push', 'Sled Push', [], { equipment: ['sled'],
    ...REVIEWED(
      ['Set the handles at chest or hip height and take a staggered stance with a flat back.', 'Drive through the legs with short, hard steps and keep the arms firm rather than pumping.'],
      'intermediate',
      ['Keep your head up and check the lane is clear — you cannot stop a loaded sled quickly.', 'Drive with the legs; pushing with a rounded back turns this into a lower-back movement.'],
    ),
  }),
  X('sled_pull', 'Sled Pull', [], { equipment: ['sled'],
    ...REVIEWED(
      [
      'Attach a harness or rope to the sled and lean away from it.',
      'Walk or row backward, pulling the sled with steady steps.',
      ],
      'beginner',
      [
      'Keep the back flat and take short steps on a clear surface.',
      'Start light; the sled gets heavy fast on grass or turf.',
      ],
    ),
  }),
  X('sandbag_lunge', 'Sandbag Lunge', ['Sandbag Lunges'], { equipment: ['sandbag'], unilateral: true,
    ...REVIEWED(
      [
      'Hold the sandbag across the shoulders or in front of the chest.',
      'Step forward into a lunge, then drive through the front foot to stand.',
      ],
      'intermediate',
      [
      'Keep the load close and the torso upright.',
      'Start lighter than a dumbbell lunge; the bag shifts as you move.',
      ],
    ),
  }),
  X('wall_ball', 'Wall Ball', ['Wall Balls'], { equipment: ['other'],
    ...REVIEWED(
      ['Hold the ball at your chest, squat to depth, then drive up and throw it to the target.', 'Catch it as it drops and absorb straight into the next squat.'],
      'intermediate',
      ['Keep your eyes on the ball as it comes down — most wall-ball injuries are catches to the face.', 'Stop the set when you can no longer catch cleanly rather than letting the ball land on you.'],
    ),
  }),

  // Exercise Library 2.0 — high-value reviewed core additions. Identities
  // already present in the imported catalogue (Smith bench, assisted and
  // weighted pull-ups, hack squat, wrist work, suspension, machine presses) are
  // enriched in place below rather than duplicated.
  P('seated_barbell_shoulder_press', 'Seated Barbell Shoulder Press', ['Seated Military Press', 'Seated Barbell Press', 'Seated Overhead Press'], { front_delts: 1, triceps: .5, side_delts: .25 }, { movement: 'vertical_push', equipment: ['barbell', 'bench', 'rack'], compound: true,
    ...REVIEWED(
      ['Set an upright bench inside a rack with the bar at upper-chest height and take a grip just outside the shoulders.', 'Press the bar overhead until the arms are straight, then lower it under control to the collarbone.'],
      'intermediate',
      ['Use rack safeties at upper-chest height so a failed rep cannot drop onto the neck or shoulders.', 'Keep the back supported and the ribs down instead of arching to force the bar overhead.'],
    ),
  }),
  P('weighted_push_up', 'Weighted Push-Up', ['Weighted Pushup', 'Weighted Push Ups'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['bodyweight', 'plates'], compound: true, bodyweight: true,
    ...REVIEWED(
      ['Set a plate securely across the upper back between the shoulder blades and start in a straight-arm plank.', 'Lower the chest toward the floor, then press up while keeping the hips level with the shoulders.'],
      'intermediate',
      ['Place the plate only where it cannot slide toward the neck, or use a weight vest instead.', 'Stop the set if the hips sag or the lower back arches under the added load.'],
    ),
  }),
  P('weighted_dip', 'Weighted Dip', ['Weighted Dips'], { chest: 1, triceps: .5, front_delts: .25 }, { movement: 'horizontal_push', equipment: ['bodyweight', 'plates'], compound: true, bodyweight: true,
    ...REVIEWED(
      ['Hang a plate or weight vest securely from a dip belt, then support yourself on the bars with the arms long.', 'Lower until the upper arms are about parallel, then press back to the top without shrugging.'],
      'advanced',
      ['Only add load once you can control several clean bodyweight dips through a full range.', 'Stop the descent before the shoulders feel pinched and keep the added weight clear of the floor.'],
    ),
  }),
  G('wall_sit', 'Wall Sit', ['Wall Sit Hold', 'Bodyweight Wall Sit'], { quads: 1, glutes: .25 }, { movement: 'isometric', equipment: ['bodyweight'], bodyweight: true,
    ...REVIEWED(
      ['Lean your back flat against a clear wall and walk the feet forward about a foot from it.', 'Slide down until the thighs are near parallel with the floor and hold the position with steady breathing.'],
      'beginner',
      ['Keep the knees tracking over the toes rather than collapsing inward during the hold.', 'Stop and stand up if you feel sharp knee pain; build hold time gradually.'],
    ),
  }),
  L('preacher_curl', 'Preacher Curl', ['Preacher Curls', 'EZ-Bar Preacher Curl', 'Preacher Biceps Curl'], { biceps: 1, brachialis: .25 }, { movement: 'elbow_flexion', equipment: ['ezBar', 'bench'], compound: false,
    ...REVIEWED(
      ['Set the preacher pad at armpit height, rest the upper arms on it, and grip the EZ bar with the palms up.', 'Curl the bar toward the shoulders without lifting the upper arms, then lower until the elbows are nearly straight.'],
      'beginner',
      ['Keep a small bend at the bottom instead of locking the elbows hard under load.', 'Lower the weight under control; the preacher pad removes the ability to use body momentum.'],
    ),
  }),
  P('cable_overhead_triceps_extension', 'Cable Overhead Triceps Extension', ['Cable Overhead Tricep Extension', 'Cable Overhead Extension'], { triceps: 1 }, { movement: 'elbow_extension', equipment: ['cables'], compound: false,
    ...REVIEWED(
      ['Attach a rope to a low pulley, face away from the stack, and bring the rope behind your head with the elbows near shoulder height.', 'Straighten the elbows overhead, pause, then lower the rope behind the head under control.'],
      'beginner',
      ['Keep the upper arms close to the head instead of letting the elbows flare or drift forward.', 'Use a lighter load than a pushdown because the stretched position asks more of the elbow.'],
    ),
  }),
]);

// Reviewed metadata for imported catalogue entries. Canonical IDs never change:
// historical workouts stored under the old display name keep resolving because
// the previous name remains an alias.
const OG_REVIEWED_OVERRIDES = Object.freeze({
  og_0748: {
    name: 'Smith Machine Bench Press',
    aliases: ['Smith Bench Press', 'Smith Press', 'Smith Machine Bench'],
    equipment: ['smith', 'bench'],
    instructions: ['Set the bench so the bar touches the lower chest with the feet planted and the shoulders set.', 'Press the bar up along the fixed rail until the arms are straight, then lower it under control without bouncing.'],
    difficulty: 'beginner',
    safetyNotes: ['Check the J-hooks and safety stops are set before loading plates on the Smith bar.', 'Keep the wrists stacked and do not let the fixed bar path force the elbows into an uncomfortable flare.'],
  },
  og_0770: {
    name: 'Smith Machine Squat',
    aliases: ['Smith Squat', 'Smith Machine Back Squat'],
    equipment: ['smith'],
    instructions: ['Set the bar across the upper back with the feet about shoulder width and the rail unlocked.', 'Descend under control to a depth you can hold with a braced trunk, then drive through the whole foot to stand.'],
    difficulty: 'beginner',
    safetyNotes: ['Set the safety stops just below the lowest point of the rep before starting the set.', 'Keep the knees tracking with the toes and do not let the fixed bar path pull you onto your toes.'],
  },
  og_1436: {
    aliases: ['High-Bar Back Squat', 'High-Bar Squat', 'High Bar Squat', 'High Bar Back Squat'],
    equipment: ['barbell', 'rack'],
    instructions: ['Set the bar high across the upper traps, brace the trunk, and stand with the feet about shoulder width.', 'Squat down between the hips and knees with an upright torso, then drive up through the whole foot.'],
    difficulty: 'intermediate',
    safetyNotes: ['Set rack safeties just below the bottom position and keep the bar centred over mid-foot.', 'If the heels lift or the chest collapses, reduce depth or load before adding weight.'],
  },
  og_1435: {
    aliases: ['Low-Bar Back Squat', 'Low-Bar Squat', 'Low Bar Squat', 'Low Bar Back Squat'],
    equipment: ['barbell', 'rack'],
    instructions: ['Place the bar across the rear delts below the traps, grip firmly, and set the feet a little wider with toes slightly out.', 'Break at the hips and knees together, sit down into a hip hinge, then drive the hips and shoulders up together.'],
    difficulty: 'intermediate',
    safetyNotes: ['Use rack safeties and warm up the shoulders before settling a low bar position.', 'Stop the set if the elbows drop sharply or the lower back rounds under load.'],
  },
  og_0017: {
    name: 'Assisted Pull-Up',
    aliases: ['Assisted Pull-up', 'Assisted Pullup', 'Assisted Pull Ups', 'Machine Assisted Pull-Up'],
    equipment: ['machine', 'pullupBar'],
    instructions: ['Set the assistance weight, step or kneel onto the support pad, and take an overhand grip on the handles.', 'Pull the chest toward the bar with the shoulders down, then lower under control to straight arms.'],
    difficulty: 'beginner',
    safetyNotes: ['Choose enough assistance to complete controlled reps rather than dropping quickly onto the pad.', 'Keep the ribs down and avoid swinging; reduce assistance gradually as strength improves.'],
  },
  og_0841: {
    name: 'Weighted Pull-Up',
    aliases: ['Weighted Pull-up', 'Weighted Pullup', 'Weighted Pull Ups'],
    equipment: ['pullupBar', 'plates'],
    bodyweight: true,
    instructions: ['Add weight with a secure belt or vest, take an overhand grip, and hang with active shoulders.', 'Pull the chin over the bar without swinging, then lower to a full hang under control.'],
    difficulty: 'intermediate',
    safetyNotes: ['Only add load once you can complete clean bodyweight reps without kipping.', 'Check the belt or vest is secure and that the added weight cannot swing into your legs.'],
  },
  og_4102: {
    name: 'Weighted Chin-Up',
    aliases: ['Weighted Chin Up', 'Weighted Chinup', 'Weighted Chin Ups'],
    equipment: ['pullupBar', 'plates'],
    bodyweight: true,
    instructions: ['Attach the added weight securely and take an underhand grip about shoulder width.', 'Pull the chest up toward the bar with the elbows driving down, then lower to a full hang under control.'],
    difficulty: 'intermediate',
    safetyNotes: ['Build clean bodyweight chin-ups before adding load and keep the added weight clear of your legs.', 'Stop if the elbows or shoulders feel pinched rather than forcing extra range under load.'],
  },
  og_0493: {
    name: 'Incline Push-Up',
    aliases: ['Incline Push-up', 'Incline Pushup', 'Incline Push Ups'],
    equipment: ['bodyweight', 'bench'],
    instructions: ['Place both hands on a stable bench or box and walk the feet back into a straight line from head to heels.', 'Lower the chest to the edge under control, then press away without letting the hips sag.'],
    difficulty: 'beginner',
    safetyNotes: ['Check the bench or box cannot slide and place it against a wall if it feels light.', 'Raise the hands higher to reduce difficulty rather than shortening the range with a sagging trunk.'],
  },
  og_0178: {
    aliases: ['Cable Side Lateral Raise', 'Cable Side Raise'],
    instructions: ['Stand side-on to a low pulley and hold the handle with the arm relaxed across the body.', 'Raise the arm out to about shoulder height with a soft elbow, then lower slowly against the cable.'],
    difficulty: 'beginner',
    safetyNotes: ['Use a light stack and lead with the elbow rather than shrugging the trap toward the ear.', 'Step clear of the cable path and stop the raise if the shoulder pinches.'],
  },
  og_1080: {
    name: 'Suspension Row',
    aliases: ['Suspension Inverted Row', 'TRX Row'],
    equipment: ['suspension'],
    bodyweight: true,
    instructions: ['Set the straps at mid-chest height, take a handle in each hand, and lean back with the body straight.', 'Pull the chest toward the handles with the shoulder blades drawn together, then lower under control.'],
    difficulty: 'intermediate',
    safetyNotes: ['Check the anchor point and strap buckles before leaning your full weight onto them.', 'Walk the feet back to reduce difficulty instead of letting the hips sag during the row.'],
  },
  og_5738: {
    aliases: ['TRX Chest Press', 'Suspension Push-Up'],
    equipment: ['suspension'],
    bodyweight: true,
    instructions: ['Face away from the anchor with a handle in each hand and lean forward with the body in a straight line.', 'Lower the chest between the hands under control, then press back to straight arms without letting the hips drop.'],
    difficulty: 'intermediate',
    safetyNotes: ['Confirm the anchor and straps are secure and the handles cannot slip from your grip.', 'Step closer to the anchor to make the press easier rather than breaking body alignment.'],
  },
  og_1044: {
    name: 'Plate Pinch',
    aliases: ['Plate Pinch Hold', 'Weight Plate Pinch'],
    equipment: ['plates'],
    movement: 'grip',
    muscles: { forearms: 1 },
    category: 'pull',
    compound: false,
    instructions: ['Stand or sit tall and pinch two smooth plates together with the fingers on one side and the thumb on the other.', 'Lift the plates clear of the floor, hold with a firm grip, then set them down under control.'],
    difficulty: 'beginner',
    safetyNotes: ['Pinch plates over a clear area and keep your feet out from under the load in case it slips.', 'Start with light plates and stop the set when the grip begins to fail rather than chasing a drop.'],
  },
  og_0082: {
    name: 'Reverse Wrist Curl',
    aliases: ['Barbell Reverse Wrist Curl', 'Wrist Extensor Curl'],
    equipment: ['barbell', 'bench'],
    movement: 'grip',
    muscles: { forearms: 1 },
    category: 'pull',
    compound: false,
    instructions: ['Rest the forearms on a bench with the palms facing down and the wrists just past the edge, holding a light bar.', 'Lift the back of the hands by extending the wrists, then lower slowly to a comfortable stretch.'],
    difficulty: 'beginner',
    safetyNotes: ['Use a much lighter load than a standard wrist curl; the wrist extensors are small and easily strained.', 'Keep the forearms anchored and stop if the wrist or elbow becomes painful.'],
  },
  og_1412: {
    name: 'Wrist Curl',
    aliases: ['Barbell Palms Up Wrist Curl Over a Bench', 'Seated Wrist Curl'],
    equipment: ['barbell', 'bench'],
    movement: 'grip',
    muscles: { forearms: 1 },
    category: 'pull',
    compound: false,
    instructions: ['Rest the forearms on a bench with the palms up and the wrists just beyond the edge, holding a light bar.', 'Let the wrists bend back slightly, then curl the bar up by flexing the wrists and lower under control.'],
    difficulty: 'beginner',
    safetyNotes: ['Start light and keep the motion at the wrist rather than lifting the forearms off the bench.', 'Stop if you feel sharp wrist pain or tingling in the fingers.'],
  },
  og_0743: {
    name: 'Hack Squat',
    aliases: ['Sled Hack Squat', 'Machine Hack Squat'],
    equipment: ['machine'],
    instructions: ['Set your back and shoulders against the pad with the feet about shoulder width on the platform.', 'Lower the sled under control until the knees are comfortably bent, then drive through the whole foot to stand.'],
    difficulty: 'intermediate',
    safetyNotes: ['Set the safety catches before loading and keep the knees tracking in line with the toes.', 'Do not let the lower back round off the pad at the bottom of the movement.'],
  },
  og_1206: {
    name: 'Cable Pull-Through',
    aliases: ['Cable Pull Through', 'Cable Hip Extension'],
    equipment: ['cables'],
    movement: 'hinge',
    muscles: { glutes: 1, hamstrings: .5, erectors: .25 },
    category: 'legs',
    instructions: ['Face away from a low pulley with the rope between your legs and step forward to take up the slack.', 'Hinge at the hips with a flat back, then drive the hips forward to stand tall and squeeze the glutes.'],
    difficulty: 'beginner',
    safetyNotes: ['Keep the spine neutral through the hinge instead of rounding to reach further back.', 'Use a controlled load and do not hyperextend the lower back at the top of the rep.'],
  },
  og_1455: {
    name: 'Machine Chest Press',
    aliases: ['Lever Chest Press V. 2', 'Chest Press Machine', 'Seated Chest Press', 'Machine Bench Press'],
    equipment: ['machine'],
    instructions: ['Adjust the seat so the handles sit at mid-chest height and set your back and shoulder blades against the pad.', 'Press the handles forward until the arms are nearly straight, then lower under control to a comfortable chest stretch.'],
    difficulty: 'beginner',
    safetyNotes: ['Set the seat height before loading so the shoulders are not forced above or below a comfortable press line.', 'Keep the wrists straight and do not let the shoulders roll forward at the end of the press.'],
  },
  og_1454: {
    name: 'Machine Shoulder Press',
    aliases: ['Lever Seated Shoulder Press', 'Shoulder Press Machine', 'Machine Overhead Press'],
    equipment: ['machine'],
    instructions: ['Adjust the seat so the handles start around shoulder height and sit with the back supported.', 'Press the handles overhead until the arms are long, then lower under control to the starting height.'],
    difficulty: 'beginner',
    safetyNotes: ['Keep the ribs down against the pad instead of arching to move more weight overhead.', 'Stop the press if the shoulder pinches and choose a seat height that keeps the joint comfortable.'],
  },
  og_1350: {
    name: 'Machine Seated Row',
    aliases: ['Lever Seated Row', 'Machine Row', 'Seated Machine Row'],
    equipment: ['machine'],
    instructions: ['Set the chest pad or footplate so you can reach the handles without rounding the back.', 'Pull the handles toward the lower ribs with the shoulders down, then return under control to straight arms.'],
    difficulty: 'beginner',
    safetyNotes: ['Keep the chest supported and avoid leaning back to swing the weight.', 'Use the machine stops and start with a light setting to find a comfortable pull path.'],
  },
  og_1028: {
    name: 'Assisted Dip',
    aliases: ['Assisted Standing Triceps Dip', 'Assisted Dips', 'Machine Assisted Dip', 'Assisted Triceps Dip'],
    equipment: ['machine'],
    movement: 'elbow_extension',
    instructions: ['Set the assistance weight and support yourself on the handles with the arms straight and the shoulders down.', 'Lower until the upper arms are about parallel, then press back to the top without locking out harshly.'],
    difficulty: 'beginner',
    safetyNotes: ['Choose enough assistance to control the bottom position rather than dropping onto the pad.', 'Keep the shoulders down and stop at a depth that does not pinch the front of the shoulder.'],
  },
  og_1202: {
    name: 'Cable Pallof Press',
    aliases: ['Horizontal Pallof Press', 'Cable Horizontal Pallof Press', 'Cable Pallof'],
    equipment: ['cables'],
    movement: 'core',
    muscles: { core: 1 },
    category: 'core',
    unilateral: true,
    compound: false,
    instructions: ['Stand side-on to a chest-height cable with the handle held at the sternum and the feet about shoulder width.', 'Press the handle straight out and resist the pull toward the stack, then bring it back to the chest under control.'],
    difficulty: 'beginner',
    safetyNotes: ['Keep the hips and shoulders square; a lighter load is better than twisting to hold the cable.', 'Check the stack pin and cable attachment before pressing away from the machine.'],
  },
  og_1431: {
    name: 'Assisted Chin-Up',
    aliases: ['Assisted Standing Chin-up', 'Assisted Chinup', 'Assisted Chin Ups'],
    equipment: ['machine', 'pullupBar'],
    instructions: ['Set the assistance, take an underhand grip on the handles, and start with the shoulders active.', 'Pull the chin toward the bar, then lower under control to straight arms without swinging.'],
    difficulty: 'beginner',
    safetyNotes: ['Use enough assistance for controlled reps and reduce it gradually over weeks.', 'Keep the ribs down and do not let the assistance pad drop suddenly at the bottom.'],
  },
});

function applyReviewedOverride(item) {
  const override = OG_REVIEWED_OVERRIDES[item.id];
  if (!override) return item;
  return Object.freeze({
    ...item,
    ...override,
    aliases: Object.freeze([...new Set([...(item.aliases || []), ...(override.aliases || [])])]),
    equipment: Object.freeze(override.equipment ? [...override.equipment] : [...item.equipment]),
    muscles: Object.freeze(override.muscles ? { ...override.muscles } : { ...item.muscles }),
    instructions: Object.freeze(override.instructions || [...item.instructions]),
    safetyNotes: Object.freeze(override.safetyNotes || [...item.safetyNotes]),
  });
}

/** Strip display-only prescription text while keeping the exercise identity. */
export function normaliseExerciseName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:×|x|m\b|km\b|s\b|reps?\b|kg\b).*$/i, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Upper bound for a custom exercise name (display text, not a description). */
export const CUSTOM_EXERCISE_NAME_MAX = 80;

/**
 * Custom exercise names are DISPLAY TEXT, not markup.
 *
 * They are typed into an input, stored in `state.customExercises` and then
 * re-rendered on many surfaces (the picker, the cockpit, History, Plans,
 * analytics). Trusting the raw input means every one of those renderers has to
 * escape perfectly for ever; removing HTML metacharacters here means the stored
 * value CANNOT become markup even if a later renderer forgets.
 *
 * This is an input-format rule, not display escaping: the name keeps its
 * letters, digits, spaces and punctuation. An apostrophe becomes the
 * typographic form (identical to read), `&` becomes the word "and" and the
 * brackets are dropped. Catalogue names never come through here.
 */
export function sanitizeExerciseName(value) {
  return String(value ?? '')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[<>]/g, '')
    .replace(/"/g, '”')
    .replace(/'/g, '’')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CUSTOM_EXERCISE_NAME_MAX)
    .trim();
}

// Imported entries keep their canonical ids; curated metadata is applied in
// place so aliases, reviewed guidance and corrected classification never create
// a duplicate exercise identity.
export const EXERCISES = Object.freeze([...CORE_EXERCISES, ...OPENGYM_EXERCISES.map(applyReviewedOverride)]);

const BY_ID = new Map(EXERCISES.map((item) => [item.id, item]));
const BY_NAME = new Map();
for (const item of EXERCISES) {
  for (const value of [item.name, ...item.aliases]) {
    BY_NAME.set(normaliseExerciseName(value), item);
  }
}

/** Resolve a canonical ID, current display name, historical alias or prescribed label. */
export function resolveExercise(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const raw = value.trim();
  // Repeated exercise blocks carry a display-key suffix in legacy maps; the
  // canonical exercise identity remains the base exercise for records,
  // analytics and muscle credits.
  const base = raw.replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  return BY_ID.get(base) || BY_NAME.get(normaliseExerciseName(base)) || null;
}

export function canonicalExerciseId(value) {
  return resolveExercise(value)?.id || null;
}

// Precomputed normalised name + alias haystacks for ranked search.
const compactKey = (value) => String(value || '').replace(/\s+/g, '');
const SEARCH_INDEX = EXERCISES.map((item) => {
  const nameKey = normaliseExerciseName(item.name);
  const aliasKeys = item.aliases.map((a) => normaliseExerciseName(a));
  const words = [nameKey, ...aliasKeys].flatMap((key) => key.split(' ')).filter(Boolean);
  return {
    item,
    nameKey,
    aliasKeys,
    nameCompact: compactKey(nameKey),
    aliasCompact: aliasKeys.map(compactKey),
    words,
  };
});

function tokenStem(token) {
  return token.length >= 4 && token.endsWith('s') && !token.endsWith('ss') ? token.slice(0, -1) : token;
}

/**
 * Ranked exercise search over names + aliases. Every query token must appear
 * somewhere in an exercise's name or aliases; results rank exact matches, then
 * name-prefix, then all-tokens-in-name, then all-tokens-in-one-alias, then
 * scattered-alias matches. Compact matching handles "Chinups" → "Chin-Up" and
 * common abbreviations live as explicit aliases. Pure — no DOM.
 * @returns {typeof EXERCISES[number][]}
 */
export function searchExercises(query, limit = 40) {
  const needle = normaliseExerciseName(query);
  if (!needle) return EXERCISES.slice(0, limit);
  const rawTokens = needle.split(' ').filter(Boolean);
  const tokens = rawTokens.map(tokenStem);
  const needleCompact = compactKey(needle);
  const scored = [];
  for (const entry of SEARCH_INDEX) {
    const haystacks = [entry.nameKey, ...entry.aliasKeys];
    const compacts = [entry.nameCompact, ...entry.aliasCompact];
    const blob = haystacks.join(' ');
    const tokenMatch = (token, raw) => {
      // Short abbreviations (RDL, BSS, OHP, DB) match word starts only so they
      // never match a random substring inside another word ("huRDL e").
      if (token.length <= 3 || raw.length <= 3) {
        return entry.words.some((word) => word === token || word === raw
          || word.startsWith(token) || word.startsWith(raw));
      }
      return blob.includes(token) || blob.includes(raw)
        || compacts.some((compact) => compact === token || compact === raw);
    };
    if (!rawTokens.every((raw, index) => tokenMatch(tokens[index], raw))) continue;
    let score;
    if (entry.nameKey === needle || entry.aliasKeys.includes(needle)) score = 120;
    else if (entry.nameCompact === needleCompact || entry.aliasCompact.includes(needleCompact)) score = 110;
    else if (entry.nameKey.startsWith(needle) || entry.aliasKeys.some((a) => a.startsWith(needle))) score = 90;
    else if (entry.nameCompact.startsWith(needleCompact) || entry.aliasCompact.some((a) => a.startsWith(needleCompact))) score = 84;
    else if (tokens.every((t) => entry.nameKey.includes(t)) || tokens.every((t) => entry.nameCompact.includes(t))) score = 65;
    else if (haystacks.some((h, i) => tokens.every((t) => h.includes(t) || compacts[i].includes(t)))) score = 50;
    else score = 35;
    scored.push({ item: entry.item, score });
  }
  scored.sort((a, b) =>
    b.score - a.score
    || (a.item.sourceId ? 1 : 0) - (b.item.sourceId ? 1 : 0)
    || a.item.name.length - b.item.name.length
    || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, limit).map((s) => s.item);
}

/** @param {any} item @param {string} type */
export function matchesExerciseType(item, type) {
  const bodyweight = item?.bodyweight === true || (item?.equipment || []).includes('bodyweight');
  switch (type) {
    case 'compound': return item?.compound === true;
    case 'isolation': return item?.compound === false;
    case 'unilateral': return item?.unilateral === true;
    case 'bilateral': return item?.unilateral !== true;
    case 'bodyweight': return bodyweight;
    case 'weighted': return !bodyweight && (item?.equipment || []).includes('bands') === false;
    case 'isometric': return item?.movement === 'isometric'
      || ['plank', 'side_plank', 'hollow_body_hold', 'dead_hang', 'wall_sit', 'plate_pinch'].includes(item?.id);
    default: return false;
  }
}

/**
 * True when the athlete's kit can perform every equipment requirement. An
 * unknown/empty map does not filter. Bodyweight and generic "other" always
 * count; plates ride with a barbell profile when no separate plates key exists.
 * @param {any} item
 * @param {Set<string>|Array<string>|Record<string, boolean>|null|undefined} available
 */
export function exerciseAvailableWith(item, available) {
  if (!available) return true;
  const has = (key) => {
    if (key === 'bodyweight' || key === 'other') return true;
    if (Array.isArray(available)) {
      if (available.includes(key)) return true;
      return key === 'plates' && available.includes('barbell');
    }
    if (typeof Set !== 'undefined' && available instanceof Set) {
      const set = /** @type {Set<string>} */ (available);
      if (set.has(key)) return true;
      return key === 'plates' && set.has('barbell');
    }
    if (typeof available === 'object') {
      const record = /** @type {Record<string, boolean>} */ (available);
      if (record[key] === true) return true;
      return key === 'plates' && record.barbell === true;
    }
    return true;
  };
  const required = Array.isArray(item?.equipment) ? item.equipment : [];
  if (!required.length) return true;
  return required.every(has);
}

/**
 * The filtered catalogue, unsliced. `browseExercises` and the library's honest
 * total read the same function, so a count can never disagree with the list.
 * @param {{query?:string, category?:string, equipment?:string, muscleGroup?:string,
 *   movement?:string, type?:string, muscle?:string, availableEquipment?:any}} [filters]
 */
export function filterExercises({
  query = '', category = '', equipment = '', muscleGroup = '',
  movement = '', type = '', muscle = '', availableEquipment = null,
} = {}) {
  const source = String(query || '').trim()
    ? searchExercises(query, EXERCISES.length)
    // Reviewed core lifts first, then the imported text catalogue. A muscle or
    // equipment filter must not bury Bench Press under 4,000 alphabetically
    // earlier stretches.
    : [...EXERCISES].sort((a, b) => (a.sourceId ? 1 : 0) - (b.sourceId ? 1 : 0) || a.name.localeCompare(b.name));
  return source
    .filter((item) => !category || item.category === category)
    .filter((item) => !equipment || item.equipment.includes(equipment))
    // Primary muscles only — see `primaryMuscleGroups`.
    .filter((item) => !muscleGroup || primaryMuscleGroups(item).includes(muscleGroup))
    .filter((item) => !movement || item.movement === movement)
    .filter((item) => !type || matchesExerciseType(item, type))
    .filter((item) => !muscle || Number(item.muscles?.[muscle]) > 0)
    .filter((item) => !availableEquipment || exerciseAvailableWith(item, availableEquipment));
}

/**
 * How many exercises a filter matches. The picker printed the capped page size
 * as if it were the size of the catalogue ("500 exercises" out of 5,712), so the
 * total is its own question and its own answer.
 * @param {{query?:string, category?:string, equipment?:string, muscleGroup?:string}} [filters]
 */
export function countExercises(filters = {}) {
  return filterExercises(filters).length;
}

/**
 * Filterable catalogue browse used by workout and program-building pickers.
 * Query ranking is retained, while blank-query browsing stays alphabetical.
 */
export function browseExercises(filters = {}, limit = 80) {
  return filterExercises(filters).slice(0, limit);
}

/** Read derived PR stats across canonical and pre-catalog display-name keys. */
export function exerciseStatForName(stats, value) {
  const id = canonicalExerciseId(value);
  const matches = Object.entries(stats || {}).filter(([key]) => id
    ? key === id || canonicalExerciseId(key) === id
    : key === value);
  if (!matches.length) return null;
  return matches.reduce((out, [, stat]) => ({
    allTimeMax: Math.max(out.allTimeMax || 0, Number(stat?.allTimeMax) || 0),
    currentEstimatedMax: Math.max(out.currentEstimatedMax || 0, Number(stat?.currentEstimatedMax) || 0),
    // Preserved pre-catalogue history whose source sets are not in state.weeks.
    // Surfaced separately so a derived max and a rescued one stay distinguishable.
    legacyMax: Math.max(out.legacyMax || 0, Number(stat?.legacyMax) || 0),
  }), { allTimeMax: 0, currentEstimatedMax: 0, legacyMax: 0 });
}

export function muscleCreditsForExercise(value) {
  const item = resolveExercise(value);
  return item?.volumeEligible ? item.muscles : null;
}

export function exerciseLibraryByCategory() {
  /** @type {Record<string, string[]>} */
  const out = {};
  for (const item of EXERCISES) {
    const label = EXERCISE_CATEGORY_LABELS[item.category] || 'Accessories';
    if (!out[label]) out[label] = [];
    out[label].push(item.name);
  }
  for (const names of Object.values(out)) names.sort((a, b) => a.localeCompare(b));
  return out;
}

/** Backward-compatible shape for recap/tests that still consume primary/secondary arrays. */
export function legacyMuscleMap() {
  return Object.fromEntries(EXERCISES.filter((item) => item.volumeEligible).map((item) => [item.name, {
    primary: Object.keys(item.muscles).filter((muscle) => item.muscles[muscle] === 1),
    secondary: Object.keys(item.muscles).filter((muscle) => item.muscles[muscle] > 0 && item.muscles[muscle] < 1),
  }]));
}
