// @ts-check
// =============================================================================
// EXERCISE TECHNIQUE CONTENT (js/exercises/technique.js)
//
// Original, concise, exercise-specific coaching content layered over the
// catalogue. The catalogue's `instructions` and `safetyNotes` remain the
// baseline reviewed guidance for every core entry; this module adds structured
// starting position, setup, execution, controlled return, breathing/bracing,
// cues, common mistakes and setup considerations where it has been authored.
//
// Entries are keyed by canonical id so aliases and historical display names
// resolve to the same content. There are no activation percentages, medical
// guarantees or universal body-type prescriptions here.
// =============================================================================
import { resolveExercise } from './catalog.js';
import { TECHNIQUE_PUSH } from './technique-push.js';
import { TECHNIQUE_PULL } from './technique-pull.js';
import { TECHNIQUE_LEGS } from './technique-legs.js';
import { TECHNIQUE_CORE } from './technique-core.js';
import { TECHNIQUE_IMPORTED } from './technique-imported.js';
import { IMPORTED_SAFETY } from './technique-imported-safety.js';

/**
 * @typedef {Object} TechniqueContent
 * @property {string} [setup]
 * @property {string} [start]
 * @property {string[]} [execution]
 * @property {string} [return]
 * @property {string} [breathing]
 * @property {string[]} [cues]
 * @property {string[]} [mistakes]
 * @property {string} [setupConsiderations]
 * @property {string[]} [safety]
 */

