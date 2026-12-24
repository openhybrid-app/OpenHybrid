// @ts-check
// =============================================================================
// Studio 3.0 — original Android launcher icon drawable generator
//
//   node scripts/generate-studio3-android-icons.mjs
//
// Writes adaptive icon XML + vector foreground/background/monochrome drawables
// for the eight Studio 3.0 launcher variants. "original" intentionally keeps the
// shipped @mipmap/ic_launcher resources so existing identity is preserved.
// Artwork is original and bundled; no network or third-party assets.
// =============================================================================
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RES = path.join(ROOT, 'android/app/src/main/res');
const ICONS = {
  studio: { bg: '#f1eee5', bg2: '#e4dfd2', bar: '#17211d', diag: '#0b7d6b', extra: 'frame' },
  midnight: { bg: '#0b1526', bg2: '#101f36', bar: '#eef6ff', diag: '#6cb3ff', extra: 'moon' },
  arctic: { bg: '#e7f4fa', bg2: '#d3eaf5', bar: '#0c3146', diag: '#1b8fbf', extra: 'flake' },
  'signature-teal': { bg: '#087d6d', bg2: '#066356', bar: '#ffffff', diag: '#baf5e8', extra: 'ring' },
  'performance-blue': { bg: '#1c67c9', bg2: '#1553a8', bar: '#ffffff', diag: '#b6d9ff', extra: 'speed' },
  stealth: { bg: '#121514', bg2: '#181d1b', bar: '#59635f', diag: '#8b9995', extra: 'chevron' },
  christmas: { bg: '#0d3a2a', bg2: '#0a2e21', bar: '#f6efe1', diag: '#d64e60', extra: 'christmas' },
  halloween: { bg: '#151214', bg2: '#1d171a', bar: '#ff8a2a', diag: '#f0c04e', extra: 'halloween' },
};
const ALIAS_SLUG = { 'signature-teal': 'signature_teal', 'performance-blue': 'performance_blue' };

