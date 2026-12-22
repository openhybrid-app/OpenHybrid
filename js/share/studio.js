// @ts-check
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { deletePhotoBlob, getPhotoBlob, putPhotoBlob } from '../db.js';
import { downscaleToJpeg, renderToCanvas } from '../photos/capture.js';
import { settingsStore } from '../settings/store.js';
import { icon } from '../ui/icons.js';
import { SHARE_THEME_ORDER, SHARE_THEME_PRESETS } from '../theme/tokens.js';
import { encodeCanvasPng, shareImageCanvas } from '../brain/pr-share.js';
import { exportResultMessage, saveBinaryExport } from '../portability/export-service.js';
import { createZip } from '../portability/zip.js';
import { buildShareStudioModel } from './studio-model.js';
import { layoutShareStudio, studioPalette } from './studio-render.js';
import {
  applySharePreset, defaultShareStudioPrefs, MAX_SHARE_PRESET_NAME, normalizeShareStudioPrefs, removeSharePreset,
  SHARE_ASPECTS, SHARE_ASPECT_LABELS, SHARE_ASPECT_RATIOS, SHARE_CONTENT_KEYS, SHARE_CONTENT_LABELS,
  SHARE_EXERCISE_LIMITS, SHARE_EXERCISE_MODES, SHARE_EXERCISE_MODE_LABELS,
  SHARE_TEMPLATES, SHARE_TEMPLATE_LABELS, withSharePreset,
} from './studio-prefs.js';

const PHOTO_KEY = 'share:background';
const maxPhotoBytes = 32 * 1024 * 1024;
const filenameFor = (index) => index ? `openhybrid-workout-${index + 1}.png` : 'openhybrid-workout.png';
const option = (value, label) => `<option value="${value}">${label}</option>`;
const slider = (key, label, min, max, step = 1) => `
  <label class="share-studio__slider"><span>${label}</span>
    <input type="range" min="${min}" max="${max}" step="${step}" data-studio-photo="${key}">
  </label>`;

