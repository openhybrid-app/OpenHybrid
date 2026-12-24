// @ts-check
// =============================================================================
// SETTINGS COMPONENTS (js/settings/components.js)
//
// Pure string builders for the one Settings visual language: page/group/row,
// icon tiles, toggle, segmented, stepper, slider, time, text, picker sheet and
// select list. Pages compose these; no page hand-rolls a row.
//
// The builders never own state. Controls carry `data-setting-key` and the
// action attributes the Settings page router will delegate; values/summaries
// are passed in from the registered store so a row cannot invent its own.
// =============================================================================
import { icon } from '../ui/icons.js';

/** @param {unknown} value */
export function escapeHTML(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const TONES = new Set(['blue', 'green', 'orange', 'red', 'purple', 'pink', 'teal', 'slate']);

/** @param {string} name @param {string} [tone] */
function iconTile(name, tone = 'blue') {
  const safeTone = TONES.has(tone) ? tone : 'blue';
  return `<span class="s-icon s-icon--${safeTone}" aria-hidden="true">${icon(name, { size: 18 })}</span>`;
}

/**
 * @param {{
 *   label: string,
 *   icon?: string,
 *   tone?: string,
 *   value?: string,
 *   summary?: string,
 *   footnote?: string,
 *   control?: string,
 *   action?: string,
 *   context?: string,
 *   href?: string,
 *   nav?: boolean,
 *   disabled?: boolean,
 *   disabledReason?: string,
 *   ariaLabel?: string,
 *   id?: string,
 *   settingKey?: string,
 *   hidden?: boolean,
 *   style?: string,
 * }} row
 */
export function settingsRow(row) {
  const labelId = row.id ? `${row.id}-label` : '';
  const reasonId = row.disabledReason ? `${row.id || 's-row'}-reason` : '';
  const copy = `<span class="s-row__copy">
      <span class="s-row__label"${labelId ? ` id="${escapeHTML(labelId)}"` : ''}>${escapeHTML(row.label)}</span>
      ${row.footnote ? `<span class="s-row__footnote">${escapeHTML(row.footnote)}</span>` : ''}
      ${row.disabledReason ? `<span class="s-row__reason" id="${escapeHTML(reasonId)}">${escapeHTML(row.disabledReason)}</span>` : ''}
    </span>`;
  const value = row.summary || row.value
    ? `<span class="s-row__value" title="${escapeHTML(row.summary || row.value)}">${escapeHTML(row.summary || row.value)}</span>`
    : '';
  const control = row.control ? `<span class="s-row__control">${row.control}</span>` : '';
  const chevron = row.nav || row.href
    ? `<span class="s-row__chevron${row.href ? ' s-row__external' : ''}" aria-hidden="true">${row.href ? '↗' : '›'}</span>`
    : '';
  const classes = ['s-row'];
  if (row.nav) classes.push('s-row--nav');
  if (row.disabled) classes.push('is-disabled');
  const common = [
    `class="${classes.join(' ')}"`,
    row.id ? `id="${escapeHTML(row.id)}"` : '',
    row.settingKey ? `data-setting-key="${escapeHTML(row.settingKey)}"` : '',
    row.disabled ? 'aria-disabled="true"' : '',
    row.ariaLabel ? `aria-label="${escapeHTML(row.ariaLabel)}"` : '',
    row.hidden ? 'hidden' : '',
    row.style ? `style="${escapeHTML(row.style)}"` : '',
  ].filter(Boolean).join(' ');
  const body = `${row.icon ? iconTile(row.icon, row.tone) : '<span class="s-icon s-icon--empty" aria-hidden="true"></span>'}
    ${copy}${value}${control}${chevron}`;

  if (row.href) {
    return `<a ${common} href="${escapeHTML(row.href)}" target="_blank" rel="noopener noreferrer">${body}</a>`;
  }
  if (row.action || row.nav) {
    return `<button type="button" ${common}${row.action ? ` data-action="${escapeHTML(row.action)}"` : ''}${row.context ? ` data-context="${escapeHTML(row.context)}"` : ''}>${body}</button>`;
  }
  return `<div ${common}>${body}</div>`;
}

/**
 * @param {{ label: string, rows: string[], footnote?: string, id?: string, plain?: boolean, anchor?: string }} group
 */
export function settingsGroup({ label, rows, footnote, id, plain = false, anchor = '' }) {
  const labelId = id ? `${id}-title` : `s-group-${Math.random().toString(36).slice(2, 8)}`;
  const heading = plain
    ? ''
    : `<h2 class="s-group__label" id="${escapeHTML(labelId)}">${escapeHTML(label)}</h2>`;
  const labelledBy = plain ? `aria-label="${escapeHTML(label)}"` : `aria-labelledby="${escapeHTML(labelId)}"`;
  return `<section class="s-group${plain ? ' s-group--plain' : ''}" ${labelledBy}${anchor ? ` data-setting-anchor="${escapeHTML(anchor)}"` : ''}>
    ${heading}
    <div class="s-group__card">${rows.filter(Boolean).join('')}</div>
    ${footnote ? `<p class="s-group__footnote">${escapeHTML(footnote)}</p>` : ''}
  </section>`;
}

/**
 * @param {{
 *   title: string,
 *   backLabel?: string,
 *   backAction?: string,
 *   groups: string[],
 *   intro?: string,
 *   footer?: string,
 *   id?: string,
 *   variant?: string,
 * }} page
 */
export function settingsPage(page) {
  const variant = page.variant ? ` s-page--${escapeHTML(page.variant)}` : '';
  return `<section class="s-page${variant}"${page.id ? ` id="${escapeHTML(page.id)}"` : ''} aria-label="${escapeHTML(page.title)}">
    <header class="s-page__header">
      ${page.backLabel ? `<button type="button" class="s-back" data-action="${escapeHTML(page.backAction || 'close-settings')}" aria-label="${escapeHTML(`Back to ${page.backLabel}`)}"><span aria-hidden="true">←</span><span>${escapeHTML(page.backLabel)}</span></button>` : '<span></span>'}
      <h1 class="s-page__title" data-page-title>${escapeHTML(page.title)}</h1>
      <span class="s-page__spacer" aria-hidden="true"></span>
    </header>
    <div class="s-page__body">
      ${page.intro ? `<p class="s-page__intro">${escapeHTML(page.intro)}</p>` : ''}
      ${page.groups.filter(Boolean).join('')}
      ${page.footer ? `<p class="s-page__footer">${escapeHTML(page.footer)}</p>` : ''}
    </div>
  </section>`;
}

/**
 * @param {{ key: string, label: string, checked: boolean, disabled?: boolean, reason?: string }} input
 */
export function toggleControl(input) {
  const reasonId = input.reason ? `s-${input.key.replace(/[^a-z0-9_-]/gi, '-')}-reason` : '';
  return `<label class="s-switch${input.disabled ? ' is-disabled' : ''}">
    <input type="checkbox" data-setting-key="${escapeHTML(input.key)}" ${input.checked ? 'checked' : ''} ${input.disabled ? 'disabled' : ''} aria-label="${escapeHTML(input.label)}"${reasonId ? ` aria-describedby="${escapeHTML(reasonId)}"` : ''}>
    <span class="s-switch__track" aria-hidden="true"></span>
  </label>`;
}

/**
 * @param {{ key: string, label: string, options: Array<{value:string|number,label:string}>, value: string|number, disabled?: boolean }} input
 */
export function segmentedControl(input) {
  return `<div class="s-segmented" role="group" aria-label="${escapeHTML(input.label)}">
    ${input.options.map((option) => `<button type="button" class="s-segmented__chip${String(option.value) === String(input.value) ? ' is-selected' : ''}"
      data-setting-segment="${escapeHTML(input.key)}" data-value="${escapeHTML(option.value)}"
      aria-pressed="${String(option.value) === String(input.value) ? 'true' : 'false'}" ${input.disabled ? 'disabled' : ''}>${escapeHTML(option.label)}</button>`).join('')}
  </div>`;
}

/**
 * Legacy Settings 3.0 stepper builder retained for compatibility tests; no
 * Settings 4.0 page renders it (direct numeric entry uses {@link numberControl}).
 * @param {{ key: string, label: string, value: number, min: number, max: number, step?: number, unit?: string, unset?: boolean, disabled?: boolean }} input
 */
export function stepperControl(input) {
  const shown = input.unset ? 'Not set' : `${escapeHTML(input.value)}${input.unit ? ` ${escapeHTML(input.unit)}` : ''}`;
  return `<div class="s-stepper" role="group" aria-label="${escapeHTML(input.label)}">
    <button type="button" class="s-stepper__btn" data-setting-step="${escapeHTML(input.key)}" data-direction="-1" aria-label="${escapeHTML(`Decrease ${input.label}`)}" ${input.disabled ? 'disabled' : ''}>−</button>
    <output class="s-stepper__value" data-setting-output="${escapeHTML(input.key)}">${shown}</output>
    <button type="button" class="s-stepper__btn" data-setting-step="${escapeHTML(input.key)}" data-direction="1" aria-label="${escapeHTML(`Increase ${input.label}`)}" ${input.disabled ? 'disabled' : ''}>+</button>
  </div>`;
}

/**
 * @param {{ key: string, label: string, value: number, min: number, max: number, step?: number, unit?: string, disabled?: boolean }} input
 */
export function sliderRow(input) {
  const id = `s-slider-${input.key.replace(/[^a-z0-9_-]/gi, '-')}`;
  return `<div class="s-slider">
    <input id="${escapeHTML(id)}" type="range" data-setting-slider="${escapeHTML(input.key)}" min="${input.min}" max="${input.max}" step="${input.step || 1}" value="${input.value}" aria-label="${escapeHTML(input.label)}" ${input.disabled ? 'disabled' : ''}>
    <output class="s-slider__value" for="${escapeHTML(id)}" data-setting-output="${escapeHTML(input.key)}">${escapeHTML(input.value)}${input.unit ? ` ${escapeHTML(input.unit)}` : ''}</output>
  </div>`;
}


/**
 * Direct keyboard numeric field. No steppers are required to change the value;
 * Enter/blur commits and invalid input is reported inline beneath the field.
 * @param {{
 *   key: string,
 *   label: string,
 *   value: string|number,
 *   unit?: string,
 *   inputmode?: 'decimal'|'numeric'|'text',
 *   placeholder?: string,
 *   disabled?: boolean,
 *   id?: string,
 *   decimals?: number,
 *   integer?: boolean,
 *   describedBy?: string,
 *   autocomplete?: string,
 *   kind?: 'weight'|'height'|'percent'|'steps'|'number',
 * }} input
 */
export function numberControl(input) {
  const errorId = `s-field-error-${String(input.key).replace(/[^a-z0-9_-]/gi, '-')}`;
  const describedBy = [input.describedBy, errorId].filter(Boolean).join(' ') || undefined;
  const mode = input.inputmode || (input.integer ? 'numeric' : 'decimal');
  return `<span class="s-number">
    <input${input.id ? ` id="${escapeHTML(input.id)}"` : ''} class="s-input s-number__input" type="text" inputmode="${escapeHTML(mode)}" enterkeyhint="done" autocomplete="${escapeHTML(input.autocomplete || 'off')}" autocapitalize="off" spellcheck="false"
      data-setting-number="${escapeHTML(input.key)}" data-number-kind="${escapeHTML(input.kind || (input.integer ? 'integer' : 'number'))}" data-number-decimals="${Number.isFinite(Number(input.decimals)) ? Number(input.decimals) : 2}" data-number-integer="${input.integer ? '1' : '0'}"
      value="${escapeHTML(input.value == null ? '' : input.value)}"${input.placeholder ? ` placeholder="${escapeHTML(input.placeholder)}"` : ''}
      aria-label="${escapeHTML(input.label)}"${describedBy ? ` aria-describedby="${escapeHTML(describedBy)}"` : ''} ${input.disabled ? 'disabled' : ''}>
    ${input.unit ? `<span class="s-number__unit" data-number-unit>${escapeHTML(input.unit)}</span>` : ''}
    <span class="s-number__error" id="${escapeHTML(errorId)}" role="alert" hidden></span>
  </span>`;
}

/**
 * Native date entry for optional ISO dates, with an inline error slot.
 * @param {{ key: string, label: string, value: string, id?: string, disabled?: boolean }} input
 */
export function dateControl(input) {
  const errorId = `s-field-error-${String(input.key).replace(/[^a-z0-9_-]/gi, '-')}`;
  return `<span class="s-number s-number--date">
    <input${input.id ? ` id="${escapeHTML(input.id)}"` : ''} class="s-input s-number__input" type="date" data-setting-date="${escapeHTML(input.key)}"
      value="${escapeHTML(input.value || '')}" aria-label="${escapeHTML(input.label)}" aria-describedby="${escapeHTML(errorId)}" ${input.disabled ? 'disabled' : ''}>
    <span class="s-number__error" id="${escapeHTML(errorId)}" role="alert" hidden></span>
  </span>`;
}

/**
 * Direct rest-duration field (`m:ss`) with inline validation and Escape revert.
 * @param {{ key: string, label: string, value: string, id?: string, disabled?: boolean }} input
 */
export function durationControl(input) {
  const errorId = `s-field-error-duration-${String(input.key).replace(/[^a-z0-9_-]/gi, '-')}`;
  return `<span class="s-number s-number--duration">
    <input${input.id ? ` id="${escapeHTML(input.id)}"` : ''} class="s-input s-number__input" type="text" inputmode="text" enterkeyhint="done" autocomplete="off" autocapitalize="off" spellcheck="false"
      data-setting-duration="${escapeHTML(input.key)}" value="${escapeHTML(input.value ?? '')}" placeholder="m:ss" aria-label="${escapeHTML(input.label)}" aria-describedby="${escapeHTML(errorId)}" ${input.disabled ? 'disabled' : ''}>
    <span class="s-number__error" id="${escapeHTML(errorId)}" role="alert" hidden></span>
  </span>`;
}

/**
 * Native time picker with inline validation and draft semantics.
 * @param {{ key: string, label: string, value: string, disabled?: boolean, id?: string }} input
 */
export function timeControl(input) {
  const errorId = `s-field-error-time-${String(input.key).replace(/[^a-z0-9_-]/gi, '-')}`;
  return `<span class="s-number s-number--time">
    <input${input.id ? ` id="${escapeHTML(input.id)}"` : ''} class="s-time s-input s-number__input" type="time" data-setting-time="${escapeHTML(input.key)}" value="${escapeHTML(input.value)}" aria-label="${escapeHTML(input.label)}" aria-describedby="${escapeHTML(errorId)}" ${input.disabled ? 'disabled' : ''}>
    <span class="s-number__error" id="${escapeHTML(errorId)}" role="alert" hidden></span>
  </span>`;
}

/**
 * @param {{ key: string, label: string, value: string|number, unit?: string, inputmode?: string, placeholder?: string, disabled?: boolean, id?: string, maxlength?: number }} input
 */
export function textControl(input) {
  const mode = input.inputmode ? ` inputmode="${escapeHTML(input.inputmode)}"` : '';
  return `<span class="s-input-wrap">
    <input${input.id ? ` id="${escapeHTML(input.id)}"` : ''} class="s-input" type="text"${mode} enterkeyhint="done" autocomplete="off" autocapitalize="none" spellcheck="false" data-setting-draft data-setting-text="${escapeHTML(input.key)}" value="${escapeHTML(input.value ?? '')}"${input.maxlength ? ` maxlength="${Number(input.maxlength)}"` : ''} placeholder="${escapeHTML(input.placeholder || '')}" aria-label="${escapeHTML(input.label)}" ${input.disabled ? 'disabled' : ''}>
    ${input.unit ? `<span class="s-input__unit">${escapeHTML(input.unit)}</span>` : ''}
  </span>`;
}

/**
 * @param {{ key: string, label: string, options: Array<{value:string|number,label:string,description?:string}>, value: string|number, disabled?: boolean }} input
 */
export function selectList(input) {
  return `<div class="s-select-list" role="radiogroup" aria-label="${escapeHTML(input.label)}">
    ${input.options.map((option) => {
      const selected = String(option.value) === String(input.value);
      return `<label class="s-select-item${selected ? ' is-selected' : ''}">
        <input type="radio" name="s-${escapeHTML(input.key)}" value="${escapeHTML(option.value)}" data-setting-radio="${escapeHTML(input.key)}" ${selected ? 'checked' : ''} ${input.disabled ? 'disabled' : ''}>
        <span class="s-select-item__copy">
          <span class="s-select-item__label">${escapeHTML(option.label)}</span>
          ${option.description ? `<span class="s-select-item__desc">${escapeHTML(option.description)}</span>` : ''}
        </span>
        <span class="s-select-item__check" aria-hidden="true">✓</span>
      </label>`;
    }).join('')}
  </div>`;
}

/**
 * @param {{ title: string, options: Array<{value:string|number,label:string,description?:string}>, value?: string|number, cancelAction?: string, id?: string }} sheet
 */
export function pickerSheet(sheet) {
  const id = sheet.id || 's-picker';
  return `<div class="s-picker" id="${escapeHTML(id)}" role="dialog" aria-modal="true" aria-labelledby="${escapeHTML(id)}-title" hidden>
    <div class="s-picker__panel">
      <div class="s-picker__head">
        <h2 class="s-picker__title" id="${escapeHTML(id)}-title">${escapeHTML(sheet.title)}</h2>
        <button type="button" class="s-picker__close" data-action="${escapeHTML(sheet.cancelAction || 'close-picker')}" aria-label="Close">${icon('close', { size: 18 })}</button>
      </div>
      ${selectList({ key: id, label: sheet.title, options: sheet.options, value: sheet.value ?? '' })}
    </div>
  </div>`;
}

/**
 * @param {{ label: string, description?: string, action: string, confirmLabel?: string }} row
 */
export function dangerRow(row) {
  return `<button type="button" class="s-row s-row--danger" data-action="${escapeHTML(row.action)}">
    <span class="s-row__copy">
      <span class="s-row__label">${escapeHTML(row.confirmLabel || row.label)}</span>
      ${row.description ? `<span class="s-row__footnote">${escapeHTML(row.description)}</span>` : ''}
    </span>
    <span class="s-row__chevron" aria-hidden="true">›</span>
  </button>`;
}

/**
 * Collapse a large page title after its body scrolls. Pure DOM helper so pages
 * do not each write a scroll listener.
 *
 * The page body GROWS with its content, so it is not the scroller: the panel
 * host (.settings-body) is. Listening to the body meant `is-scrolled` never
 * became true and the title never collapsed.
 * @param {Element|null} page
 */
export function mountCollapsingTitle(page) {
  const body = page?.querySelector('.s-page__body');
  if (!page || !body) return () => {};
  /** @type {Element|null} */
  let scroller = body.parentElement;
  while (scroller && scroller !== document.body) {
    if (/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) break;
    scroller = scroller.parentElement;
  }
  if (!scroller || scroller === document.body) {
    // A page mounted outside the panel (the component probe) has no panel
    // scroller. Watching the body keeps the behaviour real and testable; in the
    // app the loop above always finds .settings-body first.
    scroller = body;
  }
  const onScroll = () => page.classList.toggle('is-scrolled', scroller.scrollTop > 8);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  return () => scroller.removeEventListener('scroll', onScroll);
}