function foregroundXml(id, icon) {
  const extra = {
    frame: `<path android:pathData="M7,31a24,24 0 0 1 24,-24h46a24,24 0 0 1 24,24v46a24,24 0 0 1 -24,24h-46a24,24 0 0 1 -24,-24z" android:strokeColor="${icon.bar}" android:strokeWidth="1.5" android:strokeAlpha="0.14" android:fillColor="#00000000"/>`,
    moon: `<path android:fillColor="${icon.diag}" android:fillAlpha="0.85" android:pathData="M82,27m-5,0a5,5 0 1,0 10,0a5,5 0 1,0 -10,0"/><path android:fillColor="${icon.bar}" android:fillAlpha="0.8" android:pathData="M72,20m-1.5,0a1.5,1.5 0 1,0 3,0a1.5,1.5 0 1,0 -3,0"/>`,
    flake: `<path android:strokeColor="${icon.diag}" android:strokeWidth="2" android:strokeLineCap="round" android:strokeAlpha="0.8" android:fillColor="#00000000" android:pathData="M27,28V40M21,34H33M23.5,30.5L30.5,37.5M30.5,30.5L23.5,37.5"/>`,
    ring: `<path android:strokeColor="${icon.diag}" android:strokeWidth="1.6" android:strokeAlpha="0.42" android:fillColor="#00000000" android:pathData="M7,31a24,24 0 0 1 24,-24h46a24,24 0 0 1 24,24v46a24,24 0 0 1 -24,24h-46a24,24 0 0 1 -24,-24z"/><path android:fillColor="${icon.diag}" android:fillAlpha="0.9" android:pathData="M82,27m-3,0a3,3 0 1,0 6,0a3,3 0 1,0 -6,0"/>`,
    speed: `<path android:strokeColor="${icon.diag}" android:strokeWidth="2" android:strokeLineCap="round" android:strokeAlpha="0.8" android:fillColor="#00000000" android:pathData="M20,28H32M16,35H28M70,80H90M76,87H96"/>`,
    chevron: `<path android:strokeColor="${icon.diag}" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round" android:strokeAlpha="0.65" android:fillColor="#00000000" android:pathData="M23,25L30,32L23,39M85,69L78,76L85,83"/>`,
    christmas: `<path android:fillColor="#f2cd6b" android:pathData="M79,20L81.2,25L86.2,27.2L81.2,29.4L79,35L76.8,29.4L71.8,27.2L76.8,25Z"/><path android:fillColor="#f6efe1" android:fillAlpha="0.9" android:pathData="M27,21L29,27H25L28,34H20L23,27H19Z"/><path android:fillColor="#d64e60" android:pathData="M27,27m-2.1,0a2.1,2.1 0 1,0 4.2,0a2.1,2.1 0 1,0 -4.2,0"/><path android:fillColor="#f4efe4" android:pathData="M31,75m-1.7,0a1.7,1.7 0 1,0 3.4,0a1.7,1.7 0 1,0 -3.4,0M81,78m-1.8,0a1.8,1.8 0 1,0 3.6,0a1.8,1.8 0 1,0 -3.6,0"/>`,
    halloween: `<path android:fillColor="#f0c04e" android:fillAlpha="0.95" android:pathData="M76,20a9,9 0 1 0 7.5,14.5A7.4,7.4 0 0 1 76,20Z"/><path android:fillColor="#ff8a2a" android:fillAlpha="0.9" android:pathData="M22,74c0,-6 5,-10 11,-10s11,4 11,10c0,2 -1,4 -3,4h-16c-2,0 -3,-2 -3,-4Z"/><path android:fillColor="#f0c04e" android:fillAlpha="0.85" android:pathData="M80,79L83,85L79,83L77,87L76,82L72,83L75,79Z"/>`,
  }[icon.extra] || '';
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  ${extra}
  <path android:strokeColor="${icon.bar}" android:strokeWidth="9" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="M42.5,38.5V69.5"/>
  <path android:strokeColor="${icon.bar}" android:strokeWidth="9" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="M65.5,38.5V69.5"/>
  <path android:strokeColor="${icon.diag}" android:strokeWidth="5.4" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="M45,66L64,43"/>
</vector>
`;
}
function monoXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <path android:strokeColor="#ffffffff" android:strokeWidth="9" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="M42.5,38.5V69.5"/>
  <path android:strokeColor="#ffffffff" android:strokeWidth="9" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="M65.5,38.5V69.5"/>
  <path android:strokeColor="#ffffffff" android:strokeWidth="5.4" android:strokeLineCap="round" android:strokeAlpha="0.55" android:fillColor="#00000000" android:pathData="M45,66L64,43"/>
</vector>
`;
}
function backgroundXml(icon) {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <path android:fillColor="${icon.bg}" android:pathData="M0,0h108v108h-108z"/>
  <path android:fillColor="${icon.bg2}" android:fillAlpha="0.55" android:pathData="M108,48L108,108L48,108Z"/>
</vector>
`;
}
function adaptiveXml(id) {
  return `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_${id}_background" />
    <foreground android:drawable="@drawable/ic_launcher_${id}_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_${id}_mono" />
</adaptive-icon>
`;
}
await mkdir(path.join(RES, 'mipmap-anydpi-v26'), { recursive: true });
await mkdir(path.join(RES, 'drawable'), { recursive: true });
for (const [id, icon] of Object.entries(ICONS)) {
  const slug = ALIAS_SLUG[id] || id;
  await writeFile(path.join(RES, `drawable/ic_launcher_${slug}_background.xml`), backgroundXml(icon));
  await writeFile(path.join(RES, `drawable/ic_launcher_${slug}_foreground.xml`), foregroundXml(id, icon));
  await writeFile(path.join(RES, `drawable/ic_launcher_${slug}_mono.xml`), monoXml());
  await writeFile(path.join(RES, `mipmap-anydpi-v26/ic_launcher_${slug}.xml`), adaptiveXml(slug));
  console.log(`  ic_launcher_${slug}`);
}
