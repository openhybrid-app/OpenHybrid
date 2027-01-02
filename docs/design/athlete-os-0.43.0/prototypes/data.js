/*
 * OpenHybrid 0.43.0 — isolated M0 prototype synthetic data
 * ---------------------------------------------------------------------------
 * DETERMINISTIC, ENTIRELY FICTIONAL data for the design prototypes. No real
 * athlete, health record, GPS trace, photograph, credential, barcode lookup or
 * network response is used. Everything is authored here and never imported by
 * the production runtime, service worker or staged web root.
 *
 * Classic script (no ES module) so the prototype also opens from a local file.
 */
(function () {
  'use strict';

  const SYNTHETIC_NOTE = 'Synthetic fixture · fictional athlete · not real data';

  // ---- Food catalogue (per 100 g or 100 ml unless stated) ------------------
  // Source labels mirror the proposed provenance model; values are synthetic
  // examples, not copied nutrition data.
  const foods = {
    oats: {
      id: 'food_oats',
      name: 'Rolled oats, raw',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-001',
      category: 'Grains',
      per100: { kcal: 389, protein: 13.5, carbs: 66.8, fat: 6.5, fibre: 10.1 },
      servings: [{ id: 's1', label: '1/2 cup', grams: 50 }, { id: 's2', label: '1 cup', grams: 100 }],
      notes: 'Dry weight. Cooked weight differs with water absorbed.'
    },
    yoghurt: {
      id: 'food_yoghurt',
      name: 'Greek yoghurt, plain, reduced fat',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-002',
      category: 'Dairy',
      per100: { kcal: 73, protein: 8.2, carbs: 5.6, fat: 2.0, fibre: 0 },
      servings: [{ id: 's1', label: '170 g tub', grams: 170 }, { id: 's2', label: '100 g', grams: 100 }],
      notes: 'Drained style. Choose full fat separately.'
    },
    blueberries: {
      id: 'food_blueberries',
      name: 'Blueberries, fresh',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-003',
      category: 'Fruit',
      per100: { kcal: 57, protein: 0.7, carbs: 14.5, fat: 0.3, fibre: 2.4 },
      servings: [{ id: 's1', label: '1/2 cup', grams: 75 }, { id: 's2', label: '1 cup', grams: 150 }],
      notes: 'Edible portion.'
    },
    coffee: {
      id: 'food_coffee',
      name: 'Black coffee, no sugar',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-004',
      category: 'Beverages',
      per100: { kcal: 2, protein: 0.1, carbs: 0.3, fat: 0, fibre: 0 },
      servings: [{ id: 's1', label: '250 ml mug', grams: 250 }],
      notes: 'Milk and sugar are separate items.'
    },
    apple: {
      id: 'food_apple',
      name: 'Apple, royal gala, unpeeled',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-005',
      category: 'Fruit',
      per100: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2, fibre: 2.4 },
      servings: [{ id: 's1', label: '1 medium', grams: 150 }],
      notes: 'Edible portion.'
    },
    proteinBar: {
      id: 'food_protein_bar',
      name: 'Protein bar, choc peanut',
      source: 'Open Food Facts',
      sourceId: 'OFF-SYN-000000000001',
      barcode: '0000000000017',
      category: 'Snack',
      per100: { kcal: 380, protein: 30, carbs: 35, fat: 13, fibre: 6 },
      servings: [{ id: 's1', label: '45 g bar', grams: 45 }],
      notes: 'Community entry · label values · synthetic example.'
    },
    chicken: {
      id: 'food_chicken',
      name: 'Chicken breast, grilled',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-006',
      category: 'Poultry',
      per100: { kcal: 151, protein: 31.2, carbs: 0, fat: 3.2, fibre: 0 },
      servings: [{ id: 's1', label: '150 g fillet', grams: 150 }],
      notes: 'Cooked weight, skinless.'
    },
    rice: {
      id: 'food_rice',
      name: 'White rice, cooked',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-007',
      category: 'Grains',
      per100: { kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fibre: 0.4 },
      servings: [{ id: 's1', label: '1 cup', grams: 180 }],
      notes: 'Boiled, drained. Cooked weight.'
    },
    broccoli: {
      id: 'food_broccoli',
      name: 'Broccoli, cooked',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-008',
      category: 'Vegetables',
      per100: { kcal: 35, protein: 2.4, carbs: 2.7, fat: 0.4, fibre: 2.6 },
      servings: [{ id: 's1', label: '1 cup florets', grams: 120 }],
      notes: 'Steamed.'
    },
    oliveOil: {
      id: 'food_olive_oil',
      name: 'Olive oil, extra virgin',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-009',
      category: 'Fats',
      per100: { kcal: 884, protein: 0, carbs: 0, fat: 100, fibre: 0 },
      servings: [{ id: 's1', label: '1 tbsp', grams: 15 }],
      notes: '100 ml ≈ 92 g; logged by weight.'
    },
    soySauce: {
      id: 'food_soy',
      name: 'Soy sauce, light',
      source: 'Custom',
      sourceId: 'custom_soy_light',
      category: 'Condiments',
      per100: { kcal: 53, protein: 8.1, carbs: 4.9, fat: 0.1, fibre: 0.2 },
      servings: [{ id: 's1', label: '1 tbsp (20 ml)', grams: 20 }],
      notes: 'User-created food · per 100 ml.'
    },
    banana: {
      id: 'food_banana',
      name: 'Banana, cavendish',
      source: 'AFCD',
      sourceId: 'AFCD-SYN-010',
      category: 'Fruit',
      per100: { kcal: 89, protein: 1.1, carbs: 22.6, fat: 0.3, fibre: 2.6 },
      servings: [{ id: 's1', label: '1 medium', grams: 120 }],
      notes: 'Edible portion.'
    },
    muesliBar: {
      id: 'food_muesli_bar',
      name: 'Muesli bar, apricot',
      source: 'Open Food Facts',
      sourceId: 'OFF-SYN-000000000002',
      barcode: '0000000000024',
      category: 'Snack',
      per100: { kcal: 372, protein: 5.4, carbs: 67.0, fat: 8.9, fibre: 7.1 },
      servings: [{ id: 's1', label: '35 g bar', grams: 35 }],
      notes: 'Community entry · fibre present · synthetic example.'
    },
    flatWhite: {
      id: 'food_flat_white',
      name: 'Flat white, regular milk',
      source: 'Custom',
      sourceId: 'custom_flat_white',
      category: 'Beverages',
      per100: { kcal: 46, protein: 2.4, carbs: 4.1, fat: 2.2, fibre: 0 },
      servings: [{ id: 's1', label: '180 ml', grams: 180 }],
      notes: 'User-created café favourite.'
    }
  };

  const recipeIngredients = [
    { foodId: 'food_chicken', grams: 600, preparation: 'grilled, sliced' },
    { foodId: 'food_rice', grams: 480, preparation: 'cooked' },
    { foodId: 'food_broccoli', grams: 200, preparation: 'steamed' },
    { foodId: 'food_olive_oil', grams: 20, preparation: 'dressing' },
    { foodId: 'food_soy', grams: 20, preparation: 'sauce' }
  ];

  const foodsById = Object.fromEntries(Object.values(foods).map((food) => [food.id, food]));

  function recipeTotals(ingredients) {
    const total = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
    for (const ingredient of ingredients) {
      const food = foodsById[ingredient.foodId];
      if (!food) continue;
      const factor = ingredient.grams / 100;
      for (const key of Object.keys(total)) total[key] += (food.per100[key] || 0) * factor;
    }
    return {
      kcal: Math.round(total.kcal),
      protein: Math.round(total.protein * 10) / 10,
      carbs: Math.round(total.carbs * 10) / 10,
      fat: Math.round(total.fat * 10) / 10,
      fibre: Math.round(total.fibre * 10) / 10
    };
  }

  const recipeTotal = recipeTotals(recipeIngredients);
  const recipe = {
    id: 'recipe_chicken_rice_bowl',
    name: 'Chicken rice bowl meal prep',
    servings: 4,
    cookedWeightG: 960,
    rawWeightG: 1320,
    ingredients: recipeIngredients,
    total: recipeTotal,
    perServing: {
      kcal: Math.round(recipeTotal.kcal / 4),
      protein: Math.round((recipeTotal.protein / 4) * 10) / 10,
      carbs: Math.round((recipeTotal.carbs / 4) * 10) / 10,
      fat: Math.round((recipeTotal.fat / 4) * 10) / 10,
      fibre: Math.round((recipeTotal.fibre / 4) * 10) / 10
    },
    per100g: {
      kcal: Math.round((recipeTotal.kcal / 960) * 100),
      protein: Math.round((recipeTotal.protein / 960) * 100 * 10) / 10,
      carbs: Math.round((recipeTotal.carbs / 960) * 100 * 10) / 10,
      fat: Math.round((recipeTotal.fat / 960) * 100 * 10) / 10,
      fibre: Math.round((recipeTotal.fibre / 960) * 100 * 10) / 10
    },
    version: 3,
    updatedAt: '2027-01-02',
    note: 'Values are a snapshot at recipe version 3. Historical diary entries keep their logged values.'
  };

  // ---- Diary: today (Monday 4 January 2027) --------------------------------
  const diary = {
    date: '2027-01-04',
    dateLabel: 'Monday 4 January',
    targets: {
      kcal: 2550,
      protein: 180,
      carbs: 285,
      fat: 78,
      fibre: 32,
      waterMl: 2600,
      energyUnit: 'kcal',
      goal: 'Lean bulk · +0.25 kg/week',
      trainingDay: true
    },
    waterMl: 1600,
    meals: [
      {
        id: 'breakfast', name: 'Breakfast', entries: [
          { id: 'e1', foodId: 'food_oats', name: 'Rolled oats, raw', grams: 60, servingLabel: '60 g dry', source: 'AFCD' },
          { id: 'e2', foodId: 'food_yoghurt', name: 'Greek yoghurt, plain, reduced fat', grams: 170, servingLabel: '170 g tub', source: 'AFCD' },
          { id: 'e3', foodId: 'food_blueberries', name: 'Blueberries, fresh', grams: 80, servingLabel: '80 g', source: 'AFCD' },
          { id: 'e4', foodId: 'food_coffee', name: 'Black coffee, no sugar', grams: 250, servingLabel: '250 ml mug', source: 'AFCD' }
        ]
      },
      {
        id: 'lunch', name: 'Lunch', entries: [
          {
            id: 'e5', recipeId: 'recipe_chicken_rice_bowl', name: 'Chicken rice bowl meal prep',
            grams: 240, servingLabel: '1 serve · recipe v3', source: 'Recipe',
            snapshot: { kcal: recipe.perServing.kcal, protein: recipe.perServing.protein, carbs: recipe.perServing.carbs, fat: recipe.perServing.fat, fibre: recipe.perServing.fibre }
          },
          { id: 'e6', foodId: 'food_apple', name: 'Apple, royal gala, unpeeled', grams: 150, servingLabel: '1 medium', source: 'AFCD' }
        ]
      },
      { id: 'dinner', name: 'Dinner', entries: [] },
      {
        id: 'snacks', name: 'Snacks', entries: [
          { id: 'e7', foodId: 'food_protein_bar', name: 'Protein bar, choc peanut', grams: 45, servingLabel: '45 g bar', source: 'Open Food Facts' }
        ]
      }
    ],
    recent: ['food_yoghurt', 'food_chicken', 'food_oats', 'food_banana', 'food_protein_bar'],
    favourites: ['food_yoghurt', 'food_oats', 'food_flat_white'],
    alcoholNote: 'Optional · not tracked today',
    sourceNotice: 'Food values are synthetic examples for design review. Production uses attributed AFCD / USDA / Open Food Facts data and user-entered custom foods.'
  };

  // ---- 30-day nutrition/weight series (deterministic) ----------------------
  const nutritionSeries = [];
  {
    const start = new Date('2026-12-05T12:00:00Z');
    const kcalLogged = [2440, 2510, null, 2380, 2620, 2590, 2470, 2550, null, null, 2410, 2680, 2520, 2490, 2560, null, 2610, 2720, 2480, 2530, 2460, 2550, 2630, 2490, null, 2590, 2540, 2680, 2510, 2440];
    for (let i = 0; i < 30; i++) {
      const d = new Date(start.getTime());
      d.setUTCDate(d.getUTCDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const logged = kcalLogged[i];
      const weightBase = 75.55 - i * 0.025;
      const weight = (i % 5 === 2 || i === 0 || i === 29) ? null : Math.round((weightBase + Math.sin(i * 0.9) * 0.22) * 10) / 10;
      nutritionSeries.push({
        date: iso,
        kcal: logged,
        protein: logged == null ? null : Math.round((148 + (i * 7) % 35) + (i % 3 === 0 ? 8 : 0)),
        fibre: logged == null ? null : Math.round((22 + (i * 5) % 11) * 10) / 10,
        weightKg: weight
      });
    }
  }

  // ---- Training calendar week (4–10 January 2027) --------------------------
  const weekDays = [
    {
      key: 'mon', date: '2027-01-04', weekday: 'Mon', dayNum: 4, isToday: true,
      items: [
        { id: 'sess_mon_upper', type: 'strength', domain: 'strength', title: 'Upper A', subtitle: 'Week 4 · Build', time: '07:30', duration: '60 min', status: 'planned', detail: 'Bench Press · Barbell Row · Overhead Press', load: '—' }
      ]
    },
    {
      key: 'tue', date: '2027-01-05', weekday: 'Tue', dayNum: 5,
      items: [
        { id: 'sess_tue_lower', type: 'strength', domain: 'strength', title: 'Lower A', subtitle: 'Week 4 · Build', time: '07:30', duration: '55 min', status: 'planned', detail: 'Back Squat · Romanian Deadlift · Walking Lunge', load: '—' }
      ]
    },
    {
      key: 'wed', date: '2027-01-06', weekday: 'Wed', dayNum: 6,
      items: [
        { id: 'sess_wed_walk', type: 'walk', domain: 'recovery', title: 'Recovery walk', subtitle: 'Optional', time: '12:30', duration: '30 min', status: 'planned', detail: 'Conversational pace · no load target', load: '—' }
      ]
    },
    {
      key: 'thu', date: '2027-01-07', weekday: 'Thu', dayNum: 7,
      items: [
        { id: 'sess_thu_f45', type: 'conditioning', domain: 'conditioning', title: 'F45-style conditioning', subtitle: 'Week 4 · Build', time: '18:00', duration: '45 min', status: 'planned', detail: 'Functional circuits · effort target RPE 8', load: '—' }
      ]
    },
    {
      key: 'fri', date: '2027-01-08', weekday: 'Fri', dayNum: 8,
      items: [
        { id: 'sess_fri_mobility', type: 'mobility', domain: 'recovery', title: 'Mobility', subtitle: 'Optional', time: 'Any time', duration: '15 min', status: 'planned', detail: 'Hips · ankles · thoracic', load: '—' }
      ]
    },
    {
      key: 'sat', date: '2027-01-09', weekday: 'Sat', dayNum: 9,
      items: [
        { id: 'sess_sat_long', type: 'run', domain: 'endurance', title: 'Long run', subtitle: 'Week 4 · Build', time: '07:00', duration: '62 min', status: 'planned', detail: '10 km · conversational, Zone 2', load: '—' }
      ]
    },
    {
      key: 'sun', date: '2027-01-10', weekday: 'Sun', dayNum: 10,
      items: [
        { id: 'sess_sun_easy', type: 'run', domain: 'endurance', title: 'Easy run', subtitle: 'Week 4 · Build', time: '08:00', duration: '32 min', status: 'planned', detail: '5 km · easy', load: '—' }
      ]
    }
  ];

  // ---- Current programme (editor) ------------------------------------------
  const program = {
    id: 'prog_hybrid_build',
    name: 'Hybrid Build · Block 2',
    focus: 'Strength + running base',
    weeks: [
      { id: 'w1', label: 'Week 1', phase: 'Base' },
      { id: 'w2', label: 'Week 2', phase: 'Build' },
      { id: 'w3', label: 'Week 3', phase: 'Build' },
      { id: 'w4', label: 'Week 4', phase: 'Build', active: true },
      { id: 'w5', label: 'Week 5', phase: 'Peak' },
      { id: 'w6', label: 'Week 6', phase: 'Peak' },
      { id: 'w7', label: 'Week 7', phase: 'Deload' },
      { id: 'w8', label: 'Week 8', phase: 'Rebuild' }
    ],
    activeWeekId: 'w4',
    days: {
      w4: {
        mon: {
          id: 'w4_mon', title: 'Upper A', focus: 'Horizontal push · pull · vertical push',
          durationMin: 60, status: 'planned',
          exercises: [
            { id: 'ex_bench', name: 'Barbell Bench Press', sets: 4, reps: '5', targetLoad: '82.5 kg', targetPercent: '82% TM', restSec: 180, rpe: 8, note: 'Paused first rep' },
            { id: 'ex_row', name: 'Barbell Row', sets: 3, reps: '8', targetLoad: '70 kg', targetPercent: '—', restSec: 120, rpe: 8, note: '' },
            { id: 'ex_ohp', name: 'Overhead Press', sets: 3, reps: '5', targetLoad: '47.5 kg', targetPercent: '80% TM', restSec: 120, rpe: 8, note: '' },
            { id: 'ex_incline', name: 'Incline Dumbbell Press', sets: 3, reps: '10', targetLoad: '30 kg', targetPercent: '—', restSec: 90, rpe: 8, note: 'Total dumbbell load' }
          ]
        },
        tue: {
          id: 'w4_tue', title: 'Lower A', focus: 'Squat · hinge · unilateral',
          durationMin: 55, status: 'planned',
          exercises: [
            { id: 'ex_squat', name: 'Back Squat', sets: 4, reps: '5', targetLoad: '105 kg', targetPercent: '84% TM', restSec: 180, rpe: 8, note: '' },
            { id: 'ex_rdl', name: 'Romanian Deadlift', sets: 3, reps: '8', targetLoad: '85 kg', targetPercent: '—', restSec: 150, rpe: 8, note: '' },
            { id: 'ex_lunge', name: 'Walking Lunge', sets: 3, reps: '10', targetLoad: '22.5 kg', targetPercent: '—', restSec: 90, rpe: 8, note: 'Per hand' }
          ]
        },
        wed: { id: 'w4_wed', title: 'Recovery walk', focus: 'Aerobic recovery', durationMin: 30, status: 'planned', exercises: [] },
        thu: {
          id: 'w4_thu', title: 'F45-style conditioning', focus: 'Functional circuits',
          durationMin: 45, status: 'planned',
          exercises: [
            { id: 'ex_f45', name: 'Functional circuit', sets: 3, reps: '6 stations', targetLoad: 'RPE 8', targetPercent: '—', restSec: 60, rpe: 8, note: 'Coach-led class · log once' }
          ]
        },
        fri: { id: 'w4_fri', title: 'Mobility', focus: 'Hips · ankles · thoracic', durationMin: 15, status: 'planned', exercises: [] },
        sat: { id: 'w4_sat', title: 'Long run', focus: 'Zone 2 · 10 km', durationMin: 62, status: 'planned', exercises: [] },
        sun: { id: 'w4_sun', title: 'Easy run', focus: 'Zone 2 · 5 km', durationMin: 32, status: 'planned', exercises: [] }
      }
    },
    progression: {
      style: 'Double progression',
      rule: 'Add one rep per set up to 6 reps, then increase load by 2.5 kg and reset to 5 reps.',
      rounding: '2.5 kg plates',
      guard: 'Session-scoped overrides expire on finish. Programme edits never change saved workouts.'
    }
  };

  // ---- Weekly review (previous week 28 Dec 2026 – 3 Jan 2027) --------------
  const weeklyReview = {
    rangeLabel: '28 December – 3 January',
    completed: 4,
    planned: 5,
    load: 1727,
    loadUnit: 'sRPE',
    loadComparison: '+7% vs 4-week average 1,617',
    ratedSessions: 4,
    totalSessions: 4,
    sleepAvg: '7 h 28 m',
    sleepCoverage: '5 of 7 nights recorded',
    strengthSummary: 'Bench estimated 1RM 96.3 kg (est.) · +3.2% over 4 weeks',
    runningSummary: 'Long run 10.2 km · 6:02/km · 61:30',
    missed: 'Sunday easy run (5 km) — no recorded reason',
    nutritionAdherence: '24 of 30 days logged · protein target met on 11 of 24 logged days',
    suggestions: [
      {
        id: 'wr1', title: 'Build the bench by 2.5 kg next Upper A',
        why: 'Two consecutive Upper A sessions completed all 4 × 5 at 82.5 kg with RPE 7.5–8 and no missed reps. That meets the double-progression rule for a load increase.',
        evidence: ['2 of 2 recent sessions at target reps', 'Reported RPE 7.5 and 8', 'No session override active'],
        confidence: 'Medium-high', missing: 'No HRV recorded this week',
        alternatives: ['Hold 82.5 kg for one more week', 'Keep load and add one rep on the last set'],
        action: 'Preview next Upper A target'
      },
      {
        id: 'wr2', title: 'Keep Sunday easy run short after the missed session',
        why: 'You completed 4 of 5 planned sessions and total rated load was 7% above your recent average. A 25-minute easy run returns the pattern without stacking the missed 5 km immediately before next week.',
        evidence: ['4 of 5 planned sessions completed', 'Rated load 1,727 sRPE vs 1,617 average', 'Sunday run was the only missed session'],
        confidence: 'Medium', missing: 'No RPE on Wednesday recovery walk',
        alternatives: ['Run the planned 5 km as written', 'Skip Sunday and start next week fresh'],
        action: 'Preview optional change'
      },
      {
        id: 'wr3', title: 'Protein is close; dinner is the gap',
        why: 'On the 24 logged days you averaged 166 g protein against a 180 g target. Today’s log is at 88 g with dinner unlogged, so today is incomplete rather than low.',
        evidence: ['24 of 30 days logged', 'Mean protein 166 g on logged days', 'Today: dinner not yet logged'],
        confidence: 'Low today — day incomplete', missing: 'Dinner not logged · 6 days not logged',
        alternatives: ['Add a protein-rich dinner', 'No change today'],
        action: 'Open food diary'
      }
    ],
    dataCoverage: 'Training complete for the week · 5 of 7 sleep nights · nutrition logged on 6 of 7 days'
  };

  // ---- Daily coaching (Monday 4 January 2027) ------------------------------
  const coaching = {
    dateLabel: 'Monday 4 January',
    primary: {
      id: 'coach_bench_ready',
      eyebrow: 'Strength · today',
      title: 'Add one rep on the final Bench Press set',
      why: 'You completed 4 × 5 at 82.5 kg with RPE 7.5–8 on your last two Upper A sessions. Repeating the load and adding one rep on the last set follows your double-progression rule without a jump.',
      evidence: [
        'Last two Upper A: 4 × 5 @ 82.5 kg, RPE 7.5 and 8',
        'All prescribed repetitions completed; no override',
        'Goal: strength · double progression'
      ],
      confidence: 'Medium',
      missing: 'No HRV reading today',
      alternatives: ['Keep 82.5 kg for all four sets', 'Increase to 85 kg only if warm-up feels fast'],
      action: 'Preview in session',
      actionNote: 'Suggestion only. Your programme and today’s session stay unchanged until you accept or edit.'
    },
    secondary: [
      {
        id: 'coach_hybrid_spacing',
        eyebrow: 'Hybrid balance · this week',
        title: 'Keep Thursday’s easy run conversational',
        why: 'Lower A on Tuesday and F45 on Thursday already give two higher-effort days this week. Keeping any Thursday aerobic work easy protects Friday’s recovery before the long run.',
        evidence: ['Last 7 days rated load 1,727 sRPE (+7%)', 'Tue lower strength · Thu F45 planned', 'Sat long run 10 km planned'],
        confidence: 'Medium',
        missing: 'No sleep data for last night',
        alternatives: ['Move the easy run to Friday', 'Leave the week as planned'],
        action: 'Review options'
      },
      {
        id: 'coach_nutrition_gap',
        eyebrow: 'Nutrition · today',
        title: 'Dinner is still unlogged',
        why: 'Breakfast, lunch and one snack are logged. Protein is at 88 g of 180 g and fibre is at 14 g of 32 g, so a decision about dinner would be more useful than a target change.',
        evidence: ['1,101 kcal logged of 2,550 kcal', 'Protein 88 g · fibre 14 g', 'Dinner: empty'],
        confidence: 'Low — day incomplete',
        missing: 'Dinner · water 1.0 L remaining',
        alternatives: ['Open diary and log dinner', 'Copy yesterday’s dinner'],
        action: 'Open diary'
      }
    ],
    dismissedNote: 'Dismissed recommendations stay hidden for 7 days and never change your plan.'
  };

  // ---- Sync & devices -------------------------------------------------------
  const sync = {
    serverLabel: 'Home server',
    serverHost: 'openhybrid.home.arpa',
    status: 'connected',
    secure: true,
    lastSync: '2 minutes ago',
    lastSyncAt: '09:38',
    pending: 3,
    activeWorkout: { device: 'Pixel 8', title: 'Upper A', startedAt: '08:52', protected: true },
    devices: [
      { id: 'dev_android', name: 'Pixel 8', kind: 'Android', lastSync: '2 min ago', status: 'Active workout', current: false, revoked: false },
      { id: 'dev_desktop', name: 'Study desktop', kind: 'Desktop browser', lastSync: 'Now', status: 'This device', current: true, revoked: false },
      { id: 'dev_tablet', name: 'Living-room tablet', kind: 'Tablet browser', lastSync: 'Yesterday, 21:14', status: 'Offline · 1 pending', current: false, revoked: false }
    ],
    pairing: { code: 'K7M4-Q2XP', expires: '09:42', expiresIn: '4 min', singleUse: true },
    receipt: [
      { label: 'Workout sessions', uploaded: 2, downloaded: 1, skipped: 0 },
      { label: 'Programme edits', uploaded: 1, downloaded: 2, skipped: 0 },
      { label: 'Nutrition entries', uploaded: 6, downloaded: 0, skipped: 0 },
      { label: 'GPS route & photo blobs', uploaded: 0, downloaded: 1, skipped: 0, note: 'Resumable · 1.8 MB' }
    ],
    backups: { last: 'Today, 02:03', verified: true, size: '24.6 MB', retention: '7 daily · 4 weekly · 3 monthly', path: '/srv/openhybrid/backups' }
  };

  const conflicts = [
    {
      id: 'conflict_squat_target',
      title: 'Week 4 · Tuesday · Back Squat target',
      subtitle: 'Both devices changed the same field while offline.',
      field: 'Target load',
      entity: 'Programme · Hybrid Build · Week 4 Tuesday',
      base: '4 × 5 @ 102.5 kg',
      desktop: { value: '4 × 5 @ 105 kg', time: 'Today 09:12', device: 'Study desktop', note: 'Edited during morning planning' },
      android: { value: '4 × 5 @ 107.5 kg', time: 'Today 09:15', device: 'Pixel 8', note: 'Changed after warm-up discussion' },
      reason: 'Same field edited twice without a shared newer revision',
      options: ['Keep desktop (105 kg)', 'Keep Android (107.5 kg)', 'Keep both as alternatives'],
      state: 'unresolved'
    },
    {
      id: 'conflict_run_duration',
      title: 'Week 4 · Saturday · Long run duration',
      subtitle: 'Independent plan edits on two devices.',
      field: 'Duration',
      entity: 'Programme · Hybrid Build · Week 4 Saturday',
      base: '60 min',
      desktop: { value: '62 min', time: 'Today 09:12', device: 'Study desktop', note: 'Aligned to 10 km route estimate' },
      android: { value: '65 min', time: 'Yesterday 20:41', device: 'Pixel 8', note: 'Changed on the train' },
      reason: 'Concurrent edit of the same prescription field',
      options: ['Keep desktop (62 min)', 'Keep Android (65 min)'],
      state: 'unresolved'
    },
    {
      id: 'conflict_active_protected',
      title: 'Active Upper A · live sets on Pixel 8',
      subtitle: 'Protected session — not an overwrite conflict.',
      field: 'Session draft',
      entity: 'Strength session · occurrence 2027-01-04:mon',
      base: 'Session started 08:52',
      desktop: { value: 'Programme edit waiting', time: 'Today 09:12', device: 'Study desktop', note: 'Change to Wednesday mobility stays pending' },
      android: { value: '3 sets logged, 1 in progress', time: 'Now', device: 'Pixel 8', note: 'Active workout kept intact' },
      reason: 'An active workout is never replaced by an older desktop snapshot.',
      options: ['Keep active workout protected', 'Review pending plan edit after finish'],
      state: 'protected'
    }
  ];

  const serverWizard = {
    steps: [
      { id: 'install', label: 'Install', heading: 'Run one lightweight container', done: true },
      { id: 'access', label: 'Secure access', heading: 'Put HTTPS in front of it', done: true },
      { id: 'profile', label: 'Profile', heading: 'Create your local athlete profile', done: false },
      { id: 'backup', label: 'Backups', heading: 'Schedule verified backups', done: false }
    ],
    health: [
      { label: 'OpenHybrid server', value: 'Healthy', detail: 'Version 0.43.0 · amd64' },
      { label: 'SQLite database', value: 'WAL · 24.6 MB', detail: '1 profile · 3 devices' },
      { label: 'Attachments volume', value: '418 MB', detail: 'Routes · streams · nutrition photos off' },
      { label: 'Backup target', value: '/srv/openhybrid/backups', detail: 'Last verified 02:03 today' }
    ],
    compose: `services:
  openhybrid:
    image: ghcr.io/openhybrid-app/openhybrid-server:0.43.0
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - ./data:/var/lib/openhybrid
      - ./backups:/srv/openhybrid/backups
    environment:
      OPENHYBRID_PUBLIC_URL: https://athlete.home.arpa
      OPENHYBRID_BACKUP_RETENTION: 7d,4w,3m
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:8080/api/v1/health"]
      interval: 30s`,
    proxy: `athlete.home.arpa {
  reverse_proxy 127.0.0.1:8080
}`,
    requirements: 'Debian 12 or similar · Docker Compose · 1 vCPU · 512 MB RAM · ~1 GB disk for a multi-year history with routes',
    accessNotes: [
      'Passkeys (WebAuthn) are the default; password sign-in is available with Argon2id hashing and rate limiting.',
      'Device pairing uses a single-use code that expires after 10 minutes.',
      'No default account, no shared credentials, no central OpenHybrid server.',
      'Secrets stay on the server and in device secure storage — never in backups or Git.'
    ]
  };

  const appearance = {
    modes: [
      { id: 'system', label: 'System' },
      { id: 'light', label: 'Light' },
      { id: 'dark', label: 'Dark' },
      { id: 'black', label: 'AMOLED' }
    ],
    accents: [
      { id: 'teal', name: 'OpenHybrid Teal', hex: '#3dd6b4' },
      { id: 'blue', name: 'Performance Blue', hex: '#4da3ff' },
      { id: 'violet', name: 'Violet', hex: '#8b6cf6' },
      { id: 'sunset', name: 'Sunset Orange', hex: '#f07a3f' },
      { id: 'crimson', name: 'Crimson', hex: '#e03d52' },
      { id: 'forest', name: 'Forest Green', hex: '#2e9e67' },
      { id: 'rose', name: 'Rose', hex: '#e5679b' },
      { id: 'amber', name: 'Amber', hex: '#e2a12e' }
    ],
    icons: [
      { id: 'original', name: 'Original' },
      { id: 'studio', name: 'Studio' },
      { id: 'midnight', name: 'Midnight' },
      { id: 'arctic', name: 'Arctic' },
      { id: 'signature-teal', name: 'Signature Teal' },
      { id: 'stealth', name: 'Stealth' },
      { id: 'christmas', name: 'Christmas' },
      { id: 'halloween', name: 'Halloween' }
    ],
    seasons: [
      { id: 'christmas', name: 'Christmas', window: '1–31 December' },
      { id: 'newyear', name: 'New Year', window: '1–7 January' },
      { id: 'halloween', name: 'Halloween', window: '24–31 October' }
    ]
  };

  const navigation = {
    recommended: 'A',
    concepts: [
      {
        id: 'A',
        name: 'Four destinations + contextual modules',
        tagline: 'Recommended',
        summary: 'Keep Home, Train, Progress and Plans in the mobile dock. Nutrition and coaching appear where they are useful — a Home Fuel card and quick action, a Progress Nutrition band, and a Coach brief — with full pages one tap away. The desktop sidebar exposes them directly.',
        taps: { diary: '1 tap from Home Fuel card', coaching: '1 tap from Home brief', sync: 'Header chip → status; setup in Settings', server: 'Settings → Data & privacy' },
        pros: ['No dock squeeze at 320 px', 'Workout logging path untouched', 'Progressive disclosure matches local-first modules'],
        cons: ['Food diary is one level below the dock', 'Needs a clear Home card when Nutrition is enabled']
      },
      {
        id: 'B',
        name: 'Five destinations — add Fuel',
        tagline: 'Alternative',
        summary: 'Add Food as a fifth dock destination between Train and Progress. Coaching remains contextual on Home and Progress.',
        taps: { diary: '1 tap from any screen', coaching: '1 tap from Home brief', sync: 'Header chip → status; setup in Settings', server: 'Settings → Data & privacy' },
        pros: ['Highest visibility for daily food logging', 'Clear mental model for nutrition-first users'],
        cons: ['Five docks at 320 px crowds labels and targets', 'Makes nutrition look mandatory', 'Competes with training as the primary loop']
      },
      {
        id: 'C',
        name: 'Personalised modular dock',
        tagline: 'Alternative',
        summary: 'Athlete chooses any four of Home, Train, Food, Coach, Progress and Plans to sit in the dock; the rest live under a More sheet.',
        taps: { diary: '1 tap if pinned; 2 taps otherwise', coaching: '1 tap if pinned; 2 taps otherwise', sync: 'Header chip → status; setup in Settings', server: 'Settings → Data & privacy' },
        pros: ['Strong personalisation', 'Accommodates nutrition-only and coaching-heavy athletes'],
        cons: ['Harder support and discoverability', 'Hidden features feel missing', 'Another layout store to validate and sync']
      }
    ]
  };

  const home = {
    greeting: 'Good morning, Avery',
    dateLabel: 'Monday 4 January',
    status: 'Week 4 of 8 · Build',
    workoutTitle: 'Upper A',
    workoutMeta: '60 min · Bench Press, Barbell Row, Overhead Press, Incline DB Press',
    readiness: { label: 'Ready to train', confidence: 'Medium', score: 78, baseline: '28-day baseline', limiting: 'Hard session 16 h ago', signals: 'Sleep 7 h 42 m · RHR 52 bpm · HRV 61 ms' },
    fuel: { kcalLeft: 1449, target: 2550, proteinLeft: 92, proteinTarget: 180, loggedMeals: '3 of 4 meals' },
    coachNote: 'Bench Press has hit the top of its target range twice. A +1 rep suggestion is ready to review — your plan has not changed.',
    week: [
      { day: 'Mon', date: '4', state: 'today', label: 'Upper A' },
      { day: 'Tue', date: '5', state: 'planned', label: 'Lower A' },
      { day: 'Wed', date: '6', state: 'planned', label: 'Walk' },
      { day: 'Thu', date: '7', state: 'planned', label: 'F45' },
      { day: 'Fri', date: '8', state: 'planned', label: 'Mobility' },
      { day: 'Sat', date: '9', state: 'planned', label: 'Long run' },
      { day: 'Sun', date: '10', state: 'planned', label: 'Easy run' }
    ],
    quickActions: [
      { id: 'log-food', label: 'Log food', icon: 'utensils' },
      { id: 'weigh-in', label: 'Weigh in', icon: 'scale' },
      { id: 'check-in', label: 'Check in', icon: 'heart' },
      { id: 'empty-workout', label: 'Empty workout', icon: 'plus' }
    ],
    metrics: [
      { label: 'Strength volume', value: '8,420 kg', delta: '+6% vs last week', tone: 'good' },
      { label: 'Training time', value: '3 h 28 m', delta: '4 sessions', tone: 'neutral' },
      { label: 'Recorded sessions', value: '4', delta: 'of 5 planned', tone: 'neutral' }
    ]
  };

  // 30-day analytics chart summary (derived from nutritionSeries where logged)
  const analytics = {
    loggedDays: 24,
    windowDays: 30,
    weighIns: 18,
    avgKcalLogged: 2540,
    energyEstimate: { kcal: 2520, range: '±170 kcal', confidence: 'Medium', basis: '24 logged days · 18 weigh-ins · 28-day weight trend', observedTrend: '−0.26 kg/week (observed)', targetTrend: '−0.25 kg/week' },
    protein: { avg: 166, target: 180, daysMet: 11, loggedDays: 24 },
    fibre: { avg: 27, target: 32, daysMet: 8, loggedDays: 24 },
    weightStart: 75.4,
    weightLatest: 74.8,
    weightTrend: '7-day average 74.9 kg · down 0.6 kg over 30 days'
  };

  window.ATHLETE_OS_DATA = Object.freeze({
    synthetic: true,
    note: SYNTHETIC_NOTE,
    today: '2027-01-04',
    todayLabel: 'Monday 4 January 2027',
    athlete: { name: 'Avery', displayName: 'Avery Chen', initials: 'AC', timezoneLabel: 'Local time · Australia/Sydney (synthetic)' },
    foods: foodsById,
    recipe,
    diary,
    nutritionSeries,
    weekDays,
    program,
    weeklyReview,
    coaching,
    sync,
    conflicts,
    serverWizard,
    appearance,
    navigation,
    home,
    analytics,
    recipeTotals
  });
})();
