/*
 * OpenHybrid 0.43.0 — isolated M0 interactive design prototype
 * ---------------------------------------------------------------------------
 * Vanilla JS, no framework, no network. Synthetic data only (data.js).
 * Exposes window.__athleteOsPrototype for the capture/verification script.
 */
(function () {
  'use strict';

  const D = window.ATHLETE_OS_DATA;
  if (!D) throw new Error('Synthetic prototype data missing');

  // ---- Tiny helpers --------------------------------------------------------
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const fmt = (n, digits = 0) => Number(n).toLocaleString('en-AU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const pct = (value, max) => Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  const kJ = (kcal) => Math.round(kcal * 4.184);
  const energyText = (kcal, unit) => unit === 'kJ' ? `${fmt(kJ(kcal))} kJ` : `${fmt(kcal)} kcal`;
  const todayLabel = D.todayLabel;

  // ---- Icons ---------------------------------------------------------------
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-7h6v7"/>',
    train: '<path d="M4 9v6M20 9v6M7 6v12M17 6v12M7 12h10"/>',
    progress: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>',
    plans: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h3M13 14h3M8 17h3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/>',
    camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
    check: '<path d="m4.5 12.5 5 5L20 6.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevronLeft: '<path d="m14 6-6 6 6 6"/>',
    chevronRight: '<path d="m10 6 6 6-6 6"/>',
    utensils: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 2-2 6 0 8v10"/>',
    scale: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9a5 5 0 0 1 8 0M12 9v3"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    flame: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-5 .5 1.5 1.5 2 2.5 2C12 7.5 11.5 5 12 3z"/>',
    droplet: '<path d="M12 3c3 4 6 6.8 6 10.5A6 6 0 0 1 6 13.5C6 9.8 9 7 12 3z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    dumbbell: '<path d="M4 9v6M20 9v6M7 6v12M17 6v12M7 12h10"/>',
    run: '<circle cx="14" cy="4.5" r="1.6"/><path d="m7 20 3-5 3 1 2-4-3-2 2-4 4 3 3-1M10 15l-3-3 2-4"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
    cloud: '<path d="M7 18a5 5 0 0 1-.8-9.9A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1 .5 8.5z"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.7 3.2 7.8 7.5 9.5 4.3-1.7 7.5-4.8 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
    undo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h9a6 6 0 0 1 6 6v1"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
    grip: '<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01"/>',
    sparkle: '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7z"/><path d="M18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.4a2.3 2.3 0 0 0 1.7-3.8 2.3 2.3 0 0 1 1.7-3.8H19a2 2 0 0 0 2-2A8.5 8.5 0 0 0 12 3z"/><circle cx="8" cy="10" r="1"/><circle cx="11" cy="7.5" r="1"/><circle cx="15" cy="8.5" r="1"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    warning: '<path d="M12 3 2.8 19h18.4z"/><path d="M12 9v5M12 17h.01"/>',
    edit: '<path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10zM14 7l3 3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16"/>',
    leaf: '<path d="M20 4C10 4 4 8 4 15c0 2 1 4 2 5 1-6 5-9 10-10-4 2-7 5-8 10"/><path d="M6 20c2-5 5-8 10-10"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    wifi: '<path d="M4 9a12 12 0 0 1 16 0M7 12.5a7.5 7.5 0 0 1 10 0M10 16a3 3 0 0 1 4 0"/><circle cx="12" cy="19" r=".6"/>',
    copySmall: '<path d="M9 9h10v10H9zM5 15V5h10"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };
  function icon(name, cls = '') {
    const body = ICONS[name] || ICONS.info;
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  // ---- Appearance / colour helpers (prototype only) ------------------------
  const hexToRgb = (hex) => {
    const clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
    return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
  };
  const rgbToHex = (rgb) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const luminance = (rgb) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };
  const contrast = (a, b) => { const la = luminance(hexToRgb(a) || [0, 0, 0]); const lb = luminance(hexToRgb(b) || [0, 0, 0]); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  function adjustForContrast(hex, backgrounds, ratio, preferLight) {
    const start = hexToRgb(hex) || [128, 128, 128];
    const score = (rgb) => Math.min(...backgrounds.map((bg) => {
      const b = hexToRgb(bg) || [0, 0, 0];
      return (Math.max(luminance(rgb), luminance(b)) + 0.05) / (Math.min(luminance(rgb), luminance(b)) + 0.05);
    }));
    if (score(start) >= ratio) return hex;
    let best = null;
    for (let step = 0; step <= 100; step += 1) {
      const t = step / 100;
      let rgb;
      if (preferLight) rgb = start.map((v) => v + (255 - v) * t);
      else rgb = start.map((v) => v * (1 - t));
      const s = score(rgb);
      if (s >= ratio + 0.04) {
        const dist = preferLight ? step : step;
        if (!best || dist < best.dist) best = { rgb, dist };
      }
    }
    return best ? rgbToHex(best.rgb) : (preferLight ? '#ffffff' : '#000000');
  }

  const TOKEN_PROPS = ['--bg', '--bg2', '--surface-1', '--surface-2', '--surface-3', '--divider', '--border-strong', '--text', '--text-2', '--text-3', '--accent', '--accent-pressed', '--accent-text', '--accent-rgb', '--accent-subtle', '--on-accent', '--action-fill', '--action-ink', '--focus-ring'];
  function applyAppearance() {
    const root = document.documentElement;
    const resolved = state.theme === 'system' ? 'dark' : state.theme;
    const mode = resolved === 'light' ? 'light' : 'dark';
    root.dataset.theme = mode;
    root.dataset.palette = 'midnight';
    root.dataset.text = state.textScale === 200 ? '200' : '100';
    root.style.fontSize = state.textScale === 200 ? '200%' : state.textSize === 'xlarge' ? '125%' : state.textSize === 'large' ? '112.5%' : '100%';
    for (const prop of TOKEN_PROPS) root.style.removeProperty(prop);
    if (resolved === 'black') {
      const map = {
        '--bg': '#000000', '--bg2': '#040706', '--surface-1': '#080d0b', '--surface-2': '#0f1613', '--surface-3': '#16211d',
        '--divider': 'rgba(255,255,255,.085)', '--border-strong': 'rgba(255,255,255,.17)', '--text': '#f2faf7', '--text-2': '#9bb3aa', '--text-3': '#7a948a'
      };
      for (const [k, v] of Object.entries(map)) root.style.setProperty(k, v);
    }
    const accentDef = D.appearance.accents.find((a) => a.id === state.accent) || D.appearance.accents[0];
    if (accentDef.id !== 'teal') {
      const surfaces = mode === 'light' ? ['#f8f7f3', '#ffffff'] : (resolved === 'black' ? ['#000000', '#080d0b'] : ['#151614', '#20231f']);
      const accentText = adjustForContrast(accentDef.hex, surfaces, 4.5, mode === 'dark');
      const actionFill = adjustForContrast(accentDef.hex, ['#ffffff'], 4.6, false);
      const onAccent = contrast(accentDef.hex, '#10291f') >= 4.5 ? '#10291f' : '#ffffff';
      const rgb = hexToRgb(accentDef.hex) || [128, 128, 128];
      root.style.setProperty('--accent', accentDef.hex);
      root.style.setProperty('--accent-text', accentText);
      root.style.setProperty('--accent-pressed', actionFill);
      root.style.setProperty('--accent-rgb', rgb.join(', '));
      root.style.setProperty('--accent-subtle', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${mode === 'light' ? '.12' : '.14'})`);
      root.style.setProperty('--on-accent', onAccent);
      root.style.setProperty('--action-fill', actionFill);
      root.style.setProperty('--action-ink', '#ffffff');
      root.style.setProperty('--focus-ring', accentText);
    }
  }

  // ---- Prototype state -----------------------------------------------------
  const params = new URLSearchParams(location.search);
  function initDiary() {
    const diary = clone(D.diary);
    let counter = 100;
    return {
      dateLabel: diary.dateLabel,
      targets: diary.targets,
      meals: diary.meals,
      waterMl: diary.waterMl,
      recent: diary.recent.slice(),
      favourites: diary.favourites.slice(),
      nextId: () => `entry_${counter++}`
    };
  }
  const state = {
    theme: ['dark', 'light', 'black', 'system'].includes(params.get('theme')) ? params.get('theme') : 'dark',
    accent: D.appearance.accents.some((a) => a.id === params.get('accent')) ? params.get('accent') : 'teal',
    textScale: params.get('text') === '200' ? 200 : 100,
    textSize: 'default',
    density: 'comfortable',
    seasonMode: params.get('season') || 'auto',
    surfaceStyle: 'neutral',
    selectedIcon: params.get('icon') || 'studio',
    photo: {
      enabled: params.get('photo-enabled') === '0' ? false : true,
      dim: Number(params.get('dim') || 46),
      blur: Number(params.get('blur') || 2),
      focusX: 50,
      focusY: 45,
      variant: Number(params.get('photo') || 0)
    },
    energyUnit: 'kcal',
    diary: initDiary(),
    navMode: params.get('nav') === 'four' ? 'four' : 'five',
    historyQuery: '',
    historyFilter: 'All',
    historyView: 'list',
    historySelected: null,
    searchQuery: params.get('q') !== null ? params.get('q') : 'yoghurt',
    searchSource: 'All',
    searchMeal: 'lunch',
    selectedFoodId: 'food_yoghurt',
    servingId: 's1',
    barcodeInput: '0000000000017',
    barcodeResult: 'food_protein_bar',
    onlineLookups: false,
    recipe: (() => {
      const r = clone(D.recipe);
      return r;
    })(),
    recipeDirty: false,
    recipeSavedAt: 'Today 08:14',
    coach: { decisions: {}, alt: {} },
    review: { decisions: {} },
    conflicts: { selected: {}, resolutions: {} },
    revokedDevices: {},
    pairing: clone(D.sync.pairing),
    pairingIndex: 0,
    syncToast: '',
    wizardStep: 0,
    wizardTested: false,
    wizardFieldDomain: 'athlete.home.arpa',
    backupSchedule: 'Daily 02:00',
    editor: {
      weekId: 'w4',
      day: 'mon',
      drafts: { w4_mon: clone(D.program.days.w4.mon.exercises) },
      saved: { w4_mon: clone(D.program.days.w4.mon.exercises) },
      dirty: false,
      savedAt: '09:20'
    },
    navConcept: 'A',
    toast: null,
    sheet: null,
    focusSelector: null,
    photoPickerIndex: 0
  };

  // ---- Diary helpers -------------------------------------------------------
  function entryNutrition(entry) {
    if (entry.snapshot) return entry.snapshot;
    const food = D.foods[entry.foodId];
    if (!food) return { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
    const factor = entry.grams / 100;
    return {
      kcal: Math.round(food.per100.kcal * factor),
      protein: Math.round(food.per100.protein * factor * 10) / 10,
      carbs: Math.round(food.per100.carbs * factor * 10) / 10,
      fat: Math.round(food.per100.fat * factor * 10) / 10,
      fibre: Math.round(food.per100.fibre * factor * 10) / 10
    };
  }
  function diaryTotals(diary = state.diary) {
    const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
    for (const meal of diary.meals) {
      for (const entry of meal.entries) {
        const n = entryNutrition(entry);
        for (const key of Object.keys(totals)) totals[key] += n[key] || 0;
      }
    }
    return {
      kcal: Math.round(totals.kcal), protein: Math.round(totals.protein), carbs: Math.round(totals.carbs),
      fat: Math.round(totals.fat), fibre: Math.round(totals.fibre * 10) / 10
    };
  }
  function mealTotals(meal) {
    let kcal = 0;
    for (const entry of meal.entries) kcal += entryNutrition(entry).kcal;
    return Math.round(kcal);
  }
  function addDiaryEntry(foodId, grams, mealId, servingLabel) {
    const food = D.foods[foodId];
    if (!food) return;
    const meal = state.diary.meals.find((m) => m.id === mealId) || state.diary.meals[2];
    const factor = grams / 100;
    meal.entries.push({
      id: state.diary.nextId(), foodId, name: food.name, grams,
      servingLabel: servingLabel || `${grams} g`, source: food.source,
      snapshot: {
        kcal: Math.round(food.per100.kcal * factor),
        protein: Math.round(food.per100.protein * factor * 10) / 10,
        carbs: Math.round(food.per100.carbs * factor * 10) / 10,
        fat: Math.round(food.per100.fat * factor * 10) / 10,
        fibre: Math.round(food.per100.fibre * factor * 10) / 10
      }
    });
    if (!state.diary.recent.includes(foodId)) state.diary.recent.unshift(foodId);
    state.diary.recent = state.diary.recent.slice(0, 8);
    return meal.name;
  }
  function removeDiaryEntry(mealId, entryId) {
    const meal = state.diary.meals.find((m) => m.id === mealId);
    if (!meal) return null;
    const index = meal.entries.findIndex((e) => e.id === entryId);
    if (index < 0) return null;
    const removed = meal.entries.splice(index, 1)[0];
    return () => { meal.entries.splice(Math.min(index, meal.entries.length), 0, removed); };
  }

  // ---- Toast / sheet -------------------------------------------------------
  function showToast(message, undo) {
    state.toast = { message, undo: typeof undo === 'function' ? undo : null };
    render();
  }
  function clearToast() { state.toast = null; }

  // ---- SVG helpers ---------------------------------------------------------
  function ringSvg(score) {
    const radius = 44; const circ = 2 * Math.PI * radius;
    const dash = circ * (score / 100);
    return `<svg class="ring" viewBox="0 0 108 108" role="img" aria-label="Readiness ${score} of 100, medium confidence">
      <circle cx="54" cy="54" r="${radius}" fill="none" stroke="var(--surface-3)" stroke-width="8"/>
      <circle cx="54" cy="54" r="${radius}" fill="none" stroke="var(--accent)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 54 54)"/>
      <text x="54" y="57" text-anchor="middle" font-size="24">${score}</text>
      <text x="54" y="71" text-anchor="middle" font-size="9" fill="var(--text-3)">of 100</text>
    </svg>`;
  }
  function chartScale(values, minPad = 0.08) {
    const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (!nums.length) return { min: 0, max: 1 };
    let min = Math.min(...nums); let max = Math.max(...nums);
    const span = max - min || Math.max(1, Math.abs(max)) * 0.2;
    min -= span * minPad; max += span * minPad;
    return { min, max };
  }
  function linePath(values, { width, height, padX = 8, padY = 8, min, max }) {
    const n = values.length;
    const plotW = width - padX * 2; const plotH = height - padY * 2;
    const x = (i) => padX + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const y = (v) => padY + plotH - ((v - min) / (max - min || 1)) * plotH;
    let d = ''; let open = false;
    values.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) { open = false; return; }
      d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      open = true;
    });
    return { d: d.trim(), x, y };
  }
  function weightTrendSvg() {
    const series = D.nutritionSeries;
    const weights = series.map((d) => d.weightKg);
    const { min, max } = chartScale(weights, 0.12);
    const width = 560; const height = 210; const padX = 14; const padY = 16;
    const { x, y } = linePath(weights, { width, height, padX, padY, min, max });
    // simple 7-reading moving average over observed weigh-ins (index-based illustration)
    const observed = [];
    series.forEach((point, i) => { if (point.weightKg != null) observed.push({ i, v: point.weightKg }); });
    const avg = observed.map((entry, idx) => {
      const window = observed.slice(Math.max(0, idx - 6), idx + 1);
      return { i: entry.i, v: window.reduce((sum, e) => sum + e.v, 0) / window.length };
    });
    const avgValues = series.map((_, i) => avg.find((a) => a.i === i)?.v ?? null);
    const avgPath = linePath(avgValues, { width, height, padX, padY, min, max }).d;
    const dots = series.map((p, i) => p.weightKg == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(p.weightKg).toFixed(1)}" r="2.6" fill="var(--surface-1)" stroke="var(--accent)" stroke-width="1.6"/>`).join('');
    const obsPath = linePath(weights, { width, height, padX, padY, min, max }).d;
    const grid = [0, 0.5, 1].map((t) => {
      const yy = padY + (height - padY * 2) * t;
      return `<line x1="${padX}" y1="${yy}" x2="${width - padX}" y2="${yy}" stroke="var(--divider)" stroke-width="1"/>`;
    }).join('');
    return `<svg class="chart-svg chart-tall" viewBox="0 0 ${width} ${height}" role="img" aria-label="30-day body weight observations with a 7-reading average. Observed trend down 0.6 kg from 75.4 to 74.8 kg.">
      ${grid}
      <path d="${obsPath}" fill="none" stroke="var(--text-3)" stroke-width="1.2" stroke-dasharray="3 4" opacity=".55"/>
      <path d="${avgPath}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      <text x="${padX}" y="${height - 2}" font-size="10" fill="var(--text-3)">5 Dec</text>
      <text x="${width - padX}" y="${height - 2}" text-anchor="end" font-size="10" fill="var(--text-3)">3 Jan</text>
    </svg>`;
  }
  function intakeBarsSvg() {
    const series = D.nutritionSeries;
    const width = 560; const height = 210; const padX = 14; const padY = 16; const plotH = height - padY * 2 - 12;
    const max = 3200;
    const barW = (width - padX * 2) / series.length;
    const targetY = padY + plotH - (2550 / max) * plotH;
    const bars = series.map((d, i) => {
      const x = padX + i * barW + 1.5;
      if (d.kcal == null) return `<rect x="${x.toFixed(1)}" y="${padY + plotH - 3}" width="${(barW - 3).toFixed(1)}" height="3" fill="var(--warning)" opacity=".65"/>`;
      const h = (d.kcal / max) * plotH;
      return `<rect x="${x.toFixed(1)}" y="${(padY + plotH - h).toFixed(1)}" width="${(barW - 3).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${d.kcal > 2650 ? 'var(--warning)' : 'var(--accent)'}" opacity=".86"/>`;
    }).join('');
    return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily energy intake for 30 days, 24 days logged; gaps are shown for 6 unlogged days. Target 2,550 kcal.">
      <line x1="${padX}" y1="${padY + plotH}" x2="${width - padX}" y2="${padY + plotH}" stroke="var(--border-strong)" stroke-width="1"/>
      <line x1="${padX}" y1="${targetY.toFixed(1)}" x2="${width - padX}" y2="${targetY.toFixed(1)}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="5 4" opacity=".8"/>
      ${bars}
      <text x="${padX}" y="${height - 2}" font-size="10" fill="var(--text-3)">5 Dec</text>
      <text x="${width - padX}" y="${height - 2}" text-anchor="end" font-size="10" fill="var(--text-3)">3 Jan</text>
    </svg>`;
  }
  function sparkSvg(values, color = 'var(--accent)') {
    const { min, max } = chartScale(values, 0.15);
    const { d } = linePath(values, { width: 180, height: 52, padX: 4, padY: 6, min, max });
    return `<svg class="chart-svg" style="max-height:3.3rem" viewBox="0 0 180 52" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function weeklyLoadBarsSvg() {
    const values = [1480, 1610, 1590, 1727, 1617];
    const max = 2100; const width = 320; const height = 120;
    const w = (width - 20) / values.length;
    const bars = values.map((v, i) => {
      const h = (v / max) * 78;
      return `<rect x="${10 + i * w + 5}" y="${94 - h}" width="${w - 10}" height="${h}" rx="3" fill="${i === 3 ? 'var(--accent)' : 'var(--surface-3)'}"/>`;
    }).join('');
    const labels = ['W1', 'W2', 'W3', 'Last week', '4-wk avg'].map((l, i) => `<text x="${10 + i * w + w / 2}" y="112" text-anchor="middle" font-size="9" fill="var(--text-3)">${l}</text>`).join('');
    return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Weekly rated load: 1,480, 1,610, 1,590, 1,727 last week, 1,617 four-week average.">${bars}${labels}</svg>`;
  }
  function barcodeSvg() {
    const pattern = '11010010110100101101001011010010110100101101001011010010110100101101001011010010110100101';
    let x = 10; let rects = '';
    for (let i = 0; i < pattern.length; i++) {
      const bar = pattern[i] === '1';
      const w = bar ? 2 : 1; const gap = 1;
      if (bar) rects += `<rect x="${x}" y="10" width="${w}" height="54" fill="#dcebe5"/>`;
      x += w + gap;
    }
    return `<svg class="barcode-svg" viewBox="0 0 230 74" aria-hidden="true">${rects}</svg>`;
  }
  function qrSvg(seed) {
    const size = 19; const cell = 4; let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    let rects = '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const corner = (x < 5 && y < 5) || (x > size - 6 && y < 5) || (x < 5 && y > size - 6);
        let on;
        if (corner) {
          const lx = x < 5 ? x : x - (size - 5); const ly = y < 5 ? y : y - (size - 5);
          on = lx === 0 || lx === 4 || ly === 0 || ly === 4 || (lx >= 2 && lx <= 2 && ly >= 2 && ly <= 2);
        } else {
          hash = (hash * 1103515245 + 12345) & 0x7fffffff;
          on = ((hash >> 8) & 3) === 0;
        }
        if (on) rects += `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="currentColor"/>`;
      }
    }
    return `<svg viewBox="0 0 ${size * cell} ${size * cell}" role="img" aria-label="Synthetic pairing code preview — not a real pairing code"><g color="var(--text)">${rects}</g></svg>`;
  }

  // ---- Launcher icon previews (synthetic, no real asset copied) ------------
  const LAUNCHER_STYLES = {
    original: { bg: 'linear-gradient(145deg,#173f36,#0d211d)', glyph: '<path d="M9 24 20 8l11 16z" fill="#f3f2ed" opacity=".92"/><circle cx="20" cy="10" r="3" fill="#9fe4cf"/>' },
    studio: { bg: 'linear-gradient(145deg,#1b4e43,#0f2b25)', glyph: '<rect x="8" y="8" width="24" height="24" rx="8" fill="none" stroke="#f3f2ed" stroke-width="2.5"/><path d="M13 20h14M20 13v14" stroke="#9fe4cf" stroke-width="2.5" stroke-linecap="round"/>' },
    midnight: { bg: 'linear-gradient(145deg,#162033,#0a0f1a)', glyph: '<circle cx="20" cy="20" r="10" fill="none" stroke="#38bdf8" stroke-width="2.5"/><path d="M20 10v20" stroke="#f1f5f9" stroke-width="2.2" stroke-linecap="round"/>' },
    arctic: { bg: 'linear-gradient(145deg,#e6f4ff,#b8dcf5)', glyph: '<path d="M20 8v24M9 14l22 12M31 14 9 26" stroke="#12293d" stroke-width="2.4" stroke-linecap="round"/>' },
    'signature-teal': { bg: 'linear-gradient(145deg,#3dd6b4,#157b68)', glyph: '<path d="M12 27V13M28 27V13M12 20h16" stroke="#0c231e" stroke-width="3" stroke-linecap="round"/>' },
    stealth: { bg: 'linear-gradient(145deg,#141716,#050606)', glyph: '<path d="M20 8 31 28H9z" fill="none" stroke="#9a9f9c" stroke-width="2.4"/>' },
    christmas: { bg: 'linear-gradient(145deg,#7f1d2d,#1f5138)', glyph: '<path d="M20 7 30 23h-6l5 8H11l5-8h-6z" fill="#f3f2ed"/><circle cx="20" cy="7" r="2.2" fill="#f1cc70"/>' },
    halloween: { bg: 'linear-gradient(145deg,#5a2c13,#2a1530)', glyph: '<path d="M20 9c6 0 10 4 10 10s-4 10-10 10-10-4-10-10 4-10 10-10z" fill="none" stroke="#f1bd55" stroke-width="2.5"/><path d="M15 20h2M23 20h2M16 26c2.5 1.4 5.5 1.4 8 0" stroke="#f1bd55" stroke-width="2" stroke-linecap="round"/>' }
  };
  function launcherTile(id) {
    const style = LAUNCHER_STYLES[id] || LAUNCHER_STYLES.studio;
    const glyph = style.glyph.startsWith('<') ? style.glyph : `<span>${style.glyph}</span>`;
    return `<span class="launcher-preview" style="background:${style.bg}" aria-hidden="true"><svg viewBox="0 0 40 40" width="100%" height="100%">${glyph}</svg></span>`;
  }

  // ---- Shared UI fragments -------------------------------------------------
  function mobileDock(active = 'home') {
    const five = state.navMode !== 'four';
    const tabs = five
      ? [
          { id: 'home', label: 'Home', icon: 'home', href: '#/home' },
          { id: 'train', label: 'Train', icon: 'train', preserved: true },
          { id: 'history', label: 'History', icon: 'history', href: '#/history' },
          { id: 'analytics', label: 'Analytics', icon: 'progress', preserved: true },
          { id: 'plans', label: 'Plans', icon: 'plans', preserved: true }
        ]
      : [
          { id: 'home', label: 'Home', icon: 'home', href: '#/home' },
          { id: 'train', label: 'Train', icon: 'train', preserved: true },
          { id: 'analytics', label: 'Analytics', icon: 'progress', preserved: true },
          { id: 'plans', label: 'Plans', icon: 'plans', preserved: true }
        ];
    return `<nav class="dock ${five ? 'dock--five' : 'dock--four'}" aria-label="Primary">${tabs.map((t) => t.href
      ? `<a href="${t.href}" class="${active === t.id ? 'is-active' : ''}" ${active === t.id ? 'aria-current="page"' : ''}>${icon(t.icon)}<span>${t.label}</span></a>`
      : `<button type="button" data-action="preserved" data-name="${t.label}">${icon(t.icon)}<span>${t.label}</span></button>`).join('')}</nav>`;
  }
  function historyQuickLink() {
    return state.navMode === 'four'
      ? `<a class="icon-btn" href="#/history" aria-label="History">${icon('history')}</a>`
      : '';
  }
  function mobileShell(content, { dock = true, active = 'home' } = {}) {
    return `<div class="mobile-app${dock ? '' : ' no-dock'}">${content}</div>${dock ? mobileDock(active) : ''}`;
  }
  function subpageHead(backHref, backLabel, title, right = '') {
    return `<header class="subpage-head">
      <div class="row between wrap">
        <a class="back-link" href="${backHref}">${icon('chevronLeft', 'icon-sm')}${esc(backLabel)}</a>
        ${right}
      </div>
      <h1>${esc(title)}</h1>
    </header>`;
  }
  function foodSubnav(active) {
    const tabs = [
      { id: 'diary', label: 'Diary', href: '#/food' },
      { id: 'search', label: 'Search', href: '#/food-search' },
      { id: 'recipe', label: 'Recipes', href: '#/recipe' },
      { id: 'insights', label: 'Insights', href: '#/nutrition-analytics' }
    ];
    return `<nav class="subnav" aria-label="Food sections">${tabs.map((t) => `<a href="${t.href}" class="${active === t.id ? 'is-active' : ''}">${t.label}</a>`).join('')}</nav>`;
  }
  function desktopSidebar(active) {
    const main = [
      { id: 'desktop', label: 'Dashboard', icon: 'home', href: '#/desktop' },
      { id: 'calendar', label: 'Calendar', icon: 'calendar', href: '#/calendar' },
      { id: 'editor', label: 'Plan editor', icon: 'edit', href: '#/editor' },
      { id: 'history', label: 'History', icon: 'history', href: '#/history' }
    ];
    const fuel = [
      { id: 'desktop-food', label: 'Food diary', icon: 'utensils', href: '#/desktop-food' },
      { id: 'nutrition-analytics', label: 'Nutrition insights', icon: 'progress', href: '#/nutrition-analytics' },
      { id: 'recipe', label: 'Recipes', icon: 'book', href: '#/recipe' }
    ];
    const coach = [
      { id: 'coaching', label: 'Daily coaching', icon: 'sparkle', href: '#/coaching' },
      { id: 'weekly-review', label: 'Weekly review', icon: 'calendar', href: '#/weekly-review' }
    ];
    const link = (item) => item.href
      ? `<a class="side-link${active === item.id ? ' is-active' : ''}" href="${item.href}" ${active === item.id ? 'aria-current="page"' : ''}>${icon(item.icon, 'icon-sm')}<span>${item.label}</span></a>`
      : `<button type="button" class="side-link" data-action="preserved" data-name="${item.label}">${icon(item.icon, 'icon-sm')}<span>${item.label}</span></button>`;
    return `<aside class="desk-sidebar" aria-label="Desktop navigation">
      <div class="desk-brand"><div class="wordmark">open<span>Hybrid</span></div><span class="chip">0.43</span></div>
      <div class="side-group"><span class="eyebrow side-label">Train</span>${main.map(link).join('')}</div>
      <div class="side-group"><span class="eyebrow side-label">Fuel</span>${fuel.map(link).join('')}</div>
      <div class="side-group"><span class="eyebrow side-label">Coach</span>${coach.map(link).join('')}</div>
      <div class="side-group"><span class="eyebrow side-label">Explore</span>${[
        { id: 'navigation', label: 'Navigation concepts', icon: 'plans', href: '#/navigation' },
        { id: 'alternatives', label: 'Design alternatives', icon: 'palette', href: '#/alternatives' }
      ].map(link).join('')}</div>
      <div class="side-spacer"></div>
      <div class="side-foot">
        <a class="side-status" href="#/sync"><strong><span class="dot"></span>Synced with home server</strong><span>${D.sync.serverHost} · ${state.syncToast || '2 min ago'}</span></a>
        <a class="side-link${active === 'server' ? ' is-active' : ''}" href="#/server">${icon('server', 'icon-sm')}<span>Server setup</span></a>
        <a class="side-link${active === 'sync' ? ' is-active' : ''}" href="#/sync">${icon('shield', 'icon-sm')}<span>${active === 'conflicts' ? 'Sync & conflicts' : 'Sync & devices'}</span></a>
      </div>
    </aside>`;
  }
  function desktopShell({ active, eyebrow, title, actions = '', content, footer = true }) {
    return `<div class="desk-app">
      ${desktopSidebar(active)}
      <div class="desk-main">
        <header class="desk-topbar">
          <div class="mobile-topbar-brand row">
            <a class="wordmark mobile-topbar-wordmark" href="#/desktop">open<span>Hybrid</span></a>
            <span class="chip">Prototype</span>
          </div>
          <div class="desk-topbar-left">
            <span class="eyebrow">${esc(eyebrow)}</span>
            <h1>${esc(title)}</h1>
          </div>
          <div class="desk-topbar-right">
            <span class="chip">${esc(todayLabel)}</span>
            ${actions}
            <a class="sync-inline" href="#/sync"><span class="dot"></span>Synced 09:38</a>
            <span class="launcher-preview" style="width:2rem;height:2rem;border-radius:50%;background:#1b4e43;font-size:.62rem" aria-label="Synthetic athlete AC">AC</span>
          </div>
        </header>
        <main class="desk-content">${content}</main>
        ${footer ? `<div class="desk-footer-note">OpenHybrid 0.43.0 · isolated M0 design prototype · synthetic data only · not production UI</div>` : ''}
      </div>
    </div>`;
  }
  function macroRow(label, value, target, unit, cls) {
    return `<div class="macro-row">
      <span class="label">${label}</span>
      <div class="progress ${cls}"><span style="width:${pct(value, target).toFixed(1)}%"></span></div>
      <span class="val">${fmt(value)} / ${fmt(target)}${unit}</span>
    </div>`;
  }
  function energyToggle() {
    return `<div class="energy-toggle" role="group" aria-label="Energy unit">
      <button type="button" class="${state.energyUnit === 'kcal' ? 'is-selected' : ''}" data-action="set-energy-unit" data-unit="kcal" aria-pressed="${state.energyUnit === 'kcal'}">kcal</button>
      <button type="button" class="${state.energyUnit === 'kJ' ? 'is-selected' : ''}" data-action="set-energy-unit" data-unit="kJ" aria-pressed="${state.energyUnit === 'kJ'}">kJ</button>
    </div>`;
  }

  // =========================================================================
  // SCREEN: 1 — Refined personalised mobile Home
  // =========================================================================
  function homeScreen() {
    const totals = diaryTotals();
    const remaining = Math.max(0, state.diary.targets.kcal - totals.kcal);
    const proteinLeft = Math.max(0, state.diary.targets.protein - totals.protein);
    const weekDays = D.home.week.map((d) => `<button type="button" class="week-day ${d.state === 'today' ? 'is-today' : ''}" data-action="day-detail" data-day="${esc(d.day)}" aria-label="${d.day} ${d.date}: ${esc(d.label)}">
      <span class="d">${d.day}</span><span class="n">${d.date}</span><span class="l">${esc(d.label)}</span></button>`).join('');
    return mobileShell(`
      <header class="app-head">
        <div class="wordmark">open<span>Hybrid</span></div>
        <div class="head-actions">
          ${historyQuickLink()}
          <a class="sync-btn" href="#/sync" aria-label="Sync status: synced 2 minutes ago"><span class="dot" aria-hidden="true"></span>Synced</a>
          <a class="icon-btn" href="#/appearance" aria-label="Appearance and personalisation">${icon('settings')}</a>
        </div>
      </header>
      <main class="mobile-content">
        <section class="greeting-row">
          <div><p class="eyebrow">${esc(D.home.dateLabel)}</p><h1>${esc(D.home.greeting)}</h1></div>
          <span class="chip">${esc(D.home.status)}</span>
        </section>

        <section class="card today-card" aria-labelledby="todayTitle">
          <div class="today-top"><span class="eyebrow">Today · Strength</span><span class="chip strength"><span class="dot"></span>Planned</span><span class="chip">60 min</span></div>
          <h2 id="todayTitle">${esc(D.home.workoutTitle)}</h2>
          <p class="sub">${esc(D.home.workoutMeta)}</p>
          <div class="today-actions">
            <button type="button" class="btn primary" data-action="preserved" data-name="Active workout cockpit">Start workout</button>
            <a class="btn ghost" href="#/editor">Preview plan</a>
          </div>
        </section>

        <section class="card readiness-card" aria-label="Readiness">
          ${ringSvg(D.home.readiness.score)}
          <div class="grow">
            <p class="eyebrow">Readiness · ${esc(D.home.readiness.confidence)} confidence</p>
            <h3 style="font-size:1rem;margin:.1rem 0 .2rem">${esc(D.home.readiness.label)}</h3>
            <p class="muted" style="font-size:.72rem">${esc(D.home.readiness.signals)}</p>
            <p class="faint" style="font-size:.66rem;margin-top:.25rem">${esc(D.home.readiness.confidenceNote)}</p>
            <p class="faint" style="font-size:.66rem;margin-top:.2rem">Limiting signal: ${esc(D.home.readiness.limiting)} · ${esc(D.home.readiness.baselineLabel)} · latest HRV ${esc(D.home.readiness.latest.hrv.value)} (${esc(D.home.readiness.latest.hrv.date)})</p>
          </div>
        </section>

        <section class="card week-rail" aria-label="This week">
          <div class="row between" style="padding:0 .15rem .5rem"><h3 style="font-size:.86rem">This week</h3><span class="faint" style="font-size:.66rem">4–10 January · Week 4</span></div>
          <div class="week-days">${weekDays}</div>
        </section>

        <section class="card fuel-card" aria-labelledby="fuelTitle">
          <div class="card-title-row">
            <div class="row"><span class="list-icon">${icon('utensils', 'icon-sm')}</span><div><p class="eyebrow">Fuel · ${esc(D.home.fuel.loggedMeals)}</p><h3 id="fuelTitle">Nutrition today</h3></div></div>
            <a class="btn quiet small" href="#/food">Open diary</a>
          </div>
          <div class="fuel-main"><strong class="num">${energyText(remaining, state.energyUnit)}</strong><span class="muted" style="font-size:.7rem">remaining of ${energyText(state.diary.targets.kcal, state.energyUnit)}</span></div>
          <div class="stack tight">
            <div class="macro-line"><span>Protein</span><div class="progress protein"><span style="width:${pct(totals.protein, state.diary.targets.protein).toFixed(1)}%"></span></div><span class="num">${proteinLeft} g left</span></div>
            <div class="macro-line"><span>Carbs</span><div class="progress carbs"><span style="width:${pct(totals.carbs, state.diary.targets.carbs).toFixed(1)}%"></span></div><span class="num">${Math.max(0, state.diary.targets.carbs - totals.carbs)} g left</span></div>
            <div class="macro-line"><span>Fat</span><div class="progress fat"><span style="width:${pct(totals.fat, state.diary.targets.fat).toFixed(1)}%"></span></div><span class="num">${Math.max(0, state.diary.targets.fat - totals.fat)} g left</span></div>
          </div>
          <div class="row wrap" style="margin-top:.7rem">
            <a class="btn primary small" href="#/food">${icon('plus', 'icon-sm')}Log food</a>
            <a class="btn quiet small" href="#/nutrition-analytics">Insights</a>
            <span class="faint" style="font-size:.64rem">Optional module · hide in Settings</span>
          </div>
        </section>

        <section class="card coach-card" aria-labelledby="coachTitle">
          <div class="card-title-row"><span class="eyebrow">Coach · Today</span><span class="chip accent">${esc(D.coaching.primary.confidence)} confidence</span></div>
          <h3 id="coachTitle" style="font-size:1rem;margin:.35rem 0 .25rem">${esc(D.coaching.primary.title)}</h3>
          <p class="muted" style="font-size:.74rem">${esc(D.home.coachNote)}</p>
          <div class="row wrap" style="margin-top:.65rem">
            <a class="btn small" href="#/coaching">Open coaching</a>
            <a class="btn ghost small" href="#/weekly-review">Weekly review</a>
          </div>
        </section>

        <section aria-label="Quick actions" class="quick-grid">
          ${D.home.quickActions.map((a) => a.id === 'log-food'
            ? `<a class="quick-btn" href="#/food">${icon(a.icon)}<span>${esc(a.label)}</span></a>`
            : `<button type="button" class="quick-btn" data-action="preserved" data-name="${esc(a.label)}">${icon(a.icon)}<span>${esc(a.label)}</span></button>`).join('')}
        </section>

        <section class="card" aria-labelledby="perfTitle">
          <div class="card-title-row"><h3 id="perfTitle" style="font-size:.88rem">Weekly performance</h3><a class="btn ghost small" href="#/navigation">Customise</a></div>
          <div class="metric-strip" style="margin-top:.55rem">
            ${D.home.metrics.map((m) => `<div class="metric-cell"><span>${esc(m.label)}</span><strong>${esc(m.value)}</strong><span>${esc(m.delta)}</span></div>`).join('')}
          </div>
        </section>

        <p class="faint" style="font-size:.62rem;text-align:center;padding:.25rem 0 .5rem">Studio dark · synthetic athlete · no network requests</p>
      </main>
    `, { dock: true, active: 'home' });
  }

  // =========================================================================
  // SCREEN: 2 — Home with personal photographic background
  // =========================================================================
  const PHOTO_VARIANTS = [
    { name: 'Dawn ridge', filter: 'none', pos: '50% 45%', label: 'Synthetic fixture' },
    { name: 'Cool alpine', filter: 'saturate(.72) hue-rotate(168deg) brightness(.92)', pos: '62% 40%', label: 'Synthetic fixture' },
    { name: 'Warm valley', filter: 'saturate(1.08) hue-rotate(-18deg) brightness(1.04)', pos: '38% 52%', label: 'Synthetic fixture' }
  ];
  function homePhotoScreen() {
    const p = state.photo;
    const variant = PHOTO_VARIANTS[p.variant] || PHOTO_VARIANTS[0];
    const heroStyle = `--photo-dim:${(p.dim / 100).toFixed(2)};--photo-top:${Math.max(0.25, p.dim / 100 - 0.12).toFixed(2)};--photo-blur:${p.blur}px;--photo-pos:${p.focusX}% ${p.focusY}%;--photo-image:url(assets/synthetic-backdrop.svg)`;
    const hero = p.enabled ? `
      <section class="photo-hero" style="${heroStyle}" aria-label="Home with personal background">
        <div class="photo-bg" aria-hidden="true" style="filter:${variant.filter} blur(${p.blur}px)"></div>
        <div class="photo-scrim" aria-hidden="true"></div>
        <header class="app-head">
          <div class="wordmark">open<span>Hybrid</span></div>
          <div class="head-actions">
            <a class="sync-btn" href="#/sync" aria-label="Sync status"><span class="dot" aria-hidden="true"></span>Synced</a>
            <a class="icon-btn" href="#/appearance" aria-label="Appearance">${icon('settings')}</a>
          </div>
        </header>
        <div class="greeting-row"><div><p class="eyebrow">${esc(D.home.dateLabel)}</p><h1>${esc(D.home.greeting)}</h1></div></div>
        <section class="card today-card" aria-labelledby="photoTodayTitle">
          <div class="today-top"><span class="eyebrow">Today · Strength</span><span class="chip strength"><span class="dot"></span>Planned</span></div>
          <h2 id="photoTodayTitle">Upper A</h2>
          <p class="sub">Bench Press · Barbell Row · Overhead Press · Incline DB Press</p>
          <div class="today-actions">
            <button type="button" class="btn primary" data-action="preserved" data-name="Active workout cockpit">Start workout</button>
            <a class="btn ghost" href="#/editor">Preview</a>
          </div>
        </section>
      </section>` : `
      <header class="app-head">
        <div class="wordmark">open<span>Hybrid</span></div>
        <div class="head-actions">${historyQuickLink()}<a class="sync-btn" href="#/sync"><span class="dot"></span>Synced</a><a class="icon-btn" href="#/appearance" aria-label="Appearance">${icon('settings')}</a></div>
      </header>
      <div class="mobile-content">
        <section class="card today-card"><p class="eyebrow">Background removed</p><h2 style="font-size:1.5rem">Studio surface restored</h2><p class="sub">The stock Studio surface is back. Your photo was removed only after confirmation in the production app.</p><div class="today-actions"><button class="btn primary" data-action="restore-photo">Restore background</button></div></section>
      </div>`;
    return mobileShell(`
      ${hero}
      <main class="mobile-content" style="${p.enabled ? 'margin-top:-.35rem' : ''}">
        <section class="card photo-controls" aria-labelledby="bgControlTitle">
          <div class="card-title-row"><div><p class="eyebrow">Home background</p><h3 id="bgControlTitle">Adjust the hero photo</h3></div><span class="chip">${p.enabled ? 'On' : 'Off'}</span></div>
          <div class="stack tight">
            <div class="slider-row"><label for="photoDim">Dimming</label><output id="photoDimOut">${p.dim}%</output><input id="photoDim" type="range" min="20" max="85" value="${p.dim}" data-input="photo-dim"></div>
            <div class="slider-row"><label for="photoBlur">Blur</label><output id="photoBlurOut">${p.blur} px</output><input id="photoBlur" type="range" min="0" max="12" value="${p.blur}" data-input="photo-blur"></div>
            <div class="slider-row"><label for="photoX">Horizontal focus</label><output id="photoXOut">${p.focusX}%</output><input id="photoX" type="range" min="0" max="100" value="${p.focusX}" data-input="photo-x"></div>
            <div class="slider-row"><label for="photoY">Vertical focus</label><output id="photoYOut">${p.focusY}%</output><input id="photoY" type="range" min="0" max="100" value="${p.focusY}" data-input="photo-y"></div>
          </div>
          <div class="row wrap">
            <button type="button" class="btn primary small" data-action="open-photo-picker">${icon('image', 'icon-sm')}Choose photo</button>
            <button type="button" class="btn quiet small" data-action="toggle-photo">${p.enabled ? 'Remove photo' : 'Show photo'}</button>
            <button type="button" class="btn ghost small" data-action="restore-photo">Restore default</button>
          </div>
          <p class="faint" style="font-size:.64rem">Text contrast checked against the chosen dimming (minimum 4.5:1). Photo stays on this device, EXIF removed, max 2048 px; optional backup only. Current: <strong>${esc(variant.name)}</strong> · synthetic fixture.</p>
        </section>

        <section class="card readiness-card">
          ${ringSvg(D.home.readiness.score)}
          <div class="grow"><p class="eyebrow">Readiness · Medium confidence</p><h3 style="font-size:1rem;margin:.1rem 0 .2rem">Ready to train</h3><p class="muted" style="font-size:.72rem">${esc(D.home.readiness.signals)}</p><p class="faint" style="font-size:.66rem">${esc(D.home.readiness.confidenceNote)}</p></div>
        </section>

        <section class="card fuel-card">
          <div class="card-title-row"><div><p class="eyebrow">Fuel</p><h3>1,449 kcal remaining</h3></div><a class="btn quiet small" href="#/food">Log food</a></div>
          <div class="macro-line" style="margin-top:.55rem"><span>Protein</span><div class="progress protein"><span style="width:58%"></span></div><span class="num">92 g left</span></div>
        </section>
      </main>
    `, { dock: true, active: 'home' }) + (state.sheet === 'photo-picker' ? photoPickerSheet() : '');
  }
  function photoPickerSheet() {
    return `<div class="sheet-backdrop" data-action="close-sheet" role="presentation">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="photoPickerTitle">
        <div class="row between" style="margin-bottom:.6rem"><h2 id="photoPickerTitle" style="font-size:1.05rem">Choose a background</h2><button type="button" class="icon-btn" data-action="close-sheet" aria-label="Close">${icon('x')}</button></div>
        <p class="muted" style="font-size:.72rem;margin-bottom:.65rem">Production opens the device photo picker, lets you crop and scale, strips metadata before storing a resized copy in IndexedDB. These are local synthetic fixtures only.</p>
        <div class="photo-picker-grid">
          ${PHOTO_VARIANTS.map((v, i) => `<button type="button" class="${state.photo.variant === i ? 'is-selected' : ''}" data-action="pick-photo" data-index="${i}">
            <div class="photo-thumb" style="background-image:url('assets/synthetic-backdrop.svg');background-position:${v.pos};filter:${v.filter}"></div>
            <span>${esc(v.name)} · ${esc(v.label)}</span>
          </button>`).join('')}
        </div>
        <div class="row wrap" style="margin-top:.8rem"><button type="button" class="btn quiet" data-action="close-sheet">Cancel</button><button type="button" class="btn primary" data-action="close-sheet">Keep selected</button></div>
      </div>
    </div>`;
  }

  // =========================================================================
  // SCREEN: 3 — Desktop athlete dashboard
  // =========================================================================
  function desktopDashboardScreen() {
    const totals = diaryTotals();
    const remaining = Math.max(0, state.diary.targets.kcal - totals.kcal);
    const weekItems = D.weekDays.map((d) => `<button type="button" class="desk-week-day ${d.isToday ? 'is-today' : ''}" data-action="day-detail" data-day="${esc(d.weekday)}">
      <span class="d">${d.weekday}</span><span class="n">${d.dayNum}</span>
      ${d.items.map((item) => `<span class="desk-week-item ${item.domain}">${esc(item.title)} · ${esc(item.duration)}</span>`).join('')}
    </button>`).join('');
    const content = `
      <div class="grid-12">
        <section class="span-8 hero-decision" aria-labelledby="dashTodayTitle">
          <div class="row wrap"><span class="eyebrow">Today · Strength · Week 4 Build</span><span class="chip strength"><span class="dot"></span>Planned</span></div>
          <h2 id="dashTodayTitle">Upper A</h2>
          <p class="lede">Bench Press · Barbell Row · Overhead Press · Incline Dumbbell Press. 60 minutes planned. Today’s suggestions are waiting in Coach — nothing has changed your plan.</p>
          <div class="hero-actions">
            <button type="button" class="btn primary" data-action="preserved" data-name="Active workout cockpit">${icon('play', 'icon-sm')}Start workout</button>
            <a class="btn quiet" href="#/calendar">Open calendar</a>
            <a class="btn ghost" href="#/coaching">Review coaching</a>
          </div>
          <div class="row wrap" style="margin-top:.25rem">
            <span class="chip">60 min</span><span class="chip">4 exercises</span><span class="chip">Bench 4×5 @ 82.5 kg</span>
          </div>
        </section>

        <section class="span-4 panel" aria-label="Readiness">
          <div class="panel-head"><div><p class="eyebrow">Readiness</p><h2>Ready to train</h2><p class="sub">Medium confidence · 28-day baseline</p></div><span class="chip warn">1 gap</span></div>
          <div class="row readiness-panel-row" style="align-items:center;gap:.8rem;flex-wrap:wrap">
            ${ringSvg(D.home.readiness.score)}
            <div class="grow stack tight">
              <div class="detail-kv"><span>Sleep · last night</span><strong>7 h 42 m</strong></div>
              <div class="detail-kv"><span>Resting HR · today</span><strong>52 bpm</strong></div>
              <div class="detail-kv"><span>HRV · today</span><strong>Not recorded</strong></div>
              <div class="detail-kv"><span>Latest HRV · 3 Jan</span><strong>61 ms</strong></div>
              <div class="detail-kv"><span>28-day baseline</span><strong>Sleep 7 h 32 m · RHR 54 · HRV 58 ms</strong></div>
              <div class="detail-kv"><span>7-day rolling</span><strong>HRV 59 ms · 6 of 7 days</strong></div>
              <div class="detail-kv"><span>Missing today</span><strong>HRV</strong></div>
            </div>
          </div>
          <p class="faint" style="font-size:.66rem;margin-top:.55rem">Limiting signal: hard session 16 h ago. Medium confidence because today’s HRV is missing; the score uses latest available HRV (3 Jan), never a fabricated today reading.</p>
        </section>

        <section class="span-8 panel" aria-labelledby="dashWeekTitle">
          <div class="panel-head"><div><p class="eyebrow">4–10 January · Week 4</p><h2 id="dashWeekTitle">Training week</h2><p class="sub">4 planned sessions · 2 optional recovery days · 1 rest day</p></div><a class="btn quiet small" href="#/calendar">Full calendar</a></div>
          <div class="desk-week-strip">${weekItems}</div>
        </section>

        <section class="span-4 panel" aria-labelledby="dashFuelTitle">
          <div class="panel-head"><div><p class="eyebrow">Fuel · 3 of 4 meals</p><h2 id="dashFuelTitle">Nutrition today</h2></div><a class="btn quiet small" href="#/desktop-food">Diary</a></div>
          <div class="fuel-mini">
            <div class="fuel-numbers"><strong class="num">${energyText(remaining, state.energyUnit)}</strong><span class="muted" style="font-size:.7rem">remaining</span></div>
            <div class="progress"><span style="width:${pct(totals.kcal, state.diary.targets.kcal).toFixed(1)}%"></span></div>
            <div class="macro-line"><span>Protein</span><div class="progress protein"><span style="width:${pct(totals.protein, state.diary.targets.protein).toFixed(1)}%"></span></div><span class="num">${totals.protein} / ${state.diary.targets.protein} g</span></div>
            <div class="macro-line"><span>Carbs</span><div class="progress carbs"><span style="width:${pct(totals.carbs, state.diary.targets.carbs).toFixed(1)}%"></span></div><span class="num">${totals.carbs} / ${state.diary.targets.carbs} g</span></div>
            <div class="macro-line"><span>Fat</span><div class="progress fat"><span style="width:${pct(totals.fat, state.diary.targets.fat).toFixed(1)}%"></span></div><span class="num">${totals.fat} / ${state.diary.targets.fat} g</span></div>
            <p class="faint" style="font-size:.64rem">Dinner not logged yet · optional module</p>
          </div>
        </section>

        <section class="span-5 panel" aria-labelledby="dashStrengthTitle">
          <div class="panel-head"><div><p class="eyebrow">Strength · 8 weeks</p><h2 id="dashStrengthTitle">Bench estimated 1RM</h2><p class="sub">Estimated · Epley · E1RM 96.3 kg</p></div><span class="chip good">+3.2%</span></div>
          ${sparkSvg([87.5, 89, 90.5, 91, 92.3, 93.3, 94.5, 96.3], 'var(--domain-strength)')}
          <div class="detail-kv" style="margin-top:.4rem"><span>Last session</span><strong>4 × 5 @ 82.5 kg · RPE 8</strong></div>
          <div class="detail-kv"><span>Next rule</span><strong>Add one rep on final set</strong></div>
        </section>

        <section class="span-4 panel" aria-labelledby="dashLoadTitle">
          <div class="panel-head"><div><p class="eyebrow">Last 7 days</p><h2 id="dashLoadTitle">Training load</h2></div><span class="chip">Rated · 4 of 4</span></div>
          <div class="stat-row">
            <div class="stat"><span>Rated load</span><strong>1,727</strong><small>sRPE · +7% vs 4-week avg</small></div>
            <div class="stat"><span>Training time</span><strong>3 h 28 m</strong><small>4 recorded sessions</small></div>
          </div>
          <div class="stack tight" style="margin-top:.6rem">
            <div class="macro-line"><span>Strength</span><div class="progress protein"><span style="width:55%"></span></div><span class="val">936</span></div>
            <div class="macro-line"><span>Running</span><div class="progress carbs"><span style="width:25%"></span></div><span class="val">431</span></div>
            <div class="macro-line"><span>Conditioning</span><div class="progress"><span style="width:21%"></span></div><span class="val">360</span></div>
          </div>
          <p class="faint" style="font-size:.64rem;margin-top:.45rem">Modality-separated. Motorised sport stays separate. Unrated sessions are not counted as zero.</p>
        </section>

        <section class="span-3 panel" aria-labelledby="dashBodyTitle">
          <div class="panel-head"><div><p class="eyebrow">30 days</p><h2 id="dashBodyTitle">Body weight</h2></div><span class="chip">18 weigh-ins</span></div>
          <div class="stat"><span>7-day average</span><strong>74.9 kg</strong><small>Down 0.6 kg over 30 days</small></div>
          ${sparkSvg(D.nutritionSeries.map((d) => d.weightKg).filter((v) => v != null))}
          <p class="faint" style="font-size:.64rem">Observed readings. Goal 73.0 kg · −0.3 kg/week. No tissue-change prediction.</p>
        </section>

        <section class="span-12 panel" aria-labelledby="dashNextTitle">
          <div class="panel-head"><div><p class="eyebrow">Quick actions</p><h2 id="dashNextTitle">What next?</h2></div></div>
          <div class="row wrap">
            <a class="btn" href="#/desktop-food">${icon('utensils', 'icon-sm')}Log food</a>
            <button class="btn" data-action="preserved" data-name="Weigh in">${icon('scale', 'icon-sm')}Weigh in</button>
            <a class="btn" href="#/weekly-review">${icon('sparkle', 'icon-sm')}Weekly review</a>
            <a class="btn" href="#/editor">${icon('edit', 'icon-sm')}Edit programme</a>
            <a class="btn quiet" href="#/sync">${icon('wifi', 'icon-sm')}Sync status · 3 pending</a>
          </div>
        </section>
      </div>`;
    return desktopShell({
      active: 'desktop', eyebrow: 'Monday 4 January · Week 4 of 8 · Build', title: 'Good morning, Avery',
      actions: `<button class="btn quiet small" data-action="preserved" data-name="New session">${icon('plus', 'icon-sm')}New session</button>`,
      content
    });
  }

  // =========================================================================
  // SCREEN: 4 — Desktop training calendar
  // =========================================================================
  function desktopCalendarScreen() {
    const selectedKey = state.calendarSelected || 'mon';
    const selectedDay = D.weekDays.find((d) => d.key === selectedKey) || D.weekDays[0];
    const filters = ['All', 'Strength', 'Endurance', 'Conditioning', 'Recovery'];
    const activeFilter = state.calendarFilter || 'All';
    const domainMatches = (domain) => activeFilter === 'All' || /^[A-Z]/.test(activeFilter) && (activeFilter === 'Strength' ? domain === 'strength' : activeFilter === 'Endurance' ? domain === 'endurance' : activeFilter === 'Conditioning' ? domain === 'conditioning' : domain === 'recovery');
    const columns = D.weekDays.map((day) => `<button type="button" class="cal-day ${day.key === selectedKey ? 'is-selected' : ''} ${day.isToday ? 'is-today' : ''}" data-action="select-day" data-day="${day.key}" aria-pressed="${day.key === selectedKey}" aria-label="${day.weekday} ${day.dayNum} January">
      <span class="cal-day-head"><span class="cal-day-name">${day.weekday}</span><span class="cal-day-num">${day.dayNum}</span></span>
      ${day.items.filter((item) => domainMatches(item.domain)).map((item) => `<span class="cal-session ${item.domain}">
        <span class="row between" style="align-items:flex-start"><strong>${esc(item.title)}</strong>${icon('grip', 'icon-sm cal-grip')}</span>
        <span>${esc(item.time)} · ${esc(item.duration)}</span>
        <span class="cal-domain">${esc(item.domain)} · ${esc(item.status)}</span>
      </span>`).join('')}
      ${day.items.filter((item) => domainMatches(item.domain)).length === 0 ? '<span class="faint" style="font-size:.62rem;padding:.25rem 0">Rest</span>' : ''}
    </button>`).join('');
    const dayDetail = selectedDay.items.map((item) => `<div class="side-detail" style="border:1px solid var(--divider);border-radius:12px;padding:.7rem;background:var(--surface-2)">
      <div class="row between"><span class="chip ${item.domain === 'strength' ? 'strength' : item.domain === 'endurance' ? 'endurance' : item.domain === 'recovery' ? 'recovery' : 'accent'}">${esc(item.type)}</span><span class="chip">${esc(item.status)}</span></div>
      <div><h3 style="font-size:.95rem">${esc(item.title)}</h3><p class="muted" style="font-size:.7rem">${esc(item.subtitle)} · ${esc(item.detail)}</p></div>
      <div><div class="detail-kv"><span>Time</span><strong>${esc(item.time)}</strong></div><div class="detail-kv"><span>Duration</span><strong>${esc(item.duration)}</strong></div><div class="detail-kv"><span>Load</span><strong>${esc(item.load)}</strong></div></div>
      <div class="row wrap"><button class="btn primary small" data-action="preserved" data-name="Open session">Open session</button><button class="btn quiet small" data-action="preserved" data-name="Move session">${icon('refresh', 'icon-sm')}Move</button><button class="btn ghost small" data-action="preserved" data-name="Copy session">Copy</button></div>
    </div>`).join('');
    const mini = '<div class="head"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>' +
      [28, 29, 30, 31, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n, i) => `<span class="${n === 4 ? 'today' : i >= 7 && i <= 13 ? 'has-plan' : ''}">${n}</span>`).join('');
    const content = `
      <div class="row wrap between" style="gap:.6rem">
        <div class="pill-tabs" role="group" aria-label="Calendar filters" style="max-width:36rem">
          ${filters.map((f) => `<button type="button" data-action="set-calendar-filter" data-filter="${f}" aria-pressed="${activeFilter === f}" class="${activeFilter === f ? 'is-selected' : ''}">${f}</button>`).join('')}
        </div>
        <div class="row wrap">
          <button class="btn quiet small" data-action="preserved" data-name="Previous week">${icon('chevronLeft', 'icon-sm')}Last week</button>
          <button class="btn quiet small" data-action="preserved" data-name="Next week">Next week${icon('chevronRight', 'icon-sm')}</button>
          <button class="btn primary small" data-action="preserved" data-name="Add session">${icon('plus', 'icon-sm')}Add session</button>
        </div>
      </div>
      <div class="calendar-layout">
        <section class="panel" aria-label="Training week 4–10 January 2027">
          <div class="panel-head"><div><p class="eyebrow">Week 4 · Build · 4–10 January 2027</p><h2>Hybrid Build · Block 2</h2><p class="sub">Drag sessions to reschedule, or use the accessible Move action. Saved plan history is preserved.</p></div><span class="chip">4 planned · 2 optional · 1 rest</span></div>
          <div class="cal-grid">${columns}</div>
        </section>
        <aside class="calendar-side">
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Day detail</p><h2>${selectedDay.weekday} ${selectedDay.dayNum} January</h2></div></div>
            <div class="stack">${dayDetail}</div>
          </section>
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">January 2027</p><h2 style="font-size:.88rem">Month overview</h2></div><a class="btn ghost small" href="#/editor">Edit plan</a></div>
            <div class="mini-month">${mini}</div>
            <div class="row wrap" style="margin-top:.6rem"><span class="chip strength"><span class="dot"></span>Strength</span><span class="chip endurance"><span class="dot"></span>Endurance</span><span class="chip accent"><span class="dot"></span>Conditioning</span><span class="chip recovery"><span class="dot"></span>Recovery</span></div>
          </section>
          <section class="panel" style="border-left:2px solid var(--accent)">
            <p class="eyebrow">Planning note</p>
            <p class="muted" style="font-size:.72rem;margin-top:.25rem">Thursday’s F45 class and Saturday’s long run both carry weekend load. Coach suggests keeping any extra aerobic work conversational.</p>
            <a class="btn quiet small" href="#/weekly-review" style="margin-top:.6rem">Open weekly review</a>
          </section>
        </aside>
      </div>`;
    return desktopShell({ active: 'calendar', eyebrow: 'Plan & schedule', title: 'Training calendar', actions: `<a class="btn quiet small" href="#/editor">${icon('edit', 'icon-sm')}Open editor</a>`, content });
  }

  // =========================================================================
  // SCREEN: 5 — Desktop workout / programme editor
  // =========================================================================
  function currentEditorExercises() {
    const key = `${state.editor.weekId}_${state.editor.day}`;
    if (state.editor.drafts[key]) return state.editor.drafts[key];
    const day = D.program.days[state.editor.weekId]?.[state.editor.day];
    return day ? day.exercises : [];
  }
  function editorScreen() {
    const { weekId } = state.editor;
    const dayKey = state.editor.day;
    const week = D.program.weeks.find((w) => w.id === weekId) || D.program.weeks[3];
    const dayData = weekId === 'w4' ? D.program.days.w4[dayKey] : null;
    const exercises = currentEditorExercises();
    const dayTitles = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
    const weekButtons = D.program.weeks.map((w) => `<button type="button" class="week-item ${w.id === weekId ? 'is-selected' : ''}" data-action="select-week" data-week="${w.id}" aria-pressed="${w.id === weekId}"><strong>${esc(w.label)}</strong><span class="phase">${esc(w.phase)}${w.active ? ' · current' : ''}</span></button>`).join('');
    const dayButtons = Object.entries(dayTitles).map(([key, label]) => {
      const day = weekId === 'w4' ? D.program.days.w4[key] : null;
      return `<button type="button" class="day-item ${key === dayKey ? 'is-selected' : ''}" data-action="select-editor-day" data-day="${key}" aria-pressed="${key === dayKey}"><strong>${label.slice(0, 3)}</strong><span>${day ? esc(day.title) : key === 'mon' ? 'Upper A' : '—'}</span></button>`;
    }).join('');
    const exerciseRows = exercises.length ? exercises.map((ex) => `<div class="exercise-row" data-exercise-id="${esc(ex.id)}">
        <span class="drag" aria-hidden="true">${icon('grip')}</span>
        <div class="grow"><div class="ex-name">${esc(ex.name)}</div><div class="ex-meta">${esc(ex.targetPercent)} · rest ${esc(ex.restSec)} s · RPE ${esc(ex.rpe)}${ex.note ? ' · ' + esc(ex.note) : ''}</div></div>
        <div class="fields-wrap">
          <div class="mini-field"><label>Sets</label><input type="number" min="1" max="10" value="${esc(ex.sets)}" data-input="edit-sets" data-id="${esc(ex.id)}" aria-label="${esc(ex.name)} sets"></div>
          <div class="mini-field"><label>Reps</label><input value="${esc(ex.reps)}" data-input="edit-reps" data-id="${esc(ex.id)}" aria-label="${esc(ex.name)} reps"></div>
          <div class="mini-field"><label>Target</label><input value="${esc(ex.targetLoad)}" data-input="edit-load" data-id="${esc(ex.id)}" aria-label="${esc(ex.name)} target load"></div>
        </div>
        <button type="button" class="remove" data-action="remove-exercise" data-id="${esc(ex.id)}" aria-label="Remove ${esc(ex.name)}">${icon('trash', 'icon-sm')}</button>
      </div>`).join('') : `<div class="banner info">${icon('info', 'icon-sm')}<span>This day has no strength exercises in the synthetic fixture. Select Monday to edit the Upper A set plan.</span></div>`;
    const isStrengthDay = exercises.length > 0 || (weekId === 'w4' && (dayKey === 'mon' || dayKey === 'tue' || dayKey === 'thu'));
    const content = `
      <div class="panel" style="padding:.8rem .95rem">
        <div class="editor-toolbar">
          <div class="row wrap"><span class="chip">${esc(D.program.name)}</span><span class="chip">${esc(week.label)} · ${esc(week.phase)}</span><span class="chip">Monday · ${esc(dayData ? dayData.title : 'Upper A')}</span><span id="editorStatusChip" class="chip ${state.editor.dirty ? 'warn' : 'good'}">${state.editor.dirty ? '<span class="unsaved-dot"></span>Unsaved draft' : `Saved ${esc(state.editor.savedAt)}`}</span></div>
          <div class="row wrap">
            <button class="btn quiet small" data-action="editor-reset">Discard draft</button>
            <button class="btn primary small" data-action="editor-save">${icon('check', 'icon-sm')}Save changes</button>
          </div>
        </div>
      </div>
      <div class="editor-layout">
        <section class="panel" aria-label="Programme weeks">
          <div class="panel-head"><div><p class="eyebrow">Plan → Week</p><h2 style="font-size:.85rem">8-week block</h2></div></div>
          <div class="week-list">${weekButtons}</div>
          <div class="progression-box" style="margin-top:.7rem">
            <strong>Progression</strong>
            <span>${esc(D.program.progression.style)} · ${esc(D.program.progression.rule)}</span>
            <span>${esc(D.program.progression.rounding)}</span>
          </div>
        </section>
        <section class="panel" aria-label="Week days">
          <div class="panel-head"><div><p class="eyebrow">Week → Day</p><h2 style="font-size:.85rem">${esc(week.label)}</h2></div></div>
          <div class="day-list">${dayButtons}</div>
          <p class="faint" style="font-size:.62rem;margin-top:.6rem">Day targets resolve through the canonical lift target and set-plan owners. Conditioning days keep their own fields.</p>
        </section>
        <section class="panel" aria-labelledby="editorDayTitle">
          <div class="panel-head">
            <div><p class="eyebrow">${dayTitles[dayKey]} · ${esc(week.label)}</p><h2 id="editorDayTitle">${dayData ? esc(dayData.title) : dayKey === 'mon' ? 'Upper A' : 'Day preview'}</h2><p class="sub">${dayData ? esc(dayData.focus) + ' · ' + esc(dayData.durationMin) + ' min planned' : 'Editing other weeks uses the same Plan → Week → Day structure; select Week 4 to edit the fixture.'}</p></div>
            <div class="row wrap"><span class="chip">${dayData ? esc(dayData.status) : 'preview'}</span></div>
          </div>
          ${weekId === 'w4' && isStrengthDay ? `
            <div class="stack">${exerciseRows}</div>
            <div class="row wrap" style="margin-top:.75rem">
              <select class="select" id="addExerciseSelect" aria-label="Choose an exercise to add" style="max-width:16rem">
                <option value="">Add exercise…</option>
                ${['Dumbbell Row', 'Face Pull', 'Cable Curl', 'Hammer Curl', 'Lateral Raise'].map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}
              </select>
              <button class="btn quiet small" data-action="add-exercise">${icon('plus', 'icon-sm')}Add</button>
              <button class="btn ghost small" data-action="preserved" data-name="Substitution picker">Substitute</button>
            </div>` : weekId === 'w4' ? `<div class="banner info">${icon('info', 'icon-sm')}<span>${dayData ? esc(dayData.title) : 'This day'} is a ${dayData ? dayData.focus : 'planned session'}. Use the same editor for duration, intensity and notes; no strength sets are defined.</span></div>` : `<div class="banner info">${icon('info', 'icon-sm')}<span>Week preview only. The plan editor uses the same layout for every week; Week 4 is the interactive fixture.</span></div>`}
          <hr class="flat-divider">
          <div class="progression-box"><strong>${esc(D.program.progression.guard)}</strong><span>Current target changes stay a draft until Save. Any active workout keeps its frozen snapshot, so editing the plan never rewrites sets already in progress.</span><div class="row wrap"><span class="chip">4 weeks until deload</span><span class="chip">Auto target suggestions off</span></div></div>
        </section>
      </div>`;
    return desktopShell({ active: 'editor', eyebrow: 'Plans · Plan → Week → Day', title: 'Workout & programme editor', actions: `<a class="btn quiet small" href="#/calendar">${icon('calendar', 'icon-sm')}Calendar</a>`, content });
  }

  // =========================================================================
  // SCREEN: 6 — Mobile nutrition diary
  // =========================================================================
  function mealCard(meal) {
    const kcal = mealTotals(meal);
    return `<section class="card meal-card" aria-labelledby="meal-${meal.id}">
      <div class="meal-head"><h3 id="meal-${meal.id}">${esc(meal.name)}</h3><span class="kcal">${state.energyUnit === 'kJ' ? `${fmt(kJ(kcal))} kJ` : `${fmt(kcal)} kcal`}</span></div>
      ${meal.entries.map((entry) => {
        const n = entryNutrition(entry);
        return `<div class="meal-entry">
          <div><div class="name">${esc(entry.name)}</div><div class="meta"><span>${esc(entry.servingLabel)}</span><span class="chip" style="font-size:.55rem;padding:.05rem .28rem">${esc(entry.source)}</span>${entry.source === 'Recipe' ? '<span class="faint" style="font-size:.58rem">snapshot preserved</span>' : ''}</div></div>
          <div class="row" style="gap:.1rem"><span class="entry-kcal">${state.energyUnit === 'kJ' ? `${fmt(kJ(n.kcal))} kJ` : `${fmt(n.kcal)} kcal`}</span><button type="button" class="entry-remove" data-action="remove-entry" data-meal="${meal.id}" data-entry="${entry.id}" aria-label="Remove ${esc(entry.name)}">${icon('x', 'icon-sm')}</button></div>
        </div>`;
      }).join('')}
      <button type="button" class="meal-add" data-action="open-search" data-meal="${meal.id}">${icon('plus', 'icon-sm')}Add food to ${esc(meal.name)}</button>
    </section>`;
  }
  function foodDiaryScreen() {
    const totals = diaryTotals();
    const targets = state.diary.targets;
    const remaining = Math.max(0, targets.kcal - totals.kcal);
    const waterPct = pct(state.diary.waterMl, targets.waterMl);
    const content = `
      ${subpageHead('#/home', 'Home', 'Food', energyToggle())}
      ${foodSubnav('diary')}
      <main class="mobile-content">
        <div class="row between wrap" style="padding:0 .1rem">
          <button type="button" class="btn quiet small" data-action="preserved" data-name="Previous day">${icon('chevronLeft', 'icon-sm')}Previous</button>
          <div style="text-align:center"><div class="eyebrow">Today</div><strong style="font-size:.82rem">Mon 4 January</strong></div>
          <button type="button" class="btn quiet small" data-action="preserved" data-name="Next day">Next${icon('chevronRight', 'icon-sm')}</button>
        </div>
        <section class="card" aria-labelledby="energySummaryTitle">
          <div class="card-title-row"><div><p class="eyebrow">Daily energy</p><h3 id="energySummaryTitle">${energyText(remaining, state.energyUnit)} remaining</h3></div><span class="chip">${esc(targets.goal)}</span></div>
          <p class="muted" style="font-size:.7rem;margin:.1rem 0 .45rem">${energyText(totals.kcal, state.energyUnit)} logged of ${energyText(targets.kcal, state.energyUnit)} target · training day</p>
          <div class="progress" style="height:.55rem"><span style="width:${pct(totals.kcal, targets.kcal).toFixed(1)}%"></span></div>
          <div class="macro-summary" style="margin-top:.7rem">
            ${macroRow('Protein', totals.protein, targets.protein, ' g', 'protein')}
            ${macroRow('Carbs', totals.carbs, targets.carbs, ' g', 'carbs')}
            ${macroRow('Fat', totals.fat, targets.fat, ' g', 'fat')}
            ${macroRow('Fibre', totals.fibre, targets.fibre, ' g', 'fibre')}
          </div>
          <div class="row wrap" style="margin-top:.6rem"><span class="chip">${esc(D.home.fuel.loggedMeals)}</span><span class="chip">Water ${(state.diary.waterMl / 1000).toFixed(1)} L</span><span class="chip info">Est. maintenance 2,520 kcal</span></div>
        </section>

        <div class="stack">${state.diary.meals.map(mealCard).join('')}</div>

        <section class="card" aria-labelledby="waterTitle">
          <div class="water-row">
            <div class="row"><span class="list-icon">${icon('droplet', 'icon-sm')}</span><div><p class="eyebrow">Water</p><h3 id="waterTitle" style="font-size:.88rem">${(state.diary.waterMl / 1000).toFixed(2)} of ${(targets.waterMl / 1000).toFixed(1)} L</h3></div></div>
            <div class="water-controls"><button type="button" data-action="water-minus" aria-label="Remove 250 ml">−</button><button type="button" data-action="water-plus" aria-label="Add 250 ml">+</button></div>
          </div>
          <div class="progress" style="margin-top:.5rem"><span style="width:${waterPct.toFixed(1)}%"></span></div>
        </section>

        <section aria-label="Diary quick actions">
          <div class="row wrap">
            <button class="btn small" data-action="open-search" data-meal="dinner">${icon('plus', 'icon-sm')}Add food</button>
            <button class="btn quiet small" data-action="quick-calories">Quick calories</button>
            <button class="btn quiet small" data-action="copy-day">${icon('copy', 'icon-sm')}Copy day</button>
            <button class="btn ghost small" data-action="preserved" data-name="Fasting">Fasting</button>
            <button class="btn ghost small" data-action="toggle-alcohol">Alcohol · off</button>
          </div>
        </section>

        <p class="faint" style="font-size:.62rem;line-height:1.45">${esc(D.diary.sourceNotice)} Values are stored as a snapshot at log time; changing a recipe never rewrites past diary entries.</p>
      </main>`;
    return mobileShell(content, { dock: false });
  }

  // =========================================================================
  // SCREEN: 7 — Food search & barcode scanner
  // =========================================================================
  function filteredFoods() {
    const q = state.searchQuery.trim().toLowerCase();
    return Object.values(D.foods).filter((food) => {
      const sourceMatch = state.searchSource === 'All' || food.source === state.searchSource;
      const queryMatch = !q || food.name.toLowerCase().includes(q) || food.category.toLowerCase().includes(q) || (food.barcode || '').includes(q);
      return sourceMatch && queryMatch;
    });
  }
  function foodRow(food, expanded) {
    const serving = food.servings.find((s) => s.id === state.servingId) || food.servings[0];
    const servingKcal = Math.round((food.per100.kcal * serving.grams) / 100);
    const mealName = state.diary.meals.find((m) => m.id === state.searchMeal)?.name || 'Lunch';
    return `<div class="stack tight">
      <button type="button" class="food-result" data-action="select-food" data-food="${food.id}" aria-expanded="${expanded}">
        <span class="row between"><span class="name">${esc(food.name)}</span><span class="num" style="font-size:.78rem">${state.energyUnit === 'kJ' ? `${fmt(kJ(food.per100.kcal))} kJ` : `${fmt(food.per100.kcal)} kcal`}<span class="faint" style="font-size:.6rem"> /100 g</span></span></span>
        <span class="meta"><span class="chip" style="font-size:.56rem;padding:.06rem .3rem">${esc(food.source)}</span>${food.barcode ? `<span class="chip" style="font-size:.56rem;padding:.06rem .3rem">${esc(food.barcode)}</span>` : ''}<span>P ${food.per100.protein} g · C ${food.per100.carbs} g · F ${food.per100.fat} g</span></span>
      </button>
      ${expanded ? `<div class="card food-detail" style="border-radius:12px;padding:.7rem .75rem">
        <div class="row between wrap"><div><strong style="font-size:.78rem">Add to diary</strong><p class="muted" style="font-size:.66rem">${esc(food.notes)}</p></div><span class="chip">${esc(food.source)}${food.sourceId ? ' · ' + esc(food.sourceId) : ''}</span></div>
        <div class="row wrap">
          <label style="flex:1 1 8rem;min-width:0"><span class="eyebrow" style="display:block;margin-bottom:.2rem">Serving</span>
            <select class="select" data-input="serving-select" aria-label="Serving size">${food.servings.map((s) => `<option value="${s.id}" ${s.id === serving.id ? 'selected' : ''}>${esc(s.label)} · ${state.energyUnit === 'kJ' ? `${fmt(kJ(Math.round(food.per100.kcal * s.grams / 100)))} kJ` : `${Math.round(food.per100.kcal * s.grams / 100)} kcal`}</option>`).join('')}</select>
          </label>
          <label style="flex:1 1 8rem;min-width:0"><span class="eyebrow" style="display:block;margin-bottom:.2rem">Meal</span>
            <select class="select" data-input="meal-select" aria-label="Meal">${state.diary.meals.map((m) => `<option value="${m.id}" ${m.id === state.searchMeal ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
          </label>
        </div>
        <div class="row between wrap"><span class="muted" style="font-size:.68rem">${serving.grams} g · ${servingKcal} kcal · protein ${(food.per100.protein * serving.grams / 100).toFixed(1)} g</span><button type="button" class="btn primary small" data-action="add-food" data-food="${food.id}" data-grams="${serving.grams}" data-meal="${state.searchMeal}" data-label="${esc(serving.label)}">${icon('plus', 'icon-sm')}Add to ${esc(mealName)}</button></div>
      </div>` : ''}
    </div>`;
  }
  function foodSearchScreen() {
    const results = filteredFoods();
    const sources = ['All', 'AFCD', 'USDA', 'Open Food Facts', 'Custom'];
    const recentItems = state.diary.recent.map((id) => D.foods[id]).filter(Boolean).slice(0, 4);
    const content = `
      ${subpageHead('#/food', 'Diary', 'Add food')}
      <main class="mobile-content">
        <div class="pill-tabs" role="group" aria-label="Food add mode">
          <a href="#/food-search" style="text-decoration:none;flex:1"><button type="button" class="is-selected" style="width:100%">${icon('search', 'icon-sm')} Search</button></a>
          <a href="#/food-scan" style="text-decoration:none;flex:1"><button type="button" style="width:100%">${icon('scan', 'icon-sm')} Scan barcode</button></a>
        </div>
        <label style="display:block">
          <span class="sr-only">Search foods</span>
          <div class="row" style="gap:.4rem"><div class="grow" style="position:relative"><input id="foodSearchInput" class="input" type="search" inputmode="search" placeholder="Search foods, brands or barcodes" value="${esc(state.searchQuery)}" data-input="food-search" autocomplete="off" style="padding-left:2rem"><span style="position:absolute;left:.65rem;top:.7rem;color:var(--text-3)">${icon('search', 'icon-sm')}</span></div></div>
        </label>
        <div class="row wrap" style="gap:.3rem" role="group" aria-label="Filter by data source">
          ${sources.map((s) => `<button type="button" class="chip ${state.searchSource === s ? 'accent' : ''}" data-action="set-search-source" data-source="${s}" aria-pressed="${state.searchSource === s}" style="min-height:44px;padding:.2rem .55rem">${s}</button>`).join('')}
        </div>
        <div class="banner"><span aria-hidden="true">${icon('wifi', 'icon-sm')}</span><span><strong>Offline search.</strong> Built-in foods, custom foods and cached favourites are available with no connection. Online Open Food Facts search is off until you consent in Settings → Nutrition.</span></div>
        ${recentItems.length ? `<section aria-label="Recent and favourite foods">
          <div class="row between" style="margin-bottom:.35rem"><h2 style="font-size:.82rem">Recent &amp; favourites</h2><span class="faint" style="font-size:.64rem">Cached on device</span></div>
          <div class="row wrap" style="gap:.35rem">${recentItems.map((food) => `<button type="button" class="chip ${state.selectedFoodId === food.id ? 'accent' : ''}" data-action="select-food" data-food="${food.id}" style="min-height:44px">${esc(food.name.split(',')[0])}</button>`).join('')}</div>
        </section>` : ''}
        <section aria-label="Search results">
          <div class="row between" style="margin-bottom:.4rem"><h2 style="font-size:.82rem">${results.length} ${results.length === 1 ? 'food' : 'foods'}</h2><span class="faint" style="font-size:.64rem">${esc(state.searchSource)} · synthetic values</span></div>
          <div class="stack tight">${results.length ? results.map((food) => foodRow(food, state.selectedFoodId === food.id)).join('') : `<div class="banner"><span>No cached food matches “${esc(state.searchQuery)}”. Create a custom food or enable online lookup in Settings.</span></div>`}</div>
        </section>
        <button type="button" class="btn quiet btn-block" data-action="create-custom-food">${icon('plus', 'icon-sm')}Create a custom food</button>
        <p class="faint" style="font-size:.61rem">Open Food Facts data requires ODbL attribution and share-alike. USDA FDC is CC0. AFCD is used under its FSANZ data licence. Values here are synthetic; no network request is made by this prototype.</p>
      </main>`;
    return mobileShell(content, { dock: false });
  }
  function foodScanScreen() {
    const result = state.barcodeResult ? D.foods[state.barcodeResult] : null;
    const content = `
      ${subpageHead('#/food-search', 'Search', 'Scan barcode')}
      <main class="mobile-content">
        <div class="pill-tabs" role="group" aria-label="Food add mode">
          <a href="#/food-search" style="text-decoration:none;flex:1"><button type="button" style="width:100%">${icon('search', 'icon-sm')} Search</button></a>
          <a href="#/food-scan" style="text-decoration:none;flex:1"><button type="button" class="is-selected" style="width:100%">${icon('scan', 'icon-sm')} Scan barcode</button></a>
        </div>
        <div class="scan-frame" aria-label="Simulated camera barcode scanner preview">
          ${barcodeSvg()}
          <div class="scan-line" aria-hidden="true"></div>
          <span style="position:absolute;bottom:.65rem;left:.75rem;right:.75rem;font-size:.62rem">Simulated camera preview · camera is used only when you tap Scan in the installed app.</span>
        </div>
        <label style="display:block"><span class="eyebrow" style="display:block;margin-bottom:.25rem">Or enter barcode manually</span>
          <div class="row"><input id="barcodeInput" class="input grow" inputmode="numeric" value="${esc(state.barcodeInput)}" data-input="barcode" aria-label="Barcode number" placeholder="Barcode digits"><button type="button" class="btn primary small" data-action="lookup-barcode">Look up</button></div>
        </label>
        ${result ? `<section class="card" aria-labelledby="scanResultTitle">
          <div class="card-title-row"><div><p class="eyebrow">Match found · ${esc(result.source)}</p><h3 id="scanResultTitle">${esc(result.name)}</h3></div><span class="chip good">Cached</span></div>
          <p class="muted" style="font-size:.68rem;margin-top:.25rem">Barcode ${esc(result.barcode)} · per 100 g: ${result.per100.kcal} kcal · P ${result.per100.protein} g · C ${result.per100.carbs} g · F ${result.per100.fat} g · fibre ${result.per100.fibre} g</p>
          <p class="faint" style="font-size:.64rem;margin-top:.2rem">${esc(result.notes)}</p>
          <div class="row wrap" style="margin-top:.65rem"><button type="button" class="btn primary small" data-action="add-food" data-food="${result.id}" data-grams="45" data-meal="snacks" data-label="45 g bar">${icon('plus', 'icon-sm')}Add 45 g bar to Snacks</button><button type="button" class="btn quiet small" data-action="edit-custom-food">Fix this entry</button></div>
        </section>` : `<div class="banner warn">${icon('warning', 'icon-sm')}<span>No cached match for that barcode. You can add a custom food or try an online lookup when allowed.</span></div>`}
        <section class="card" aria-labelledby="privacyTitle">
          <div class="card-title-row"><div><p class="eyebrow">Privacy</p><h3 id="privacyTitle">Online lookup is off</h3></div><button type="button" class="btn quiet small" data-action="toggle-online-lookup" aria-pressed="${state.onlineLookups}">${state.onlineLookups ? 'On' : 'Turn on'}</button></div>
          <p class="muted" style="font-size:.68rem;margin-top:.3rem">${state.onlineLookups ? 'In the production app, only the barcode/query would be sent to the configured provider — never your diary, profile or device identity. This prototype makes no network request.' : 'Nothing is sent. The scanner, cached foods, custom foods and recipes work offline. Enabling online lookups asks for clear consent and never sends your diary or profile.'}</p>
        </section>
        <div class="row wrap"><button type="button" class="btn quiet" data-action="create-custom-food">${icon('plus', 'icon-sm')}Create custom food from label</button><a class="btn ghost" href="#/food">Back to diary</a></div>
      </main>`;
    return mobileShell(content, { dock: false });
  }

  // =========================================================================
  // SCREEN: 8 — Recipe creation
  // =========================================================================
  function recipeScreen() {
    const r = state.recipe;
    const totals = D.recipeTotals(r.ingredients);
    const servings = Math.max(1, Number(r.servings) || 1);
    const cooked = Math.max(1, Number(r.cookedWeightG) || 1);
    const per = (v) => Math.round((v / servings) * 10) / 10;
    const per100 = (v) => Math.round((v / cooked) * 100 * 10) / 10;
    const available = Object.values(D.foods).filter((f) => !r.ingredients.some((i) => i.foodId === f.id) && f.id !== 'food_coffee');
    const content = `
      ${subpageHead('#/food', 'Food', 'Recipe', `<span class="chip">${state.recipeDirty ? 'Unsaved' : 'Saved'}</span>`)}
      ${foodSubnav('recipe')}
      <main class="mobile-content">
        <section class="card">
          <div class="card-title-row"><div><p class="eyebrow">Meal preparation · v${r.version}</p><h2 style="font-size:1.25rem">${esc(r.name)}</h2></div><span class="chip accent">${servings} servings</span></div>
          <div class="serves-row" style="margin-top:.7rem">
            <label><span class="eyebrow" style="display:block;margin-bottom:.2rem">Servings</span><input class="input" type="number" min="1" max="20" step="1" value="${servings}" data-input="recipe-servings" aria-label="Servings"></label>
            <label><span class="eyebrow" style="display:block;margin-bottom:.2rem">Cooked weight (g)</span><input class="input" type="number" min="1" max="10000" step="5" value="${cooked}" data-input="recipe-cooked" aria-label="Cooked weight in grams"></label>
          </div>
        </section>

        <section class="card flush" aria-labelledby="ingredientsTitle">
          <div class="meal-head"><h3 id="ingredientsTitle">Ingredients</h3><span class="kcal">${r.ingredients.length} items · raw weights</span></div>
          ${r.ingredients.map((ing) => {
            const food = D.foods[ing.foodId];
            return `<div class="ingredient-row">
              <div><div class="name">${esc(food.name)}</div><div class="meta"><span class="chip" style="font-size:.54rem;padding:.04rem .26rem">${esc(food.source)}</span> ${esc(ing.preparation || '')}</div></div>
              <input class="input gram-input" type="number" min="1" max="2000" step="5" value="${ing.grams}" data-input="ingredient-grams" data-food="${ing.foodId}" aria-label="${esc(food.name)} grams">
              <button type="button" class="remove" style="border:0;background:transparent;color:var(--text-3);min-width:44px;min-height:44px" data-action="remove-ingredient" data-food="${ing.foodId}" aria-label="Remove ${esc(food.name)}">${icon('trash', 'icon-sm')}</button>
            </div>`;
          }).join('')}
          <div class="row wrap" style="padding:.65rem .75rem;border-top:1px solid var(--divider)">
            <select class="select" id="recipeAddSelect" aria-label="Add ingredient" style="flex:1 1 10rem">
              <option value="">Add ingredient…</option>
              ${available.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}
            </select>
            <button type="button" class="btn quiet small" data-action="add-ingredient">${icon('plus', 'icon-sm')}Add</button>
          </div>
        </section>

        <section class="card" aria-labelledby="recipeTotalsTitle">
          <div class="card-title-row"><div><p class="eyebrow">Calculated live</p><h3 id="recipeTotalsTitle">Totals</h3></div><span class="chip">${Math.round(cooked)} g cooked</span></div>
          <div class="totals-grid" style="margin-top:.55rem">
            <div class="total-cell"><span>Per serving · energy</span><strong>${energyText(Math.round(totals.kcal / servings), state.energyUnit)}</strong></div>
            <div class="total-cell"><span>Per serving · protein</span><strong>${per(totals.protein).toFixed(1)} g</strong></div>
            <div class="total-cell"><span>Per serving · carbs</span><strong>${per(totals.carbs).toFixed(1)} g</strong></div>
            <div class="total-cell"><span>Per serving · fat</span><strong>${per(totals.fat).toFixed(1)} g</strong></div>
            <div class="total-cell"><span>Per 100 g · energy</span><strong>${energyText(Math.round(totals.kcal / cooked * 100), state.energyUnit)}</strong></div>
            <div class="total-cell"><span>Per 100 g · protein</span><strong>${per100(totals.protein).toFixed(1)} g</strong></div>
          </div>
          <div class="row wrap" style="margin-top:.55rem"><span class="chip">Fibre per serving ${per(totals.fibre).toFixed(1)} g</span><span class="chip">Total ${energyText(totals.kcal, state.energyUnit)}</span></div>
          <p class="faint" style="font-size:.64rem;margin-top:.45rem">Cooked weight lets per-100 g values reflect water loss. Raw vs cooked is stored per ingredient and shown in provenance.</p>
        </section>

        <div class="banner info">${icon('info', 'icon-sm')}<span><strong>History stays unchanged.</strong> Saved diary entries keep the recipe values from the version you logged (today’s lunch is still version 3). Editing this recipe applies to future logs only.</span></div>

        <div class="row wrap">
          <button type="button" class="btn primary" data-action="save-recipe">${icon('check', 'icon-sm')}Save recipe changes</button>
          <a class="btn quiet" href="#/food">Back to diary</a>
        </div>
        <p class="faint" style="font-size:.61rem">Last saved ${esc(state.recipeSavedAt)} · synthetic recipe fixture · values from AFCD-labelled synthetic foods.</p>
      </main>`;
    return mobileShell(content, { dock: false });
  }

  // =========================================================================
  // SCREEN: 9 — Nutrition analytics (adaptive)
  // =========================================================================
  function nutritionAnalyticsContent() {
    const A = D.analytics;
    return `
      <div class="row wrap between" style="gap:.6rem">
        <div class="row wrap"><span class="chip">30 days</span><span class="chip">24 of 30 days logged</span><span class="chip">5 Dec – 3 Jan</span></div>
        <div class="row wrap"><button class="btn quiet small" data-action="preserved" data-name="Range selector">${icon('calendar', 'icon-sm')}Change range</button><a class="btn primary small" href="#/coaching">${icon('sparkle', 'icon-sm')}Review in Coach</a></div>
      </div>
      <div class="stat-row">
        <div class="panel stat"><span>Logged days</span><strong>${A.loggedDays} / ${A.windowDays}</strong><small>Days without entries are gaps, not zero</small></div>
        <div class="panel stat"><span>Mean intake</span><strong>${energyText(A.avgKcalLogged, state.energyUnit)}</strong><small>Logged days only</small></div>
        <div class="panel stat"><span>Maintenance estimate</span><strong>${energyText(A.energyEstimate.kcal, state.energyUnit)}</strong><small>Est. ${A.energyEstimate.range} · ${A.energyEstimate.confidence} confidence</small></div>
        <div class="panel stat"><span>Weight trend</span><strong>−0.26 kg/wk</strong><small>Observed · target −0.25 kg/wk</small></div>
      </div>
      <div class="analytics-grid">
        <section class="panel chart-card" aria-labelledby="weightChartTitle">
          <div class="panel-head"><div><p class="eyebrow">Body weight · observed</p><h2 id="weightChartTitle">Weight and 7-reading average</h2><p class="sub">${esc(A.weightTrend)} · ${A.weighIns} weigh-ins in 30 days</p></div><span class="chip">Measured</span></div>
          ${weightTrendSvg()}
          <div class="chart-legend"><span class="legend-line">7-reading average</span><span class="legend-line dashed" style="--swatch:var(--text-3)">Individual weigh-ins · gaps kept</span></div>
        </section>
        <section class="panel chart-card" aria-labelledby="energyChartTitle">
          <div class="panel-head"><div><p class="eyebrow">Energy intake · logged</p><h2 id="energyChartTitle">Daily intake vs target</h2><p class="sub">Target ${energyText(2550, state.energyUnit)} training day · 6 unlogged days shown as gaps</p></div><span class="chip">Logged</span></div>
          ${intakeBarsSvg()}
          <div class="chart-legend"><span class="legend-line">Logged intake</span><span class="legend-line dashed">Target</span><span class="legend-line" style="--swatch:var(--warning)">Above target</span></div>
        </section>
        <section class="panel" aria-labelledby="proteinCardTitle">
          <div class="panel-head"><div><p class="eyebrow">Adherence · logged days</p><h2 id="proteinCardTitle">Protein &amp; fibre</h2><p class="sub">Averages exclude unlogged days; they are not treated as zero.</p></div></div>
          <div class="stack">
            <div><div class="row between"><span style="font-size:.76rem;font-weight:650">Protein</span><span class="muted num" style="font-size:.7rem">${A.protein.avg} g avg · target ${A.protein.target} g</span></div><div class="progress protein" style="margin:.3rem 0"><span style="width:${pct(A.protein.avg, A.protein.target).toFixed(1)}%"></span></div><p class="faint" style="font-size:.64rem">Target met on ${A.protein.daysMet} of ${A.protein.loggedDays} logged days</p></div>
            <div><div class="row between"><span style="font-size:.76rem;font-weight:650">Fibre</span><span class="muted num" style="font-size:.7rem">${A.fibre.avg} g avg · target ${A.fibre.target} g</span></div><div class="progress fibre" style="margin:.3rem 0"><span style="width:${pct(A.fibre.avg, A.fibre.target).toFixed(1)}%"></span></div><p class="faint" style="font-size:.64rem">Target met on ${A.fibre.daysMet} of ${A.fibre.loggedDays} logged days</p></div>
          </div>
        </section>
        <section class="panel" aria-labelledby="estimateCardTitle">
          <div class="panel-head"><div><p class="eyebrow">Estimate · not a measurement</p><h2 id="estimateCardTitle">What the maintenance estimate uses</h2></div><span class="chip warn">${esc(A.energyEstimate.confidence)} confidence</span></div>
          <div class="insight-list">
            <div class="insight-item"><strong>Evidence</strong><span>${esc(A.energyEstimate.basis)}</span></div>
            <div class="insight-item"><strong>Range</strong><span>${esc(A.energyEstimate.kcal)} kcal ${esc(A.energyEstimate.range)}. Shown as an estimate, never as a precise measurement.</span></div>
            <div class="insight-item"><strong>Missing</strong><span>6 unlogged intake days; weigh-in gaps on 12 days. Confidence reduces when coverage falls.</span></div>
            <div class="insight-item"><strong>Control</strong><span>Your targets do not change automatically. Any adjustment is a Coach suggestion you can accept, adjust or dismiss.</span></div>
          </div>
          <div class="row wrap" style="margin-top:.7rem"><a class="btn primary small" href="#/coaching">${icon('sparkle', 'icon-sm')}Open daily coaching</a><a class="btn quiet small" href="#/food">Back to diary</a></div>
        </section>
      </div>
      <p class="faint" style="font-size:.64rem">Estimated maintenance = logged energy intake vs observed 28-day weight trend. It is not a medical measurement and does not auto-adjust targets or double-count exercise expenditure.</p>`;
  }
  function nutritionAnalyticsScreen(desktop) {
    if (desktop) {
      return desktopShell({
        active: 'nutrition-analytics', eyebrow: 'Fuel · 30-day view · synthetic data', title: 'Nutrition insights',
        actions: `<a class="btn quiet small" href="#/desktop-food">${icon('utensils', 'icon-sm')}Open diary</a>`,
        content: nutritionAnalyticsContent()
      });
    }
    return mobileShell(`${subpageHead('#/food', 'Food', 'Nutrition insights', energyToggle())}${foodSubnav('insights')}<main class="mobile-content">${nutritionAnalyticsContent()}</main>`, { dock: false });
  }

  // =========================================================================
  // SCREEN: 10 — Daily coaching (mobile)
  // =========================================================================
  function coachDecision(id) { return state.coach.decisions[id] || null; }
  function coachingScreen() {
    const primary = D.coaching.primary;
    const decision = coachDecision(primary.id);
    const altIndex = state.coach.alt[primary.id] || 0;
    const primaryCard = decision ? `
      <section class="card coach-hero">
        <div class="card-title-row"><div><p class="eyebrow">${esc(primary.eyebrow)}</p><h2>${esc(primary.title)}</h2></div><span class="chip ${decision.state === 'accepted' ? 'good' : 'warn'}">${decision.state === 'accepted' ? 'Accepted' : 'Dismissed'}</span></div>
        <div class="decision-state ${decision.state === 'accepted' ? 'banner good' : 'banner warn'}" style="margin-top:.5rem">
          <span>${decision.state === 'accepted' ? `Accepted “${esc(primary.alternatives[decision.alt] || primary.action)}” as a preview. Your programme and today’s targets are unchanged until you apply it in the session.` : 'Dismissed for 7 days. Your plan and today’s targets are unchanged.'}</span>
          <button type="button" class="btn quiet small" data-action="undo-coach" data-id="${primary.id}">${icon('undo', 'icon-sm')}Undo</button>
        </div>
      </section>` : `
      <section class="card coach-hero" aria-labelledby="primaryCoachTitle">
        <div class="card-title-row"><div><p class="eyebrow">${esc(primary.eyebrow)}</p><span class="chip accent">${esc(primary.confidence)} confidence</span></div><span class="chip">Suggestion</span></div>
        <h2 id="primaryCoachTitle">${esc(primary.title)}</h2>
        <p class="why">${esc(primary.why)}</p>
        <ul class="evidence-list">${primary.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
        <div class="confidence-box" style="margin-top:.65rem">
          <div><span class="eyebrow">Confidence</span><strong>${esc(primary.confidence)}</strong></div>
          <div><span class="eyebrow">Missing information</span><strong style="font-weight:600;font-size:.68rem">${esc(primary.missing)}</strong></div>
        </div>
        <div style="margin-top:.7rem"><span class="eyebrow" style="display:block;margin-bottom:.3rem">Alternatives</span>
          <div class="alternatives">${primary.alternatives.map((alt, i) => `<button type="button" class="alt-btn ${i === altIndex ? 'is-selected' : ''}" data-action="select-coach-alt" data-id="${primary.id}" data-index="${i}" aria-pressed="${i === altIndex}"><span class="radio" aria-hidden="true"></span><span>${esc(alt)}</span></button>`).join('')}</div>
        </div>
        <div class="row wrap" style="margin-top:.75rem">
          <button type="button" class="btn primary" data-action="accept-coach" data-id="${primary.id}" data-index="${altIndex}">${icon('check', 'icon-sm')}${esc(primary.action)}</button>
          <button type="button" class="btn quiet" data-action="dismiss-coach" data-id="${primary.id}">${icon('x', 'icon-sm')}Dismiss</button>
        </div>
        <p class="faint" style="font-size:.64rem;margin-top:.5rem">${esc(primary.actionNote)}</p>
      </section>`;
    const secondary = D.coaching.secondary.map((item) => {
      const d = coachDecision(item.id);
      return `<section class="card" aria-labelledby="coach-${item.id}">
        <div class="card-title-row"><div><p class="eyebrow">${esc(item.eyebrow)}</p><h3 id="coach-${item.id}" style="font-size:.92rem;margin-top:.15rem">${esc(item.title)}</h3></div><span class="chip">${d ? (d.state === 'accepted' ? 'Accepted' : 'Dismissed') : esc(item.confidence)}</span></div>
        <p class="muted" style="font-size:.72rem;margin-top:.3rem">${esc(item.why)}</p>
        <ul class="evidence-list">${item.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
        <p class="faint" style="font-size:.64rem;margin-top:.35rem">Confidence ${esc(item.confidence)} · Missing: ${esc(item.missing)}</p>
        <div class="row wrap" style="margin-top:.55rem">
          ${d ? `<span class="chip ${d.state === 'accepted' ? 'good' : 'warn'}">${d.state === 'accepted' ? 'Accepted — preview only' : 'Dismissed for 7 days'}</span><button type="button" class="btn quiet small" data-action="undo-coach" data-id="${item.id}">${icon('undo', 'icon-sm')}Undo</button>` : `<button type="button" class="btn small" data-action="accept-coach" data-id="${item.id}" data-index="0">${esc(item.action)}</button><button type="button" class="btn quiet small" data-action="dismiss-coach" data-id="${item.id}">Dismiss</button>`}
        </div>
      </section>`;
    }).join('');
    const content = `
      ${subpageHead('#/home', 'Home', 'Coach', `<span class="chip">${esc(D.coaching.dateLabel)}</span>`)}
      <main class="mobile-content">
        <div class="banner"><span aria-hidden="true">${icon('shield', 'icon-sm')}</span><span><strong>On-device coaching.</strong> Deterministic rules, no account, no AI service. Suggestions never rewrite your programme, completed workouts, calorie targets or loads.</span></div>
        ${primaryCard}
        <div class="row between"><h2 style="font-size:.95rem">Also worth knowing</h2><span class="faint" style="font-size:.64rem">2 notes</span></div>
        ${secondary}
        <div class="row wrap"><a class="btn quiet small" href="#/weekly-review">${icon('calendar', 'icon-sm')}Open weekly review</a><button class="btn ghost small" data-action="preserved" data-name="Coaching settings">Coaching settings</button></div>
        <p class="faint" style="font-size:.61rem">Missing wearable or nutrition data lowers confidence; it never blocks training. Decisions stay reversible and sync only when you choose to connect a server.</p>
      </main>`;
    return mobileShell(content, { dock: false });
  }

  // =========================================================================
  // SCREEN: 11 — Weekly coaching review (desktop)
  // =========================================================================
  function weeklyReviewScreen() {
    const W = D.weeklyReview;
    const decisions = state.review.decisions;
    const suggestionCard = (s) => {
      const decision = decisions[s.id];
      return `<section class="panel" aria-labelledby="review-${s.id}">
        <div class="panel-head"><div><p class="eyebrow">Suggestion</p><h2 id="review-${s.id}">${esc(s.title)}</h2></div><span class="chip ${decision ? 'good' : ''}">${decision ? 'Accepted' : esc(s.confidence)} confidence</span></div>
        <p class="muted" style="font-size:.76rem;margin-bottom:.45rem">${esc(s.why)}</p>
        <ul class="evidence-list">${s.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
        <div class="confidence-box" style="margin-top:.55rem">
          <div><span class="eyebrow">Confidence</span><strong>${esc(s.confidence)}</strong></div>
          <div><span class="eyebrow">Missing / caveat</span><strong style="font-weight:600;font-size:.68rem">${esc(s.missing)}</strong></div>
        </div>
        <div class="row wrap" style="margin-top:.55rem">
          <span class="eyebrow" style="flex-basis:100%">Alternatives</span>
          ${s.alternatives.map((a) => `<span class="chip">${esc(a)}</span>`).join('')}
        </div>
        ${decision ? `<div class="conflict-resolved" style="margin-top:.7rem"><span><strong>Accepted:</strong> saved as a preview only. Nothing in the programme changed automatically.</span><button class="btn quiet small" data-action="undo-review" data-id="${s.id}">${icon('undo', 'icon-sm')}Undo</button></div>` : `<div class="row wrap" style="margin-top:.75rem">${s.id === 'wr3' ? `<a class="btn primary small" href="#/desktop-food">${esc(s.action)}</a>` : `<button class="btn primary small" data-action="accept-review" data-id="${s.id}">${esc(s.action)}</button>`}<button class="btn quiet small" data-action="dismiss-review" data-id="${s.id}">Dismiss</button></div>`}
      </section>`;
    };
    const content = `
      <div class="grid-12">
        <section class="span-8 hero-decision">
          <div class="row wrap"><p class="eyebrow">28 December – 3 January · Week 3 review</p><span class="chip">4 of 5 planned sessions</span></div>
          <h2>You trained four times and rated every session.</h2>
          <p class="lede">Rated load finished 7% above your recent four-week average. Strength moved with the plan; the only missed session was Sunday’s easy run. Nothing is changed until you choose a suggestion.</p>
          <div class="row wrap"><span class="chip strength">Strength 936 sRPE</span><span class="chip endurance">Running 431 sRPE</span><span class="chip accent">Conditioning 360 sRPE</span></div>
        </section>
        <section class="span-4 panel">
          <div class="panel-head"><div><p class="eyebrow">Data coverage</p><h2>What this review can see</h2></div></div>
          <div class="insight-list">
            <div class="insight-item"><strong>Training</strong><span>Complete for the week · 4 recorded sessions, all rated</span></div>
            <div class="insight-item"><strong>Sleep</strong><span>${esc(W.sleepCoverage)} · average ${esc(W.sleepAvg)}</span></div>
            <div class="insight-item"><strong>Nutrition</strong><span>${esc(W.nutritionAdherence)}</span></div>
            <div class="insight-item"><strong>Missing</strong><span>Sunday run reason; today’s HRV; 2 sleep nights</span></div>
          </div>
        </section>
        <section class="span-7 stack">${W.suggestions.map(suggestionCard).join('')}</section>
        <aside class="span-5 stack">
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Completion</p><h2>Training summary</h2></div></div>
            <div class="stat-row">
              <div class="stat"><span>Sessions</span><strong>${W.completed} / ${W.planned}</strong><small>One missed easy run</small></div>
              <div class="stat"><span>Rated load</span><strong>${fmt(W.load)}</strong><small>${esc(W.loadUnit)} · ${esc(W.loadComparison)}</small></div>
              <div class="stat"><span>Sleep average</span><strong>${esc(W.sleepAvg)}</strong><small>5 of 7 nights</small></div>
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">4-week context</p><h2>Weekly rated load</h2><p class="sub">Last week highlighted · average dashed in text</p></div><span class="chip">Rated only</span></div>
            ${weeklyLoadBarsSvg()}
            <p class="faint" style="font-size:.64rem;margin-top:.3rem">Unrated sessions are excluded from sRPE, not counted as zero. All four recorded sessions this week had a rating.</p>
          </section>
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Strength &amp; running</p><h2>Progress signals</h2></div></div>
            <div class="insight-list">
              <div class="insight-item"><strong>Strength</strong><span>${esc(W.strengthSummary)}</span></div>
              <div class="insight-item"><strong>Running</strong><span>${esc(W.runningSummary)}</span></div>
              <div class="insight-item"><strong>Missed</strong><span>${esc(W.missed)}</span></div>
            </div>
          </section>
          <section class="panel" style="border-left:2px solid var(--accent)">
            <p class="eyebrow">Next week at a glance</p>
            <h2 style="font-size:1rem;margin:.2rem 0 .35rem">Build continues · Week 4 of 8</h2>
            <p class="muted" style="font-size:.72rem">Upper A Mon · Lower A Tue · F45 Thu · Long run Sat · Easy run Sun. Optional recovery walk Wed and mobility Fri.</p>
            <div class="row wrap" style="margin-top:.6rem"><a class="btn quiet small" href="#/calendar">Open calendar</a><a class="btn ghost small" href="#/desktop">Dashboard</a></div>
          </section>
        </aside>
      </div>`;
    return desktopShell({
      active: 'weekly-review', eyebrow: 'Coach · Weekly review · synthetic week', title: 'Week 3 review',
      actions: `<button class="btn quiet small" data-action="preserved" data-name="Previous week">${icon('chevronLeft', 'icon-sm')}Previous</button><button class="btn quiet small" data-action="preserved" data-name="Next week">Next${icon('chevronRight', 'icon-sm')}</button><button class="btn quiet small" data-action="preserved" data-name="Export review">Export locally</button>`,
      content
    });
  }

  // =========================================================================
  // SCREEN: 12 — Self-hosted server setup (desktop)
  // =========================================================================
  function serverSetupScreen() {
    const W = D.serverWizard;
    const step = Math.min(W.steps.length - 1, state.wizardStep);
    const stepContent = [
      `<p class="muted" style="font-size:.78rem">Your standalone app is untouched. This optional container serves the same OpenHybrid PWA plus a private API for your own profiles, device sync and backups. There is no central OpenHybrid service.</p>
       <pre class="code-block" aria-label="Docker Compose example">${esc(W.compose)}</pre>
       <div class="row wrap"><button class="btn primary small" data-action="copy-wizard">${icon('copy', 'icon-sm')}Copy compose file</button><button class="btn quiet small" data-action="test-connection">${icon('refresh', 'icon-sm')}Test connection</button><button class="btn ghost small" data-action="next-wizard">Next: secure access${icon('chevronRight', 'icon-sm')}</button></div>
       ${state.wizardTested ? `<div class="banner good">${icon('check', 'icon-sm')}<span>Server reachable at <strong>https://${esc(state.wizardFieldDomain)}</strong> · 42 ms (synthetic check) · container healthy.</span></div>` : ''}`,
      `<p class="muted" style="font-size:.78rem">Browsers require HTTPS for passkeys outside localhost. Put a reverse proxy you already trust in front of the single container; the app never handles certificates itself.</p>
       <pre class="code-block" aria-label="Caddy reverse proxy example">${esc(W.proxy)}</pre>
       <div class="stack tight">${W.accessNotes.map((n) => `<div class="banner">${icon('shield', 'icon-sm')}<span>${esc(n)}</span></div>`).join('')}</div>
       <div class="row wrap"><button class="btn primary small" data-action="next-wizard">Next: create profile${icon('chevronRight', 'icon-sm')}</button></div>`,
      `<p class="muted" style="font-size:.78rem">Profiles are isolated on your server. A household can keep separate athlete data without sharing plans, health records, photos or nutrition diaries.</p>
       <div class="stack">
         <label><span class="eyebrow" style="display:block;margin-bottom:.25rem">Profile name</span><input class="input" value="Avery" aria-label="Profile name"></label>
         <label><span class="eyebrow" style="display:block;margin-bottom:.25rem">Public URL</span><input class="input" value="https://${esc(state.wizardFieldDomain)}" aria-label="Public URL"></label>
         <div class="banner info">${icon('lock', 'icon-sm')}<span><strong>Recommended:</strong> create a passkey after this step. Password sign-in is available as a fallback with Argon2id hashing and rate limiting. No default account exists.</span></div>
       </div>
       <div class="row wrap"><button class="btn primary small" data-action="next-wizard">Next: backups${icon('chevronRight', 'icon-sm')}</button><button class="btn ghost small" data-action="preserved" data-name="Create passkey">Create passkey</button></div>`,
      `<p class="muted" style="font-size:.78rem">Backups snapshot the SQLite database and attachment volumes together. Restores are explicit and can be tested without touching your live profile.</p>
       <div class="stack">
         <label><span class="eyebrow" style="display:block;margin-bottom:.25rem">Schedule</span><select class="select" data-input="backup-schedule" aria-label="Backup schedule">${['Daily 02:00', 'Daily 03:30', 'Every 12 hours'].map((s) => `<option ${state.backupSchedule === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
         <div class="banner good">${icon('check', 'icon-sm')}<span>Last verified backup: today 02:03 · 24.6 MB · integrity check passed. Retention: 7 daily · 4 weekly · 3 monthly.</span></div>
         <div class="banner">${icon('server', 'icon-sm')}<span>Target path: <code>/srv/openhybrid/backups</code> · configurable. Restore procedure documented and tested against a copy before cut-over.</span></div>
       </div>
       <div class="row wrap"><button class="btn primary small" data-action="run-test-backup">${icon('check', 'icon-sm')}Run test backup</button><button class="btn ghost small" data-action="next-wizard">Finish setup</button></div>`
    ][step];
    const content = `
      <div class="banner good">${icon('shield', 'icon-sm')}<span><strong>Optional and local-first.</strong> OpenHybrid remains fully usable offline on Android and in the browser without this server. ${esc(W.requirements)}</span></div>
      <div class="setup-layout">
        <section class="panel" aria-label="Setup steps">
          <div class="panel-head"><div><p class="eyebrow">Guided setup</p><h2 style="font-size:.9rem">Self-hosting</h2></div><span class="chip">4 steps</span></div>
          <div class="setup-steps">${W.steps.map((s, i) => `<button type="button" class="setup-step ${i === step ? 'is-active' : ''} ${i < step || (i === 2 && step > 2) || (i === 3 && step === 3 && state.wizardTested) ? 'is-done' : ''}" data-action="wizard-step" data-step="${i}" aria-current="${i === step ? 'step' : 'false'}"><span class="step-num">${i < step ? '✓' : i + 1}</span><span><strong>${esc(s.label)}</strong><span>${esc(s.heading)}</span></span></button>`).join('')}</div>
          <p class="faint" style="font-size:.62rem;margin-top:.65rem">Docker Compose · SQLite in WAL mode · persistent volume · amd64 + arm64 images · health check at <code>/api/v1/health</code>.</p>
        </section>
        <section class="panel" aria-labelledby="wizardStepTitle">
          <div class="panel-head"><div><p class="eyebrow">Step ${step + 1} of ${W.steps.length} · ${esc(W.steps[step].label)}</p><h2 id="wizardStepTitle">${esc(W.steps[step].heading)}</h2></div><span class="chip ${step < 2 ? 'good' : ''}">${step < 2 ? 'Verified pattern' : 'Setup'}</span></div>
          <div class="stack">${stepContent}</div>
        </section>
        <aside class="panel setup-health-panel" aria-labelledby="serverHealthTitle">
          <div class="panel-head"><div><p class="eyebrow">This example instance</p><h2 id="serverHealthTitle">Health</h2></div><span class="chip good"><span class="dot"></span>Healthy</span></div>
          <div class="setup-health">${W.health.map((h) => `<div class="health-row"><span>${esc(h.label)}<br><span class="faint" style="font-size:.62rem">${esc(h.detail)}</span></span><strong>${esc(h.value)}</strong></div>`).join('')}</div>
          <hr class="flat-divider">
          <p class="eyebrow">Devices</p>
          <p class="muted" style="font-size:.7rem;margin-top:.25rem">3 paired · 1 active workout protected</p>
          <div class="row wrap" style="margin-top:.55rem"><a class="btn quiet small" href="#/sync">Pair &amp; sync status</a><a class="btn ghost small" href="#/conflicts">Review conflicts</a></div>
        </aside>
      </div>
      <p class="faint" style="font-size:.64rem">M0 design concept only. No production server, DNS name or owner infrastructure is contacted by this prototype; the example hostname is non-routable.</p>`;
    return desktopShell({ active: 'server', eyebrow: 'Optional self-hosting · Debian / Docker Compose', title: 'Set up your home server', content });
  }

  // =========================================================================
  // SCREEN: 13 — Device pairing & sync status (desktop)
  // =========================================================================
  function syncScreen() {
    const S = D.sync;
    const devices = S.devices.map((dev) => {
      const revoked = !!state.revokedDevices[dev.id];
      return `<div class="device-row">
        <span class="device-icon" aria-hidden="true">${icon(dev.kind === 'Android' ? 'phone' : dev.kind === 'Tablet browser' ? 'monitor' : 'monitor', 'icon-sm')}</span>
        <div><strong>${esc(dev.name)} <span class="faint" style="font-weight:500;font-size:.62rem">· ${esc(dev.kind)}</span></strong><span>${revoked ? 'Access revoked · will be removed on next connection' : `${esc(dev.lastSync)} · ${esc(dev.status)}`}</span></div>
        <div class="row">${dev.current ? '<span class="chip accent">This device</span>' : `<button type="button" class="btn quiet small" data-action="revoke-device" data-device="${dev.id}">${revoked ? 'Undo' : 'Revoke'}</button>`}</div>
      </div>`;
    }).join('');
    const content = `
      <div class="sync-layout">
        <div class="stack">
          <section class="panel" aria-labelledby="syncStatusTitle">
            <div class="panel-head"><div><p class="eyebrow">Connected · ${esc(S.serverHost)}</p><h2 id="syncStatusTitle">Sync status</h2></div><span class="chip good"><span class="dot"></span>${esc(S.status)}</span></div>
            <div class="stat-row">
              <div class="stat"><span>Last successful sync</span><strong>${esc(state.syncToast || S.lastSync)}</strong><small>${esc(S.lastSyncAt)} · encrypted HTTPS</small></div>
              <div class="stat"><span>Pending changes</span><strong>${S.pending}</strong><small>2 workout notes · 1 recipe edit</small></div>
              <div class="stat"><span>Devices</span><strong>${S.devices.length}</strong><small>1 offline · 1 active workout</small></div>
            </div>
            <div class="banner info" style="margin-top:.7rem">${icon('lock', 'icon-sm')}<span>Transport is HTTPS with server-verified TLS. Credentials live in device secure storage (Android Keystore on phone) and are excluded from backups and exports.</span></div>
            <div class="row wrap" style="margin-top:.65rem"><button class="btn primary small" data-action="sync-now">${icon('refresh', 'icon-sm')}Sync now</button><a class="btn quiet small" href="#/conflicts">Review conflicts (2)</a><a class="btn ghost small" href="#/server">Server setup</a></div>
          </section>

          <section class="panel protected-card" aria-labelledby="activeProtectTitle">
            <div class="panel-head"><div><p class="eyebrow">Protected session</p><h2 id="activeProtectTitle">Active workout on ${esc(S.activeWorkout.device)}</h2></div><span class="chip info">${icon('lock', 'icon-sm')}Locked until finish</span></div>
            <p class="muted" style="font-size:.74rem">${esc(S.activeWorkout.title)} started ${esc(S.activeWorkout.startedAt)}. Desktop plan edits wait in the queue and never overwrite live sets. If sync is interrupted, the phone keeps its local draft and retries when reconnected.</p>
          </section>

          <section class="panel" aria-labelledby="devicesTitle">
            <div class="panel-head"><div><p class="eyebrow">Household profile · Avery</p><h2 id="devicesTitle">Paired devices</h2></div><span class="chip">${S.devices.length} devices</span></div>
            <div>${devices}</div>
            <p class="faint" style="font-size:.65rem;margin-top:.5rem">Revoking a device signs it out and invalidates its session. Its unsynced local changes stay on that device until you sign in again or export them.</p>
          </section>

          <section class="panel" aria-labelledby="receiptTitle">
            <div class="panel-head"><div><p class="eyebrow">Last sync · 09:38</p><h2 id="receiptTitle">What moved</h2></div><span class="chip good">Complete</span></div>
            <div class="table-scroll" data-allow-x-scroll="local"><table class="receipt-table">
              <thead><tr><th scope="col">Entity</th><th scope="col">Up</th><th scope="col">Down</th><th scope="col">Skipped</th></tr></thead>
              <tbody>${S.receipt.map((r) => `<tr><td>${esc(r.label)}${r.note ? `<br><span class="faint" style="font-size:.62rem">${esc(r.note)}</span>` : ''}</td><td>${r.uploaded}</td><td>${r.downloaded}</td><td>${r.skipped}</td></tr>`).join('')}</tbody>
            </table></div>
            <p class="faint" style="font-size:.64rem;margin-top:.4rem">A partial failure leaves the successful entities committed and retries the rest with the same operation IDs — never duplicates.</p>
          </section>
        </div>

        <div class="stack">
          <section class="panel" aria-labelledby="pairTitle">
            <div class="panel-head"><div><p class="eyebrow">New device</p><h2 id="pairTitle">Pair a phone or tablet</h2></div><span class="chip">Single use</span></div>
            <div class="row" style="align-items:flex-start;gap:.75rem;flex-wrap:wrap">
              <div class="qr-box">${qrSvg(state.pairing.code)}</div>
              <div class="grow" style="min-width:min(8rem, 100%)">
                <p class="eyebrow">Enter on the device</p>
                <div class="pair-code" aria-label="Pairing code ${esc(state.pairing.code)}">${esc(state.pairing.code)}</div>
                <p class="faint" style="font-size:.64rem;margin-top:.35rem">Expires in ${esc(state.pairing.expiresIn)} (${esc(state.pairing.expires)}). Single use. Synthetic code preview — not scannable.</p>
              </div>
            </div>
            <p class="muted" style="font-size:.7rem;margin-top:.6rem">On the device: Settings → Data &amp; privacy → Self-hosted server → Pair this device. Verify the server host shown on both screens before confirming.</p>
            <div class="row wrap" style="margin-top:.6rem"><button class="btn primary small" data-action="generate-pair-code">${icon('refresh', 'icon-sm')}Generate new code</button><button class="btn quiet small" data-action="copy-pair-code">${icon('copy', 'icon-sm')}Copy code</button></div>
          </section>

          <section class="panel" aria-labelledby="backupTitle">
            <div class="panel-head"><div><p class="eyebrow">Server backups</p><h2 id="backupTitle">Verified last night</h2></div><span class="chip good">${icon('check', 'icon-sm')}Integrity OK</span></div>
            <div class="insight-list">
              <div class="insight-item"><strong>Last backup</strong><span>${esc(S.backups.last)} · ${esc(S.backups.size)}</span></div>
              <div class="insight-item"><strong>Retention</strong><span>${esc(S.backups.retention)}</span></div>
              <div class="insight-item"><strong>Location</strong><span><code>${esc(S.backups.path)}</code></span></div>
            </div>
            <div class="row wrap" style="margin-top:.6rem"><a class="btn quiet small" href="#/server">Backup &amp; recovery settings</a></div>
          </section>

          <section class="panel">
            <p class="eyebrow">Return to standalone</p>
            <p class="muted" style="font-size:.72rem;margin:.3rem 0 .55rem">Disconnecting keeps every local record and stops syncing. Nothing is deleted on the phone or the server.</p>
            <button type="button" class="btn quiet small" data-action="disconnect-server">Disconnect this device</button>
          </section>
        </div>
      </div>`;
    return desktopShell({ active: 'sync', eyebrow: 'Sync & devices · optional self-hosted', title: 'Your devices', content });
  }

  // =========================================================================
  // SCREEN: 14 — Sync conflict resolution (desktop)
  // =========================================================================
  function conflictsScreen() {
    const unresolvedCount = D.conflicts.filter((c) => c.state !== 'protected' && !state.conflicts.resolutions[c.id]).length;
    const card = (conflict) => {
      const resolution = state.conflicts.resolutions[conflict.id];
      const selected = state.conflicts.selected[conflict.id] || null;
      if (conflict.state === 'protected') {
        return `<section class="panel protected-card" aria-labelledby="conflict-${conflict.id}">
          <div class="conflict-head"><div><p class="eyebrow">Protected · no choice needed</p><h3 id="conflict-${conflict.id}">${esc(conflict.title)}</h3><p class="muted" style="font-size:.72rem;margin-top:.15rem">${esc(conflict.subtitle)}</p></div><span class="chip info">${icon('lock', 'icon-sm')}Active workout</span></div>
          <div class="banner info" style="margin-top:.55rem">${icon('shield', 'icon-sm')}<span>${esc(conflict.reason)} Live sets on Pixel 8 stay authoritative. Desktop changes to the programme apply only after the session is finished or discarded.</span></div>
          <div class="candidate-grid" style="margin-top:.65rem">
            <div class="candidate"><span class="eyebrow">${esc(conflict.desktop.device)} · ${esc(conflict.desktop.time)}</span><div class="candidate-value">${esc(conflict.desktop.value)}</div><p class="candidate-note">${esc(conflict.desktop.note)}</p></div>
            <div class="candidate"><span class="eyebrow">${esc(conflict.android.device)} · ${esc(conflict.android.time)}</span><div class="candidate-value">${esc(conflict.android.value)}</div><p class="candidate-note">${esc(conflict.android.note)}</p></div>
          </div>
          <div class="row wrap" style="margin-top:.65rem"><button type="button" class="btn quiet small" data-action="preserved" data-name="Review after finish">Review after finish</button></div>
        </section>`;
      }
      if (resolution) {
        const label = resolution.choice === 'both' ? 'kept both as alternatives' : resolution.choice === 'desktop' ? `kept ${conflict.desktop.device} value` : `kept ${conflict.android.device} value`;
        const value = resolution.choice === 'both' ? `${conflict.desktop.value} + alternative ${conflict.android.value}` : resolution.value;
        return `<section class="panel" aria-labelledby="conflict-${conflict.id}">
          <div class="conflict-head"><div><p class="eyebrow">Resolved just now</p><h3 id="conflict-${conflict.id}">${esc(conflict.title)}</h3></div><span class="chip good">${icon('check', 'icon-sm')}Resolved</span></div>
          <div class="conflict-resolved" style="margin-top:.65rem"><span><strong>Resolved:</strong> ${esc(label)} · ${esc(value)}. Queued to sync to the other device.</span><button type="button" class="btn quiet small" data-action="undo-conflict" data-id="${conflict.id}">${icon('undo', 'icon-sm')}Undo</button></div>
        </section>`;
      }
      return `<section class="panel" aria-labelledby="conflict-${conflict.id}">
        <div class="conflict-head"><div><p class="eyebrow">${esc(conflict.entity)}</p><h3 id="conflict-${conflict.id}">${esc(conflict.title)}</h3><p class="muted" style="font-size:.72rem;margin-top:.15rem">${esc(conflict.subtitle)}</p></div><span class="chip warn">Unresolved</span></div>
        <div class="row wrap" style="margin-top:.55rem"><span class="chip">Field: ${esc(conflict.field)}</span><span class="chip">Previous: ${esc(conflict.base)}</span><span class="chip">${esc(conflict.reason)}</span></div>
        <div class="candidate-grid" style="margin-top:.65rem">
          <button type="button" class="candidate ${selected === 'desktop' ? 'is-selected' : ''}" data-action="select-conflict-candidate" data-id="${conflict.id}" data-side="desktop" aria-pressed="${selected === 'desktop'}">
            <span class="eyebrow">${esc(conflict.desktop.device)} · ${esc(conflict.desktop.time)}</span><span class="candidate-value">${esc(conflict.desktop.value)}</span><span class="candidate-meta">${esc(conflict.desktop.note)}</span>
          </button>
          <button type="button" class="candidate ${selected === 'android' ? 'is-selected' : ''}" data-action="select-conflict-candidate" data-id="${conflict.id}" data-side="android" aria-pressed="${selected === 'android'}">
            <span class="eyebrow">${esc(conflict.android.device)} · ${esc(conflict.android.time)}</span><span class="candidate-value">${esc(conflict.android.value)}</span><span class="candidate-meta">${esc(conflict.android.note)}</span>
          </button>
        </div>
        <div class="conflict-actions" style="margin-top:.7rem">
          <button type="button" class="btn primary small" data-action="resolve-conflict" data-id="${conflict.id}" data-choice="desktop">Keep ${esc(conflict.desktop.device)} (${esc(conflict.desktop.value)})</button>
          <button type="button" class="btn small" data-action="resolve-conflict" data-id="${conflict.id}" data-choice="android">Keep ${esc(conflict.android.device)} (${esc(conflict.android.value)})</button>
          ${conflict.options.some((o) => /both/i.test(o)) ? `<button type="button" class="btn quiet small" data-action="resolve-conflict" data-id="${conflict.id}" data-choice="both">Keep both as alternatives</button>` : ''}
        </div>
      </section>`;
    };
    const content = `
      <div class="banner warn">${icon('warning', 'icon-sm')}<span><strong>Nothing is overwritten until you choose.</strong> Concurrent edits to the same field are kept as candidates on your server. Unrelated fields already merged automatically.</span></div>
      <div class="grid-12">
        <div class="span-8 stack">${D.conflicts.map(card).join('')}</div>
        <aside class="span-4 stack">
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Summary</p><h2>${unresolvedCount} ${unresolvedCount === 1 ? 'conflict' : 'conflicts'} left</h2></div></div>
            <div class="insight-list">
              <div class="insight-item"><strong>Same-field edits need you</strong><span>Both values are preserved until you choose. Choosing updates the other device on next sync.</span></div>
              <div class="insight-item"><strong>Different fields merge</strong><span>If desktop edits Tuesday squat and Android edits Thursday notes, both changes merge without asking.</span></div>
              <div class="insight-item"><strong>Clock differences do not decide</strong><span>Ordering uses server sequence and per-device revision counters — never wall-clock time alone.</span></div>
              <div class="insight-item"><strong>Active workouts protected</strong><span>Live sets are never replaced by an older desktop snapshot.</span></div>
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Resolved history</p><h2 style="font-size:.9rem">Kept locally for audit</h2></div></div>
            <p class="muted" style="font-size:.72rem">Every resolution records which value was kept, when, on which device and what happened to the alternative. Undo reverses it until the next sync confirms it.</p>
            <div class="row wrap" style="margin-top:.55rem"><a class="btn quiet small" href="#/sync">Back to sync status</a></div>
          </section>
        </aside>
      </div>`;
    return desktopShell({ active: 'conflicts', eyebrow: 'Sync · needs your review', title: 'Resolve changes', actions: `<button class="btn quiet small" data-action="preserved" data-name="Conflict help">How conflicts work</button>`, content });
  }

  // =========================================================================
  // SCREEN: 15 — Appearance & launcher icon settings (mobile)
  // =========================================================================
  function appearanceScreen() {
    const accent = D.appearance.accents.find((a) => a.id === state.accent) || D.appearance.accents[0];
    const resolvedMode = state.theme === 'system' ? 'dark' : state.theme;
    const bg = resolvedMode === 'light' ? '#f8f7f3' : resolvedMode === 'black' ? '#000000' : '#151614';
    const accentText = resolvedMode === 'light'
      ? (state.accent === 'teal' ? '#087465' : adjustForContrast(accent.hex, [bg, '#ffffff'], 4.5, false))
      : (state.accent === 'teal' ? '#9fe4cf' : adjustForContrast(accent.hex, [bg, '#20231f'], 4.5, true));
    const ratio = contrast(accentText, bg);
    const selectedIconName = D.appearance.icons.find((i) => i.id === state.selectedIcon)?.name || 'Studio';
    const content = `
      ${subpageHead('#/home', 'Home', 'Appearance', `<span class="chip">Device-local</span>`)}
      <main class="mobile-content">
        <p class="eyebrow" style="padding:0 .15rem">Settings · Appearance &amp; personalisation</p>
        <section class="settings-preview" aria-label="Live appearance preview">
          <div class="row between"><div class="wordmark" style="font-size:1rem">open<span>Hybrid</span></div><span class="chip">${state.theme === 'black' ? 'AMOLED' : state.theme === 'system' ? 'System' : state.theme === 'light' ? 'Light' : 'Dark'}</span></div>
          <div class="row" style="align-items:flex-end;justify-content:space-between"><div><p class="eyebrow">Today · Upper A</p><strong style="font-size:1.1rem;display:block;margin-top:.1rem">Ready to train</strong></div><button type="button" class="btn primary small">Start</button></div>
          <div class="row wrap"><span class="chip accent">${icon('check', 'icon-sm')}${esc(accent.name)}</span><span class="chip">AA ${ratio.toFixed(1)}:1 accent contrast</span><span class="chip">${state.seasonMode === 'off' ? 'No season' : state.seasonMode === 'auto' ? 'Season auto' : 'Season on'}</span></div>
        </section>

        <section class="setting-group" aria-labelledby="themeGroupTitle">
          <div class="setting-group-head"><div><p class="eyebrow">Theme &amp; colour</p><h2 id="themeGroupTitle">Appearance</h2></div><button type="button" class="btn ghost small" data-action="reset-appearance">Reset</button></div>
          <div class="setting-body">
            <div><span class="eyebrow" style="display:block;margin-bottom:.3rem">Mode</span>
              <div class="pill-tabs" role="group" aria-label="Theme mode">${D.appearance.modes.map((m) => `<button type="button" data-action="set-mode" data-mode="${m.id}" aria-pressed="${state.theme === m.id}" class="${state.theme === m.id ? 'is-selected' : ''}">${m.label}</button>`).join('')}</div>
            </div>
            <div><span class="eyebrow" style="display:block;margin-bottom:.3rem">Accent colour · 12 curated accents plus custom; eight shown</span>
              <div class="s3-swatch-grid" role="group" aria-label="Accent colour">${D.appearance.accents.map((a) => `<button type="button" class="swatch" data-action="set-accent" data-accent="${a.id}" aria-pressed="${state.accent === a.id}"><span class="sw" style="background:${a.hex}"></span><span>${esc(a.name)}</span></button>`).join('')}</div>
              <p class="faint" style="font-size:.62rem;margin-top:.35rem">Contrast is checked against the chosen surfaces; the engine adjusts text-on-accent to stay readable. Custom hex entry stays validated in production.</p>
            </div>
            <div class="setting-row"><div><span class="label">Surface style</span><div class="note">Neutral surfaces or a subtle accent tint. Charts keep semantic domain colours.</div></div><div class="seg" role="group" aria-label="Surface style"><button type="button" class="${state.surfaceStyle === 'neutral' ? 'is-selected' : ''}" data-action="set-surface" data-surface="neutral" aria-pressed="${state.surfaceStyle === 'neutral'}">Neutral</button><button type="button" class="${state.surfaceStyle === 'tinted' ? 'is-selected' : ''}" data-action="set-surface" data-surface="tinted" aria-pressed="${state.surfaceStyle === 'tinted'}">Tinted</button></div></div>
          </div>
        </section>

        <section class="setting-group" aria-labelledby="seasonGroupTitle">
          <div class="setting-group-head"><div><p class="eyebrow">Optional</p><h2 id="seasonGroupTitle">Seasonal themes</h2></div><span class="chip">${state.seasonMode === 'off' ? 'Off' : state.seasonMode === 'auto' ? 'Automatic' : 'Always on'}</span></div>
          <div class="setting-body">
            <p class="faint" style="font-size:.66rem">Off by default. Windows use local device time. Seasonal accents never change chart semantics, safety states or workout controls.</p>
            <div class="season-row">
              <span class="season-art" aria-hidden="true">${icon('sparkle')}</span>
              <div><strong>Christmas</strong><span>1–31 December · subtle or festive · snow can be disabled and respects reduced motion</span></div>
              <div class="seg" role="group" aria-label="Christmas seasonal theme">${['off', 'auto', 'on'].map((m) => `<button type="button" class="${state.seasonMode === m ? 'is-selected' : ''}" data-action="set-season" data-season="${m}" aria-pressed="${state.seasonMode === m}">${m === 'off' ? 'Off' : m === 'auto' ? 'Auto' : 'On'}</button>`).join('')}</div>
            </div>
            <p class="faint" style="font-size:.62rem">Also available: New Year (1–7 Jan), Halloween (24–31 Oct), Easter, optional Birthday. No new dependencies or remote assets.</p>
          </div>
        </section>

        <section class="setting-group" aria-labelledby="personalGroupTitle">
          <div class="setting-group-head"><div><p class="eyebrow">Personalise</p><h2 id="personalGroupTitle">Typography, density &amp; background</h2></div></div>
          <div class="setting-body">
            <div class="setting-row"><div><span class="label">Text size</span><div class="note">Existing Appearance sizes: Default 100%, Large 112.5%, Extra large 125%. 200% zoom is a required stress test on every screen.</div></div>
              <div class="seg" role="group" aria-label="Text size">${[['default', 'Default'], ['large', 'Large'], ['xlarge', 'Extra']].map(([id, label]) => `<button type="button" class="${state.textSize === id ? 'is-selected' : ''}" data-action="set-text-size" data-size="${id}" aria-pressed="${state.textSize === id}">${label}</button>`).join('')}</div>
            </div>
            <div class="setting-row"><div><span class="label">Density</span><div class="note">Comfortable or compact rows. Density never shrinks primary touch targets below 44 px.</div></div>
              <div class="seg" role="group" aria-label="Density"><button type="button" class="${state.density === 'comfortable' ? 'is-selected' : ''}" data-action="set-density" data-density="comfortable" aria-pressed="${state.density === 'comfortable'}">Comfortable</button><button type="button" class="${state.density === 'compact' ? 'is-selected' : ''}" data-action="set-density" data-density="compact" aria-pressed="${state.density === 'compact'}">Compact</button></div>
            </div>
            <a href="#/home-photo" class="row" style="text-decoration:none;color:inherit;gap:.65rem;align-items:center;padding:.5rem 0;border-top:1px solid var(--divider);min-height:52px">
              <span style="width:3.2rem;height:3.2rem;border-radius:10px;background-image:url('assets/synthetic-backdrop.svg');background-size:cover;background-position:center;flex:none;border:1px solid var(--divider)"></span>
              <span class="grow"><span class="label" style="display:block;font-size:.78rem;font-weight:600">Home background photo</span><span class="note" style="display:block;font-size:.66rem;color:var(--text-2)">Crop, focus, dimming and blur · stored on device · EXIF removed · no upload</span></span>
              ${icon('chevronRight', 'icon-sm')}
            </a>
          </div>
        </section>

        <section class="setting-group" aria-labelledby="iconGroupTitle">
          <div class="setting-group-head"><div><p class="eyebrow">Android launcher · device-local</p><h2 id="iconGroupTitle">App icon</h2></div><span class="chip">Selected: ${esc(selectedIconName)}</span></div>
          <div class="setting-body">
            <div class="icon-grid" role="group" aria-label="Launcher icon">${D.appearance.icons.map((ic) => `<button type="button" class="icon-choice" data-action="set-icon" data-icon="${ic.id}" aria-pressed="${state.selectedIcon === ic.id}">${launcherTile(ic.id)}<span>${esc(ic.name)}</span></button>`).join('')}</div>
            <p class="faint" style="font-size:.62rem">Adaptive foreground/background + monochrome themed layers. Switching uses safe aliases that enable the new entry, verify the package manager state and roll back to the previous icon if anything fails. On this launch, the original launcher entry is preserved; no duplicate or missing icon. Web/PWA shows preview only and never changes another device’s launcher.</p>
          </div>
        </section>

        <p class="faint" style="font-size:.62rem">Appearance, backgrounds and launcher choice are device-local. Standard backup can include appearance preferences when explicitly chosen; photos stay local unless included in an explicit full backup.</p>
      </main>`;
    return mobileShell(content, { dock: false });
  }

  // =========================================================================
  // PRIMARY HISTORY CONCEPT (R1) — five-item persistent destination
  // =========================================================================
  function historyFiltered() {
    const q = state.historyQuery.trim().toLowerCase();
    return (D.historyRecords || []).filter((r) => {
      const matchFilter = state.historyFilter === 'All' || r.domain === state.historyFilter.toLowerCase().replace('running', 'endurance') || (state.historyFilter === 'All');
      const filterValue = state.historyFilter.toLowerCase();
      const okFilter = state.historyFilter === 'All' || filterValue === r.kind || (filterValue === 'strength' && r.domain === 'strength') || (filterValue === 'running' && r.domain === 'endurance') || (filterValue === 'conditioning' && r.domain === 'conditioning') || (filterValue === 'motorsport' && r.domain === 'motorised') || (filterValue === 'recovery' && r.domain === 'recovery');
      const okQuery = !q || `${r.title} ${r.meta} ${r.source} ${r.date}`.toLowerCase().includes(q);
      return okFilter && okQuery;
    });
  }
  function historyScreen() {
    const record = state.historySelected ? (D.historyRecords || []).find((r) => r.id === state.historySelected) : null;
    const filters = ['All', 'Strength', 'Running', 'Conditioning', 'Motorsport', 'Recovery'];
    const content = record ? `
      <header class="app-head"><div class="wordmark">open<span>Hybrid</span></div><div class="head-actions">${historyQuickLink()}<a class="icon-btn" href="#/appearance" aria-label="Settings">${icon('settings')}</a></div></header>
      <main class="mobile-content">
        <button type="button" class="back-link" data-action="history-back" aria-label="Back to History">${icon('chevronLeft', 'icon-sm')}History</button>
        <section class="card" aria-labelledby="historyDetailTitle">
          <div class="row wrap" style="gap:.35rem"><span class="chip">${esc(record.kind)}</span><span class="chip">${esc(record.source)}</span><span class="chip">${esc(record.date)}</span></div>
          <h1 id="historyDetailTitle" style="font-size:1.5rem;margin:.45rem 0 .2rem">${esc(record.title)}</h1>
          <p class="muted" style="font-size:.78rem">${esc(record.meta)}</p>
          <hr class="flat-divider">
          <p class="muted" style="font-size:.78rem">${esc(record.detail)}</p>
          <div class="row wrap" style="margin-top:.85rem"><button type="button" class="btn primary small" data-action="preserved" data-name="Repeat workout">Repeat</button><button type="button" class="btn quiet small" data-action="preserved" data-name="Edit saved record">Edit</button><button type="button" class="btn ghost small" data-action="preserved" data-name="Share record">Share</button></div>
        </section>
        <p class="faint" style="font-size:.64rem">Exact record detail · Back returns to the History list with the previous search/filter preserved.</p>
      </main>` : `
      <header class="app-head"><div class="wordmark">open<span>Hybrid</span></div><div class="head-actions">${historyQuickLink()}<a class="icon-btn" href="#/appearance" aria-label="Settings">${icon('settings')}</a></div></header>
      <main class="mobile-content">
        <section class="page-head"><div><p class="eyebrow">Exact records</p><h1>History</h1></div><span class="chip">${state.navMode === 'five' ? 'Primary destination' : 'Header action'}</span></section>
        <label><span class="sr-only">Search history</span><div class="row" style="gap:.35rem"><input id="historySearchInput" class="input grow" type="search" placeholder="Search records, dates, sources" value="${esc(state.historyQuery)}" data-input="history-search"><button type="button" class="btn quiet small" data-action="preserved" data-name="History filters" aria-label="History filters" style="min-width:44px;width:44px">${icon('filter', 'icon-sm')}</button></div></label>
        <div class="pill-tabs" role="group" aria-label="History view">${[['list', 'List'], ['calendar', 'Calendar']].map(([id, label]) => `<button type="button" class="${state.historyView === id ? 'is-selected' : ''}" data-action="set-history-view" data-view="${id}" aria-pressed="${state.historyView === id}">${label}</button>`).join('')}</div>
        <div class="row wrap" role="group" aria-label="Filter history by activity">${filters.map((f) => `<button type="button" class="chip ${state.historyFilter === f ? 'accent' : ''}" data-action="set-history-filter" data-filter="${f}" aria-pressed="${state.historyFilter === f}" style="min-height:44px">${f}</button>`).join('')}</div>
        ${state.historyView === 'calendar' ? `<section class="card" aria-label="January 2027 history calendar"><div class="card-title-row"><h3 style="font-size:.9rem">January 2027</h3><span class="faint" style="font-size:.64rem">Recorded days</span></div><div class="mini-month" style="margin-top:.55rem"><div class="head"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>${[28,29,30,31,1,2,3,4,5,6,7,8,9,10].map((n, i) => `<span class="${n === 2 && i >= 7 ? 'has-plan' : i === 7 ? 'today' : ''}">${n}</span>`).join('')}</div><p class="faint" style="font-size:.64rem;margin-top:.5rem">Calendar and list read the exact same records; days with records can be opened for detail.</p></section>` : ''}
        <section aria-label="History records" class="stack tight">
          <div class="row between"><h2 style="font-size:.85rem">${historyFiltered().length} ${historyFiltered().length === 1 ? 'record' : 'records'}</h2><span class="faint" style="font-size:.64rem">${state.historyFilter} · newest first</span></div>
          ${historyFiltered().length ? historyFiltered().map((r) => `<button type="button" class="food-result" data-action="history-open" data-id="${esc(r.id)}">
            <span class="row between"><strong style="font-size:.84rem">${esc(r.title)}</strong><span class="faint" style="font-size:.64rem">${esc(r.date)}</span></span>
            <span class="muted" style="font-size:.7rem">${esc(r.meta)}</span>
            <span class="row wrap" style="gap:.3rem"><span class="chip" style="font-size:.56rem;padding:.06rem .3rem">${esc(r.source)}</span><span class="chip" style="font-size:.56rem;padding:.06rem .3rem">${esc(r.kind)}</span></span>
          </button>`).join('') : `<div class="banner"><span>No records match that search/filter. Clear the search or choose All to see exact history.</span></div>`}
        </section>
        <p class="faint" style="font-size:.62rem">Synthetic exact records · search, filters and calendar use the same rows. Detail opens with an explicit Back to History.</p>
      </main>`;
    return mobileShell(content, { dock: true, active: 'history' });
  }

  // =========================================================================
  // SCREEN: 16 — Integrated navigation concepts
  // =========================================================================
  function navigationPreview(conceptId) {
    const dockNames = ['Home', 'Train', 'History', 'Analytics', 'Plans'];
    const screenText = conceptId === 'A'
      ? 'Home · five-item default<br>Optional four-item mode keeps History action'
      : conceptId === 'B'
        ? 'Home module hub · same five-item nav'
        : 'Analytics-led insights · same five-item nav';
    return `<div class="nav-phone" aria-label="Mobile dock preview concept ${conceptId}">
      <div class="nav-phone-screen">${screenText}</div>
      <div class="nav-dock-demo five">${dockNames.map((n, i) => `<span class="${i === 0 ? 'active' : ''}">${n}</span>`).join('')}</div>
    </div>`;
  }
  function navigationScreen() {
    const selected = state.navConcept || D.navigation.recommended;
    const concept = D.navigation.concepts.find((c) => c.id === selected) || D.navigation.concepts[0];
    const content = `
      <div class="banner info">${icon('info', 'icon-sm')}<span><strong>Five-item default preserved.</strong> New keeps Home | Train | History | Analytics | Plans by default, with optional four-item mode and Classic behaviour preserved. No sixth tab is added; Fuel and Coach remain contextual through Home, Analytics, quick actions, Settings and desktop navigation.</span></div>
      <div class="grid-12">
        <section class="span-7 panel" aria-labelledby="navConceptTitle">
          <div class="panel-head"><div><p class="eyebrow">Three reviewed navigation concepts</p><h2 id="navConceptTitle">Choose a direction to inspect</h2><p class="sub">All three preserve the five-item default, optional four-item mode, History as a genuine primary destination and the existing 552-intent registry.</p></div><span class="chip accent">Recommended: A</span></div>
          <div class="pill-tabs" role="group" aria-label="Navigation concept" style="margin-bottom:.6rem">
            ${D.navigation.concepts.map((c) => `<button type="button" data-action="set-nav-concept" data-concept="${c.id}" aria-pressed="${selected === c.id}" class="${selected === c.id ? 'is-selected' : ''}">${c.id} · ${c.id === 'A' ? 'Five + four' : c.id === 'B' ? 'Home hub' : 'Analytics-led'}</button>`).join('')}
          </div>
          <div class="row" style="align-items:flex-start;gap:1rem;flex-wrap:wrap">
            ${navigationPreview(selected)}
            <div class="grow" style="min-width:min(14rem, 100%)">
              <div class="row wrap" style="gap:.35rem"><span class="chip ${selected === 'A' ? 'accent' : ''}">${selected === 'A' ? 'Recommended' : concept.tagline}</span><span class="chip">5 default · 4 optional</span></div>
              <h3 style="font-size:1.1rem;margin:.4rem 0 .25rem">${esc(concept.name)}</h3>
              <p class="muted" style="font-size:.74rem">${esc(concept.summary)}</p>
              <div class="row wrap" style="margin-top:.6rem"><span class="chip good">${esc(concept.pros[0])}</span><span class="chip warn">${esc(concept.cons[0])}</span></div>
            </div>
          </div>
          <hr class="flat-divider">
          <div class="grid-12" style="gap:.65rem">
            <div class="span-6"><p class="eyebrow">Where it wins</p><ul class="evidence-list">${concept.pros.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>
            <div class="span-6"><p class="eyebrow">Trade-offs</p><ul class="evidence-list">${concept.cons.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>
          </div>
        </section>
        <aside class="span-5 stack">
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Reachability</p><h2>Tap paths</h2></div></div>
            <div class="nav-path"><span class="tap-badge">Food diary</span> <b>${esc(concept.taps.diary)}</b></div>
            <div class="nav-path" style="margin-top:.35rem"><span class="tap-badge">Coaching</span> <b>${esc(concept.taps.coaching)}</b></div>
            <div class="nav-path" style="margin-top:.35rem"><span class="tap-badge">Sync</span> <b>${esc(concept.taps.sync)}</b></div>
            <div class="nav-path" style="margin-top:.35rem"><span class="tap-badge">Server</span> <b>${esc(concept.taps.server)}</b></div>
          </section>
          <section class="panel" style="border-left:2px solid var(--accent)">
            <p class="eyebrow">Workout logging priority</p>
            <p class="muted" style="font-size:.72rem;margin:.25rem 0 .45rem">While a workout is active, the cockpit owns the screen: mobile dock hides, desktop sidebar collapses to focus mode, and nutrition, coaching and server controls never appear beside set inputs.</p>
            <div class="row wrap"><span class="chip">0 extra taps</span><span class="chip">No food prompts mid-set</span><span class="chip">Rest timer unaffected</span></div>
          </section>
        </aside>
        <section class="span-12 panel" aria-labelledby="navMapTitle">
          <div class="panel-head"><div><p class="eyebrow">One app, every surface</p><h2 id="navMapTitle">Integrated entry map (recommended direction A)</h2><p class="sub">Mobile dock keeps the New five-item default (Home, Train, History, Analytics, Plans) or optional four-item mode with a persistent History action. Classic remains Home, Train, Progress, Plans. Desktop navigation exposes the same canonical owners directly.</p></div></div>
          <div class="nav-map-grid">
            <div class="nav-map-card"><strong>Home</strong><span>Today decision · Fuel card · Coach note · quick actions · week rail.</span><span class="nav-path"><b>Food diary:</b> Home → Fuel card/quick action (1 tap). <b>Coach:</b> Home → Coach note (1 tap).</span></div>
            <div class="nav-map-card"><strong>Train</strong><span>Unchanged workout landing, logger, library and history entry. Nutrition/coaching stay out of the cockpit.</span><span class="nav-path"><b>Food:</b> not here. <b>Active workout:</b> focus mode, 0 distractions.</span></div>
            <div class="nav-map-card"><strong>History</strong><span>Genuine primary destination in five-item mode with persistent dock, correct Back, search, filters, calendar/list and exact record details.</span><span class="nav-path"><b>History:</b> persistent dock (five-item) or persistent header action (four-item).</span></div>
            <div class="nav-map-card"><strong>Analytics</strong><span>All nine Analytics categories and detailed reports preserved (Classic label: Progress). Adds a Nutrition band (when enabled) linking to insights.</span><span class="nav-path"><b>Insights:</b> Analytics → Nutrition → Diary / Coach.</span></div>
            <div class="nav-map-card"><strong>Plans &amp; Settings</strong><span>Existing plans, calendar, editor, routines; Settings gear on Home with 4.0 categories; new leaves: Backgrounds, Nutrition, Sync &amp; server, Coaching.</span><span class="nav-path"><b>Server:</b> Settings → Data &amp; privacy. <b>Editor:</b> Plans → Week → Day.</span></div>
            <div class="nav-map-card"><strong>Desktop sidebar</strong><span>Dashboard, Calendar, Plan editor, History then Fuel, Coach, Sync, Server.</span><span class="nav-path"><b>Every module:</b> 1 click; keyboard landmarks and [ / ] week navigation.</span></div>
          </div>
        </section>
      </div>`;
    return desktopShell({ active: 'navigation', eyebrow: 'M0 · Information architecture', title: 'Integrated navigation', content });
  }

  // =========================================================================
  // Design alternatives (desktop)
  // =========================================================================
  function alternativesScreen() {
    const opt = (title, desc, verdict, recommended) => `<div class="alt-option ${recommended ? 'recommended' : ''}"><span class="tap-badge">${recommended ? '✓' : '·'}</span><div><strong>${esc(title)}</strong><span>${esc(desc)}</span></div><span class="verdict">${esc(verdict)}</span></div>`;
    const content = `
      <div class="banner info">${icon('info', 'icon-sm')}<span>Major decisions compared against Studio, accessibility, offline-first and privacy constraints. Recommended options are marked; this page is decision support for owner review, not implementation.</span></div>
      <div class="alt-grid">
        <section class="alt-card">
          <p class="eyebrow">Navigation</p><h3>How Food and Coach enter the app</h3>
          <div class="alt-options">
            ${opt('A · Five-item default + optional four-item + contextual modules', 'New keeps Home | Train | History | Analytics | Plans by default; optional four-item mode + persistent History action; Classic unchanged. Fuel/Coach contextual via Home, Analytics, Settings, desktop.', 'Recommended', true)}
            ${opt('B · Five-item default + Home module hub', 'Same navigation; Fuel/Coach grouped in a Home Modules hub. History preserved; no sixth tab.', 'Alternative', false)}
            ${opt('C · Five-item default + Analytics-led modules', 'Same navigation; nutrition insights and coaching review led by Analytics; less daily Food visibility.', 'Alternative', false)}
          </div>
          <a class="btn quiet small" href="#/navigation">Inspect concept A/B/C</a>
        </section>
        <section class="alt-card">
          <p class="eyebrow">Home background</p><h3>How a personal photo meets Studio</h3>
          <div class="alt-options">
            ${opt('Full-bleed hero with bounded scrim', 'Photo behind header, greeting and Today card only; rest of Home stays paper/charcoal. Dimming and blur controls; contrast audit.', 'Recommended', true)}
            ${opt('Contained card background', 'Photo kept inside one card; less immersive, more predictable.', 'Alternative', false)}
            ${opt('Subtle top wash', 'Low-opacity photo strip; barely personal.', 'Alternative', false)}
          </div>
          <a class="btn quiet small" href="#/home-background-options">Compare treatments</a>
        </section>
        <section class="alt-card">
          <p class="eyebrow">Food data access</p><h3>Licensing, privacy and offline reliability</h3>
          <div class="alt-options">
            ${opt('Bundled seed + optional consented online lookup', 'AFCD-focused seed and custom foods work offline. Online Open Food Facts search via consent or self-hosted proxy with attribution/cache; no third-party account or API key in the client.', 'Recommended', true)}
            ${opt('Browser direct to Open Food Facts', 'Simple but exposes user IP to a third party on every scan and complicates rate limits / custom User-Agent and ODbL caching.', 'Alternative', false)}
            ${opt('Online-only database', 'Breaks the offline promise and makes logging impossible in gyms with poor signal.', 'Rejected', false)}
          </div>
        </section>
        <section class="alt-card">
          <p class="eyebrow">Sync protocol</p><h3>How devices converge safely</h3>
          <div class="alt-options">
            ${opt('Entity operation log + field merge + explicit conflicts', 'Stable IDs, idempotent operations, tombstones, server sequence, protected active work, user-resolved same-field conflicts.', 'Recommended', true)}
            ${opt('Whole-state last-write-wins', 'Simple, but can erase an active workout or unrelated edits from another device.', 'Rejected', false)}
            ${opt('WebDAV / file sync of one JSON backup', 'No server code, but large conflicts, partial corruption and no per-entity merge or history.', 'Rejected', false)}
          </div>
        </section>
        <section class="alt-card">
          <p class="eyebrow">Coaching engine</p><h3>Transparent recommendations by default</h3>
          <div class="alt-options">
            ${opt('Deterministic local rules + explanation contract', 'Runs offline, every suggestion names evidence, confidence, missing data and alternatives. No medical claims.', 'Recommended', true)}
            ${opt('Optional AI presentation layer', 'Could rephrase an already-computed suggestion later; never the source of truth and never required.', 'Later, optional', false)}
            ${opt('Cloud LLM coach', 'Conflicts with no-account/offline/privacy defaults and cannot be verified reproducibly.', 'Rejected', false)}
          </div>
        </section>
        <section class="alt-card">
          <p class="eyebrow">Desktop shell</p><h3>How large screens get deliberate structure</h3>
          <div class="alt-options">
            ${opt('Persistent left sidebar + responsive grids', 'Clear destinations, 12-column dashboard, multi-pane calendar/editor; collapses to top bar under 900 px and hides in workout focus mode.', 'Recommended', true)}
            ${opt('Top navigation tabs only', 'Familiar but wastes vertical space and scales poorly across many modules.', 'Alternative', false)}
            ${opt('Icon-only rail', 'Compact but harder to learn and less clear for Food / Coach / Sync labels.', 'Alternative', false)}
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><div><p class="eyebrow">Recommended combined direction</p><h2>Quiet Studio, progressive modules, deliberate desktop</h2></div><span class="chip accent">M0 recommendation</span></div>
        <p class="muted" style="font-size:.76rem">Preserve the New five-item default (Home | Train | History | Analytics | Plans), optional four-item mode and Classic behaviour. Add Food and Coach as optional contextual modules via Home, Analytics, quick actions, Settings and desktop navigation. Use Studio tokens, full-bleed hero backgrounds with contrast controls, a persistent desktop sidebar with focus-mode cockpit, an entity-based offline-first sync protocol with explicit conflict resolution, and deterministic evidence-based coaching. Every new feature remains optional, device-local by default and exportable.</p>
      </section>`;
    return desktopShell({ active: 'alternatives', eyebrow: 'M0 · Design decision support', title: 'Design alternatives', content });
  }

  // Home background treatment comparison (desktop)
  function homeBackgroundOptionsScreen() {
    const bg = 'assets/synthetic-backdrop.svg';
    const phone = (cls, label, title, desc, recommended) => {
      const art = cls === 'variant-card'
        ? `<div class="mini-hero mini-hero--plain"><div style="position:relative;z-index:1"><p class="eyebrow" style="color:var(--text-3)">Monday 4 January</p><h4 style="color:var(--text)">Good morning, Avery</h4><p style="color:var(--text-2)">Upper A · Week 4</p></div><div class="mini-card-treatment"><div class="mini-card-photo" aria-hidden="true" style="background-image:url('${bg}')"></div><div class="mini-card-copy"><p class="eyebrow">Today · Strength</p><strong>Upper A</strong><span>60 min</span></div></div></div>`
        : cls === 'variant-wash'
          ? `<div class="mini-hero mini-hero--wash"><div class="mini-wash-photo" aria-hidden="true" style="background-image:url('${bg}')"></div><div style="position:relative;z-index:1"><p class="eyebrow" style="color:var(--text-3)">Monday 4 January</p><h4 style="color:var(--text)">Good morning, Avery</h4><p style="color:var(--text-2)">Upper A · Week 4</p></div><div class="mini-wash-card"><strong>Upper A</strong><span>60 min · 4 exercises</span></div></div>`
          : `<div class="mini-hero" style="background-image:url('${bg}');background-size:cover;background-position:center">
        <div class="mini-bg" style="background-image:url('${bg}');background-size:cover;background-position:50% 45%"></div>
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,12,11,.42),rgba(8,12,11,.74));z-index:0"></div>
        <div style="position:relative;z-index:1"><p class="eyebrow" style="color:rgba(244,247,245,.78)">Monday 4 January</p><h4>Good morning, Avery</h4><p>Upper A · Week 4</p></div>
      </div>`;
      return `<div class="phone-mini ${cls}">
      ${art}
      <div class="mini-body">
        <div class="row between"><strong style="color:var(--text);font-size:.68rem">${label} · ${esc(title)}</strong>${recommended ? '<span class="chip accent" style="font-size:.54rem">Recommended</span>' : ''}</div>
        <p>${esc(desc)}</p>
        <div class="mini-bar"><span style="width:62%"></span></div>
      </div>
    </div>`;
    };
    const content = `
      <div class="banner info">${icon('image', 'icon-sm')}<span>Same synthetic backdrop fixture shown three ways. Production uses the device photo picker, stores a resized metadata-stripped copy in IndexedDB, and never uploads it.</span></div>
      <div class="phone-mini-row">
        ${phone('variant-hero', 'A', 'Full-bleed hero', 'Photo behind header, greeting and Today card only; scrim + blur controls keep text readable. Rest of Home returns to Studio surface.', true)}
        ${phone('variant-card', 'B', 'Contained card', 'Photo cropped into a single card. Less immersive; more predictable contrast in every theme.', false)}
        ${phone('variant-wash', 'C', 'Subtle top wash', 'Low-opacity photo band behind the status area. Personal but very restrained.', false)}
      </div>
      <div class="grid-12">
        <section class="span-4 panel"><p class="eyebrow">Readability contract</p><p class="muted" style="font-size:.72rem;margin-top:.25rem">Text over the hero must clear 4.5:1 at every dimming setting. Scrim is computed, not left to the photo; controls below hero keep the live preview.</p></section>
        <section class="span-4 panel"><p class="eyebrow">Storage</p><p class="muted" style="font-size:.72rem;margin-top:.25rem">Max 2048 px edge, re-encode to WebP/JPEG, strip EXIF/GPS, cap 12 MB per image, device-local, explicit backup opt-in only.</p></section>
        <section class="span-4 panel"><p class="eyebrow">Removal</p><p class="muted" style="font-size:.72rem;margin-top:.25rem">Remove or restore default keeps the Studio surface; closing the editor never saves a crop or dim change without Save.</p></section>
      </div>`;
    return desktopShell({ active: 'alternatives', eyebrow: 'Personalisation · Home background', title: 'Background treatment options', content });
  }

  // =========================================================================
  // SCREEN: 17 — Desktop nutrition diary (extra M2 surface)
  // =========================================================================
  function desktopFoodScreen() {
    const totals = diaryTotals();
    const targets = state.diary.targets;
    const remaining = Math.max(0, targets.kcal - totals.kcal);
    const mealBlocks = state.diary.meals.map((meal) => `<section class="panel" aria-labelledby="df-${meal.id}">
      <div class="panel-head"><div><p class="eyebrow">${meal.entries.length ? `${meal.entries.length} item${meal.entries.length === 1 ? '' : 's'}` : 'Empty'}</p><h2 id="df-${meal.id}">${esc(meal.name)}</h2></div><span class="chip">${state.energyUnit === 'kJ' ? `${fmt(kJ(mealTotals(meal)))} kJ` : `${fmt(mealTotals(meal))} kcal`}</span></div>
      ${meal.entries.map((entry) => {
        const n = entryNutrition(entry);
        return `<div class="desk-meal-entry"><div><strong style="font-size:.78rem">${esc(entry.name)}</strong><div class="muted" style="font-size:.64rem">${esc(entry.servingLabel)} · <span class="chip" style="font-size:.54rem;padding:.04rem .26rem">${esc(entry.source)}</span></div></div><span class="muted num" style="font-size:.72rem">P ${n.protein} · C ${n.carbs} · F ${n.fat}</span><span class="row" style="gap:.2rem"><span class="num" style="font-size:.74rem">${state.energyUnit === 'kJ' ? `${fmt(kJ(n.kcal))} kJ` : `${fmt(n.kcal)} kcal`}</span><button type="button" class="entry-remove" data-action="remove-entry" data-meal="${meal.id}" data-entry="${entry.id}" aria-label="Remove ${esc(entry.name)}">${icon('x', 'icon-sm')}</button></span></div>`;
      }).join('')}
      <button type="button" class="meal-add" data-action="open-search" data-meal="${meal.id}">${icon('plus', 'icon-sm')}Add food to ${esc(meal.name)}</button>
    </section>`).join('');
    const favourites = state.diary.favourites.map((id) => D.foods[id]).filter(Boolean);
    const content = `
      <div class="desk-food-layout">
        <div class="stack">
          <div class="row between wrap">
            <div class="row wrap"><button class="btn quiet small" data-action="preserved" data-name="Previous day">${icon('chevronLeft', 'icon-sm')}Previous</button><span class="chip">Today · Mon 4 January</span><button class="btn quiet small" data-action="preserved" data-name="Next day">Next${icon('chevronRight', 'icon-sm')}</button></div>
            <div class="row wrap">${energyToggle()}<button class="btn quiet small" data-action="copy-day">${icon('copy', 'icon-sm')}Copy day</button><a class="btn primary small" href="#/food-search">${icon('plus', 'icon-sm')}Add food</a></div>
          </div>
          ${mealBlocks}
        </div>
        <aside class="stack">
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">Training day target</p><h2>Energy &amp; macros</h2></div><span class="chip">${esc(targets.goal)}</span></div>
            <div class="fuel-numbers"><strong class="num">${energyText(remaining, state.energyUnit)}</strong><span class="muted" style="font-size:.7rem">remaining</span></div>
            <p class="muted" style="font-size:.68rem;margin:.15rem 0 .5rem">${energyText(totals.kcal, state.energyUnit)} logged of ${energyText(targets.kcal, state.energyUnit)}</p>
            <div class="progress" style="margin-bottom:.65rem"><span style="width:${pct(totals.kcal, targets.kcal).toFixed(1)}%"></span></div>
            <div class="macro-summary">
              ${macroRow('Protein', totals.protein, targets.protein, ' g', 'protein')}
              ${macroRow('Carbs', totals.carbs, targets.carbs, ' g', 'carbs')}
              ${macroRow('Fat', totals.fat, targets.fat, ' g', 'fat')}
              ${macroRow('Fibre', totals.fibre, targets.fibre, ' g', 'fibre')}
            </div>
            <div class="water-row" style="margin-top:.7rem;padding-top:.6rem;border-top:1px solid var(--divider)"><div><p class="eyebrow">Water</p><strong>${(state.diary.waterMl / 1000).toFixed(2)} L</strong></div><div class="water-controls"><button data-action="water-minus" aria-label="Remove 250 ml">−</button><button data-action="water-plus" aria-label="Add 250 ml">+</button></div></div>
          </section>
          <section class="panel">
            <div class="panel-head"><div><p class="eyebrow">One-tap add</p><h2 style="font-size:.9rem">Favourites</h2></div><a class="btn ghost small" href="#/food-search">Search</a></div>
            <div class="stack tight">${favourites.map((f) => `<div class="row between"><div><strong style="font-size:.74rem">${esc(f.name)}</strong><div class="muted" style="font-size:.64rem">${esc(f.servings[0].label)} · ${f.per100.kcal * f.servings[0].grams / 100 | 0} kcal</div></div><button class="btn quiet small" data-action="add-food" data-food="${f.id}" data-grams="${f.servings[0].grams}" data-meal="snacks" data-label="${esc(f.servings[0].label)}">${icon('plus', 'icon-sm')}Add</button></div>`).join('')}</div>
          </section>
          <section class="panel" style="border-left:2px solid var(--accent)">
            <p class="eyebrow">Coach note</p>
            <p class="muted" style="font-size:.72rem;margin:.25rem 0 .5rem">Dinner is unlogged. Today is incomplete, so Coach does not call protein low yet. Any target change remains a suggestion for you to review.</p>
            <div class="row wrap"><a class="btn quiet small" href="#/coaching">Daily coaching</a><a class="btn ghost small" href="#/nutrition-analytics">Insights</a></div>
          </section>
        </aside>
      </div>`;
    return desktopShell({ active: 'desktop-food', eyebrow: 'Fuel · Monday 4 January · synthetic diary', title: 'Food diary', actions: `<button class="btn quiet small" data-action="quick-calories">Quick calories</button>`, content });
  }

  // =========================================================================
  // Route table, rendering, events
  // =========================================================================
  function routeName() {
    const raw = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return raw || 'home';
  }
  function renderApp() {
    const route = routeName();
    let html = '';
    switch (route) {
      case 'home': html = homeScreen(); break;
      case 'history': html = historyScreen(); break;
      case 'home-photo': html = homePhotoScreen(); break;
      case 'desktop': html = desktopDashboardScreen(); break;
      case 'calendar': html = desktopCalendarScreen(); break;
      case 'editor': html = editorScreen(); break;
      case 'food': html = foodDiaryScreen(); break;
      case 'food-search': html = foodSearchScreen(); break;
      case 'food-scan': html = foodScanScreen(); break;
      case 'recipe': html = recipeScreen(); break;
      case 'nutrition-analytics': html = nutritionAnalyticsScreen(window.innerWidth >= 900); break;
      case 'coaching': html = coachingScreen(); break;
      case 'weekly-review': html = weeklyReviewScreen(); break;
      case 'server': html = serverSetupScreen(); break;
      case 'sync': html = syncScreen(); break;
      case 'conflicts': html = conflictsScreen(); break;
      case 'appearance': html = appearanceScreen(); break;
      case 'navigation': html = navigationScreen(); break;
      case 'alternatives': html = alternativesScreen(); break;
      case 'home-background-options': html = homeBackgroundOptionsScreen(); break;
      case 'desktop-food': html = desktopFoodScreen(); break;
      default: html = `<div class="proto-index"><h1>Not found</h1><p class="lead">Unknown prototype route “${esc(route)}”.</p><a class="btn primary" href="../prototypes/index.html">Prototype index</a></div>`;
    }
    return html;
  }
  function render() {
    applyAppearance();
    const root = document.getElementById('app');
    if (!root) return;
    root.innerHTML = renderApp();
    // Toast
    if (state.toast) {
      const toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.innerHTML = `<span>${esc(state.toast.message)}</span>${state.toast.undo ? '<button type="button" data-action="toast-undo">Undo</button>' : ''}`;
      root.appendChild(toast);
    }
    if (state.focusSelector) {
      const target = root.querySelector(state.focusSelector);
      state.focusSelector = null;
      if (target) {
        target.focus({ preventScroll: true });
        if (typeof target.setSelectionRange === 'function' && target.value != null) {
          const end = String(target.value).length;
          try { target.setSelectionRange(end, end); } catch { /* ignore */ }
        }
      }
    }
    if (typeof window.__afterPrototypeRender === 'function') window.__afterPrototypeRender(routeName());
    window.__athleteOsPrototype.route = routeName();
  }

  function updatePhotoLive() {
    const p = state.photo;
    const hero = document.querySelector('.photo-hero');
    if (hero) {
      hero.style.setProperty('--photo-dim', (p.dim / 100).toFixed(2));
      hero.style.setProperty('--photo-top', Math.max(0.25, p.dim / 100 - 0.12).toFixed(2));
      hero.style.setProperty('--photo-blur', `${p.blur}px`);
      hero.style.setProperty('--photo-pos', `${p.focusX}% ${p.focusY}%`);
      const bg = hero.querySelector('.photo-bg');
      if (bg) {
        const variant = PHOTO_VARIANTS[p.variant] || PHOTO_VARIANTS[0];
        bg.style.filter = `${variant.filter} blur(${p.blur}px)`;
      }
    }
    const setOut = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    setOut('photoDimOut', `${p.dim}%`);
    setOut('photoBlurOut', `${p.blur} px`);
    setOut('photoXOut', `${p.focusX}%`);
    setOut('photoYOut', `${p.focusY}%`);
  }
  function closeSheet() { state.sheet = null; render(); }

  // ---- Event handling ------------------------------------------------------
  function handleClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const dataset = target.dataset;
    const rerender = () => render();

    if (action === 'close-sheet') { if (event.target === target || target.tagName === 'BUTTON') closeSheet(); return; }
    if (action === 'preserved') { showToast(`${dataset.name || 'That surface'} is preserved from 0.42.1 — not part of this M0 concept screen`); return; }
    if (action === 'toast-undo') { if (state.toast?.undo) { const fn = state.toast.undo; state.toast = null; fn(); } else state.toast = null; rerender(); return; }
    if (action === 'day-detail') { showToast(`${dataset.day || 'Day'} detail is preserved from 0.42.1 — planning surfaces remain canonical`); return; }

    // Home / background
    if (action === 'open-photo-picker') { state.sheet = 'photo-picker'; rerender(); return; }
    if (action === 'pick-photo') { state.photo.variant = Number(dataset.index) || 0; state.photo.enabled = true; state.sheet = null; rerender(); return; }
    if (action === 'toggle-photo') { state.photo.enabled = !state.photo.enabled; rerender(); return; }
    if (action === 'restore-photo') { state.photo = { enabled: true, dim: 46, blur: 2, focusX: 50, focusY: 45, variant: 0 }; render(); return; }

    // Food diary
    if (action === 'set-energy-unit') { state.energyUnit = dataset.unit === 'kJ' ? 'kJ' : 'kcal'; rerender(); return; }
    if (action === 'remove-entry') {
      const mealName = state.diary.meals.find((m) => m.id === dataset.meal)?.name || 'meal';
      const undo = removeDiaryEntry(dataset.meal, dataset.entry);
      if (undo) showToast(`Removed from ${mealName}`, () => undo());
      return;
    }
    if (action === 'open-search') { state.searchMeal = dataset.meal || 'lunch'; state.selectedFoodId = null; location.hash = '#/food-search'; return; }
    if (action === 'water-plus') { state.diary.waterMl = Math.min(8000, state.diary.waterMl + 250); rerender(); return; }
    if (action === 'water-minus') { state.diary.waterMl = Math.max(0, state.diary.waterMl - 250); rerender(); return; }
    if (action === 'quick-calories') { showToast('Quick calorie entry uses the existing nutrition sheet contract — prototype entry only'); return; }
    if (action === 'copy-day') { showToast('Copied 4 meals to tomorrow (synthetic prototype) — historical day unchanged'); return; }
    if (action === 'toggle-alcohol') { showToast('Optional alcohol tracking is off by default'); return; }

    // Food search / scan
    if (action === 'set-search-source') { state.searchSource = dataset.source; rerender(); return; }
    if (action === 'select-food') { state.selectedFoodId = state.selectedFoodId === dataset.food ? null : dataset.food; state.servingId = 's1'; rerender(); return; }
    if (action === 'add-food') {
      const food = D.foods[dataset.food];
      const grams = Number(dataset.grams) || 100;
      const mealName = addDiaryEntry(dataset.food, grams, dataset.meal || state.searchMeal, dataset.label);
      if (food) showToast(`Added ${food.name} (${grams} g) to ${mealName}. Diary updated.`);
      rerender();
      return;
    }
    if (action === 'create-custom-food') { showToast('Custom food editor opens from barcode miss or search — scoped in M4'); return; }
    if (action === 'edit-custom-food') { showToast('User corrections create a local override with provenance; never edits a shared database'); return; }
    if (action === 'lookup-barcode') {
      const value = (state.barcodeInput || '').trim();
      const match = Object.values(D.foods).find((f) => f.barcode && f.barcode === value);
      state.barcodeResult = match ? match.id : null;
      rerender();
      return;
    }
    if (action === 'toggle-online-lookup') { state.onlineLookups = !state.onlineLookups; rerender(); return; }

    // Recipe
    if (action === 'remove-ingredient') { state.recipe.ingredients = state.recipe.ingredients.filter((i) => i.foodId !== dataset.food); state.recipeDirty = true; rerender(); return; }
    if (action === 'add-ingredient') {
      const select = document.getElementById('recipeAddSelect');
      const foodId = select?.value;
      if (!foodId || !D.foods[foodId]) { showToast('Choose an ingredient first'); return; }
      state.recipe.ingredients.push({ foodId, grams: D.foods[foodId].servings[0]?.grams || 100, preparation: 'added' });
      state.recipeDirty = true;
      rerender();
      return;
    }
    if (action === 'save-recipe') {
      if (!state.recipeDirty) { showToast('No recipe changes to save'); return; }
      state.recipe.version += 1;
      state.recipeDirty = false;
      state.recipeSavedAt = 'Just now';
      showToast(`Recipe saved as v${state.recipe.version} · earlier diary entries keep their logged values`);
      return;
    }

    // Coaching
    if (action === 'select-coach-alt') { state.coach.alt[dataset.id] = Number(dataset.index) || 0; rerender(); return; }
    if (action === 'accept-coach') { state.coach.decisions[dataset.id] = { state: 'accepted', alt: Number(dataset.index) || 0 }; rerender(); return; }
    if (action === 'dismiss-coach') { state.coach.decisions[dataset.id] = { state: 'dismissed', alt: 0 }; rerender(); return; }
    if (action === 'undo-coach') { delete state.coach.decisions[dataset.id]; rerender(); return; }

    // Weekly review
    if (action === 'accept-review') { state.review.decisions[dataset.id] = { state: 'accepted' }; rerender(); return; }
    if (action === 'dismiss-review') { state.review.decisions[dataset.id] = { state: 'dismissed' }; rerender(); return; }
    if (action === 'undo-review') { delete state.review.decisions[dataset.id]; rerender(); return; }

    // Server wizard
    if (action === 'wizard-step') { state.wizardStep = Number(dataset.step) || 0; rerender(); return; }
    if (action === 'next-wizard') { state.wizardStep = Math.min(3, state.wizardStep + 1); rerender(); return; }
    if (action === 'copy-wizard') { showToast('Docker Compose example copied (synthetic prototype)'); return; }
    if (action === 'test-connection') { state.wizardTested = true; rerender(); return; }
    if (action === 'run-test-backup') { showToast('Test backup completed · 24.6 MB · integrity check passed (synthetic)'); return; }

    // Sync
    if (action === 'sync-now') { state.syncToast = 'Just now'; showToast('Sync complete · 3 pending uploaded · 1 receipt skipped · nothing overwritten'); return; }
    if (action === 'revoke-device') { state.revokedDevices[dataset.device] = !state.revokedDevices[dataset.device]; rerender(); return; }
    if (action === 'generate-pair-code') {
      const codes = ['K7M4-Q2XP', 'R9D2-W5HN', 'T3P8-M6VC'];
      state.pairingIndex = (state.pairingIndex + 1) % codes.length;
      state.pairing = { ...state.pairing, code: codes[state.pairingIndex], expiresIn: '10 min', expires: '09:48' };
      rerender();
      return;
    }
    if (action === 'copy-pair-code') { showToast(`Pairing code ${state.pairing.code} copied (synthetic preview)`); return; }
    if (action === 'disconnect-server') { showToast('Prototype only: no server connection exists. On a real device this keeps all local records and stops syncing.'); return; }

    // Conflicts
    if (action === 'select-conflict-candidate') { state.conflicts.selected[dataset.id] = dataset.side; rerender(); return; }
    if (action === 'resolve-conflict') {
      const conflict = D.conflicts.find((c) => c.id === dataset.id);
      if (!conflict) return;
      const choice = dataset.choice;
      const value = choice === 'both' ? `${conflict.desktop.value} / ${conflict.android.value}` : choice === 'desktop' ? conflict.desktop.value : conflict.android.value;
      state.conflicts.resolutions[dataset.id] = { choice, value };
      state.conflicts.selected[dataset.id] = choice === 'both' ? null : choice;
      rerender();
      return;
    }
    if (action === 'undo-conflict') { delete state.conflicts.resolutions[dataset.id]; rerender(); return; }

    // Appearance
    if (action === 'set-mode') { state.theme = dataset.mode; rerender(); return; }
    if (action === 'set-accent') { state.accent = dataset.accent; rerender(); return; }
    if (action === 'set-surface') { state.surfaceStyle = dataset.surface; rerender(); return; }
    if (action === 'set-season') { state.seasonMode = dataset.season; rerender(); return; }
    if (action === 'set-text-size') { state.textSize = dataset.size; rerender(); return; }
    if (action === 'set-density') { state.density = dataset.density; rerender(); return; }
    if (action === 'set-icon') { state.selectedIcon = dataset.icon; rerender(); return; }
    if (action === 'reset-appearance') {
      state.theme = 'dark'; state.accent = 'teal'; state.selectedIcon = 'studio'; state.seasonMode = 'off'; state.textSize = 'default'; state.density = 'comfortable'; state.surfaceStyle = 'neutral';
      showToast('Appearance defaults restored', () => { render(); });
      return;
    }

    // Navigation / calendar / editor
    if (action === 'set-nav-concept') { state.navConcept = dataset.concept; rerender(); return; }
    if (action === 'history-open') { state.historySelected = dataset.id; rerender(); return; }
    if (action === 'history-back') { state.historySelected = null; rerender(); return; }
    if (action === 'set-history-filter') { state.historyFilter = dataset.filter; rerender(); return; }
    if (action === 'set-history-view') { state.historyView = dataset.view === 'calendar' ? 'calendar' : 'list'; rerender(); return; }
    if (action === 'set-calendar-filter') { state.calendarFilter = dataset.filter; rerender(); return; }
    if (action === 'select-day') { state.calendarSelected = dataset.day; rerender(); return; }
    if (action === 'select-week') { state.editor.weekId = dataset.week; rerender(); return; }
    if (action === 'select-editor-day') { state.editor.day = dataset.day; rerender(); return; }
    if (action === 'remove-exercise') {
      const key = `${state.editor.weekId}_${state.editor.day}`;
      const list = state.editor.drafts[key] || clone(D.program.days[state.editor.weekId]?.[state.editor.day]?.exercises || []);
      state.editor.drafts[key] = list.filter((e) => e.id !== dataset.id);
      if (!state.editor.saved[key]) state.editor.saved[key] = clone(list);
      state.editor.dirty = true;
      rerender();
      return;
    }
    if (action === 'add-exercise') {
      const select = document.getElementById('addExerciseSelect');
      const name = select?.value;
      if (!name) { showToast('Choose an exercise to add'); return; }
      const key = `${state.editor.weekId}_${state.editor.day}`;
      if (!state.editor.drafts[key]) { state.editor.saved[key] = clone(state.editor.drafts[key] || D.program.days.w4[state.editor.day]?.exercises || []); state.editor.drafts[key] = clone(state.editor.saved[key]); }
      state.editor.drafts[key].push({ id: `ex_added_${Date.now()}`, name, sets: 3, reps: '10', targetLoad: '20 kg', targetPercent: '—', restSec: 90, rpe: 8, note: 'Added in draft' });
      state.editor.dirty = true;
      rerender();
      return;
    }
    if (action === 'editor-reset') {
      const key = `${state.editor.weekId}_${state.editor.day}`;
      state.editor.drafts[key] = clone(state.editor.saved[key] || D.program.days.w4[state.editor.day]?.exercises || []);
      state.editor.dirty = false;
      rerender();
      return;
    }
    if (action === 'editor-save') {
      if (!state.editor.dirty) { showToast('No editor changes to save'); return; }
      const key = `${state.editor.weekId}_${state.editor.day}`;
      state.editor.saved[key] = clone(state.editor.drafts[key] || []);
      state.editor.dirty = false;
      state.editor.savedAt = 'Just now';
      showToast('Draft saved. Completed sessions keep their own snapshots.');
      return;
    }
  }

  function handleInput(event) {
    const target = event.target.closest('[data-input]');
    if (!target) return;
    const kind = target.dataset.input;
    if (kind === 'photo-dim') { state.photo.dim = Number(target.value) || 0; updatePhotoLive(); return; }
    if (kind === 'photo-blur') { state.photo.blur = Number(target.value) || 0; updatePhotoLive(); return; }
    if (kind === 'photo-x') { state.photo.focusX = Number(target.value) || 0; updatePhotoLive(); return; }
    if (kind === 'photo-y') { state.photo.focusY = Number(target.value) || 0; updatePhotoLive(); return; }
    if (kind === 'food-search') {
      state.searchQuery = target.value;
      state.selectedFoodId = null;
      state.focusSelector = '#foodSearchInput';
      render();
      return;
    }
    if (kind === 'history-search') { state.historyQuery = target.value; state.focusSelector = '#historySearchInput'; render(); return; }
    if (kind === 'serving-select') { state.servingId = target.value; render(); return; }
    if (kind === 'meal-select') { state.searchMeal = target.value; render(); return; }
    if (kind === 'barcode') { state.barcodeInput = target.value; return; }
    if (kind === 'recipe-servings') { state.recipe.servings = Math.max(1, Number(target.value) || 1); state.recipeDirty = true; render(); return; }
    if (kind === 'recipe-cooked') { state.recipe.cookedWeightG = Math.max(1, Number(target.value) || 1); state.recipeDirty = true; render(); return; }
    if (kind === 'ingredient-grams') {
      const ing = state.recipe.ingredients.find((i) => i.foodId === target.dataset.food);
      if (ing) { ing.grams = Math.max(1, Number(target.value) || 1); state.recipeDirty = true; render(); }
      return;
    }
    if (kind === 'backup-schedule') { state.backupSchedule = target.value; render(); return; }
    if (kind === 'edit-sets' || kind === 'edit-reps' || kind === 'edit-load') {
      const key = `${state.editor.weekId}_${state.editor.day}`;
      if (!state.editor.drafts[key]) state.editor.drafts[key] = clone(state.editor.saved[key] || D.program.days.w4[state.editor.day]?.exercises || []);
      const item = state.editor.drafts[key].find((e) => e.id === target.dataset.id);
      if (item) {
        if (kind === 'edit-sets') item.sets = Math.max(1, Math.min(10, Number(target.value) || 1));
        if (kind === 'edit-reps') item.reps = target.value;
        if (kind === 'edit-load') item.targetLoad = target.value;
        state.editor.dirty = JSON.stringify(state.editor.drafts[key]) !== JSON.stringify(state.editor.saved[key] || []);
        const statusChip = document.getElementById('editorStatusChip');
        if (statusChip) {
          statusChip.className = `chip ${state.editor.dirty ? 'warn' : 'good'}`;
          statusChip.innerHTML = state.editor.dirty ? '<span class="unsaved-dot"></span>Unsaved draft' : `Saved ${esc(state.editor.savedAt)}`;
        }
      }
      // Do not re-render while typing; the draft state and status chip update live.
      return;
    }
  }
  function handleChange(event) {
    const target = event.target.closest('[data-input]');
    if (!target) return;
    if (target.dataset.input === 'backup-schedule') { state.backupSchedule = target.value; return; }
    if (['edit-sets', 'edit-reps', 'edit-load'].includes(target.dataset.input)) { /* draft updates live on input */ }
  }

  // ---- Public verification hooks -------------------------------------------
  window.__athleteOsPrototype = {
    state,
    route: routeName(),
    addFood: addDiaryEntry,
    totals: () => diaryTotals(),
    render,
    reset: () => location.reload()
  };

  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  window.addEventListener('hashchange', () => {
    state.toast = null;
    state.sheet = null;
    render();
  });
  window.addEventListener('resize', () => { /* routes adapt via CSS; adaptive shell re-renders on navigation */ });

  render();
})();
