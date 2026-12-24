// @ts-check
// Regenerate docs/design/studio-2.0/screenshots/README.md from the before/after
// manifests + responsive matrix. Run after the capture scripts.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'docs/design/studio-2.0');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const before = await readJson(path.join(DIR, 'screenshots/before/manifest.json'));
const after = await readJson(path.join(DIR, 'screenshots/after/manifest.json'));
let matrix = null;
try { matrix = await readJson(path.join(DIR, 'evidence/responsive-matrix-after.json')); } catch { /* optional */ }
const beforeBy = new Map(before.scenes.map((s) => [s.file, s]));

const changedNote = (scene) => {
  const surface = scene.surface || '';
  const width = parseInt(String(scene.viewport || '0').split('x')[0] || '0', 10);
  const notes = [];
  if (width >= 1120) notes.push('desktop sidebar / bounded responsive canvas');
  else if (width >= 760) notes.push('tablet rail / two-lane layout');
  else notes.push('mobile typography + target hierarchy');
  if (surface.includes('cockpit')) notes.push('active workout rail/logging/overview hierarchy');
  if (surface === 'history-detail' && width >= 1120) notes.push('persistent master-detail list');
  if (surface === 'library-detail' && width >= 1120) notes.push('persistent master-detail library');
  if (surface === 'settings' || surface === 'settings-page') notes.push('Settings category rail on tablet/desktop');
  if (scene.textScale === '200%') notes.push('200% text reflow');
  if (scene.theme === 'light') notes.push('light theme tokens');
  return notes.join('; ');
};

