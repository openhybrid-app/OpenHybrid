// @ts-check
// =============================================================================
// STUDIO 3.0 — Settings → Appearance → Backgrounds (0.43.0 M1)
//
// Personal Home backgrounds with explicit local-only storage:
//   • up to 3 images; each is decoded, downscaled and re-encoded locally
//     (metadata/EXIF/GPS stripped) before it is stored in IndexedDB;
//   • appState holds bounded metadata only;
//   • edits are a draft with live preview: Save persists, Cancel never writes;
//   • missing binary resources are surfaced with recovery (replace/remove/pack);
//   • explicit opt-in background pack export/import for device transfer; no
//     automatic upload, sync or backup inclusion.
// =============================================================================
import { settingsPage } from '../settings/components.js';
import { icon } from '../ui/icons.js';
import { showToast } from '../toast.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { escapeHtml } from '../util.js';
import {
  BACKGROUND_LIMITS, BACKGROUND_SCOPES, BACKGROUND_ID_RE,
  normalizeBackgroundPrefs, normalizeBackgroundMeta, newBackgroundId,
  optimizeBackgroundImage, saveBackgroundBlob, getBackgroundBlob, deleteBackgroundBlob,
  listBackgroundBlobIds, buildBackgroundPack, validateBackgroundPack, restoreBackgroundPack,
} from '../appearance/backgrounds.js';
import { normalizeStudio3Prefs, studio3PrefsFromState, studio3BackgroundScrim } from '../theme/tokens.studio3.js';
import { updateStudio3Prefs } from './runtime.js';
import { todayKey } from '../dates.js';

let _host = null;
let _state = null;
let _token = 0;
let _present = new Set();
let _thumbs = new Map();
/** @type {null | { mode:'new'|'edit', id:string, name:string, blob:Blob|null, blobUrl:string, width:number, height:number, bytes:number, type:string, createdAt:string, prefs:any, replace?:boolean }} */
let _draft = null;
let _busy = false;
let _loading = false;
let _error = '';
let _pendingReplaceId = '';

function currentState() { return _state || {}; }
function currentPrefs() { return normalizeStudio3Prefs(studio3PrefsFromState(currentState())).backgrounds; }
function revokeThumbUrls() {
  for (const url of _thumbs.values()) { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }
  _thumbs.clear();
}
function revokeDraftUrl() {
  if (_draft?.blobUrl) { try { URL.revokeObjectURL(_draft.blobUrl); } catch { /* ignore */ } }
}

export function disposeBackgroundsPage() {
  _token += 1;
  revokeThumbUrls();
  revokeDraftUrl();
  _draft = null;
  _pendingReplaceId = '';
}

