import test from 'node:test';
import assert from 'node:assert/strict';
import { DISCOVER_SCOPE, DISCOVER_CATEGORIES, discoverBody, makeDiscoverEntry, validDiscoverEntry, openDiscoverEntries } from '../packages/transport/src/discover.mjs';
import { secret, pub, sign } from '@freecord/crypto';

const invite = () => 'FC2.' + 'abcDEF123_-'.repeat(10); // valid FC2. + [A-Za-z0-9_-]
const input = (seed, over = {}) => ({
  owner: pub(seed),
  updated: Date.now(),
  name: 'Orbit Studio',
  description: 'A place for music',
  category: 'music',
  tags: ['music', 'producer'],
  language: 'en',
  members: 12,
  open: true,
  invite: invite(),
  ...over,
});

test('DISCOVER_SCOPE and categories match the contract', () => {
  assert.deepEqual(DISCOVER_SCOPE, ['freecord.discover.v1', 'main']);
  assert.deepEqual(DISCOVER_CATEGORIES, ['gaming', 'music', 'entertainment', 'tech', 'education', 'student', 'art', 'social', 'sports', 'other']);
});

test('makeDiscoverEntry signs a canonical body that verifies', () => {
  const seed = secret();
  const e = makeDiscoverEntry(seed, input(seed));
  assert.equal(e.owner, pub(seed));
  assert.equal(e.v, 1);
  assert.equal(typeof e.sig, 'string');
  assert.equal(e.sig.length, 86);
  assert.equal(e.sig, sign(seed, ['discover', discoverBody(e)]), 'sig covers ["discover", body] in canonical order');
  assert.equal(validDiscoverEntry(e), true);
});

test('field order is fixed: v,owner,updated,name,description,category,tags,language,members,open,invite,sig', () => {
  const seed = secret();
  const e = makeDiscoverEntry(seed, input(seed));
  assert.deepEqual(Object.keys(e), ['v', 'owner', 'updated', 'name', 'description', 'category', 'tags', 'language', 'members', 'open', 'invite', 'sig']);
});

test('a tampered entry is rejected', () => {
  const seed = secret();
  const e = makeDiscoverEntry(seed, input(seed));
  assert.equal(validDiscoverEntry({ ...e, name: e.name + 'x' }), false);
  assert.equal(validDiscoverEntry({ ...e, members: e.members + 1 }), false);
  assert.equal(validDiscoverEntry({ ...e, open: false }), false);
  const flipped = e.sig.slice(0, -1) + (e.sig.endsWith('0') ? '1' : '0');
  assert.equal(validDiscoverEntry({ ...e, sig: flipped }), false);
});

test('an entry signed by a different key is rejected', () => {
  const a = secret();
  const b = secret();
  const e = makeDiscoverEntry(a, input(a));
  const forged = { ...e, owner: pub(b) }; // b's key but a's signature — must reject
  assert.equal(validDiscoverEntry(forged), false);
  assert.equal(validDiscoverEntry(e), true);
});

test('name is trimmed, <=72 bytes, no control chars, required when open', () => {
  const seed = secret();
  assert.equal(makeDiscoverEntry(seed, input(seed, { name: '  Orbit  ' })).name, 'Orbit');
  assert.throws(() => discoverBody(input(seed, { name: 'a'.repeat(73) })), /name/i);
  assert.throws(() => discoverBody(input(seed, { name: 'bad\nname' })), /name/i);
  assert.throws(() => discoverBody(input(seed, { name: '   ' })), /name/i);
  // closed tombstone may carry an empty name
  assert.equal(discoverBody(input(seed, { open: false, name: '', invite: '' })).name, '');
});

test('description is <=280 bytes and no control chars', () => {
  const seed = secret();
  assert.throws(() => discoverBody(input(seed, { description: 'a'.repeat(281) })), /description/i);
  assert.throws(() => discoverBody(input(seed, { description: 'a\x00b' })), /description/i);
  assert.equal(discoverBody(input(seed, { description: '' })).description, '');
});