/** @type {Readonly<Record<string, TechniqueContent>>} */
const BASE_TECHNIQUE_CONTENT = Object.freeze({
  barbell_bench_press: {
    setup: 'Set the rack J-hooks so the bar lifts clear at arm length, and position the bench so your eyes sit under the bar.',
    start: 'Grip a little wider than shoulder width, set the shoulder blades back and down, and plant both feet.',
    execution: [
      'Unrack with the bar over the shoulders and take a breath before lowering.',
      'Lower the bar to the lower chest with the forearms close to vertical.',
      'Press the bar back over the shoulders along a slight diagonal.',
    ],
    return: 'Control the bar to the chest each rep without bouncing; let it settle briefly before pressing again.',
    breathing: 'Inhale and brace before lowering; exhale near the top or hold through a hard rep.',
    cues: ['Keep the wrists stacked over the elbows.', 'Drive the feet into the floor without lifting the hips.'],
    mistakes: ['Bouncing the bar off the chest.', 'Letting the elbows flare straight out or the shoulders roll forward at the top.'],
    setupConsiderations: 'Use safety pins or a spotter. A wider grip shortens range but loads the shoulders more; adjust gradually.',
  },
  back_squat: {
    setup: 'Set rack safeties just below the lowest point of your squat and place the bar on the upper back.',
    start: 'Stand with the feet about shoulder width, toes slightly out, and brace the trunk before unracking.',
    execution: [
      'Take a step back and set the feet without rushing.',
      'Break at the hips and knees together and descend under control.',
      'Drive through the whole foot to return to standing.',
    ],
    return: 'Keep the torso stacked as you stand; do not let the hips shoot up ahead of the shoulders.',
    breathing: 'Brace with a big breath before descending and exhale after passing the sticking point.',
    cues: ['Keep the knees tracking in line with the toes.', 'Keep the bar centred over mid-foot throughout.'],
    mistakes: ['Heels lifting at the bottom.', 'Rounding the lower back or losing brace before finishing the rep.'],
    setupConsiderations: 'Squat stance width, toe angle and depth vary with hip anatomy and mobility; use the deepest controlled range you can hold.',
  },
  og_1436: {
    setup: 'Set the bar high on the upper traps and set rack safeties just below your working depth.',
    start: 'Take a shoulder-width grip, brace, and stand with the feet around shoulder width with toes slightly out.',
    execution: [
      'Descend with an upright chest, sitting between the hips and knees.',
      'Keep the elbows under the bar and the trunk braced.',
      'Drive up through the whole foot to standing.',
    ],
    return: 'Stand tall and reset the brace before the next rep; do not rush the turnaround.',
    breathing: 'Inhale and brace at the top, exhale after the hardest part of the ascent.',
    cues: ['Keep the chest lifted and the bar over mid-foot.', 'Let the knees travel forward naturally over the toes.'],
    mistakes: ['Dropping the chest at the bottom.', 'Turning the squat into a good morning by pushing the hips back first.'],
    setupConsiderations: 'High-bar suits a more upright torso and usually benefits from a slightly narrower stance or heeled shoes if ankle mobility is limited.',
  },
  og_1435: {
    setup: 'Place the bar across the rear delts just below the traps and grip the bar firmly to avoid wrist strain.',
    start: 'Set the feet a little wider than a high-bar squat, toes slightly out, and brace hard.',
    execution: [
      'Break at the hips and knees together and sit down and back.',
      'Keep the torso inclined enough that the bar stays over mid-foot.',
      'Drive the hips and shoulders up together through the whole foot.',
    ],
    return: 'Control the final part of the ascent and reset the bar position before the next rep.',
    breathing: 'Brace before each descent; keep the breath through the sticking point and exhale near the top.',
    cues: ['Keep the elbows down and the upper back tight.', 'Push the knees out as you descend.'],
    mistakes: ['Letting the bar roll up onto the neck.', 'Losing upper-back tension so the chest drops.'],
    setupConsiderations: 'Low-bar requires comfortable shoulder external rotation. Use a wider grip or high-bar if the rack position causes pain.',
  },
  conventional_deadlift: {
    setup: 'Load the bar with plates that sit at a consistent height and clear a flat area around your feet.',
    start: 'Set the bar over mid-foot, hinge to the bar with the shoulders just ahead of it, and take the slack out of the bar.',
    execution: [
      'Push the floor away and keep the bar close to the legs.',
      'Extend the hips and knees together until standing tall.',
      'Keep the ribs stacked over the pelvis at the top.',
    ],
    return: 'Hinge at the hips to return the bar to the floor under control, then reset your position between reps.',
    breathing: 'Take a full breath and brace before pulling; hold it through the rep and exhale after lockout or when resetting.',
    cues: ['Squeeze the bar and pull the slack out first.', 'Keep the lats engaged so the bar does not drift forward.'],
    mistakes: ['Yanking the bar off the floor.', 'Letting the hips rise before the bar moves or rounding the lower back under load.'],
    setupConsiderations: 'Conventional stance suits many lifters; sumo or trap-bar setups change leverage and should be treated as distinct exercises.',
  },
  romanian_deadlift: {
    setup: 'Use a clear floor area and start with the bar over mid-foot, knees softly bent.',
    start: 'Stand tall with the bar against the thighs, brace, and soften the knees without squatting.',
    execution: [
      'Push the hips back while keeping the bar close to the legs.',
      'Lower only until you feel a hamstring stretch without the back rounding.',
      'Drive the hips forward to return to standing.',
    ],
    return: 'Lower under control each rep instead of dropping the bar or bending the knees more to shorten the stretch.',
    breathing: 'Brace before hinging and exhale as you stand tall.',
    cues: ['Keep the bar brushing the thighs and shins.', 'Stop the descent when the pelvis stops rotating forward cleanly.'],
    mistakes: ['Turning the hinge into a squat.', 'Letting the bar drift away from the legs or rounding the back for extra range.'],
    setupConsiderations: 'Hamstring flexibility and limb length change usable range; use a controlled range rather than chasing the floor.',
  },
  barbell_overhead_press: {
    setup: 'Set the bar at collarbone height in a rack and stand with enough clear space overhead.',
    start: 'Take a grip just outside the shoulders, elbows slightly ahead of the bar, and brace the trunk.',
    execution: [
      'Move the head back slightly as the bar passes the face.',
      'Press the bar overhead until the arms are straight and the bar sits over mid-foot.',
      'Finish with the head through the arms and the ribs stacked.',
    ],
    return: 'Lower the bar to the collarbone under control, then reset the brace.',
    breathing: 'Inhale and brace before pressing; exhale after lockout.',
    cues: ['Squeeze the glutes to keep the hips from drifting forward.', 'Keep the forearms vertical under the bar.'],
    mistakes: ['Leaning back and pressing around the head.', 'Using leg drive without making it a push press.'],
    setupConsiderations: 'Shoulder mobility affects wrist and rack position; an EZ-bar or neutral-grip variation may be more comfortable for some lifters.',
  },
  seated_barbell_shoulder_press: {
    setup: 'Set an upright bench inside a rack with the bar at upper-chest height and set the safeties.',
    start: 'Sit with the back supported, grip just outside the shoulders, and brace against the pad.',
    execution: ['Press the bar overhead to straight arms.', 'Keep the bar over the shoulders and mid-foot.', 'Lower to the collarbone under control.'],
    return: 'Control the bar down to the start position and let it settle before the next rep.',
    breathing: 'Inhale and brace before pressing, exhale after lockout.',
    cues: ['Keep the ribs down and the head neutral.', 'Keep the wrists over the elbows.'],
    mistakes: ['Arching hard off the pad to move more weight.', 'Bouncing the bar off the rack or chest.'],
    setupConsiderations: 'Rack safeties prevent a failed rep falling onto the neck. A slightly inclined bench can suit limited shoulder range.',
  },
  dumbbell_bench_press: {
    setup: 'Sit on the end of a flat bench with a dumbbell on each thigh and clear space to kick them back.',
    start: 'Lie back and bring the dumbbells to the shoulders with the palms roughly forward and the shoulder blades set.',
    execution: ['Press the dumbbells up and slightly together over the chest.', 'Lower until the upper arms are about level with the bench.', 'Keep the wrists stacked over the elbows.'],
    return: 'Lower under control; at the end of the set sit up with the dumbbells on the thighs rather than dropping them.',
    breathing: 'Inhale on the way down, exhale as you press up.',
    cues: ['Keep the feet planted and the hips on the bench.', 'Let the dumbbells travel in a slight arc rather than clanging together.'],
    mistakes: ['Dropping the dumbbells into the shoulders at the bottom.', 'Flaring the elbows straight out or arching excessively.'],
    setupConsiderations: 'Dumbbells allow more independent shoulder motion than a barbell. Weight is typically recorded per dumbbell; check your display convention.',
  },
  pull_up: {
    setup: 'Find a stable pull-up bar you can hang from fully without your feet touching the floor.',
    start: 'Take an overhand grip slightly wider than the shoulders and hang with the shoulders active, not fully slumped.',
    execution: ['Pull the chest toward the bar by driving the elbows down.', 'Clear the bar with the chin without kipping.', 'Pause briefly at the top if you can.'],
    return: 'Lower under control to straight arms without dropping out of the bottom.',
    breathing: 'Exhale as you pull up and inhale as you lower.',
    cues: ['Keep the ribs down and the legs quiet.', 'Think about pulling the bar apart rather than just bending the elbows.'],
    mistakes: ['Swinging or kipping to finish reps.', 'Shortening the range by stopping above straight arms.'],
    setupConsiderations: 'Use bands or an assisted machine if you cannot complete controlled full-range reps. Bodyweight reps are not scored by barbell e1RM.',
  },
  chin_up: {
    setup: 'Use a stable bar with clear space to hang at full length.',
    start: 'Take an underhand grip about shoulder width and hang with active shoulders.',
    execution: ['Pull the chest toward the bar with the elbows driving down.', 'Bring the chin over the bar without swinging.', 'Keep the ribs stacked.'],
    return: 'Lower under control to straight arms.',
    breathing: 'Exhale on the way up, inhale on the way down.',
    cues: ['Keep the wrists neutral and the grip firm.', 'Stop the set before kipping takes over.'],
    mistakes: ['Letting the elbows flare wide.', 'Using a jumping start every rep without building controlled strength.'],
    setupConsiderations: 'Underhand grip often allows more biceps involvement than an overhand pull-up; both are valid distinct exercises.',
  },
  og_0017: {
    setup: 'Set the machine assistance high enough for controlled full-range reps and step onto the support pad.',
    start: 'Kneel or stand on the pad, take the handles, and begin with the shoulders active.',
    execution: ['Pull the chest toward the handles.', 'Drive the elbows down without shrugging.', 'Pause briefly at the top.'],
    return: 'Lower under control to straight arms without dropping onto the pad.',
    breathing: 'Exhale as you pull up, inhale as you lower.',
    cues: ['Keep the ribs down and the body still.', 'Reduce assistance gradually as clean reps become easy.'],
    mistakes: ['Choosing too little assistance and losing control at the bottom.', 'Bouncing on the pad between reps.'],
    setupConsiderations: 'Assisted pull-ups are a distinct exercise from unassisted or weighted pull-ups; records do not transfer between them.',
  },
  og_0841: {
    setup: 'Use a dip belt or weight vest you have checked is secure, and a stable pull-up bar.',
    start: 'Take an overhand grip, hang with active shoulders, and keep the added weight from swinging.',
    execution: ['Pull the chest toward the bar without kipping.', 'Keep the ribs down and the legs steady.', 'Pause at the top if controlled.'],
    return: 'Lower under control to a full hang and reset before the next rep.',
    breathing: 'Exhale on the way up, inhale on the way down.',
    cues: ['Build clean bodyweight reps before adding load.', 'Keep the added weight clear of the floor and your legs.'],
    mistakes: ['Adding load before full-range bodyweight reps are controlled.', 'Swinging the belt or vest to gain momentum.'],
    setupConsiderations: 'Weighted pull-up load is added resistance, not total body weight; keep it as its own comparable exercise.',
  },
  push_up: {
    setup: 'Use a clear, flat floor area with space to extend your body.',
    start: 'Set the hands a little wider than the shoulders and form a straight line from head to heels.',
    execution: ['Lower the chest toward the floor with the elbows angled back.', 'Pause just above the floor if you can.', 'Press back up without letting the hips sag.'],
    return: 'Finish each rep in a strong plank rather than resting at the bottom.',
    breathing: 'Inhale on the way down, exhale as you press up.',
    cues: ['Squeeze the glutes and brace the abs.', 'Keep the neck long and look just ahead of the hands.'],
    mistakes: ['Letting the hips drop or the lower back arch.', 'Flaring the elbows to 90 degrees.'],
    setupConsiderations: 'Raise the hands on a stable bench to make the movement easier. Weighted push-ups add external load and are recorded separately.',
  },
  dip: {
    setup: 'Use parallel bars at a height where your feet clear the floor and the area below is clear.',
    start: 'Support yourself with straight arms and shoulders down, chest slightly forward.',
    execution: ['Lower until the upper arms are about parallel to the floor.', 'Keep the elbows tracking back rather than flaring wide.', 'Press back to straight arms.'],
    return: 'Stop the descent at a comfortable shoulder range rather than dropping into the bottom.',
    breathing: 'Inhale on the way down, exhale as you press up.',
    cues: ['Keep the ribs down and the legs still.', 'Control the bottom instead of bouncing.'],
    mistakes: ['Going deeper than shoulder comfort allows.', 'Letting the shoulders shrug up toward the ears at the bottom.'],
    setupConsiderations: 'An upright torso biases the triceps; a forward lean biases the chest. Use assistance if you cannot control full reps.',
  },
  barbell_row: {
    setup: 'Load a barbell on the floor and stand with clear space around it.',
    start: 'Hinge to about 30–45 degrees with a flat back, grip the bar just outside the knees, and brace.',
    execution: ['Pull the bar toward the lower ribs or upper abdomen.', 'Keep the elbows close and lead with them.', 'Lower the bar under control to straight arms.'],
    return: 'Let the bar return to straight arms without bouncing or standing up between reps.',
    breathing: 'Exhale as you row up, inhale as you lower; keep the brace steady.',
    cues: ['Keep the neck neutral and the torso fixed.', 'Pull the shoulder blades together at the top without shrugging.'],
    mistakes: ['Standing upright with each rep.', 'Jerking the torso to move the weight.'],
    setupConsiderations: 'A chest-supported or single-arm dumbbell variation reduces lower-back demand if you cannot hold the hinge position.',
  },
  one_arm_dumbbell_row: {
    setup: 'Place one hand and knee on a stable bench with the other foot planted on the floor.',
    start: 'Hold the dumbbell with a straight arm and keep the back flat and roughly parallel to the floor.',
    execution: ['Pull the dumbbell toward the hip with the elbow close to the body.', 'Pause briefly at the top.', 'Lower under control to a full stretch.'],
    return: 'Let the shoulder blade travel with the arm without twisting the torso.',
    breathing: 'Exhale as you pull, inhale as you lower.',
    cues: ['Keep the hips square to the floor.', 'Drive the elbow back rather than lifting with the biceps.'],
    mistakes: ['Rotating the torso to swing the weight.', 'Shrugging the shoulder toward the ear.'],
    setupConsiderations: 'Weight is recorded per side; paired sides are logged as one unilateral row using the athlete\'s convention.',
  },
  lat_pulldown: {
    setup: 'Adjust the thigh pad so your legs are secure and select a manageable stack weight.',
    start: 'Take a wide overhand grip on the bar and sit tall with the arms extended and the shoulders active.',
    execution: ['Pull the bar toward the upper chest by driving the elbows down.', 'Keep the torso slightly inclined but fixed.', 'Return the bar under control to straight arms.'],
    return: 'Let the shoulder blades travel upward under control without leaning back to catch the bar.',
    breathing: 'Exhale as you pull down, inhale as you return.',
    cues: ['Pull the elbows toward your ribs rather than wrapping the hands over the bar.', 'Keep the ribs down and the chest tall.'],
    mistakes: ['Leaning far back and using body weight.', 'Pulling the bar behind the neck where shoulder range may be limited.'],
    setupConsiderations: 'Seat height and handle width change the line of pull; note the setting if you compare sessions.',
  },
  cable_row: {
    setup: 'Sit with the feet braced and knees slightly bent, and choose a handle that lets you reach forward without rounding.',
    start: 'Take the handle with straight arms and sit tall with the spine neutral.',
    execution: ['Pull the handle toward the lower ribs.', 'Draw the shoulder blades back and down.', 'Return under control to straight arms.'],
    return: 'Let the torso stay still as the arms extend; do not round forward to reach.',
    breathing: 'Exhale as you pull, inhale as you return.',
    cues: ['Keep the chest lifted and the neck relaxed.', 'Drive the elbows straight back.'],
    mistakes: ['Rocking the torso back and forth.', 'Shrugging the shoulders at the end of the pull.'],
    setupConsiderations: 'A chest-supported row changes trunk demand; keep separate records if the setup differs.',
  },
  og_1455: {
    setup: 'Adjust the seat so the handles sit at mid-chest height and set your back and shoulder blades against the pad.',
    start: 'Take the handles with the wrists straight and the feet planted.',
    execution: ['Press the handles forward until the arms are nearly straight.', 'Keep the shoulders down and back against the pad.', 'Return under control to a comfortable chest stretch.'],
    return: 'Control the handles back to the start without letting the weight stack slam.',
    breathing: 'Exhale as you press, inhale as you return.',
    cues: ['Keep the wrists stacked over the elbows.', 'Use the same seat setting if you compare sessions.'],
    mistakes: ['Arching off the pad or rolling the shoulders forward at the end of the press.', 'Letting the elbows flare above shoulder height.'],
    setupConsiderations: 'Seat height and grip width vary by machine; record the machine and setting as part of the exercise identity.',
  },
  og_1454: {
    setup: 'Set the seat so the handles start around shoulder height and your back is supported.',
    start: 'Grip the handles with the wrists straight and the ribs down against the pad.',
    execution: ['Press the handles overhead until the arms are nearly straight.', 'Keep the shoulders down away from the ears.', 'Lower under control to the starting height.'],
    return: 'Let the stack settle before the next rep without bouncing at the bottom.',
    breathing: 'Exhale as you press, inhale as you lower.',
    cues: ['Keep the back supported rather than arching to press.', 'Use a seat height that keeps the press path comfortable.'],
    mistakes: ['Pressing behind the head with limited shoulder range.', 'Locking the elbows hard at the top.'],
    setupConsiderations: 'Different machines have different pressing arcs; treat a different machine configuration as a separate setup if loads are not comparable.',
  },
  og_1350: {
    setup: 'Set the chest pad or footplate so you can reach the handles without rounding your back.',
    start: 'Take the handles with the arms extended and the chest supported.',
    execution: ['Pull the handles toward the lower ribs.', 'Keep the shoulders down and back.', 'Return to straight arms under control.'],
    return: 'Let the weight stack lower smoothly without slamming.',
    breathing: 'Exhale as you pull, inhale as you return.',
    cues: ['Keep the chest against the pad.', 'Drive the elbows back rather than shrugging.'],
    mistakes: ['Leaning back to swing the weight.', 'Using a range that forces the shoulder forward.'],
    setupConsiderations: 'Chest-supported machine rows remove torso momentum; they are recorded separately from cable rows.',
  },
  og_0748: {
    setup: 'Set the bench so the bar touches the lower chest and check the J-hooks and safety stops.',
    start: 'Plant the feet, set the shoulders, and take a grip a little wider than shoulder width.',
    execution: ['Lower the bar along the fixed rail to the lower chest under control.', 'Press up until the arms are straight.', 'Keep the wrists stacked.'],
    return: 'Lower under control each rep without bouncing off the chest.',
    breathing: 'Inhale on the way down, exhale as you press.',
    cues: ['Find a bench position where the fixed path suits your shoulder.', 'Keep the shoulders set back through the press.'],
    mistakes: ['Forcing the elbows into a painful flare because of the fixed path.', 'Bouncing the bar off the chest.'],
    setupConsiderations: 'The Smith machine bar path is fixed and may be lighter than a standard 20 kg bar; check the machine specs and keep its records separate.',
  },
  og_0770: {
    setup: 'Set the bar on the upper back, stand in the Smith machine, and set the safety stops before unlocking the rail.',
    start: 'Place the feet about shoulder width and slightly forward if needed for a comfortable squat path.',
    execution: ['Descend under control to a depth you can hold with a braced trunk.', 'Keep the knees tracking with the toes.', 'Drive through the whole foot to stand.'],
    return: 'Stand tall and re-brace before the next rep; re-engage the safety stops after the set.',
    breathing: 'Brace before descending and exhale after the sticking point.',
    cues: ['Use the fixed rail for stability rather than leaning back into it.', 'Find a foot position that keeps pressure through the whole foot.'],
    mistakes: ['Putting the feet too far forward and turning the squat into a hack squat.', 'Letting the knees cave inward.'],
    setupConsiderations: 'Smith machine bar weight and rail friction vary; treat Smith squats as distinct from free barbell squats.',
  },
  leg_press: {
    setup: 'Adjust the back pad and footplate so the knees have room and the hips stay down in the bottom position.',
    start: 'Place the feet about shoulder width in the middle of the platform and release the safeties.',
    execution: ['Lower the platform under control until the knees are comfortably bent.', 'Keep the lower back and hips against the pad.', 'Press through the whole foot without locking the knees hard.'],
    return: 'Control the platform back to the start; re-engage the safeties after the set.',
    breathing: 'Inhale as you lower, exhale as you press.',
    cues: ['Keep the knees tracking with the toes.', 'Use a foot position you can repeat across sessions.'],
    mistakes: ['Letting the hips lift off the pad at the bottom.', 'Locking the knees aggressively at the top.'],
    setupConsiderations: 'Sled weight, seat angle and foot position differ between machines; note the configuration when comparing loads.',
  },
  bulgarian_split_squat: {
    setup: 'Place a stable bench behind you and hold dumbbells at your sides or rack them at the shoulders.',
    start: 'Rest the top of the rear foot on the bench and set the front foot far enough forward for a controlled lunge.',
    execution: ['Lower straight down until the front thigh is around parallel or your comfortable depth.', 'Let the front knee travel over the foot without collapsing inward.', 'Drive through the front foot to stand.'],
    return: 'Finish each rep balanced on the front foot before lowering again.',
    breathing: 'Inhale as you lower, exhale as you drive up.',
    cues: ['Keep the torso slightly inclined and the hips square.', 'Use the rear leg for balance, not to push off the bench.'],
    mistakes: ['Standing too close to the bench so the knee jams forward.', 'Bouncing off the bottom.'],
    setupConsiderations: 'Stance length changes which muscles feel the load; choose a repeatable position. Dumbbell weight is recorded per dumbbell.',
  },
  barbell_hip_thrust: {
    setup: 'Sit on the floor with the upper back against a stable bench and roll a padded barbell over the hips.',
    start: 'Plant the feet about shoulder width with the shins roughly vertical at the top, and brace.',
    execution: ['Drive the hips up by squeezing the glutes until the torso is roughly parallel to the floor.', 'Keep the chin tucked and the ribs down.', 'Lower under control without dropping the hips.'],
    return: 'Stop just short of the floor and start the next rep with the same brace.',
    breathing: 'Exhale as you drive the hips up, inhale as you lower.',
    cues: ['Finish with the ribs down rather than arching the lower back.', 'Keep the knees tracking with the toes.'],
    mistakes: ['Hyperextending the lower back at the top.', 'Pushing through the heels so hard the toes lift.'],
    setupConsiderations: 'Use a bar pad for comfort. A bench height that lets the shoulder blades rest on it keeps the range consistent.',
  },
  standing_calf_raise: {
    setup: 'Stand on a step or flat floor with dumbbells at your sides and a stable support if needed.',
    start: 'Set the balls of the feet near the edge of a step if using one, with the heels free to drop.',
    execution: ['Rise onto the balls of the feet as high as you can control.', 'Pause briefly at the top.', 'Lower slowly to a comfortable stretch.'],
    return: 'Do not bounce at the bottom; control the return each rep.',
    breathing: 'Exhale as you rise, inhale as you lower.',
    cues: ['Keep the knees softly straight and the ankles tracking.', 'Use a full, controlled range rather than fast partial reps.'],
    mistakes: ['Bouncing out of the bottom.', 'Rolling onto the outside edges of the feet.'],
    setupConsiderations: 'Seated calf raises bend the knee and change the emphasis; they are a separate exercise.',
  },
  dumbbell_lateral_raise: {
    setup: 'Stand tall with a light dumbbell in each hand and clear space around you.',
    start: 'Hold the dumbbells at your sides with a soft bend in the elbows and the ribs down.',
    execution: ['Raise the arms out to about shoulder height with the elbows leading.', 'Keep the wrists neutral and the shoulders down.', 'Lower slowly under control.'],
    return: 'Control the dumbbells back to your sides without dropping them.',
    breathing: 'Exhale as you raise, inhale as you lower.',
    cues: ['Lead with the elbows rather than the hands.', 'Use a light load and avoid swinging the torso.'],
    mistakes: ['Swinging the weights up with momentum.', 'Shrugging the traps toward the ears.'],
    setupConsiderations: 'A cable lateral raise changes the resistance profile; it is a distinct exercise with its own records.',
  },
  og_0178: {
    setup: 'Stand side-on to a low pulley with the handle in the hand furthest from the stack.',
    start: 'Hold the handle across the body with a soft elbow and brace the trunk.',
    execution: ['Raise the arm out to about shoulder height with the elbow leading.', 'Keep the shoulder down and the torso still.', 'Lower slowly against the cable.'],
    return: 'Let the stack down smoothly without letting it pull the arm across the body.',
    breathing: 'Exhale as you raise, inhale as you lower.',
    cues: ['Use a light stack and a controlled arc.', 'Step clear of the cable path before starting.'],
    mistakes: ['Leaning away from the stack to lift more weight.', 'Shrugging the trap toward the ear.'],
    setupConsiderations: 'Cable height and standing position change the resistance profile; note them if comparing sessions.',
  },
  cable_triceps_pushdown: {
    setup: 'Attach a bar or rope to a high pulley and stand close enough that the cable stays under tension.',
    start: 'Grip the attachment with the elbows tucked at your sides and the forearms roughly parallel to the floor.',
    execution: ['Straighten the elbows until the arms are long.', 'Keep the upper arms still against the ribs.', 'Return under control to about 90 degrees of elbow bend.'],
    return: 'Let the forearms rise under control without letting the elbows drift forward.',
    breathing: 'Exhale as you push down, inhale as you return.',
    cues: ['Keep the shoulders down and the wrists straight.', 'Move only at the elbow joint.'],
    mistakes: ['Using the torso to push the weight down.', 'Letting the elbows flare or travel forward.'],
    setupConsiderations: 'Bar, rope and single-arm handles are distinct setups; keep records tied to the setup you use.',
  },
  plank: {
    setup: 'Use a flat floor area with space for your forearms and feet.',
    start: 'Set the elbows under the shoulders with the forearms on the floor and the feet about hip width.',
    execution: ['Lift into a straight line from head to heels.', 'Brace the abs and squeeze the glutes.', 'Breathe steadily and hold for the target time.'],
    return: 'Lower to the floor under control when the hold ends rather than dropping the hips.',
    breathing: 'Breathe steadily throughout; do not hold your breath to keep tension.',
    cues: ['Push the floor away through the forearms.', 'Keep the neck long and the ribs down.'],
    mistakes: ['Letting the hips sag or pike up.', 'Holding the breath and losing the brace.'],
    setupConsiderations: 'Planks are timed holds; raise the forearms onto a bench to reduce difficulty if needed.',
  },
  side_plank: {
    setup: 'Use a flat floor area and decide whether to support from the forearm or the hand.',
    start: 'Lie on one side with the elbow under the shoulder and stack the feet or stagger them for balance.',
    execution: ['Lift the hips into a straight line from head to feet.', 'Keep the shoulders stacked and the ribs down.', 'Hold steadily for the target time.'],
    return: 'Lower under control to the floor and switch sides as planned.',
    breathing: 'Breathe steadily through the hold.',
    cues: ['Press the support forearm into the floor.', 'Keep the hips lifted and the body in one line.'],
    mistakes: ['Letting the hips drop or rotate backward.', 'Shrugging the support shoulder toward the ear.'],
    setupConsiderations: 'Bend the lower knee for an easier variation. Log each side consistently with your side convention.',
  },
  ab_wheel_rollout: {
    setup: 'Use an ab wheel on a clear flat surface and start close to a wall if you are new to the movement.',
    start: 'Kneel with the wheel under the shoulders and the hips tucked slightly under.',
    execution: ['Roll forward only as far as you can keep the ribs down and the lower back from arching.', 'Pause briefly if in control.', 'Pull the wheel back toward the knees using the abs.'],
    return: 'Return under control; if the back arches, shorten the rollout next rep.',
    breathing: 'Exhale as you roll out and keep breathing through the return.',
    cues: ['Keep the hips tucked and the ribs down.', 'Move the wheel slowly rather than letting it run away.'],
    mistakes: ['Rolling out farther than you can return from.', 'Letting the lower back arch to reach extra distance.'],
    setupConsiderations: 'Distance is not the goal if the spine loses position. A wall stop or shorter range is a valid regression.',
  },
  pallof_press: {
    setup: 'Anchor a band at chest height and stand side-on with the handle held at the sternum.',
    start: 'Set the feet about shoulder width, knees soft, and square the hips and shoulders.',
    execution: ['Press the handle straight out from the chest.', 'Resist the pull of the band toward the anchor.', 'Return the handle to the chest under control.'],
    return: 'Keep the torso square as you bring the handle back; do not let the band twist you.',
    breathing: 'Exhale as you press out, inhale as you return.',
    cues: ['Brace the trunk and squeeze the glutes.', 'Use a light band that lets you keep the shoulders square.'],
    mistakes: ['Turning toward the anchor to press out.', 'Leaning away from the band.'],
    setupConsiderations: 'A cable stack offers a more measurable load than a band; choose the anchor height deliberately.',
  },
  farmer_carry: {
    setup: 'Choose a clear walking path and place the weights at your sides within easy reach.',
    start: 'Hinge down with a flat back, grip both weights firmly, and stand tall with the shoulders down.',
    execution: ['Walk at a controlled pace with short, steady steps.', 'Keep the ribs stacked over the hips and the weights clear of your legs.', 'Maintain a firm grip throughout.'],
    return: 'Stop at a planned distance or when your grip is fading, and set the weights down with a hinge.',
    breathing: 'Breathe steadily while bracing the trunk; do not hold your breath for the whole carry.',
    cues: ['Keep the shoulders down away from the ears.', 'Look ahead and walk a clear lane.'],
    mistakes: ['Dropping the weights from standing height.', 'Leaning to one side or letting the shoulders round.'],
    setupConsiderations: 'Dumbbell and kettlebell carries are recorded as distance with the load per hand or combined according to your convention.',
  },
  suitcase_carry: {
    setup: 'Choose a clear path and place one weight at your side.',
    start: 'Hinge to pick up the weight with a flat back, then stand tall with the shoulders level.',
    execution: ['Walk with the load in one hand while keeping the torso upright.', 'Resist the urge to lean away from the weight.', 'Keep the free arm relaxed.'],
    return: 'Set the weight down with a hinge under control; switch sides as planned.',
    breathing: 'Breathe steadily and brace the trunk through the carry.',
    cues: ['Keep both shoulders level.', 'Take short, controlled steps.'],
    mistakes: ['Leaning hard to the opposite side.', 'Shrugging the loaded shoulder.'],
    setupConsiderations: 'Start light; the trunk work is resisting the side bend, not carrying the heaviest weight possible.',
  },
  kettlebell_swing: {
    setup: 'Place a kettlebell on the floor a little ahead of you with clear space in front and overhead.',
    start: 'Stand with feet slightly wider than shoulder width and hinge to grip the handle with both hands.',
    execution: ['Hike the bell back between the legs.', 'Drive the hips forward to swing the bell to about chest height.', 'Let the bell float rather than lifting it with the arms.'],
    return: 'Let the bell swing back into the hinge and absorb it with the hips and glutes.',
    breathing: 'Exhale sharply as you drive the hips forward; inhale as the bell returns.',
    cues: ['Keep the arms relaxed like ropes.', 'Finish the hinge tall with the glutes squeezed rather than leaning back.'],
    mistakes: ['Squatting the swing instead of hinging.', 'Using the shoulders to lift the bell.'],
    setupConsiderations: 'Kettlebell swings are conditioning with no primary hypertrophy credit; keep them out of barbell strength comparisons.',
  },
  og_1206: {
    setup: 'Attach a rope to a low pulley, face away from the stack, and step forward to take up the slack.',
    start: 'Hold the rope between the legs with straight arms and hinge at the hips with a flat back.',
    execution: ['Drive the hips forward to stand tall and squeeze the glutes.', 'Keep the arms relaxed and the ribs down.', 'Hinge back under control to the stretch position.'],
    return: 'Control the hinge back without rounding the spine or letting the stack slam.',
    breathing: 'Exhale as you drive the hips forward, inhale as you hinge back.',
    cues: ['Keep the spine neutral and the shins fairly vertical.', 'Squeeze the glutes at the top without leaning back.'],
    mistakes: ['Turning the pull-through into a squat.', 'Hyperextending the lower back at the top.'],
    setupConsiderations: 'Cable pull-throughs are a hip hinge; they are not interchangeable with squats or deadlifts for records.',
  },
  wall_sit: {
    setup: 'Find a clear flat wall and wear shoes with grip if possible.',
    start: 'Lean your back flat against the wall and walk the feet forward about a foot.',
    execution: ['Slide down until the thighs are near parallel with the floor.', 'Keep the knees tracking over the toes.', 'Hold steadily for the target time.'],
    return: 'Slide up the wall or step forward to stand when the hold ends.',
    breathing: 'Breathe steadily through the hold.',
    cues: ['Keep the whole back against the wall.', 'Distribute pressure through the whole foot.'],
    mistakes: ['Letting the knees collapse inward.', 'Holding the breath and tensing the neck.'],
    setupConsiderations: 'Wall sits are timed isometric holds; choose a depth you can hold with good knee comfort.',
  },
  og_1044: {
    setup: 'Choose two smooth weight plates you can pinch securely and clear the area below them.',
    start: 'Stand or sit tall and pinch the plates with the fingers on one side and the thumb on the other.',
    execution: ['Lift the plates clear of the floor.', 'Hold with a firm grip and a neutral wrist.', 'Set the plates down under control.'],
    return: 'Lower the plates deliberately; do not drop them from height.',
    breathing: 'Breathe steadily during the hold and avoid holding your breath.',
    cues: ['Keep the plates over a clear area away from your feet.', 'Stop the set when the grip begins to slip.'],
    mistakes: ['Using plates that are too heavy and risking a drop.', 'Letting the wrist collapse sideways under load.'],
    setupConsiderations: 'Plate thickness and texture change difficulty; note the plate style if you track grip progress.',
  },
  og_0082: {
    setup: 'Rest the forearms on a bench with the wrists just past the edge and hold a light bar with the palms down.',
    start: 'Set the forearms flat and let the wrists bend forward slightly.',
    execution: ['Extend the wrists to lift the back of the hands.', 'Pause briefly at the top.', 'Lower slowly to a comfortable stretch.'],
    return: 'Control the bar down; do not let it drop into wrist extension.',
    breathing: 'Exhale as you lift, inhale as you lower.',
    cues: ['Keep the forearms anchored on the bench.', 'Use a much lighter load than a palms-up wrist curl.'],
    mistakes: ['Lifting the forearms off the bench.', 'Using a heavy bar that strains the wrist.'],
    setupConsiderations: 'Wrist extensors are small and easy to overload; progress with reps and control before load.',
  },
});

