/* OpenHybrid Performance (B+) — personalisation data: app icons, seasonal themes and Home layout options.
 * Original local artwork; no third-party assets or network calls. Fictional/synthetic data only.
 */
(function () {
  'use strict';
  const PF = window.PF = window.PF || {};

  PF.APP_ICONS = [
    { id: 'original', name: 'Original', note: 'OpenHybrid teal with the signature mark', bg: '#2bbfa1', bg2: '#229b85', bar: '#06211b', diag: '#f0fff9', mono: true },
    { id: 'studio', name: 'Studio', note: 'Warm paper and charcoal', bg: '#f1eee5', bg2: '#e4dfd2', bar: '#17211d', diag: '#0b7d6b', mono: true },
    { id: 'midnight', name: 'Midnight', note: 'Deep navy with cool contrast', bg: '#0b1526', bg2: '#101f36', bar: '#eef6ff', diag: '#6cb3ff', mono: true },
    { id: 'arctic', name: 'Arctic', note: 'Pale ice and deep teal', bg: '#e7f4fa', bg2: '#d3eaf5', bar: '#0c3146', diag: '#1b8fbf', mono: true },
    { id: 'signature-teal', name: 'Signature Teal', note: 'Rich teal with a mint accent', bg: '#087d6d', bg2: '#066356', bar: '#ffffff', diag: '#baf5e8', mono: true },
    { id: 'performance-blue', name: 'Performance Blue', note: 'Focused blue with light mark', bg: '#1c67c9', bg2: '#1553a8', bar: '#ffffff', diag: '#b6d9ff', mono: true },
    { id: 'stealth', name: 'Stealth', note: 'Understated dark monochrome', bg: '#121514', bg2: '#181d1b', bar: '#59635f', diag: '#8b9995', mono: true },
    { id: 'christmas', name: 'Christmas', note: 'Pine green, cranberry and a small gold star', bg: '#0d3a2a', bg2: '#0a2e21', bar: '#f6efe1', diag: '#d64e60', mono: true, seasonal: 'christmas' },
    { id: 'halloween', name: 'Halloween', note: 'Near-black with pumpkin orange', bg: '#151214', bg2: '#1d171a', bar: '#ff8a2a', diag: '#f0c04e', mono: true, seasonal: 'halloween' },
  ];
  PF.ICON_MASKS = [
    { id: 'circle', label: 'Circle' },
    { id: 'squircle', label: 'Squircle' },
    { id: 'rounded', label: 'Rounded square' },
    { id: 'square', label: 'Square' },
  ];
  PF.appIcon = function (id) { return PF.APP_ICONS.find((i) => i.id === id) || PF.APP_ICONS[0]; };

  function brandMarkSvg(icon, opts) {
    const o = opts || {};
    const mono = !!o.mono;
    const bar = mono ? 'currentColor' : icon.bar;
    const diag = mono ? 'currentColor' : icon.diag;
    const diagOpacity = mono ? ' opacity=".55"' : '';
    let extra = '';
    if (icon.id === 'studio' && !mono) extra += '<rect x="7" y="7" width="94" height="94" rx="24" fill="none" stroke="#17211d" stroke-width="1.5" opacity=".14"/>';
    else if (icon.id === 'midnight' && !mono) extra += '<circle cx="82" cy="27" r="5" fill="#6cb3ff" opacity=".85"/><circle cx="72" cy="20" r="1.5" fill="#eef6ff" opacity=".8"/><circle cx="88" cy="39" r="1.2" fill="#eef6ff" opacity=".55"/>';
    else if (icon.id === 'arctic' && !mono) extra += '<path d="M27 28v12M21 34h12M23.5 30.5l7 7M30.5 30.5l-7 7" stroke="#1b8fbf" stroke-width="2" stroke-linecap="round" opacity=".8"/>';
    else if (icon.id === 'signature-teal' && !mono) extra += '<rect x="7" y="7" width="94" height="94" rx="24" fill="none" stroke="#baf5e8" stroke-width="1.6" opacity=".42"/><circle cx="82" cy="27" r="3" fill="#baf5e8" opacity=".9"/>';
    else if (icon.id === 'performance-blue' && !mono) extra += '<path d="M20 28h12M16 35h12M70 80h20M76 87h20" stroke="#b6d9ff" stroke-width="2" stroke-linecap="round" opacity=".8"/>';
    else if (icon.id === 'stealth' && !mono) extra += '<path d="M23 25l7 7-7 7M85 69l-7 7 7 7" fill="none" stroke="#8b9995" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".65"/>';
    else if (icon.id === 'christmas' && !mono) {
      extra += '<path d="M79 20l2.2 5 5 2.2-5 2.2L79 35l-2.2-5.6-5-2.2 5-2.2L79 20Z" fill="#f2cd6b"/>' +
        '<path d="M25 29l3-8 3 8h-2l3 7H21l3-7h-2Z" fill="#f6efe1" opacity=".9" transform="translate(-2 2)"/>' +
        '<circle cx="27" cy="27" r="2.1" fill="#d64e60"/><circle cx="31" cy="75" r="1.7" fill="#f4efe4" opacity=".8"/><circle cx="81" cy="78" r="1.8" fill="#f4efe4" opacity=".85"/><path d="M79 76l2 4 4 1-4 1-2 4-2-4-4-1 4-1 2-4Z" fill="#f6efe1" opacity=".85"/>';
    } else if (icon.id === 'halloween' && !mono) {
      extra += '<path d="M76 20a9 9 0 1 0 7.5 14.5A7.4 7.4 0 0 1 76 20Z" fill="#f0c04e" opacity=".95"/>' +
        '<path d="M22 74c0-6 5-10 11-10s11 4 11 10c0 2-1 4-3 4h-16c-2 0-3-2-3-4Z" fill="#ff8a2a" opacity=".9"/><path d="M29 63c1-3 3-4 4-3-1 1-2 2-4 3Zm10 0c1-3 3-4 4-3-1 1-2 2-4 3Z" fill="#0d3a2a" opacity=".8"/>' +
        '<path d="M80 79l3 6-4-2-2 4-1-5-4 1 3-4h5Z" fill="#f0c04e" opacity=".85"/>';
    }
    return '<g>' + extra +
      '<rect x="38" y="34" width="9" height="40" rx="4.5" fill="' + bar + '"/>' +
      '<rect x="61" y="34" width="9" height="40" rx="4.5" fill="' + bar + '"/>' +
      '<path d="M45 66 64 43" fill="none" stroke="' + diag + '" stroke-width="5.4" stroke-linecap="round"' + diagOpacity + '/>' +
      '</g>';
  }
  let iconUid = 0;
  PF.appIconSvg = function (id, opts) {
    const o = opts || {};
    const icon = PF.appIcon(id);
    if (o.mono) {
      return '<svg class="pf-icon-svg" viewBox="0 0 108 108" role="img" aria-label="' + PF.esc(icon.name) + ' monochrome themed icon">' + brandMarkSvg(icon, { mono: true }) + '</svg>';
    }
    const showBg = o.background !== false;
    const showFg = o.foreground !== false;
    const gid = 'pf-icon-bg-' + icon.id + '-' + (++iconUid);
    const defs = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + icon.bg + '"/><stop offset="1" stop-color="' + icon.bg2 + '"/></linearGradient></defs>';
    const bg = showBg ? '<rect width="108" height="108" fill="url(#' + gid + ')"/>' : '';
    const fg = showFg ? brandMarkSvg(icon, {}) : '';
    return '<svg class="pf-icon-svg" viewBox="0 0 108 108" role="img" aria-label="' + PF.esc(icon.name) + ' app icon">' + (showBg ? defs + bg : '') + fg + '</svg>';
  };

  // Original seasonal illustrations; injected only when a season is active.
  PF.SEASON_ART = {
    christmas: {
      ornament: '<path d="M12 2l2.2 4.6L19 8l-4.2 2.1L12 15l-2.2-4.9L5.5 8l4.3-1.4L12 2Z" fill="currentColor"/>',
      header: '<path d="M4 10c8 8 16 8 24 0s16-8 24 0 16 8 24 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="16" cy="13" r="2.4" fill="currentColor"/><circle cx="38" cy="14" r="2.4" fill="currentColor"/><circle cx="60" cy="12" r="2.4" fill="currentColor"/>',
      empty: '<svg viewBox="0 0 180 96" class="pf-season-illus" aria-hidden="true"><rect x="72" y="60" width="36" height="26" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M72 66h36M82 60v6M98 60v6" stroke="currentColor" stroke-width="2"/><path d="M90 22v34M76 42l14-12 14 12M80 52l10-9 10 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M90 12l1.8 4 4 1.6-4 1.7L90 23l-1.8-3.7-4-1.7 4-1.6L90 12Z" fill="currentColor"/><circle cx="32" cy="34" r="2" fill="currentColor" opacity=".6"/><circle cx="146" cy="28" r="2.4" fill="currentColor" opacity=".6"/><circle cx="128" cy="70" r="1.6" fill="currentColor" opacity=".45"/><circle cx="44" cy="66" r="1.6" fill="currentColor" opacity=".45"/></svg>',
    },
    halloween: {
      ornament: '<path d="M12 3c-3.2 2-4.6 5-4.6 8 0 4 3 7 6.8 7 1.8 0 3.3-.6 4.4-1.6-2.7-.4-4.6-2.6-4.6-5.4 0-2.7 1.5-5 3.8-6.3-.7-1-2.7-1.7-5.8-1.7Z" fill="currentColor"/>',
      header: '<path d="M5 13c10-9 22-9 32 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 5"/><circle cx="14" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M49 7l2.5 5 5.5.7-4 3.9.9 5.4-4.9-2.6-4.9 2.6.9-5.4-4-3.9 5.5-.7L49 7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
      empty: '<svg viewBox="0 0 180 96" class="pf-season-illus" aria-hidden="true"><path d="M90 22c-17 0-29 12-29 29 0 4 3 7 7 7h44c4 0 7-3 7-7 0-17-12-29-29-29Z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M79 20c2-8 19-8 21 0M77 52l8-5-6-5M103 52l-8-5 6-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M76 58c4 4 24 4 28 0" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="34" cy="32" r="2" fill="currentColor" opacity=".5"/><circle cx="148" cy="40" r="2" fill="currentColor" opacity=".5"/></svg>',
    },
    newyear: {
      ornament: '<path d="M12 2l2.5 5.3 5.8.8-4.2 4.1 1 5.8L12 15.3 6.9 18l1-5.8L3.7 8.1l5.8-.8L12 2Z" fill="currentColor"/>',
      header: '<path d="M6 17 17 6M21 22l14-14M39 22l8-8M11 24l4-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="29" cy="9" r="2.4" fill="currentColor"/><circle cx="13" cy="17" r="1.8" fill="currentColor"/>',
      empty: '<svg viewBox="0 0 180 96" class="pf-season-illus" aria-hidden="true"><path d="M90 18l6.5 14.5 15.5 2.1-11.3 10.8 2.8 15.6L90 53.4 76.5 61l2.8-15.6L68 34.6l15.5-2.1L90 18Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M90 28v20M82 42h16" stroke="currentColor" stroke-width="2"/><circle cx="38" cy="32" r="2" fill="currentColor" opacity=".55"/><circle cx="142" cy="58" r="2.4" fill="currentColor" opacity=".55"/></svg>',
    },
    easter: {
      ornament: '<path d="M12 21c5-2 7-7 7-11 0-4-2-7-5-7-2.6 0-4.5 2-4.5 4.8 0 4 2.5 8.6 2.5 13.2ZM12 21c-5-2-7-7-7-11 0-4 2-7 5-7 2.6 0 4.5 2 4.5 4.8 0 4-2.5 8.6-2.5 13.2Z" fill="currentColor"/>',
      header: '<path d="M4 15c7-8 14-8 21 0s14 8 21 0 14-8 21 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="13" r="2" fill="currentColor"/><circle cx="36" cy="19" r="2" fill="currentColor"/><circle cx="58" cy="13" r="2" fill="currentColor"/>',
      empty: '<svg viewBox="0 0 180 96" class="pf-season-illus" aria-hidden="true"><ellipse cx="90" cy="54" rx="24" ry="30" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M66 52c8-4 13 4 24 0s13-6 24-1M67 66c8-5 16 1 24-1s14 3 22-1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M90 24c2-8 9-10 13-8-1 6-6 10-13 8Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="38" cy="34" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="144" cy="52" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    },
    birthday: {
      ornament: '<path d="M5 21V13c0-2 3-4 7-4s7 2 7 4v8H5Zm7-13c1-2 3-3 4-2-1 1-2 2-4 2Z" fill="currentColor"/>',
      header: '<path d="M6 18V9c0-2 3-3 6-3s6 1 6 3v9M24 18V6c0-2 3-3 6-3s6 1 6 3v12M42 18v-8c0-2 3-3 6-3s6 1 6 3v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      empty: '<svg viewBox="0 0 180 96" class="pf-season-illus" aria-hidden="true"><path d="M68 48h44v30H68zM62 68h56v10H62z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M74 48v-18M90 48V24M106 48v-18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M74 24c-4-3-6-7-2-8 3-.7 4 3 2 8Zm0 0c4-3 6-7 2-8-3-.7-4 3-2 8Zm16 6c-4-3-6-7-2-8 3-.7 4 3 2 8Zm0 0c4-3 6-7 2-8-3-.7-4 3-2 8Zm16-6c-4-3-6-7-2-8 3-.7 4 3 2 8Zm0 0c4-3 6-7 2-8-3-.7-4 3-2 8Z" fill="currentColor"/></svg>',
    },
  };

  PF.SEASONS = [
    { id: 'christmas', name: 'Christmas', window: '1–31 December', windowText: '1–31 Dec', accent: '#a82f44', accentName: 'Cranberry', secondary: '#2f9e68', secondarySoft: 'rgba(47,158,104,.18)', glow: '#f1cc70', art: 'christmas' },
    { id: 'halloween', name: 'Halloween', window: '24–31 October', windowText: '24–31 Oct', accent: '#d96a1c', accentName: 'Pumpkin orange', secondary: '#9b6bdd', secondarySoft: 'rgba(155,107,221,.18)', glow: '#f1bd55', art: 'halloween' },
    { id: 'newyear', name: 'New Year', window: '1–7 January', windowText: '1–7 Jan', accent: '#b38a2e', accentName: 'Champagne gold', secondary: '#6ea8ff', secondarySoft: 'rgba(110,168,255,.18)', glow: '#f1d58b', art: 'newyear' },
    { id: 'easter', name: 'Easter', window: 'Good Friday – Easter Monday', windowText: 'Good Friday – Easter Monday', accent: '#8a5cc7', accentName: 'Spring lilac', secondary: '#62b48f', secondarySoft: 'rgba(98,180,143,.18)', glow: '#f3d989', art: 'easter' },
    { id: 'birthday', name: 'Birthday', window: 'Your stored birthday (optional)', windowText: 'Your birthday', accent: '#c64f91', accentName: 'Celebration rose', secondary: '#65b7e8', secondarySoft: 'rgba(101,183,232,.18)', glow: '#f5d07d', art: 'birthday', optional: true },
  ];
  PF.season = function (id) { return PF.SEASONS.find((s) => s.id === id) || PF.SEASONS[0]; };

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function localDate(value) {
    if (value instanceof Date) return value;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value + 'T12:00:00');
    return value ? new Date(value) : new Date();
  }
  function easterSunday(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  }
  PF.easterSunday = easterSunday;
  PF.seasonWindow = function (seasonId, dateValue) {
    const date = localDate(dateValue);
    const year = date.getFullYear();
    const md = pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    if (seasonId === 'christmas') return md >= '12-01' && md <= '12-31';
    if (seasonId === 'newyear') return md >= '01-01' && md <= '01-07';
    if (seasonId === 'halloween') return md >= '10-24' && md <= '10-31';
    if (seasonId === 'easter') {
      const easter = easterSunday(year);
      const start = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2);
      const end = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + 1);
      const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      return day >= start && day <= end;
    }
    if (seasonId === 'birthday') return false;
    return false;
  };
  PF.isBirthday = function (dateValue, profile) {
    if (!profile || !profile.dob) return false;
    const dob = localDate(profile.dob);
    if (Number.isNaN(dob.getTime())) return false;
    const date = localDate(dateValue);
    return dob.getMonth() === date.getMonth() && dob.getDate() === date.getDate();
  };
  PF.activeSeasonForDate = function (dateValue, prefs, profile) {
    const p = prefs || {};
    const date = localDate(dateValue);
    if (p.mode === 'off') return null;
    if (p.mode === 'on' || p.mode === 'preview') return p.preview || p.theme || null;
    if (p.mode === 'auto') {
      if (p.theme && p.theme !== 'birthday' && PF.seasonWindow(p.theme, date)) return p.theme;
      if (p.birthdayEnabled && PF.isBirthday(date, profile)) return 'birthday';
      return null;
    }
    return null;
  };
  PF.seasonArt = function (seasonId, kind) {
    const s = PF.SEASON_ART[seasonId] || PF.SEASON_ART.christmas;
    return s[kind] || '';
  };
  PF.seasonSvg = function (seasonId, kind, cls) {
    if (kind === 'empty') return PF.seasonArt(seasonId, 'empty');
    const art = PF.seasonArt(seasonId, kind);
    return '<svg class="pf-season-glyph' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + art + '</svg>';
  };

  PF.HOME_SECTIONS = [
    { id: 'readiness', label: 'Readiness summary', protected: true, hint: 'Compact on phones; expandable details and dedicated Recovery screen' },
    { id: 'today', label: 'Today’s workout / active session', protected: true, hint: 'Always shown; Start/Resume stays near the top' },
    { id: 'week', label: 'Weekly training calendar', hint: 'Seven-day training plan strip' },
    { id: 'coaching', label: 'Coaching note', hint: 'One actionable recommendation' },
    { id: 'recovery', label: 'Detailed recovery', hint: 'Expandable HRV, resting HR, sleep and load details' },
    { id: 'performance', label: 'Weekly performance metrics', hint: 'Selected metrics with compact trends' },
    { id: 'recent', label: 'Recent activity & records', hint: 'Latest workouts and personal records' },
  ];
  PF.HOME_METRICS = [
    { id: 'volume', label: 'Strength volume' },
    { id: 'sessions', label: 'Sessions completed' },
    { id: 'running', label: 'Running distance' },
    { id: 'load', label: 'Training load' },
    { id: 'readiness', label: 'Average readiness' },
    { id: 'bodyweight', label: 'Bodyweight' },
  ];
})();
