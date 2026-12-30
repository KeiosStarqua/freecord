import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSettingsSection,
  parseTags,
  sameSettings,
  settingsFromSpace,
  validateCommunitySettings,
} from '../apps/web/src/features/settings/model.ts';

test('settingsFromSpace defaults missing fields and keeps the form shape', () => {
  const form = settingsFromSpace(undefined, 0);
  assert.deepEqual(form, {
    name: '',
    rules: '',
    description: '',
    openJoin: false,
    category: 'other',
    tags: '',
    language: '',
    listed: false,
    requests: false,
    size: '64000',
    preserve: null,
  });
  const filled = settingsFromSpace(
    {
      name: 'Orbit Studio',
      rules: 'Be kind',
      description: 'Music lab',
      openJoin: true,
      discoverCategory: 'music',
      discoverTags: ['music', 'producer'],
      discoverLanguage: 'en',
      listed: true,
      openRequests: true,
    },
    32000,
    true,
  );
  assert.equal(filled.name, 'Orbit Studio');
  assert.equal(filled.tags, 'music, producer');
  assert.equal(filled.requests, true);
  assert.equal(filled.size, '32000');
  assert.equal(filled.preserve, true);
});

test('parseTags normalizes, dedupes and caps at 10', () => {
  assert.deepEqual(parseTags('Freenet, Builders, freenet, bad_tag, ok tag'), ['freenet', 'builders', 'ok-tag']);
  assert.deepEqual(
    parseTags(Array.from({ length: 12 }, (_, i) => 't' + i).join(',')),
    Array.from({ length: 10 }, (_, i) => 't' + i),
  );
});

test('validateCommunitySettings catches client-side errors before saving', () => {
  const base = settingsFromSpace(undefined, 64000);
  assert.ok(validateCommunitySettings(base).name);
  const ok = { ...base, name: 'Orbit', description: 'A friendly community', language: 'EN', size: '32000' };
  assert.deepEqual(validateCommunitySettings(ok), {});
  assert.ok(
    validateCommunitySettings({ ...ok, description: 'ă'.repeat(141) }).description,
    'Vietnamese description over 280 bytes is rejected',
  );
  assert.ok(validateCommunitySettings({ ...ok, language: 'english1' }).language);
  assert.ok(validateCommunitySettings({ ...ok, size: '999' }).size);
  assert.ok(validateCommunitySettings({ ...ok, size: '64001' }).size);
  assert.ok(validateCommunitySettings({ ...ok, size: '1000.5' }).size);
});

test('parseSettingsSection accepts only the four settings routes', () => {
  assert.equal(parseSettingsSection('general'), 'general');
  assert.equal(parseSettingsSection('discover'), 'discover');
  assert.equal(parseSettingsSection('access'), 'access');
  assert.equal(parseSettingsSection('history'), 'history');
  assert.equal(parseSettingsSection('unknown'), null);
  assert.equal(parseSettingsSection(undefined), null);
});

test('sameSettings ignores an unloaded preserve status and detects real edits', () => {
  const a = settingsFromSpace({ name: 'Orbit', listed: true }, 64000, null);
  const b = settingsFromSpace({ name: 'Orbit', listed: true }, 64000, true);
  assert.equal(sameSettings(a, b), true);
  assert.equal(sameSettings({ ...a, openJoin: true }, b), false);
  assert.equal(sameSettings({ ...a, preserve: false }, { ...b, preserve: true }), false);
});
