import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { peer } from '../tools/lab/peer.mjs';
import { Native } from '@freecord/transport';
import { build, pack } from '@freecord/web/model';
import { scope } from '@freecord/crypto';
// Old-generation clients wrote chat rows directly without journal/v3 pages.
const oldPost = (client: any, room: string, text: string) =>
  client.putEntry(client.users[room], scope(room, 'chat', 'general'), 'post', { k: 'post', c: 'general', text, parent: null });

// A community and its identity vault created under the previous contract (the
// wasm at git commit 0d9e7a3) must reappear, read and accept writes under the
// current one, with no user action beyond opening the same vault key.
const OLD_COMMIT = '0d9e7a3';
const old = new Uint8Array(
  execFileSync('git', ['show', `${OLD_COMMIT}:packages/contract-artifacts/dist/freecord.wasm`], {
    maxBuffer: 16 << 20,
  }),
);
const oldHash = bytesToHex(blake3(old));
const home = mkdtempSync(join(tmpdir(), 'freecord-migrate-'));
const port = Number(process.env.TEST_PEER_PORT || 18607);
const url = 'ws://127.0.0.1:' + port + '/v1/contract/command';
const proc = await peer(home, port);
const memory = () => {
  let data = {};
  return { load: () => data, save: (v) => (data = v) };
};
const wasmNow = new Uint8Array((await import('node:fs')).readFileSync(new URL('../packages/contract-artifacts/dist/freecord.wasm', import.meta.url)));
const opened = [];
try {
  const before = new Native({ wasm: old, url, store: memory() });
  const token = await before.createAutoVault();
  const { room } = await before.call('create', { name: 'Legacy', nick: 'Owner' });
  await oldPost(before, room, 'written under the old contract');
  before.close();

  const registry = JSON.parse((await import('node:fs')).readFileSync(new URL('../packages/contract-artifacts/contracts.json', import.meta.url)));
  assert.ok(registry.legacy.some((x) => x.hash === oldHash), 'contracts.json must list ' + oldHash);

  // Without legacy hashes the new contract cannot see the old vault.
  const blind = new Native({ wasm: wasmNow, url, store: memory() });
  await assert.rejects(blind.openAutoVault(token), /No identity vault found/);
  blind.close();
  console.log('✓ New contract alone cannot find the old vault (keys differ)');

  const after = new Native({ wasm: wasmNow, url, store: memory(), legacy: registry.legacy.map((x) => x.hash) });
  after.net.migrated = (id) => opened.push(id);
  await after.openAutoVault(token);
  const rooms = await after.call('rooms');
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].owner_key, room);
  console.log('✓ Vault migrated and the community reappears');

  const snap = async () => build(await after.call('snapshot', { room }));
  assert.ok((await snap()).posts.some((x) => x.text === 'written under the old contract'));
  console.log('✓ Messages written under the old contract survive (' + opened.length + ' contracts copied)');

  await after.call('send', { room, text: pack({ k: 'post', c: 'general', text: 'written under the new contract' }) });
  after.cache.clear();
  assert.ok((await snap()).posts.some((x) => x.text === 'written under the new contract'));
  console.log('✓ New writes land on the current contract');

  const count = opened.length;
  after.cache.clear();
  await snap();
  assert.equal(opened.length, count, 'already-migrated scopes must not be copied again');
  after.close();
  console.log('✓ Migration is one-time per contract');

  // Transition window: an old-generation client writes AFTER the new generation
  // already exists. Reconcile must pull that late write into the current key.
  const before2 = new Native({ wasm: old, url, store: memory() });
  await before2.openAutoVault(token);
  await oldPost(before2, room, 'written to the old generation after the new one existed');
  before2.close();

  const after2 = new Native({ wasm: wasmNow, url, store: memory(), legacy: registry.legacy.map((x) => x.hash) });
  const reconciled = [];
  after2.net.reconciled = (id, r) => reconciled.push(r);
  await after2.openAutoVault(token);
  const snap2 = async () => build(await after2.call('snapshot', { room }));
  await snap2(); // reads trigger background legacy reconcile
  await after2.net.flush();
  const posts2 = (await snap2()).posts;
  assert.ok(posts2.some((x) => x.text === 'written under the old contract'));
  assert.ok(posts2.some((x) => x.text === 'written under the new contract'));
  assert.ok(posts2.some((x) => x.text === 'written to the old generation after the new one existed'));
  console.log('✓ Reconcile merges a late old-generation write into the current contract');

  const applied = reconciled.reduce((s, r) => s + r.applied, 0);
  assert.ok(applied > 0, 'reconcile must have applied the late row');
  after2.cache.clear();
  await snap2();
  assert.equal(reconciled.reduce((s, r) => s + r.applied, 0), applied, 'second reconcile run must be a no-op');
  after2.close();
  console.log('✓ Reconcile is idempotent');
} finally {
  proc.kill();
  rmSync(home, { recursive: true, force: true });
}