async function loadResources() {
  const token = ++_token;
  revokeThumbUrls();
  let ids = [];
  try { ids = await listBackgroundBlobIds(); } catch { ids = []; }
  const items = currentPrefs().items;
  const present = new Set(ids.filter((id) => items.some((item) => item.id === id)));
  const thumbs = new Map();
  for (const item of items) {
    if (!present.has(item.id)) continue;
    const record = await getBackgroundBlob(item.id);
    if (record?.blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try { thumbs.set(item.id, URL.createObjectURL(record.blob)); } catch { /* ignore */ }
    } else {
      present.delete(item.id);
    }
  }
  if (token !== _token) {
    for (const url of thumbs.values()) { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }
    return;
  }
  _present = present;
  _thumbs = thumbs;
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

function previewStyle(prefs) {
  const dim = Math.max(0, Math.min(85, Number(prefs.dim))) / 100;
  const dark = typeof document !== 'undefined' && document.documentElement.dataset.theme !== 'light';
  const scrim = studio3BackgroundScrim(dark ? 'dark' : 'light', prefs.dim);
  return `--bg-preview-dim:${(0.38 + dim * 0.42).toFixed(2)};--bg-preview-scrim:${scrim};--bg-preview-blur:${Number(prefs.blur) || 0}px;--bg-preview-fx:${Number(prefs.focusX) || 50}%;--bg-preview-fy:${Number(prefs.focusY) || 50}%;--bg-preview-zoom:${(Number(prefs.zoom) || 100) / 100}`;
}

function editorHtml(draft) {
  const max = BACKGROUND_LIMITS.maxItems;
  const p = draft.prefs;
  const scopes = BACKGROUND_SCOPES.map((s) => `<option value="${escapeHtml(s.id)}"${p.scope === s.id ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('');
  const replace = draft.replace ? `<p class="s3-hint">Replacing the missing image keeps its name and appearance settings.</p>` : '';
  return `<section class="s3-card s3-bg-editor" data-bg-editor>
    <div class="s3-card__head"><div><p class="s3-eyebrow">${draft.replace ? 'Replace image' : draft.mode === 'edit' ? 'Adjust background' : 'New background'}</p><h2>${escapeHtml(draft.name || 'Background')}</h2></div><span class="s3-chip">Draft · not saved</span></div>
    ${replace}
    <div class="s3-bg-editor__grid">
      <div class="s3-bg-preview" style="${previewStyle(p)}">
        <div class="s3-bg-preview__image" style="background-image:url('${escapeHtml(draft.blobUrl)}')"></div>
        <div class="s3-bg-preview__scrim"></div>
        <div class="s3-bg-preview__content" aria-hidden="true">
          <span class="s3-bg-preview__eyebrow">Today</span>
          <strong>Start workout</strong>
          <span class="s3-bg-preview__panel">Readiness 82 · Ready</span>
        </div>
      </div>
      <div class="s3-bg-editor__controls">
        <label class="s3-field"><span>Name</span><input type="text" data-bg-draft="name" value="${escapeHtml(draft.name)}" maxlength="${BACKGROUND_LIMITS.maxNameLength}" autocomplete="off"></label>
        <div class="s3-bg-range-grid">
          <label class="s3-field"><span>Dim <b data-bg-value="dim">${p.dim}%</b></span><input type="range" min="0" max="85" step="5" value="${p.dim}" data-bg-draft="dim" aria-label="Background dim"></label>
          <label class="s3-field"><span>Blur <b data-bg-value="blur">${p.blur}px</b></span><input type="range" min="0" max="20" step="1" value="${p.blur}" data-bg-draft="blur" aria-label="Background blur"></label>
          <label class="s3-field"><span>Horizontal focus <b data-bg-value="focusX">${p.focusX}%</b></span><input type="range" min="0" max="100" step="5" value="${p.focusX}" data-bg-draft="focusX" aria-label="Background horizontal focus"></label>
          <label class="s3-field"><span>Vertical focus <b data-bg-value="focusY">${p.focusY}%</b></span><input type="range" min="0" max="100" step="5" value="${p.focusY}" data-bg-draft="focusY" aria-label="Background vertical focus"></label>
          <label class="s3-field"><span>Zoom <b data-bg-value="zoom">${p.zoom}%</b></span><input type="range" min="100" max="200" step="5" value="${p.zoom}" data-bg-draft="zoom" aria-label="Background zoom"></label>
        </div>
        <label class="s3-field"><span>Show on</span><select data-bg-draft="scope" aria-label="Background screen scope">${scopes}</select></label>
        <div class="s3-actions">
          <button type="button" class="s3-btn s3-btn--primary" data-bg-save="1">${icon('check', { size: 16 })}Save background</button>
          <button type="button" class="s3-btn s3-btn--quiet" data-bg-cancel="1">Cancel</button>
        </div>
        <p class="s3-hint">Preview is local to this editor. Cancel discards the draft and writes nothing. Saved images keep their theme panels and text readable.</p>
      </div>
    </div>
  </section>`;
}

function itemCard(item, prefs) {
  const active = prefs.activeId === item.id;
  const present = _loading ? true : _present.has(item.id);
  const thumb = _thumbs.get(item.id);
  const count = prefs.items.length;
  const status = !present ? '<span class="s3-chip s3-chip--warn">Image missing</span>' : active ? '<span class="s3-chip s3-chip--accent">In use</span>' : '';
  return `<li class="s3-bg-item${active ? ' is-active' : ''}${present ? '' : ' is-missing'}" data-bg-item="${escapeHtml(item.id)}">
    <div class="s3-bg-item__thumb${thumb ? '' : ' is-missing'}" ${thumb ? `style="background-image:url('${escapeHtml(thumb)}')"` : ''} aria-hidden="true">${thumb ? '' : icon('image', { size: 22 })}</div>
    <div class="s3-bg-item__copy">
      <strong>${escapeHtml(item.name)}</strong>
      <small>${item.width}×${item.height} · ${fmtBytes(item.bytes)}${present ? '' : ' · binary resource not found on this device'}</small>
      <div class="s3-chips">${status}</div>
    </div>
    <div class="s3-bg-item__actions">
      ${present && !active ? `<button type="button" class="s3-btn s3-btn--primary" data-bg-use="${escapeHtml(item.id)}">Use</button>` : ''}
      ${active ? `<button type="button" class="s3-btn s3-btn--quiet" data-bg-clear="1">Stop using</button>` : ''}
      ${present ? `<button type="button" class="s3-btn s3-btn--quiet" data-bg-edit="${escapeHtml(item.id)}" aria-label="Adjust ${escapeHtml(item.name)}">Adjust</button>` : `<button type="button" class="s3-btn s3-btn--quiet" data-bg-replace="${escapeHtml(item.id)}" aria-label="Replace missing image ${escapeHtml(item.name)}">Replace image</button>`}
      <button type="button" class="s3-btn s3-btn--quiet s3-btn--danger" data-bg-delete="${escapeHtml(item.id)}" aria-label="Delete ${escapeHtml(item.name)}">${icon('trash', { size: 16 })}</button>
    </div>
  </li>`;
}

function pageHtml() {
  const prefs = currentPrefs();
  const items = prefs.items;
  const missing = _loading ? [] : items.filter((item) => !_present.has(item.id));
  const activeMissing = prefs.activeId && missing.some((item) => item.id === prefs.activeId);
  const atLimit = items.length >= BACKGROUND_LIMITS.maxItems;
  const errorHtml = _error ? `<p class="s3-field-error" role="alert" data-bg-error>${escapeHtml(_error)}</p>` : '';
  const missingNotice = missing.length
    ? `<section class="s3-card s3-bg-missing" role="status"><div class="s3-card__head"><div><p class="s3-eyebrow">Missing resources</p><h2>${missing.length} background image${missing.length === 1 ? '' : 's'} missing on this device</h2></div><span class="s3-chip s3-chip--warn">Recovery</span></div><p class="s3-sub">Metadata was restored or kept, but the local image file is not in this device's storage. Nothing was deleted: replace the image, remove the entry, or import a background pack.</p></section>`
    : '';
  return `<div class="s3-page s3-bg-page" data-s3-page="appearance.backgrounds">
    <section class="s3-card s3-live">
      <div class="s3-card__head"><div><p class="s3-eyebrow">Personal backgrounds</p><h2>${items.length ? `${items.length} of ${BACKGROUND_LIMITS.maxItems} saved` : 'No personal background'}</h2></div><span class="s3-chip">${prefs.activeId ? (activeMissing ? 'Image missing' : 'Background on') : 'Theme background'}</span></div>
      <p class="s3-sub">Images stay on this device. Each image is decoded and re-encoded locally, removing EXIF/GPS and other embedded metadata, then resized to at most ${BACKGROUND_LIMITS.maxDimension}px and ${fmtBytes(BACKGROUND_LIMITS.maxOutputBytes)}. Up to ${BACKGROUND_LIMITS.maxItems} images. Nothing is uploaded, synced or included in ordinary backups.</p>
      ${errorHtml}
      <div class="s3-actions">
        <label class="s3-btn s3-btn--primary${atLimit || _busy ? ' is-disabled' : ''}" ${atLimit || _busy ? 'aria-disabled="true"' : ''} for="s3BgFileInput" data-bg-add="1">${icon('plus', { size: 16 })}Add image</label>
        <input id="s3BgFileInput" type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-bg-file-input hidden ${_busy ? 'disabled' : ''}>
        <button type="button" class="s3-btn s3-btn--quiet" data-bg-pack-export="1" ${items.length ? '' : 'disabled'}>${icon('download', { size: 16 })}Export background pack</button>
        <label class="s3-btn s3-btn--quiet" for="s3BgPackInput">${icon('folder', { size: 16 })}Import background pack</label>
        <input id="s3BgPackInput" type="file" accept="application/json,.json" data-bg-pack-input hidden>
      </div>
      ${atLimit ? `<p class="s3-hint">Limit reached: remove an image before adding another.</p>` : ''}
      <p class="s3-hint s3-hint--lock">${icon('lock', { size: 14 })} Background pack export is an explicit opt-in copy of the images; ordinary backups and sync never include the binary files.</p>
    </section>
    ${missingNotice}
    ${_draft ? editorHtml(_draft) : ''}
    <section class="s3-card">
      <div class="s3-card__head"><div><h2>Saved backgrounds</h2><p class="s3-sub">Use, adjust or remove a local image. Removing never changes training data or your theme.</p></div></div>
      ${items.length ? `<ul class="s3-bg-list">${items.map((item) => itemCard(item, prefs)).join('')}</ul>` : '<p class="s3-hint">Add a JPEG, PNG, WebP or AVIF image to personalise Home. The theme and Studio colours stay applied around it.</p>'}
    </section>
    <p class="s3-hint s3-hint--lock">${icon('info', { size: 14 })} Contrast: Home panels keep a solid surface and the image sits behind a theme-aware scrim (${prefs.dim}% dim). Every width, Light, Dark and AMOLED keep readable text.</p>
  </div>`;
}

function refresh(focusSelector = '') {
  if (!_host) return;
  _host.innerHTML = settingsPage({
    title: 'Backgrounds',
    backLabel: 'Appearance',
    backAction: 'back-to-settings',
    groups: [pageHtml()],
  });
  bind();
  if (focusSelector) requestAnimationFrame(() => _host?.querySelector(focusSelector)?.focus?.({ preventScroll: true }));
}

function updatePreviewDom() {
  if (!_host || !_draft) return;
  const preview = _host.querySelector('.s3-bg-preview');
  if (preview instanceof HTMLElement) {
    const style = previewStyle(_draft.prefs);
    for (const part of style.split(';')) {
      const [key, value] = part.split(':');
      if (key && value) preview.style.setProperty(key, value);
    }
  }
  const img = _host.querySelector('.s3-bg-preview__image');
  if (img instanceof HTMLElement && _draft.blobUrl) img.style.backgroundImage = `url('${_draft.blobUrl.replace(/'/g, "\\'")}')`;
  for (const key of ['dim', 'blur', 'focusX', 'focusY', 'zoom']) {
    const label = _host.querySelector(`[data-bg-value="${key}"]`);
    if (label) label.textContent = key === 'blur' ? `${_draft.prefs[key]}px` : `${_draft.prefs[key]}%`;
  }
}

async function persistPrefs(nextRaw, rollback) {
  const next = normalizeBackgroundPrefs(nextRaw);
  const saved = updateStudio3Prefs((prefs) => ({ ...prefs, backgrounds: next }));
  if (!saved) {
    if (rollback) { try { await rollback(); } catch { /* best effort */ } }
    throw new Error('Could not save the background settings on this device.');
  }
  document.dispatchEvent(new CustomEvent('appearance:backgrounds-changed'));
  return saved.backgrounds;
}

function draftFromPrefs(prefs) {
  return {
    dim: Number(prefs.dim) || 0, blur: Number(prefs.blur) || 0,
    focusX: Number(prefs.focusX) || 0, focusY: Number(prefs.focusY) || 0,
    zoom: Number(prefs.zoom) || 100, scope: prefs.scope || 'home',
  };
}

async function beginFileDraft(file, replaceId = '') {
  if (_busy) return;
  _error = '';
  _busy = true;
  refresh();
  try {
    const optimized = await optimizeBackgroundImage(file);
    const current = currentPrefs();
    const replacing = replaceId && BACKGROUND_ID_RE.test(replaceId) ? current.items.find((item) => item.id === replaceId) : null;
    if (!replacing && current.items.length >= BACKGROUND_LIMITS.maxItems) {
      throw new Error(`You can keep up to ${BACKGROUND_LIMITS.maxItems} backgrounds. Remove one before adding another.`);
    }
    revokeDraftUrl();
    const blobUrl = URL.createObjectURL(optimized.blob);
    const basePrefs = draftFromPrefs(current);
    const rawName = String(file?.name || 'Background').replace(/\.[a-z0-9]+$/i, '');
    _draft = {
      mode: replacing ? 'edit' : 'new',
      replace: !!replacing,
      id: replacing ? replacing.id : newBackgroundId(),
      name: replacing ? replacing.name : (rawName || 'Background').slice(0, BACKGROUND_LIMITS.maxNameLength),
      blob: optimized.blob,
      blobUrl,
      width: optimized.width,
      height: optimized.height,
      bytes: optimized.bytes,
      type: optimized.type,
      createdAt: replacing?.createdAt || new Date().toISOString(),
      prefs: basePrefs,
    };
    _pendingReplaceId = '';
    _busy = false;
    refresh('[data-bg-save]');
  } catch (err) {
    _busy = false;
    _error = String(err?.message || 'That image could not be prepared.');
    refresh('[data-bg-file-input]');
  }
}

async function beginEditDraft(id) {
  const item = currentPrefs().items.find((entry) => entry.id === id);
  if (!item) return;
  _error = '';
  const record = await getBackgroundBlob(id);
  if (!record?.blob) {
    _error = 'That image file is missing on this device. Replace it or remove the entry.';
    refresh('[data-bg-replace]');
    return;
  }
  revokeDraftUrl();
  let blobUrl = '';
  try { blobUrl = URL.createObjectURL(record.blob); } catch { _error = 'Could not preview that image on this device.'; refresh(); return; }
  _draft = {
    mode: 'edit', replace: false, id: item.id, name: item.name,
    blob: record.blob, blobUrl, width: item.width, height: item.height,
    bytes: item.bytes, type: record.type || 'image/jpeg', createdAt: item.createdAt,
    prefs: draftFromPrefs(currentPrefs()),
  };
  refresh('[data-bg-save]');
}

async function saveDraft() {
  if (!_draft || _busy) return;
  _busy = true;
  _error = '';
  const draft = _draft;
  const current = currentPrefs();
  const nameInput = _host?.querySelector('[data-bg-draft="name"]');
  if (nameInput instanceof HTMLInputElement) draft.name = nameInput.value;
  const name = String(draft.name || 'Background').trim().slice(0, BACKGROUND_LIMITS.maxNameLength) || 'Background';
  const meta = normalizeBackgroundMeta({
    id: draft.id, name, width: draft.width, height: draft.height,
    bytes: draft.bytes, createdAt: draft.createdAt,
  });
  if (!meta) { _busy = false; _error = 'That image details are invalid. Choose the image again.'; refresh('[data-bg-save]'); return; }
  const exists = current.items.some((item) => item.id === meta.id);
  if (!exists && current.items.length >= BACKGROUND_LIMITS.maxItems) {
    _busy = false; _error = `You can keep up to ${BACKGROUND_LIMITS.maxItems} backgrounds. Remove one before adding another.`; refresh('[data-bg-save]'); return;
  }
  const items = exists ? current.items.map((item) => item.id === meta.id ? meta : item) : [...current.items, meta];
  const nextPrefs = {
    ...current,
    items,
    activeId: current.activeId || meta.id,
    ...draft.prefs,
    name: undefined,
  };
  const previousRecord = exists ? await getBackgroundBlob(meta.id) : null;
  try {
    await saveBackgroundBlob(meta.id, {
      blob: draft.blob, type: draft.type, width: meta.width, height: meta.height, createdAt: meta.createdAt,
    });
    await persistPrefs(nextPrefs, async () => {
      if (exists && previousRecord?.blob) {
        await saveBackgroundBlob(meta.id, previousRecord);
      } else {
        await deleteBackgroundBlob(meta.id);
      }
    });
    revokeDraftUrl();
    _draft = null;
    _busy = false;
    await loadResources();
    refresh('[data-bg-save]');
    showToast(`${meta.name} saved on this device`);
  } catch (err) {
    _busy = false;
    _error = String(err?.message || 'The background could not be saved.');
    refresh('[data-bg-save]');
  }
}

function cancelDraft() {
  if (_busy) return;
  revokeDraftUrl();
  _draft = null;
  _error = '';
  refresh('[data-bg-file-input]');
}

async function useBackground(id) {
  const prefs = currentPrefs();
  if (!prefs.items.some((item) => item.id === id)) return;
  if (!_present.has(id)) {
    _error = 'That image file is missing on this device. Replace it before using it.';
    refresh('[data-bg-item]');
    return;
  }
  _error = '';
  try {
    await persistPrefs({ ...prefs, activeId: id });
    await loadResources();
    refresh();
    showToast('Background applied to Home');
  } catch (err) { _error = String(err?.message || 'Could not apply the background.'); refresh(); }
}

async function clearBackground() {
  try {
    await persistPrefs({ ...currentPrefs(), activeId: '' });
    await loadResources();
    refresh();
    showToast('Theme background restored');
  } catch (err) { _error = String(err?.message || 'Could not restore the theme background.'); refresh(); }
}

async function removeBackground(id) {
  const prefs = currentPrefs();
  const item = prefs.items.find((entry) => entry.id === id);
  if (!item) return;
  const ok = await confirmModal({
    title: `Delete ${item.name}?`,
    message: 'This removes the image from this device. Training data, your theme and any other backgrounds are unchanged.',
    confirmLabel: 'Delete background',
    cancelLabel: 'Keep it',
    danger: true,
  });
  if (!ok) return;
  try {
    const nextItems = prefs.items.filter((entry) => entry.id !== id);
    await persistPrefs({ ...prefs, activeId: prefs.activeId === id ? '' : prefs.activeId, items: nextItems });
    await deleteBackgroundBlob(id);
    if (_draft?.id === id) { revokeDraftUrl(); _draft = null; }
    await loadResources();
    refresh();
    showToast(`${item.name} removed from this device`);
  } catch (err) { _error = String(err?.message || 'Could not remove the background.'); refresh(); }
}

async function exportPack() {
  const prefs = currentPrefs();
  if (!prefs.items.length) return;
  try {
    const pack = await buildBackgroundPack(prefs);
    if (!pack.items.length) {
      _error = 'No background image files are available on this device to export. Re-add missing images first.';
      refresh();
      return;
    }
    const text = JSON.stringify(pack);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openhybrid-background-pack-${todayKey()}.json`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 1000);
    showToast(`Background pack exported (${pack.items.length} image${pack.items.length === 1 ? '' : 's'})`);
  } catch (err) { _error = String(err?.message || 'Could not export the background pack.'); refresh(); }
}

async function importPackFile(file) {
  _error = '';
  try {
    const text = await file.text();
    let payload;
    try { payload = JSON.parse(text); } catch { throw new Error('That file is not a valid background pack.'); }
    const validated = validateBackgroundPack(payload);
    if (!validated.ok) throw new Error(validated.reason);
    const ok = await confirmModal({
      title: 'Import background pack?',
      message: `This replaces your saved backgrounds with ${validated.items.length} image${validated.items.length === 1 ? '' : 's'} from the pack. Training data and appearance colours stay unchanged.`,
      confirmLabel: 'Import backgrounds',
      cancelLabel: 'Cancel',
    });
    if (!ok) return;
    const restoredPrefs = await restoreBackgroundPack(validated);
    // Remove old binary files that are no longer referenced only after the
    // replacement prefs store successfully.
    const oldIds = currentPrefs().items.map((item) => item.id).filter((id) => !validated.items.some((entry) => entry.meta.id === id));
    await persistPrefs(restoredPrefs);
    for (const id of oldIds) { try { await deleteBackgroundBlob(id); } catch { /* best effort */ } }
    revokeDraftUrl(); _draft = null;
    await loadResources();
    refresh();
    showToast(`Background pack imported (${validated.items.length} image${validated.items.length === 1 ? '' : 's'})`);
  } catch (err) {
    _error = String(err?.message || 'Could not import that background pack.');
    refresh();
  }
}

function bind() {
  if (!_host) return;
  const q = (sel) => _host.querySelector(sel);
  const qa = (sel) => [..._host.querySelectorAll(sel)];
  const addLabel = q('[data-bg-add]');
  if (addLabel) addLabel.addEventListener('click', () => { _pendingReplaceId = ''; });
  const fileInput = q('[data-bg-file-input]');
  if (fileInput instanceof HTMLInputElement) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const replaceId = _pendingReplaceId || '';
      void beginFileDraft(file, replaceId);
    });
  }
  qa('[data-bg-replace]').forEach((el) => el.addEventListener('click', () => {
    _pendingReplaceId = el.getAttribute('data-bg-replace') || '';
    if (fileInput instanceof HTMLInputElement) {
      fileInput.value = '';
      fileInput.click();
    }
  }));
  q('[data-bg-save]')?.addEventListener('click', () => { void saveDraft(); });
  q('[data-bg-cancel]')?.addEventListener('click', () => cancelDraft());
  qa('[data-bg-use]').forEach((el) => el.addEventListener('click', () => { void useBackground(el.getAttribute('data-bg-use') || ''); }));
  qa('[data-bg-clear]').forEach((el) => el.addEventListener('click', () => { void clearBackground(); }));
  qa('[data-bg-edit]').forEach((el) => el.addEventListener('click', () => { void beginEditDraft(el.getAttribute('data-bg-edit') || ''); }));
  qa('[data-bg-delete]').forEach((el) => el.addEventListener('click', () => { void removeBackground(el.getAttribute('data-bg-delete') || ''); }));
  q('[data-bg-pack-export]')?.addEventListener('click', () => { void exportPack(); });
  const packInput = q('[data-bg-pack-input]');
  if (packInput instanceof HTMLInputElement) {
    packInput.addEventListener('change', () => {
      const file = packInput.files?.[0];
      if (file) void importPackFile(file);
      packInput.value = '';
    });
  }
  qa('[data-bg-draft]').forEach((el) => {
    el.addEventListener('input', () => {
      if (!_draft) return;
      const key = el.getAttribute('data-bg-draft') || '';
      const value = el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : '';
      if (key === 'name') _draft.name = value.slice(0, BACKGROUND_LIMITS.maxNameLength);
      else if (key === 'scope') _draft.prefs.scope = value;
      else if (['dim', 'blur', 'focusX', 'focusY', 'zoom'].includes(key)) _draft.prefs[key] = Number(value);
      updatePreviewDom();
    });
  });
}

/**
 * Render the Backgrounds page into the Settings host. Resources are loaded
 * asynchronously from IndexedDB; a loading render is replaced when they arrive.
 * @param {HTMLElement} host
 * @param {any} state
 * @param {any} store
 */
export function renderStudio3BackgroundsPage(host, state, store) {
  void store;
  if (_host !== host) { disposeBackgroundsPage(); _host = host; _error = ''; _busy = false; }
  _state = state;
  _loading = true;
  refresh();
  void loadResources().then(() => {
    if (_host !== host) return;
    _loading = false;
    refresh();
  });
  const pageEl = host.querySelector('.s-page');
  if (pageEl instanceof HTMLElement) pageEl.dataset.s3Page = 'appearance.backgrounds';
  return pageEl;
}