function controlsMarkup() {
  const templates = SHARE_TEMPLATES.map((template) => `
    <button class="share-studio__template" type="button" aria-pressed="false" data-studio-template="${template}">
      <span class="share-studio__mini" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>${SHARE_TEMPLATE_LABELS[template]}</span>
    </button>`).join('');
  const aspects = SHARE_ASPECTS.map((aspect) => `
    <button type="button" aria-pressed="false" data-studio-aspect="${aspect}">
      ${SHARE_ASPECT_LABELS[aspect]} <small>${SHARE_ASPECT_RATIOS[aspect]}</small>
    </button>`).join('');
  const themes = SHARE_THEME_ORDER.map((theme) => `
    <button type="button" aria-pressed="false" data-studio-theme="${theme}">
      <span class="share-studio__swatch" aria-hidden="true"></span>${SHARE_THEME_PRESETS[theme].label}
    </button>`).join('');
  const colours = Object.entries({ bg: 'Background', text: 'Text', accent: 'Highlight' })
    .map(([key, label]) => `<label class="share-studio__line"><span>${label}</span><input type="color" data-studio-color="${key}"></label>`).join('');
  const fields = SHARE_CONTENT_KEYS.map((key) => `
    <label class="share-studio__line"><span>${SHARE_CONTENT_LABELS[key]}</span>
      <input type="checkbox" data-studio-content="${key}">
    </label>`).join('');
  return `
    <header class="share-studio__head">
      <h2 id="shareStudioTitle">Share Studio</h2>
      <button type="button" data-studio-action="close" class="sheet-close-btn" aria-label="Close Share Studio">${icon('close')}</button>
    </header>
    <div class="share-studio__scroll">
      <div class="share-studio__templates" role="group" aria-label="Template">${templates}</div>
      <div class="share-studio__workspace">
        <div class="share-studio__preview">
          <div class="share-studio__art"><canvas role="img" aria-label="Workout image preview"></canvas></div>
          <div class="share-studio__pages" role="group" aria-label="Image pages" hidden>
            <button type="button" data-studio-action="prev" aria-label="Previous image">‹</button>
            <span data-studio-pages aria-live="polite"></span>
            <button type="button" data-studio-action="next" aria-label="Next image">›</button>
          </div>
          <button type="button" class="share-studio__download-all" data-studio-action="download-all" hidden>Download all pages</button>
          <p class="share-studio__status" role="status"></p>
        </div>
        <div class="share-studio__controls">
          <div class="share-studio__segments" role="group" aria-label="Image aspect ratio">${aspects}</div>
          <details open>
            <summary>Colours</summary>
            <div class="share-studio__segments" role="group" aria-label="Colour theme">${themes}</div>
            <div data-studio-custom hidden>${colours}</div>
            <p class="share-studio__contrast" role="status" hidden>Some text may be hard to read with these colours.</p>
          </details>
          <details>
            <summary>Content</summary>
            <div class="share-studio__content">${fields}</div>
            <label class="share-studio__line"><span>Exercise detail</span>
              <select data-studio-setting="exerciseMode">${SHARE_EXERCISE_MODES.map(mode => option(mode, SHARE_EXERCISE_MODE_LABELS[mode])).join('')}</select>
            </label>
            <label class="share-studio__line" data-studio-limit><span>Exercises shown</span>
              <select data-studio-setting="exerciseLimit">${SHARE_EXERCISE_LIMITS.map(limit => option(limit, limit === 12 ? 'Up to 12' : limit)).join('')}</select>
            </label>
          </details>
          <details data-studio-photo-panel hidden>
            <summary>Background photo</summary>
            <label class="share-studio__photo-picker">Choose photo <input type="file" accept="image/*"></label>
            <div data-studio-photo-adjust hidden>
              ${slider('zoom', 'Zoom', 1, 3, 0.05)}
              ${slider('x', 'Horizontal position', -100, 100)}
              ${slider('y', 'Vertical position', -100, 100)}
              ${slider('dim', 'Dim', 0, 80)}
              ${slider('blur', 'Blur', 0, 12, 0.5)}
              <button type="button" data-studio-action="remove-photo">Remove photo</button>
            </div>
            <p class="share-studio__status" data-studio-photo-status role="status"></p>
          </details>
          <details>
            <summary>Presets</summary>
            <label class="share-studio__line"><span>Saved preset</span><select data-studio-presets></select></label>
            <div class="share-studio__preset-actions">
              <button type="button" data-studio-action="apply">Apply</button>
              <button type="button" data-studio-action="remove">Delete preset</button>
            </div>
            <label class="share-studio__line"><span>New preset name</span><input type="text" maxlength="${MAX_SHARE_PRESET_NAME}" data-studio-name></label>
            <button type="button" data-studio-action="save">Save preset</button>
            <p class="share-studio__status" data-studio-preset-status role="status"></p>
          </details>
        </div>
      </div>
    </div>
    <footer class="share-studio__footer">
      <button type="button" data-studio-action="share" class="action-primary">Share PNG</button>
      <button type="button" data-studio-action="download">Download PNG</button>
    </footer>`;
}

