import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/consumer.js';

test('colour scheme defaults to classic and maps old values', () => {
  assert.equal(C.normaliseTheme(null), 'classic');
  assert.equal(C.normaliseTheme('light'), 'classic');
  assert.equal(C.normaliseTheme('classic'), 'classic');
  assert.equal(C.normaliseTheme('brand'), 'brand');
  assert.equal(C.normaliseTheme('dark'), 'brand');
  assert.equal(C.normaliseTheme('nonsense'), 'classic');
});
test('theme colours for browser chrome', () => {
  assert.deepEqual(Object.keys(C.THEMES), ['classic', 'brand']);
  assert.equal(C.THEMES.classic.themeColor, '#F7F8FA');
  assert.equal(C.THEMES.brand.themeColor, '#06090F');
});