/** @type {Readonly<Record<string, TechniqueContent>>} */
export const TECHNIQUE_CONTENT = Object.freeze({
  ...BASE_TECHNIQUE_CONTENT,
  ...TECHNIQUE_PUSH,
  ...TECHNIQUE_PULL,
  ...TECHNIQUE_LEGS,
  ...TECHNIQUE_CORE,
  ...TECHNIQUE_IMPORTED,
});

/**
 * Resolve structured technique content for a catalogue or custom name.
 * Always returns a truthy, serialisable model; fields are empty when not
 * authored. A reviewed catalogue entry without structured cues is still
 * `partial` with its instructions and safety notes, never fabricated content.
 * @param {string} value
 */
export function getExerciseTechnique(value) {
  const item = resolveExercise(value);
  const authored = item ? TECHNIQUE_CONTENT[item.id] : null;
  if (item && authored) {
    return {
      coverage: 'complete',
      setup: authored.setup || '',
      start: authored.start || '',
      execution: [...(authored.execution || item.instructions || [])],
      return: authored.return || '',
      breathing: authored.breathing || '',
      cues: [...(authored.cues || [])],
      mistakes: [...(authored.mistakes || [])],
      setupConsiderations: authored.setupConsiderations || '',
      safety: [...new Set([...(item.safetyNotes || []), ...(authored.safety || []), ...(IMPORTED_SAFETY[item.id] || [])])],
    };
  }
  if (item && item.instructions.length) {
    return {
      coverage: 'partial',
      setup: '',
      start: '',
      execution: [...item.instructions],
      return: '',
      breathing: '',
      cues: [],
      mistakes: [],
      setupConsiderations: '',
      safety: [...item.safetyNotes],
    };
  }
  return {
    coverage: 'unavailable',
    setup: '', start: '', execution: [], return: '', breathing: '',
    cues: [], mistakes: [], setupConsiderations: '', safety: [],
  };
}

/**
 * Audited coverage snapshot used by the content audit script and tests.
 * @param {ReadonlyArray<any>} exercises
 */
export function techniqueCoverageReport(exercises) {
  let complete = 0;
  let partial = 0;
  let unavailable = 0;
  /** @type {Array<{ id:string, name:string, coverage:string, reviewed:boolean }>} */
  const gaps = [];
  for (const item of exercises) {
    const technique = getExerciseTechnique(item.id);
    if (technique.coverage === 'complete') complete += 1;
    else if (technique.coverage === 'partial') {
      partial += 1;
      gaps.push({ id: item.id, name: item.name, coverage: 'partial', reviewed: true });
    } else {
      unavailable += 1;
      gaps.push({ id: item.id, name: item.name, coverage: 'unavailable', reviewed: false });
    }
  }
  return {
    total: exercises.length,
    complete,
    partial,
    unavailable,
    pertotal: exercises.length ? Math.round((complete / exercises.length) * 1000) / 10 : 0,
    gaps,
  };
}
