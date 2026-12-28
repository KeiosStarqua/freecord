import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const read = (name) => readFileSync(new URL('../packages/contract-artifacts/' + name, import.meta.url));
const registry = JSON.parse(read('contracts.json'));

// Contract keys embed the wasm hash. Changing freecord.wasm without recording the
// previous hash in legacy[] strands every vault and community, so this fails until
// the old hash is moved into legacy[] and "current" is updated (see AGENTS.md).
test('contracts.json current matches the shipped freecord.wasm', () => {
  assert.equal(registry.current, bytesToHex(blake3(read('dist/freecord.wasm'))));
});

test('legacy contract hashes are well-formed and exclude the current one', () => {
  assert.ok(registry.legacy.length > 0);
  const seen = new Set();
  for (const { hash, note } of registry.legacy) {
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.ok(note);
    assert.notEqual(hash, registry.current);
    assert.ok(!seen.has(hash), 'duplicate legacy hash');
    seen.add(hash);
  }
});