function contrast(a, b) {
  const luminance = (hex) => {
    const channels = hex.match(/\w{2}/g).map(channel => Number.parseInt(channel, 16) / 255);
    const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** @param {any} recap @param {{title?: string, showToast?: Function}} [options] */
export function openShareStudio(recap, { title, showToast = () => {} } = {}) {
  const root = document.getElementById('shareStudio');
  const dialog = root?.querySelector('.share-studio');
  const store = settingsStore();
  if (!root || !dialog || root.classList.contains('active')) return;
  let prefs = normalizeShareStudioPrefs(store.get('shareStudio'));
  if (!buildShareStudioModel(recap, prefs, { title })) {
    showToast('Nothing to share from this session');
    return;
  }

  dialog.innerHTML = controlsMarkup();
  const query = (selector) => /** @type {any} */ (dialog.querySelector(selector));
  const canvas = /** @type {HTMLCanvasElement} */ (query('canvas'));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    showToast('Sharing is unavailable on this device', true);
    return;
  }

  const handlers = new AbortController();
  const { signal } = handlers;
  let pageIndex = 0;
  let view = null;
  let model = null;
  let previewPng = null;
  let frame = 0;
  let generation = 0;
  let photoBusy = false;
  let exporting = false;
  let photo = null;
  const action = (name) => query(`[data-studio-action="${name}"]`);
  const status = (message) => { query('.share-studio__preview [role="status"]:last-child').textContent = message; };
  const photoStatus = (message) => { query('[data-studio-photo-status]').textContent = message; };
  const presetStatus = (message) => { query('[data-studio-preset-status]').textContent = message; };

  function updateExportControls() {
    for (const name of ['share', 'download', 'download-all']) action(name).disabled = exporting || !previewPng;
  }

  function render() {
    frame = 0;
    previewPng = null;
    updateExportControls();
    const current = ++generation;
    model = buildShareStudioModel(recap, prefs, { title });
    const colours = studioPalette(prefs);
    const background = prefs.template === 'photo' ? photo : null;
    view = layoutShareStudio(ctx, model, prefs, background);
    pageIndex = Math.min(pageIndex, view.pageCount - 1);
    view.draw(pageIndex);
    canvas.setAttribute('aria-label', [model.title || 'Workout', model.dateISO,
      ...model.stats.map(({label, value}) => `${label} ${value}`)].filter(Boolean).join(' · '));
    const multiple = view.pageCount > 1;
    query('.share-studio__pages').hidden = !multiple;
    query('[data-studio-pages]').textContent = `Page ${pageIndex + 1} of ${view.pageCount}`;
    action('prev').disabled = pageIndex === 0;
    action('next').disabled = pageIndex === view.pageCount - 1;
    action('share').textContent = multiple ? 'Share this page' : 'Share PNG';
    action('download').textContent = multiple ? 'Download page' : 'Download PNG';
    action('download-all').hidden = !multiple;
    query('.share-studio__contrast').hidden = prefs.theme !== 'custom'
      || Math.min(contrast(colours.text, colours.bg), contrast(colours.accent, colours.bg)) >= 4.5;
    encodeCanvasPng(canvas).then((blob) => {
      if (signal.aborted || current !== generation) return;
      previewPng = blob;
      updateExportControls();
    }).catch(() => {
      if (!signal.aborted && current === generation) status('Could not prepare the PNG. Change a setting to retry.');
    });
  }

  function queueRender() {
    previewPng = null;
    generation += 1;
    updateExportControls();
    if (!frame) frame = requestAnimationFrame(render);
  }

  function syncControls() {
    for (const key of ['template', 'theme', 'aspect']) {
      dialog.querySelectorAll(`[data-studio-${key}]`).forEach((button) => {
        button.setAttribute('aria-pressed', String(button.getAttribute(`data-studio-${key}`) === prefs[key]));
      });
    }
    for (const key of SHARE_CONTENT_KEYS) query(`[data-studio-content="${key}"]`).checked = prefs.content[key];
    for (const key of ['exerciseMode', 'exerciseLimit']) query(`[data-studio-setting="${key}"]`).value = prefs[key];
    query('[data-studio-limit]').hidden = prefs.exerciseMode !== 'top' || !prefs.content.exercises;
    query('[data-studio-setting="exerciseMode"]').disabled = !prefs.content.exercises;
    query('[data-studio-custom]').hidden = prefs.theme !== 'custom';
    query('[data-studio-photo-panel]').hidden = prefs.template !== 'photo';
    query('[data-studio-photo-adjust]').hidden = !photo;
    query('input[type="file"]').disabled = photoBusy;
    action('remove-photo').disabled = photoBusy;
    for (const [key, value] of Object.entries(prefs.colors)) query(`[data-studio-color="${key}"]`).value = value;
    for (const [key, value] of Object.entries(prefs.photo)) query(`[data-studio-photo="${key}"]`).value = value;
  }

  function syncPresets(id = '') {
    const select = query('[data-studio-presets]');
    select.replaceChildren(new Option(prefs.presets.length ? 'Choose a saved preset' : 'No saved presets', ''),
      ...prefs.presets.map(preset => new Option(preset.name, preset.id)));
    select.value = id;
    action('apply').disabled = !select.value;
    action('remove').disabled = !select.value;
  }

  function change(next, { keepPage = false } = {}) {
    prefs = normalizeShareStudioPrefs(next);
    if (!keepPage) pageIndex = 0;
    syncControls();
    queueRender();
  }

  function remember() {
    try { store.set('shareStudio', prefs); }
    catch (_) { status('Could not remember this design on this device.'); }
  }

  async function restorePhoto() {
    const blob = await getPhotoBlob(PHOTO_KEY);
    if (!blob || signal.aborted || photoBusy) return;
    try {
      const prepared = await renderToCanvas(blob, { maxEdge: 1920 });
      if (signal.aborted || photoBusy || photo) return;
      photo = prepared.canvas;
      syncControls();
      if (prefs.template === 'photo') queueRender();
    } catch (_) {
      if (!signal.aborted) photoStatus('Could not read the saved photo. Choose it again.');
    }
  }

  async function storePhoto(file) {
    if (!file || photoBusy) return;
    if (file.size > maxPhotoBytes) { photoStatus('Choose an image smaller than 32 MB.'); return; }
    photoBusy = true;
    syncControls();
    photoStatus('Preparing photo…');
    try {
      const { blob } = await downscaleToJpeg(file, { maxEdge: 1920 });
      const prepared = await renderToCanvas(blob, { maxEdge: 1920 });
      if (signal.aborted) return;
      const saved = await putPhotoBlob(PHOTO_KEY, blob);
      if (signal.aborted) return;
      if (!saved) { photoStatus('Could not save this photo on this device.'); return; }
      photo = prepared.canvas;
      change({ ...prefs, photo: defaultShareStudioPrefs().photo });
      remember();
      photoStatus('Photo ready.');
    } catch (_) {
      if (!signal.aborted) photoStatus('Could not read that image.');
    } finally {
      if (!signal.aborted) { photoBusy = false; syncControls(); }
    }
  }

  async function removePhoto() {
    if (photoBusy) return;
    photoBusy = true;
    syncControls();
    const removed = await deletePhotoBlob(PHOTO_KEY);
    if (signal.aborted) return;
    photoBusy = false;
    if (removed) {
      photo = null;
      photoStatus('Photo removed.');
      queueRender();
    } else photoStatus('Could not remove the photo. Try again.');
    syncControls();
  }

  async function exportImage(kind) {
    if (!previewPng || exporting) return;
    const png = previewPng;
    exporting = true;
    updateExportControls();
    status('');
    try {
      if (kind === 'download-all') {
        const artwork = view;
        const snapshot = prefs;
        const copy = document.createElement('canvas');
        const copyContext = copy.getContext('2d');
        if (!copyContext) throw new Error('Canvas unavailable');
        const pages = layoutShareStudio(copyContext, model, snapshot, snapshot.template === 'photo' ? photo : null);
        const entries = [];
        for (let index = 0; index < artwork.pageCount; index += 1) {
          if (signal.aborted) return;
          pages.draw(index);
          const blob = await encodeCanvasPng(copy);
          entries.push({ name: filenameFor(index), bytes: new Uint8Array(await blob.arrayBuffer()) });
        }
        if (signal.aborted) return;
        const result = await saveBinaryExport({ filename: 'openhybrid-workout.zip', bytes: createZip(entries), mime: 'application/zip' });
        if (!signal.aborted) status(exportResultMessage(result, 'Workout images').message);
      } else {
        await shareImageCanvas(canvas, {
          filename: filenameFor(pageIndex), caption: model.caption, title: model.title || 'Workout', png,
          downloadOnly: kind === 'download', savedMessage: 'Workout card saved',
          toast: (message, error) => { if (!signal.aborted) status(message); else if (error) showToast(message, true); },
        });
      }
    } catch (_) {
      if (!signal.aborted) status('Could not export the workout images.');
    } finally {
      exporting = false;
      if (!signal.aborted) updateExportControls();
    }
  }

  function close() {
    handlers.abort();
    if (frame) cancelAnimationFrame(frame);
    root.classList.remove('active');
    closeManagedModal(root);
    dialog.replaceChildren();
    photo = null;
  }

  dialog.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest('button');
    if (!button) return;
    const { studioTemplate, studioTheme, studioAspect, studioAction } = button.dataset;
    if (studioTemplate || studioTheme || studioAspect) {
      if (studioTemplate) change({ ...prefs, template: studioTemplate });
      else if (studioTheme) change({ ...prefs, theme: studioTheme });
      else change({ ...prefs, aspect: studioAspect });
      remember();
      if (studioTemplate === 'photo' && !photo) query('[data-studio-photo-panel]').open = true;
      return;
    }
    const selected = query('[data-studio-presets]').value;
    if (studioAction === 'close') close();
    else if (studioAction === 'prev' || studioAction === 'next') {
      pageIndex += studioAction === 'next' ? 1 : -1;
      queueRender();
    } else if (studioAction === 'share' || studioAction === 'download' || studioAction === 'download-all') {
      void exportImage(studioAction);
    } else if (studioAction === 'remove-photo') void removePhoto();
    else if (studioAction === 'apply') {
      const applied = applySharePreset(prefs, selected);
      if (applied) { change(applied); remember(); presetStatus('Preset applied.'); }
    } else if (studioAction === 'remove') {
      prefs = removeSharePreset(prefs, selected);
      remember();
      syncPresets();
      query('[data-studio-presets]').focus();
      presetStatus('Preset deleted.');
    } else if (studioAction === 'save') {
      const input = query('[data-studio-name]');
      const result = withSharePreset(prefs, input.value);
      if (result.added) {
        prefs = result.prefs;
        remember();
        syncPresets(result.preset.id);
        input.value = '';
      } else input.focus();
      presetStatus(result.reason || 'Preset saved.');
    }
  }, { signal });

  dialog.addEventListener('input', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (input.dataset.studioPhoto) change({
      ...prefs, photo: { ...prefs.photo, [input.dataset.studioPhoto]: Number(input.value) },
    }, { keepPage: true });
    if (input.dataset.studioColor) change({
      ...prefs, colors: { ...prefs.colors, [input.dataset.studioColor]: input.value },
    }, { keepPage: true });
  }, { signal });

  dialog.addEventListener('change', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (input.type === 'file') {
      const file = input.files?.[0];
      input.value = '';
      if (file) void storePhoto(file);
      return;
    }
    if (input.hasAttribute('data-studio-presets')) {
      action('apply').disabled = !input.value;
      action('remove').disabled = !input.value;
      return;
    }
    if (input.dataset.studioContent) change({
      ...prefs, content: { ...prefs.content, [input.dataset.studioContent]: input.checked },
    });
    if (input.dataset.studioSetting) change({
      ...prefs, [input.dataset.studioSetting]: input.dataset.studioSetting === 'exerciseLimit' ? Number(input.value) : input.value,
    });
    remember();
  }, { signal });

  root.addEventListener('click', (event) => { if (event.target === root) close(); }, { signal });
  syncControls();
  syncPresets();
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '[data-studio-action="close"]', onRequestClose: close });
  render();
  void restorePhoto();
}