test('category must be one of the allowed list', () => {
  const seed = secret();
  assert.throws(() => discoverBody(input(seed, { category: 'hacking' })), /category/i);
  assert.throws(() => discoverBody(input(seed, { category: '' })), /category/i);
});

test('tags: <=10, each 1..32 chars of [a-z0-9-], deduped', () => {
  const seed = secret();
  assert.deepEqual(discoverBody(input(seed, { tags: ['a', 'a', 'b-c'] })).tags, ['a', 'b-c']);
  assert.throws(() => discoverBody(input(seed, { tags: Array.from({ length: 11 }, (_, i) => 't' + i) })), /tag/i);
  assert.throws(() => discoverBody(input(seed, { tags: ['Bad_Tag'] })), /tag/i);
  assert.throws(() => discoverBody(input(seed, { tags: [''] })), /tag/i);
  assert.throws(() => discoverBody(input(seed, { tags: ['a'.repeat(33)] })), /tag/i);
  assert.deepEqual(discoverBody(input(seed, { tags: [] })).tags, []);
});

test('language is empty or 2..8 lowercase ascii letters (lowercased)', () => {
  const seed = secret();
  assert.equal(discoverBody(input(seed, { language: 'EN' })).language, 'en');
  assert.equal(discoverBody(input(seed, { language: '' })).language, '');
  assert.throws(() => discoverBody(input(seed, { language: 'english1' })), /language/i);
  assert.throws(() => discoverBody(input(seed, { language: 'e1' })), /language/i);
});

test('invite must start with FC2., be <=2048 chars, and the remainder [A-Za-z0-9_-]+', () => {
  const seed = secret();
  assert.throws(() => discoverBody(input(seed, { invite: 'FCX.abc' })), /invite/i);
  assert.throws(() => discoverBody(input(seed, { invite: 'FC2.' })), /invite/i);
  assert.throws(() => discoverBody(input(seed, { invite: 'FC2.a!b' })), /invite/i);
  assert.throws(() => discoverBody(input(seed, { invite: 'FC2.' + 'a'.repeat(2045) })), /invite/i);
});

test('a closed tombstone must carry an empty invite', () => {
  const seed = secret();
  const closed = makeDiscoverEntry(seed, input(seed, { open: false, name: 'Orbit Studio', invite: '' }));
  assert.equal(closed.invite, '');
  assert.equal(validDiscoverEntry(closed), true);
  assert.throws(() => discoverBody(input(seed, { open: false, invite: 'FC2.abc' })), /invite/i);
});

test('members is 0..100_000_000', () => {
  const seed = secret();
  assert.equal(discoverBody(input(seed, { members: 0 })).members, 0);
  assert.throws(() => discoverBody(input(seed, { members: -1 })), /member/i);
  assert.throws(() => discoverBody(input(seed, { members: 100_000_001 })), /member/i);
  assert.throws(() => discoverBody(input(seed, { members: 1.5 })), /member/i);
});

test('openDiscoverEntries keeps only valid, open entries sorted by members desc', () => {
  const a = secret();
  const b = secret();
  const c = secret();
  const open = [
    makeDiscoverEntry(a, input(a, { members: 5, name: 'Alpha' })),
    makeDiscoverEntry(b, input(b, { members: 50, name: 'Beta' })),
    makeDiscoverEntry(c, input(c, { members: 5, name: 'Gamma' })),
  ];
  const closed = makeDiscoverEntry(secret(), input(secret(), { open: false, name: 'Closed', invite: '' }));
  const tampered = { ...open[0], name: 'Tampered' };
  const doc = { entries: [...open, closed, tampered, null, { not: 'an entry' }] };
  const out = openDiscoverEntries(doc);
  assert.deepEqual(out.map((e) => e.name), ['Beta', 'Alpha', 'Gamma']);
  assert.equal(out.length, 3);
  assert.ok(out.every((e) => !('sig' in e)), 'sanitized entries strip the signature');
  assert.ok(out.every((e) => e.open === true));
});
