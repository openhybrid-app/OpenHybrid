// Regression coverage for the security-hardened snapshot restore path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { safeAssignOwn, isUnsafeRecordKey } from '../js/util.js';

test('safeAssignOwn copies ordinary own fields without changing the prototype', () => {
  const target = { keep: true, weeks: { old: 1 } };
  const result = safeAssignOwn(target, { keep: false, weeks: { fresh: 2 }, name: 'Synthetic' });
  assert.equal(result, target);
  assert.deepEqual(target, { keep: false, weeks: { fresh: 2 }, name: 'Synthetic' });
  assert.equal(Object.getPrototypeOf(target), Object.prototype);
});

test('safeAssignOwn refuses prototype-setting keys from trusted committed snapshots', () => {
  const malicious = JSON.parse('{"name":"Synthetic","__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":2}}');
  const target = { name: 'Old' };
  safeAssignOwn(target, malicious);
  assert.equal(target.name, 'Synthetic');
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getPrototypeOf(target), Object.prototype);
  assert.equal('polluted' in target, false);
  assert.equal('x' in target, false);
  assert.equal('y' in target, false);
  for (const key of ['__proto__', 'constructor', 'prototype']) assert.equal(isUnsafeRecordKey(key), true);
  assert.equal(isUnsafeRecordKey('settings'), false);
});

test('safeAssignOwn ignores non-objects instead of throwing', () => {
  const target = { a: 1 };
  assert.equal(safeAssignOwn(target, null), target);
  assert.equal(safeAssignOwn(target, 'text'), target);
  assert.deepEqual(target, { a: 1 });
});