const lines = [];
lines.push('# Studio 2.0 — screenshot gallery and responsive evidence');
lines.push('');
lines.push('**How to reproduce:**');
lines.push('');
lines.push('```bash');
lines.push('# after candidate (current tree)');
lines.push('node scripts/studio-2-capture.mjs --label=after');
lines.push('# before baseline (clean reconciled 4B main worktree at 8ba39cc3)');
lines.push('# set OPENHYBRID_BASELINE to a clean local reconciled 4B checkout at commit 8ba39cc3');
lines.push('node scripts/studio-2-capture.mjs --root="$OPENHYBRID_BASELINE" --out=docs/design/studio-2.0/screenshots/before --label=before');
lines.push('# responsive matrix + extension screenshots');
lines.push('node scripts/studio-2-capture.mjs --matrix --label=after');
lines.push('# regenerate this README');
lines.push('node scripts/studio-2-gallery-readme.mjs');
lines.push('```');
lines.push('');
lines.push('All sessions use the fictional deterministic fixture in `scripts/lib/synthetic-athlete.mjs` (never real athlete data), reduced motion, isolated browser contexts, and fixed clock `2026-11-30T09:00+11:00`. Before images come from the clean 4B baseline commit (`8ba39cc3`, UI identical to the earlier 4B baseline `4647b2e8`); after images come from the Studio 2.0 working candidate. `before/manifest.json` and `after/manifest.json` record viewport, theme, measured page/screen overflow, sub-44px target list, active overlay, shell geometry and page errors.');
lines.push('');
lines.push(`**Scenes:** ${after.scenes.length} after captures (${before.scenes.length} matched before captures); **failures:** after ${after.failures.length}, before ${before.failures.length}.`);
lines.push('');
if (matrix) {
  lines.push('**Responsive matrix:**');
  lines.push('');
  lines.push(`- ${matrix.viewportCount} viewport/zoom entries × core surfaces, ${matrix.recordCount} measured records; max page/screen horizontal overflow: **${matrix.maxOverflowPx}px**; failures: **${matrix.failures.length}**.`);
  lines.push('- Evidence: [`../evidence/responsive-matrix-after.json`](../evidence/responsive-matrix-after.json).');
  lines.push('- Dedicated responsive images: `after/responsive/` (Home at every required viewport in light/dark + key surfaces at shell breakpoints).');
  lines.push('');
}
lines.push('## Paired before / after gallery');
lines.push('');
lines.push('| Before (4B baseline) | After (Studio 2.0) | Scene | Viewport / theme | Intentional visual change |');
lines.push('|---|---|---|---|---|');
for (const scene of after.scenes) {
  const b = beforeBy.get(scene.file);
  const surface = scene.surface || '';
  const viewport = `${scene.viewport} · ${scene.theme}${scene.textScale === '200%' ? ' · 200% text' : ''}`;
  lines.push(`| ${b ? `[before](${`before/${scene.file}`.replaceAll(' ', '%20')})` : '—'} | [after](${`after/${scene.file}`.replaceAll(' ', '%20')}) | \`${scene.file.replace(/\.png$/, '')}\` (${surface}) | ${viewport} | ${changedNote(scene)} |`);
}
lines.push('');
lines.push('## Measured before/after differences');
lines.push('');
lines.push('| Scene | Before overflow / small targets / shell | After overflow / small targets / shell |');
lines.push('|---|---|---|');
for (const scene of after.scenes) {
  const b = beforeBy.get(scene.file);
  if (!b) continue;
  const shell = (m, onSettings = false) => `brand ${m.desktopBrand ? 'yes' : 'no'} · settings rail ${onSettings && m.settingsRailVisible ? 'yes' : 'no'} · History master ${m.historyMasterVisible ? 'yes' : 'no'} · Library master ${m.libraryMasterVisible ? 'yes' : 'no'}`;
  const onSettings = scene.surface === 'settings' || scene.surface === 'settings-page';
  lines.push(`| \`${scene.file.replace(/\.png$/, '')}\` | ${b.overflowPx}/${b.screenOverflowPx}px · ${b.smallCount} small · ${shell(b, onSettings)} | ${scene.overflowPx}/${scene.screenOverflowPx}px · ${scene.smallCount} small · ${shell(scene, onSettings)} |`);
}
lines.push('');
lines.push('## Inspected surfaces');
lines.push('');
const surfaces = [...new Set(after.scenes.map((s) => s.surface))];
for (const surface of surfaces) lines.push(`- \`${surface}\` — ${after.scenes.filter((s) => s.surface === surface).length} capture(s)`);
lines.push('');
lines.push('The rendered PNGs were opened and visually inspected (not merely generated): Home/Train/cockpit/Progress/Plans/History/Library/Settings at phone/tablet/desktop/ultrawide in Studio dark and light, onboarding/sex gate, empty/deload states, finish review, pause, 200% text, and the responsive Home/surface extensions. Issues found during inspection were corrected before the final capture: the Home week rail full-width mobile fit, desktop cockpit grid scoped to active sessions with margin reset, 44px workout inputs/RPE, History screen width/sidebar clearance and master-detail overflow, Settings overlay false-positive clipped-panel overflow detection, and 200% active-sticky reflow.');
lines.push('');
lines.push('## Known exceptions / device-dependent items');
lines.push('');
lines.push('- **Anatomy SVG regions:** the thirty small SVG muscle shapes on library/anatomy figures are tappable `role=button` graphic regions; their hit shapes are intrinsically below 44×44px in places. They are supplementary pointer shortcuts alongside the adjacent ≥44px muscle-region button list and are reported separately from rectangular controls in manifests (`graphicRegionCount`). This is documented in `../ACCESSIBILITY.md` and `../COMPONENTS.md` rather than claimed as 44px rectangular coverage.');
lines.push('- **Real Android/Garmin permissions, sensors, alarms, physical-device acceptance and signed APK publication** were not performed; no signing credentials/keystore were available. The private announcement/signing artifacts remain owner-controlled.');
lines.push('');
await writeFile(path.join(DIR, 'screenshots/README.md'), lines.join('\n') + '\n');
console.log(`Studio 2.0 gallery README: ${after.scenes.length} after scenes, ${before.scenes.length} before scenes.`);
