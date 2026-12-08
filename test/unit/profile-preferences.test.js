import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseProfilePreferences } from '../../src/utils/profile-preferences.js';
import { zeroProfilePreferences } from '../../src/utils/zero-profile-preferences.js';

const assertZeroPreferences = (result, reset) => {
  assert.equal(result.reset, reset);
  assert.deepEqual(result.preferences, zeroProfilePreferences);
  // createStartup changes the object it gets: it must not be the shared constant.
  assert.notEqual(result.preferences, zeroProfilePreferences);
  assert.notEqual(result.preferences.browser, zeroProfilePreferences.browser);
};

test('valid Preferences are parsed', () => {
  const raw = Buffer.from('{"gologin":{"name":"p"},"profile":{"exit_type":"Normal"}}');

  assert.deepEqual(parseProfilePreferences(raw), {
    preferences: { gologin: { name: 'p' }, profile: { exit_type: 'Normal' } },
    reset: null,
  });
});

test('empty Preferences start from zero profile preferences', () => {
  assertZeroPreferences(parseProfilePreferences(Buffer.alloc(0)), 'empty');
  assertZeroPreferences(parseProfilePreferences(Buffer.from(' \n\t')), 'empty');
});

test('truncated or corrupted Preferences start from zero profile preferences', () => {
  assertZeroPreferences(parseProfilePreferences(Buffer.from('{"gologin":{"na')), 'invalid JSON');
  assertZeroPreferences(parseProfilePreferences(Buffer.from('{"a":1}{"a":1}')), 'invalid JSON');
});

test('Preferences that are not a JSON object start from zero profile preferences', () => {
  for (const raw of ['null', '[]', '42', '"text"']) {
    assertZeroPreferences(parseProfilePreferences(Buffer.from(raw)), 'not an object');
  }
});

test('changing a reset result does not change the zero profile preferences', () => {
  const { preferences } = parseProfilePreferences(Buffer.alloc(0));
  preferences.gologin = { name: 'changed' };
  preferences.browser.has_seen_welcome_page = true;

  assert.equal(zeroProfilePreferences.gologin, undefined);
  assert.equal(zeroProfilePreferences.browser.has_seen_welcome_page, false);
});
