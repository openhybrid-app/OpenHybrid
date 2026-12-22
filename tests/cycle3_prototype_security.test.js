// ==========================================
// CYCLE 3 PROTOTYPE SECURITY TEST
// ------------------------------------------
// The design prototype is documentation, but it is still executable in a
// browser. CodeQL correctly treats a select/input value as DOM text and flags
// it when the same text is later interpolated into HTML. This regression test
// exercises the real prototype scripts in jsdom and proves that preference
// control text can only produce a known value, never markup.
// ==========================================
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const mockupDir = new URL('../docs/mockups/cycle-3/', import.meta.url);
const prototypeSource = readFileSync(new URL('prototype.js', mockupDir), 'utf8');
const experienceSource = readFileSync(new URL('experience.js', mockupDir), 'utf8');
const indexSource = readFileSync(new URL('index.html', mockupDir), 'utf8');
const combinedScript = `${prototypeSource}\n${experienceSource}`;
const page = indexSource
  .replace('<script defer src="prototype.js"></script>', '')
  .replace('<script defer src="experience.js"></script>', '')
  .replace('</body>', `<script>${combinedScript}</script></body>`);
const injection = '<span id="xss-proof">injected</span>';

function loadPrototype() {
  const dom = new JSDOM(page, {
    runScripts: 'dangerously',
    url: 'https://openhybrid.test/',
    beforeParse(window) {
      window.scrollTo = () => {};
      if (window.HTMLDialogElement) {
        window.HTMLDialogElement.prototype.showModal = function showModal() {
          this.setAttribute('open', '');
        };
        window.HTMLDialogElement.prototype.close = function close() {
          this.removeAttribute('open');
        };
      }
    },
  });
  dom.window.go('units');
  return dom;
}

function chooseOption(window, value, selector = 'select[data-pref="units"]') {
  const select = window.document.querySelector(selector);
  assert.ok(select, `missing control: ${selector}`);
  const option = window.document.createElement('option');
  option.value = value;
  select.append(option);
  select.value = value;
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function openWeightSheet(window) {
  window.eval('actions.weigh()');
  return window.document.querySelector('#sheet');
}

test('the app unit choice still reaches the weight sheet', () => {
  const dom = loadPrototype();
  try {
    chooseOption(dom.window, 'lb');
    const sheet = openWeightSheet(dom.window);
    assert.match(sheet.textContent, /Weight \(lb\)/);
  } finally {
    dom.window.close();
  }
});

test('DOM text from the settings unit control is not reinterpreted as HTML', () => {
  const dom = loadPrototype();
  try {
    chooseOption(dom.window, injection);
    const sheet = openWeightSheet(dom.window);
    assert.equal(sheet.querySelector('#xss-proof'), null);
    assert.match(sheet.textContent, /Weight \(kg\)/);
  } finally {
    dom.window.close();
  }
});

test('DOM text from the legacy weight-unit control is not reinterpreted as HTML', () => {
  const dom = loadPrototype();
  try {
    const select = dom.window.document.createElement('select');
    select.id = 'weight-unit';
    dom.window.document.body.append(select);
    chooseOption(dom.window, injection, '#weight-unit');
    const sheet = openWeightSheet(dom.window);
    assert.equal(sheet.querySelector('#xss-proof'), null);
    assert.match(sheet.textContent, /Weight \(kg\)/);
  } finally {
    dom.window.close();
  }
});

test('DOM text from the activity type control is not reinterpreted as HTML', () => {
  const dom = loadPrototype();
  try {
    dom.window.go('run-start');
    chooseOption(dom.window, 'Walk', 'select[data-pref="activityType"]');
    dom.window.go('run-receipt');
    const screen = dom.window.document.querySelector('#screen');
    assert.match(screen.textContent, /Walk · 2\.10 km/);
    dom.window.go('run-start');
    chooseOption(dom.window, injection, 'select[data-pref="activityType"]');
    dom.window.go('run-receipt');
    assert.equal(screen.querySelector('#xss-proof'), null);
    assert.match(screen.textContent, /Run · 2\.10 km/);
  } finally {
    dom.window.close();
  }
});
