// Build the self-contained 0.41.1 before/after visual acceptance gallery.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'docs/release-0.41.1/gallery');
const readManifest = async (side) => {
  try { return JSON.parse(await readFile(path.join(DIR, `manifest-${side}.json`), 'utf8')); }
  catch { return { side, views: [], configs: {}, captures: [], issues: [] }; }
};
const before = await readManifest('before');
const after = await readManifest('after');
const views = after.views.length ? after.views : before.views;
const configs = { ...(before.configs || {}), ...(after.configs || {}) };
const byKey = (captures) => new Map(captures.map((entry) => [`${entry.viewId}__${entry.configId}`, entry]));
const beforeMap = byKey(before.captures);
const afterMap = byKey(after.captures);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const configIds = [...new Set(Object.keys(configs))];
const matrix = views.map((view) => ({
  ...view,
  cells: configIds.map((configId) => ({
    configId,
    before: beforeMap.get(`${view.id}__${configId}`) || null,
    after: afterMap.get(`${view.id}__${configId}`) || null,
  })),
}));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenHybrid 0.41.1 — before/after visual acceptance gallery</title>
<style>
:root{--bg:#151614;--surface:#20231f;--surface2:#282c26;--line:rgba(255,255,255,.12);--text:#f3f2ed;--muted:#aeb2a9;--accent:#9fe4cf;--warn:#fbbf24;--bad:#fb8b8b;--font:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font);line-height:1.45}
a{color:var(--accent)}.top{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between;padding:13px 20px;background:rgba(21,22,20,.96);border-bottom:1px solid var(--line);backdrop-filter:blur(10px)}
.top h1{margin:0;font-size:1.05rem;letter-spacing:-.02em}.top nav{display:flex;gap:14px;flex-wrap:wrap;font-size:.8rem}
.wrap{max-width:1560px;margin:0 auto;padding:20px 20px 80px}.lede{max-width:105ch;color:var(--muted);font-size:.9rem}
.grid{display:grid;grid-template-columns:270px minmax(0,1fr);gap:22px;align-items:start}
.side{position:sticky;top:68px;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:9px;max-height:calc(100vh - 88px);overflow:auto}
.side h2{margin:6px 8px;font-size:.7rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.side button{display:block;width:100%;text-align:left;border:0;background:transparent;color:var(--muted);padding:8px 9px;border-radius:9px;cursor:pointer;font-size:.77rem;line-height:1.3}
.side button:hover{background:var(--surface2);color:var(--text)}.side button.on{background:#173d35;color:var(--text);font-weight:650}
main{min-width:0}.toolbar{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end;justify-content:space-between;margin-bottom:12px}
.toolbar h2{margin:0;font-size:1.35rem}.toolbar p{margin:3px 0 0;color:var(--muted);font-size:.8rem;max-width:85ch}
.controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.controls select{background:var(--surface2);color:var(--text);border:1px solid var(--line);border-radius:9px;padding:8px 10px;min-height:40px}
.navbtn{border:1px solid var(--line);background:transparent;color:var(--text);border-radius:10px;min-height:40px;padding:0 12px;cursor:pointer}.navbtn:disabled{opacity:.35}
.compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}.pane{background:var(--surface);border:1px solid var(--line);border-radius:14px;overflow:hidden;min-width:0}
.pane header{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--line);font-size:.76rem;font-weight:650}.pane header span{color:var(--muted);font-weight:500;text-align:right}
.pane--before header strong{color:var(--bad)}.pane--after header strong{color:var(--accent)}
.frame{background:#111;padding:12px;display:flex;justify-content:center;max-height:calc(100vh - 185px);overflow:auto}.frame img{display:block;max-width:100%;height:auto;border-radius:6px}
.note{font-size:.75rem;color:var(--warn);margin:8px 0 0}.missing{display:grid;place-items:center;min-height:180px;color:var(--muted);font-size:.8rem;padding:20px;text-align:center}
.meta{display:flex;flex-wrap:wrap;gap:8px 14px;margin:10px 0 0;color:var(--muted);font-size:.75rem}
table.matrix{width:100%;border-collapse:collapse;font-size:.76rem;margin-top:12px}table.matrix th,table.matrix td{padding:7px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}table.matrix th{color:var(--muted);position:sticky;top:58px;background:var(--bg)}
.badge{display:inline-block;padding:2px 6px;border-radius:999px;background:var(--surface2);font-size:.65rem;margin:1px 2px 1px 0}.badge.warn{color:var(--warn)}.badge.ok{color:var(--accent)}
.section{margin-top:34px}.section h2{font-size:1.15rem;margin:0 0 8px}.section p{max-width:100ch;color:var(--muted);font-size:.86rem}
@media(max-width:900px){.grid{grid-template-columns:1fr}.side{position:static;max-height:none;display:flex;flex-wrap:wrap;gap:4px}.side h2{width:100%}.side button{width:auto}.compare{grid-template-columns:1fr}}
</style></head><body>
<header class="top"><h1>OpenHybrid 0.41.1 — before / after visual acceptance</h1><nav><a href="#compare">Compare</a><a href="#matrix">Capture matrix</a><a href="../README.md">Delivery report</a><a href="../traceability.md">Traceability</a></nav></header>
<div class="wrap">
<p class="lede">Real Chromium renders with deterministic synthetic data only. <strong>After</strong> is the 0.41.1 candidate tree; <strong>before</strong> is public <code>main</code> 0.41.0 (<code>6feb8c88</code>) extracted to a temporary baseline worktree. Map views explicitly consent in the captured context and display real OpenStreetMap tiles; every other view is local-only. Baseline notes mark features that did not exist in 0.41.0 and show the closest prior surface rather than hiding the gap.</p>
<div class="grid" id="compare">
<aside class="side" id="viewList" aria-label="Views"></aside>
<main>
<div class="toolbar"><div><h2 id="viewTitle"></h2><p id="viewDesc"></p></div>
<div class="controls"><button class="navbtn" id="prevBtn" type="button">← Previous</button><button class="navbtn" id="nextBtn" type="button">Next →</button><label for="configSel" style="font-size:.75rem;color:var(--muted)">Viewport / theme</label><select id="configSel"></select></div></div>
<div class="compare">
<section class="pane pane--before"><header><strong>Before · 0.41.0 baseline</strong><span id="beforeMeta"></span></header><div class="frame" id="beforeFrame"></div><div class="meta" id="beforeNote" style="padding:0 12px 10px"></div></section>
<section class="pane pane--after"><header><strong>After · 0.41.1 candidate</strong><span id="afterMeta"></span></header><div class="frame" id="afterFrame"></div><div class="meta" id="afterNote" style="padding:0 12px 10px"></div></section>
</div>
</main></div>
<section class="section" id="matrix"><h2>Capture matrix</h2><p>Every cell lists the available before/after capture for that view and viewport/theme. Phone: 390 dark/light, narrow 320 dark; tablet: 820 dark; desktop: 1280 dark/light.</p>
<div style="overflow:auto"><table class="matrix"><thead><tr><th>View</th>${configIds.map((id) => `<th>${esc(configs[id]?.label || id)}</th>`).join('')}</tr></thead><tbody id="matrixBody"></tbody></table></div>
</section>
<section class="section" id="method"><h2>Method &amp; limitations</h2>
<p>Generated by <code>scripts/release-0411-visual-gallery.mjs --root=&lt;tree&gt; --prefix=&lt;before|after&gt;</code> and <code>scripts/release-0411-gallery-build.mjs</code>. Before and after use identical authored synthetic fixtures (no real athlete data, credentials or device records). Screenshot text is the rendered application; before captures do not fake new features absent in 0.41.0. Android WebView evidence (emulator) is recorded separately in the private Android candidate evidence and summarized in the delivery report.</p>
</section>
</div>
<script>
const VIEWS=${JSON.stringify(matrix)};
const CONFIGS=${JSON.stringify(configs)};
const ORDER=VIEWS.map((v)=>v.id);let current=ORDER[0]||'';let currentConfig=CONFIGS['390-dark']?'390-dark':Object.keys(CONFIGS)[0];
const $=(id)=>document.getElementById(id);
function renderList(){$('viewList').innerHTML='<h2>Views</h2>'+VIEWS.map((v)=>'<button type="button" data-view="'+v.id+'" class="'+(v.id===current?'on':'')+'">'+v.label+'</button>').join('');$('viewList').querySelectorAll('button').forEach((b)=>b.addEventListener('click',()=>{current=b.dataset.view;render();}));}
function metaText(c){if(!c)return 'Not captured';return (CONFIGS[c.configId]?.label||c.configId)+' · '+c.width+'×'+c.height+' · '+c.theme;}
function frame(el,c,side){if(!c){el.innerHTML='<div class="missing">Not captured for this combination.</div>';return;}el.innerHTML='<img src="'+c.relativePath+'" alt="'+side+' '+c.label+' — '+c.configLabel+'">';}
function noteFor(c){if(!c)return '';const bits=[];if(c.note)bits.push('<strong>Capture:</strong> '+c.note);if(c.afterFeatureAvailable===false)bits.push('<span class="badge warn">feature absent in baseline surface</span>');if(c.realTileCount)bits.push('<span class="badge ok">real OSM tiles: '+c.realTileCount+'</span>');if(c.overflowX>1)bits.push('<span class="badge warn">overflow '+c.overflowX+'px</span>');if(c.errors?.length)bits.push('<span class="badge warn">page errors: '+c.errors.length+'</span>');return bits.join(' ');}
function render(){renderList();const view=VIEWS.find((v)=>v.id===current);$('viewTitle').textContent=view.label;$('viewDesc').textContent=view.description;const cell=view.cells.find((c)=>c.configId===currentConfig)||view.cells[0];$('configSel').value=currentConfig;$('beforeMeta').textContent=metaText(cell.before);$('afterMeta').textContent=metaText(cell.after);frame($('beforeFrame'),cell.before,'Before');frame($('afterFrame'),cell.after,'After');$('beforeNote').innerHTML=noteFor(cell.before);$('afterNote').innerHTML=noteFor(cell.after);const idx=ORDER.indexOf(current);$('prevBtn').disabled=idx<=0;$('nextBtn').disabled=idx>=ORDER.length-1;history.replaceState(null,'','#view='+current+'&config='+currentConfig);}
$('configSel').innerHTML=Object.entries(CONFIGS).map(([id,c])=>'<option value="'+id+'">'+c.label+'</option>').join('');$('configSel').addEventListener('change',(e)=>{currentConfig=e.target.value;render();});
$('prevBtn').addEventListener('click',()=>{const i=ORDER.indexOf(current);if(i>0){current=ORDER[i-1];render();}});$('nextBtn').addEventListener('click',()=>{const i=ORDER.indexOf(current);if(i<ORDER.length-1){current=ORDER[i+1];render();}});
$('matrixBody').innerHTML=VIEWS.map((v)=>'<tr><td><a href="#view='+v.id+'">'+v.label+'</a></td>'+v.cells.map((c)=>{const a=!!c.after?((c.after.afterFeatureAvailable===false?'⚠ ':'● ')+'after'):'—';const b=!!c.before?'before':'—';return '<td>'+b+' / '+a+'</td>';}).join('')+'</tr>').join('');
const params=new URLSearchParams(location.hash.replace(/^#/,''));if(ORDER.includes(params.get('view')))current=params.get('view');if(CONFIGS[params.get('config')])currentConfig=params.get('config');render();
</script></body></html>`;
await writeFile(path.join(DIR, 'index.html'), html);
await writeFile(path.join(DIR, 'README.md'), `# 0.41.1 visual acceptance gallery\n\nOpen [\`index.html\`](index.html) in a browser for the self-contained before/after comparison viewer.\n\n- Before: public \`main\` 0.41.0 at \`6feb8c88\`.\n- After: 0.41.1 candidate branch.\n- Captures: ${views.length} required views across mobile 390 dark/light, narrow 320 dark, tablet 820 dark, desktop 1280 dark/light (${after.captures.length} after, ${before.captures.length} before).\n- All screenshots use deterministic synthetic data. Map screenshots use real OpenStreetMap tiles after explicit in-context consent.\n- Baseline entries marked \`feature absent in baseline surface\` show the closest 0.41.0 surface instead of inventing a feature.\n`);
console.log(`Built gallery: ${views.length} views, ${after.captures.length} after captures, ${before.captures.length} before captures.`);
