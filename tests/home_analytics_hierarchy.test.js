import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';

const indexHTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('Today leads the session column; the week and personalised modules (metrics first) follow', () => {
  const sessionAt = indexHTML.indexOf('id="homeTodayCard"');
  const weekAt = indexHTML.indexOf('id="homeWeekStrip"');
  const modulesAt = indexHTML.indexOf('id="homeModules"');
  const restAt = indexHTML.indexOf('id="homeRestPill"');
  assert.ok(sessionAt > 0, 'Home renders the compact Today summary');
  assert.ok(weekAt > sessionAt, 'the weekly overview follows the Today summary in DOM order');
  assert.ok(modulesAt > weekAt, 'personalised modules follow the weekly overview');
  assert.match(indexHTML, /id="homeTodayCard"[^>]*class="hm-today-mount"/);
  assert.match(indexHTML, /id="homeWeekStrip"[^>]*data-home-card="weekStrip"/);
  assert.match(indexHTML, /class="home-week__rail" id="homeWeekRail"/);
  assert.doesNotMatch(indexHTML, /id="homeQuickActions"/, 'redundant bottom History shortcut is removed');
  assert.ok(restAt > 0 && restAt < sessionAt, 'a live rest cue sits beside the Today action');
  assert.doesNotMatch(indexHTML, /id="strengthBarChart"/);
  assert.doesNotMatch(indexHTML, /id="runBarChart"/);
  assert.doesNotMatch(indexHTML, />In Focus</);
  // Insight, Recovery and other optional modules are rendered by js/home.js from
  // the athlete's order and visibility preferences rather than hard-coded in
  // the static HTML.
  assert.match(indexHTML, /id="homeModules"[^>]*aria-label="Personalised dashboard modules"/);
});

test('Home removes the repeated At-a-Glance grid', () => {
  assert.doesNotMatch(indexHTML, /id="glanceGrid"/);
  assert.doesNotMatch(indexHTML, />At a Glance</);
});

test('the Home header leads with a contextual greeting and the calendar day, not a program week', () => {
  const h1 = indexHTML.match(/<h1[^>]*id="homeGreeting"[^>]*>([\s\S]*?)<\/h1>/);
  assert.ok(h1, 'Home renders the greeting headline');
  const inner = (h1[1] || '').trim();
  assert.ok(inner.length > 0, 'the headline has a non-empty fallback');
  assert.doesNotMatch(h1[0], />Week /);
  assert.doesNotMatch(inner, /^Week \d/);
  const dateline = indexHTML.match(/<span[^>]*id="homeWeekBlockIndicator"[^>]*>([\s\S]*?)<\/span>/);
  assert.ok(dateline, 'the date line is present');
  assert.doesNotMatch(dateline[1] || '', /^Week \d/);
  assert.match(indexHTML, /id="homeWeekPhase"/);
});

test('Home offers one Start, no competing quick actions and one History entry via Recent activity', () => {
  assert.doesNotMatch(indexHTML, /homeQuickActions/, 'Home does not add a second History shortcut');
  const homeSection = indexHTML.slice(indexHTML.indexOf('id="view-home"'), indexHTML.indexOf('id="view-workout"'));
  assert.doesNotMatch(homeSection, /data-action="open-quick-start"/);
  assert.doesNotMatch(homeSection, /data-action="start-empty-workout"/);
  assert.doesNotMatch(homeSection, /data-action="open-run-logger"/);
  // Check-in lives inside the Recovery module, rendered from view-home.js.
  const homeView = readFileSync(new URL('../js/home/view-home.js', import.meta.url), 'utf8');
  assert.equal((homeView.match(/data-action="open-activities"/g) || []).length, 1, 'Recent activity owns the single Home History link');
  const recoveryAt = homeView.indexOf('id="homeRecovery"');
  assert.ok(recoveryAt > 0, 'the Recovery module exists');
  const recoveryBlock = homeView.slice(Math.max(0, recoveryAt - 1500), recoveryAt + 500);
  assert.match(recoveryBlock, /id="qaCheckin"[^>]*data-action="open-wellness-checkin"/);
  assert.match(recoveryBlock, /data-module="recovery"/);
});

test('the retired tile catalogue cannot come back', async () => {
  const { existsSync } = await import('node:fs');
  assert.equal(existsSync(new URL('../js/dashboard.js', import.meta.url)), false);
});
