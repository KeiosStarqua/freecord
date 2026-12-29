import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { verify } from '@freecord/crypto';

const read = (name) => readFileSync(new URL('../packages/contract-artifacts/' + name, import.meta.url));
const registry = JSON.parse(read('contracts.json'));

// Contract keys embed the wasm hash. Changing freecord.wasm without recording the
// previous hash in legacy[] strands every vault and community, so this fails until
// the old hash is moved into legacy[] and "current" is updated (see AGENTS.md).
test('contracts.json current matches the shipped freecord.wasm', () => {
  assert.equal(registry.current, bytesToHex(blake3(read('dist/freecord.wasm'))));
});

test('discover directory hash matches the shipped freecord-discover.wasm', () => {
  assert.ok(registry.discover && typeof registry.discover === 'object');
  assert.match(registry.discover.hash, /^[0-9a-f]{64}$/);
  assert.equal(registry.discover.hash, bytesToHex(blake3(read('dist/freecord-discover.wasm'))));
});

// Schema v2: the version axes are integers and minProtocol never exceeds protocol.
test('protocol, minProtocol and schema are integers with minProtocol <= protocol', () => {
  assert.ok(Number.isInteger(registry.protocol));
  assert.ok(Number.isInteger(registry.minProtocol));
  assert.ok(Number.isInteger(registry.schema));
  assert.ok(registry.minProtocol <= registry.protocol);
});

test('legacy contract hashes are well-formed and exclude the current one', () => {
  assert.ok(Array.isArray(registry.legacy));
  const seen = new Set();
  for (const { hash, note, protocol } of registry.legacy) {
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.ok(note);
    assert.notEqual(hash, registry.current);
    assert.ok(!seen.has(hash), 'duplicate legacy hash');
    seen.add(hash);
    if (protocol !== undefined) assert.ok(Number.isInteger(protocol));
  }
});

test('publisher is null or a 43-char base64url ed25519 key', () => {
  if (registry.publisher === null) return;
  assert.match(registry.publisher, /^[A-Za-z0-9_-]{43}$/);
});

test('pointer is null or an authenticated upgrade pointer', () => {
  if (registry.pointer === null) return;
  const { body, sig } = registry.pointer;
  assert.ok(body && typeof body === 'object');
  assert.equal(body.current, registry.current);
  assert.equal(body.protocol, registry.protocol);
  assert.equal(body.minProtocol, registry.minProtocol);
  assert.ok(Number.isInteger(body.issued) && body.issued > 0);
  assert.match(sig, /^[A-Za-z0-9_-]{86}$/);
  assert.match(registry.publisher, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(verify(registry.publisher, body, sig), true, 'pointer signature must verify');
});
