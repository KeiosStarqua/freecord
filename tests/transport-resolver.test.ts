import test from 'node:test';
import assert from 'node:assert/strict';
import { Registry, logicalId, keys, verifyPointer, compat, adopt } from '@freecord/transport/resolver';
import { Transport, reconcilePlan } from '@freecord/transport/transport';
import { readSnapshotScope } from '../packages/transport/src/native/snapshot.ts';
import { secret, pub, sign } from '@freecord/crypto';
import { dec, enc } from '@freecord/crypto/codec';

const A = 'a'.repeat(43);
const B = 'b'.repeat(43);
const H1 = '1'.repeat(64);
const H2 = '2'.repeat(64);
const row = (who, id, rev, sig) => ({ who, id, rev, sig, policy: 'p', op: 'post', t: 1, data: 'x', auth: [] });
const scope = ['freecord.v2', A, 'chat', 'general'];

test('Registry parses schema v2 and tolerates a v1 file', () => {
  const v2 = Registry({
    protocol: 3,
    minProtocol: 2,
    schema: 4,
    current: H1,
    legacy: [{ hash: H2, note: 'old' }, { hash: 'nope', note: 'bad hash dropped' }],
    publisher: null,
    pointer: null,
  });
  assert.equal(v2.protocol, 3);
  assert.equal(v2.minProtocol, 2);
  assert.equal(v2.schema, 4);
  assert.equal(v2.current, H1);
  assert.deepEqual(v2.legacy.map((x) => x.hash), [H2]);
  assert.equal(v2.pointer, null);

  const v1 = Registry({ current: H1, legacy: [{ hash: H2, note: 'old' }] });
  assert.equal(v1.protocol, 1);
  assert.equal(v1.minProtocol, 1);
  assert.equal(v1.schema, 1);
  assert.equal(v1.pointer, null);
});

test('logicalId is stable across wasm hashes while physical keys differ', () => {
  const r1 = Registry({ current: H1, legacy: [] });
  const r2 = Registry({ current: H2, legacy: [] });
  assert.equal(keys(r1, scope)[0].id, logicalId(scope));
  assert.equal(keys(r1, scope)[0].id, keys(r2, scope)[0].id);
  assert.notEqual(keys(r1, scope)[0].key.encode(), keys(r2, scope)[0].key.encode());
  assert.equal(keys(r1, scope)[0].generation, 0);
  const r3 = Registry({ current: H1, legacy: [{ hash: H2, note: 'old' }] });
  assert.deepEqual(keys(r3, scope).map((k) => k.hash), [H1, H2]);
  assert.deepEqual(keys(r3, scope).map((k) => k.generation), [0, 1]);
});

test('pointer verifies a valid signature, rejects tampering, ignores unsigned', () => {
  const seed = secret();
  const publisher = pub(seed);
  const body = { current: H2, protocol: 2, minProtocol: 2, issued: 1234567890 };

  const good = Registry({ current: H1, protocol: 1, minProtocol: 1, publisher, pointer: { body, sig: sign(seed, body) } });
  assert.deepEqual(verifyPointer(good), { valid: true, outdated: true, reason: 'outdated' });

  const tampered = Registry({ current: H1, protocol: 1, minProtocol: 1, publisher, pointer: { body: { ...body, current: H1 }, sig: sign(seed, body) } });
  assert.equal(verifyPointer(tampered).valid, false);
  assert.equal(verifyPointer(tampered).reason, 'invalid signature');

  const unsigned = Registry({ current: H1, protocol: 1, minProtocol: 1, publisher: null, pointer: null });
  assert.equal(verifyPointer(unsigned).valid, false);
  assert.equal(compat(unsigned).status, 'ok');
});

test('compat derives the upgrade policy from the pointer', () => {
  const seed = secret();
  const publisher = pub(seed);
  const p = (current, protocol, minProtocol) => {
    const body = { current, protocol, minProtocol, issued: 1 };
    return Registry({ current: H1, protocol, minProtocol, publisher, pointer: { body, sig: sign(seed, body) } });
  };
  assert.equal(compat(p(H1, 2, 2)).status, 'ok');
  assert.equal(compat(p(H2, 2, 2)).status, 'upgrade-available');
  assert.equal(compat(p(H1, 1, 2)).status, 'upgrade-required');
});

test('reconcilePlan dedupes, never resurrects a tombstone, and skips invalid rows', () => {
  assert.deepEqual(reconcilePlan([row(A, 'm1', 10, 's10')], [{ hash: H1, rows: [row(A, 'm1', 10, 's10')] }]), { push: [], skipped: 1 });
  // newer legacy row wins
  const newer = reconcilePlan([row(A, 'm1', 50, 's50')], [{ hash: H1, rows: [row(A, 'm1', 60, 's60')] }]);
  assert.equal(newer.push.length, 1);
  assert.equal(newer.push[0].row.sig, 's60');
  // older live row must not resurrect a tombstone (higher rev in current)
  assert.equal(reconcilePlan([row(A, 'm1', 100, 's-del')], [{ hash: H1, rows: [row(A, 'm1', 50, 's-live')] }]).push.length, 0);
  // malformed row skipped
  const bad = { who: 'short', id: 'x', rev: 1, sig: 's', policy: 'p' };
  assert.deepEqual(reconcilePlan([], [{ hash: H1, rows: [bad] }]), { push: [], skipped: 1 });
});

test('reconcilePlan gathers generations newest-first (V1->V5)', () => {
  const gens = [
    { hash: 'v5', rows: [row(A, 'm1', 5, 'v5')] },
    { hash: 'v1', rows: [row(A, 'm1', 1, 'v1'), row(B, 'm2', 1, 'v1b')] },
  ];
  const plan = reconcilePlan([], gens);
  assert.deepEqual(plan.push.map((p) => p.hash), ['v5', 'v1']);
  assert.deepEqual(plan.push.map((p) => p.row.sig), ['v5', 'v1b']);
});

test('reconcile is idempotent and marks generations done', async () => {
  const lh = 'e'.repeat(64);
  const current = { p: { v: 1, sig: 'p' }, rows: [] };
  const legacy = { p: { v: 1, sig: 'p' }, rows: [row(A, 'm1', 1, 's1')] };
  const t = new Transport('ws://127.0.0.1:1', new Uint8Array(8), () => {}, [lh]);
  t.reconcileInterval = 0;
  t.fetch = async (s, h) => (h === undefined ? enc(current) : enc(legacy));
  t.push = async (s, d) => current.rows.push(d.rows[0]);
  assert.equal((await t.reconcile(scope)).applied, 1);
  assert.equal(current.rows.length, 1);
  assert.equal((await t.reconcile(scope)).applied, 0);
  assert.equal(current.rows.length, 1);
});

test('read returns before a slow legacy reconcile and notify fires after it applies', async () => {
  const lh = 'e'.repeat(64);
  const current = { p: { v: 1, sig: 'p' }, rows: [] };
  const legacy = { p: { v: 1, sig: 'p' }, rows: [row(A, 'm1', 1, 's1')] };
  const notified = [];
  const t = new Transport('ws://127.0.0.1:1', new Uint8Array(8), (id) => notified.push(id), [lh]);
  t.reconcileInterval = 0;
  let release;
  const gate = new Promise((r) => (release = r));
  t.fetch = async (s, h) => {
    if (!h) return enc(current);
    await gate;
    return enc(legacy);
  };
  t.push = async (s, d) => current.rows.push(d.rows[0]);
  const doc = await t.read(scope);
  assert.equal(doc.rows.length, 0, 'read must not wait for legacy probes');
  release();
  await t.flush();
  assert.equal(current.rows.length, 1);
  assert.equal(notified.length, 1, 'applied legacy rows must invalidate caches');
});

test('a timeout during reconcile propagates and resumes from the checkpoint', async () => {
  const lh = 'e'.repeat(64);
  const current = { p: { v: 1, sig: 'p' }, rows: [] };
  const legacy = { p: { v: 1, sig: 'p' }, rows: [row(A, 'm1', 1, 's1'), row(A, 'm2', 1, 's2')] };
  const t = new Transport('ws://127.0.0.1:1', new Uint8Array(8), () => {}, [lh]);
  t.reconcileInterval = 0;
  t.fetch = async (s, h) => (h === undefined ? enc(current) : enc(legacy));
  let n = 0;
  t.push = async (s, d) => {
    if (++n === 2) throw Error('Request timeout');
    current.rows.push(d.rows[0]);
  };
  await assert.rejects(t.reconcile(scope), /timeout/i);
  assert.equal(t.checkpoints[logicalId(scope)].gens[lh].done, false);

  t.push = async (s, d) => current.rows.push(d.rows[0]);
  const r = await t.reconcile(scope);
  assert.equal(r.applied, 1); // only the still-missing row
  assert.deepEqual(current.rows.map((x) => x.id).sort(), ['m1', 'm2']);
  assert.equal(t.checkpoints[logicalId(scope)].gens[lh].done, true);
});

test('reconcile probes legacy generations sequentially and reuses the loaded doc', async () => {
  const h1 = 'a'.repeat(64), h2 = 'b'.repeat(64);
  const current = { p: { v: 1, sig: 'p' }, rows: [] };
  const legacy = { p: { v: 1, sig: 'p' }, rows: [] };
  const t = new Transport('ws://127.0.0.1:1', new Uint8Array(8), () => {}, [h1, h2]);
  t.reconcileInterval = 0;
  let active = 0, maxActive = 0, currentFetches = 0;
  t.fetch = async (s, h) => {
    if (h === undefined) { currentFetches++; return enc(current); }
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 10));
    active--;
    return enc(legacy);
  };
  await t.reconcile(scope, current);
  assert.equal(currentFetches, 0);
  assert.equal(maxActive, 1);
});

test('copyLegacy migrates from the first legacy generation that answers without waiting for slow probes', async () => {
  const h1 = 'a'.repeat(64), h2 = 'b'.repeat(64);
  const legacy = { p: { v: 1, sig: 'p' }, rows: [row(A, 'm1', 1, 's1')] };
  const t = new Transport('ws://127.0.0.1:1', new Uint8Array(8), () => {}, [h1, h2]);
  let putState = null;
  t.fetch = (s, h) => {
    if (h && h[0] === 0xaa) return new Promise(() => {});
    return Promise.resolve(enc(legacy));
  };
  t.put = async (s, state) => { putState = state; return 'id'; };
  const starts = Date.now();
  assert.equal(await t.migrate(scope), true);
  assert.ok(Date.now() - starts < 200, 'must not wait for the hanging probe');
  assert.deepEqual(dec(putState), legacy);
});

test('snapshot scope reads time out and cool down instead of blocking the community', async () => {
  const missingPeek = new Map();
  const host = { missingPeek, read: () => new Promise(() => {}) };
  const started = Date.now();
  assert.equal(await readSnapshotScope(host, scope, 30), null);
  assert.ok(Date.now() - started < 200);
  assert.ok((missingPeek.get(scope.join('/')) || 0) > Date.now());
  let calls = 0;
  host.read = async () => { calls++; return { p: { v: 1, sig: 'p' }, rows: [] }; };
  await readSnapshotScope(host, scope, 30);
  assert.equal(calls, 0, 'cooldown skips the scope on the next snapshot');
});

test('checkpoints round-trip through a store and mark generations done', async () => {
  const lh = 'e'.repeat(64);
  const wasm = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const current = { p: { v: 1, sig: 'p' }, rows: [] };
  const legacy = { p: { v: 1, sig: 'p' }, rows: [row(A, 'm1', 1, 's1')] };
  let data;
  const store = { load: () => data, save: (v) => (data = v) };
  const mk = () => {
    const t = new Transport('ws://127.0.0.1:1', wasm, () => {}, [lh], { store });
    t.reconcileInterval = 0;
    t.fetch = async (s, h) => (h === undefined ? enc(current) : enc(legacy));
    t.push = async (s, d) => current.rows.push(d.rows[0]);
    return t;
  };
  const t1 = mk();
  assert.equal((await t1.reconcile(scope)).applied, 1);
  assert.equal(t1.checkpoints[logicalId(scope)].gens[lh].done, true);
  assert.equal(typeof data.current, 'string');
  assert.equal(data.current.length, 64);

  const t2 = mk();
  assert.equal(t2.checkpoints[logicalId(scope)].gens[lh].done, true, 'done survives a reload');
  assert.equal((await t2.reconcile(scope)).applied, 0, 'an already-done generation is a no-op');
});

test('corrupt checkpoint data is ignored and never throws', () => {
  const lh = 'e'.repeat(64);
  const wasm = new Uint8Array([9, 9, 9]);
  for (const bad of [null, undefined, 'garbage', 42, [], [1, 2], { foo: 1 }, { current: 'de'.repeat(32), scopes: 'nope' }]) {
    const t = new Transport('ws://127.0.0.1:1', wasm, () => {}, [lh], { store: { load: () => bad, save: () => {} } });
    assert.deepEqual(t.checkpoints, {});
  }
  // malformed entry fields are normalised, never trusted as done/real numbers
  const t = new Transport('ws://127.0.0.1:1', wasm, () => {}, [lh], {
    store: { load: () => ({ lid: { last: 'x', gens: { q: { done: 'yes', lastRowCount: 'n' } } } }), save: () => {} },
  });
  assert.deepEqual(t.checkpoints, { lid: { last: 0, gens: { q: { done: false, lastRowCount: 0 } } } });
});

test('a new current wasm hash invalidates persisted done state', async () => {
  const lh = 'e'.repeat(64);
  const legacy = { p: { v: 1, sig: 'p' }, rows: [row(A, 'm1', 1, 's1')] };
  let data;
  const store = { load: () => data, save: (v) => (data = v) };
  const wasm1 = new Uint8Array([1, 1, 1, 1]);
  const wasm2 = new Uint8Array([2, 2, 2, 2]);
  const mk = (wasm, rows) => {
    const t = new Transport('ws://127.0.0.1:1', wasm, () => {}, [lh], { store });
    t.reconcileInterval = 0;
    t.fetch = async (s, h) => (h === undefined ? enc({ p: { v: 1, sig: 'p' }, rows }) : enc(legacy));
    t.push = async (s, d) => rows.push(d.rows[0]);
    return t;
  };
  const rows1 = [], rows2 = [];
  const t1 = mk(wasm1, rows1);
  await t1.reconcile(scope);
  assert.equal(t1.checkpoints[logicalId(scope)].gens[lh].done, true);

  const t2 = mk(wasm2, rows2);
  assert.equal(t2.checkpoints[logicalId(scope)], undefined, 'done must not survive a new wasm');
  assert.equal((await t2.reconcile(scope)).applied, 1, 're-reconciles from scratch');
  assert.equal(rows2.length, 1);
});

test('checkpoint store caps scopes at 2000, dropping the oldest', () => {
  const lh = 'e'.repeat(64);
  const wasm = new Uint8Array([3, 3, 3, 3]);
  let data;
  const store = { load: () => data, save: (v) => (data = v) };
  const t = new Transport('ws://127.0.0.1:1', wasm, () => {}, [lh], { store });
  for (let i = 0; i < 2100; i++) t.checkpoints['scope' + i] = { last: i + 1, gens: {} };
  t.cpSave();
  assert.ok(data && data.scopes);
  assert.equal(Object.keys(data.scopes).length, 2000);
  assert.ok(data.scopes['scope2099'], 'newest kept');
  assert.ok(data.scopes['scope100'], 'boundary kept');
  assert.equal(data.scopes['scope99'], undefined, 'oldest dropped');
});

test('adopt takes only a verified, strictly newer pointer', () => {
  const seed = secret();
  const publisher = pub(seed);
  const mk = (current, issued, key = seed) => {
    const body = { current, protocol: 2, minProtocol: 2, issued };
    return { body, sig: sign(key, body) };
  };
  const base = Registry({ current: H1, protocol: 2, minProtocol: 2, publisher, pointer: mk(H1, 10) });

  // newer verified pointer is adopted and flips compat to upgrade-available
  const up = adopt(base, mk(H2, 20));
  assert.equal(up.pointer.body.current, H2);
  assert.equal(compat(up).status, 'upgrade-available');

  // older or equal `issued` never replaces what we hold (no rollback)
  assert.equal(adopt(up, mk(H1, 15)), up);
  assert.equal(adopt(up, mk(H1, 20)), up);

  // forged (other key), tampered, malformed and publisher-less input are ignored
  assert.equal(adopt(base, mk(H2, 99, secret())), base);
  const t = mk(H2, 99);
  assert.equal(adopt(base, { body: { ...t.body, current: H1 }, sig: t.sig }), base);
  assert.equal(adopt(base, { body: { current: 'x' }, sig: 'y' }), base);
  assert.equal(adopt(base, null), base);
  const anon = Registry({ current: H1, protocol: 2, minProtocol: 2, publisher: null, pointer: null });
  assert.equal(adopt(anon, mk(H2, 99)), anon);

  // a registry with no pointer yet accepts the first valid one
  const bare = Registry({ current: H1, protocol: 2, minProtocol: 2, publisher, pointer: null });
  assert.equal(adopt(bare, mk(H2, 1)).pointer.body.issued, 1);
});

test('network failures carry the contract action and scope', async () => {
  const t = new Transport('ws://127.0.0.1:1', new Uint8Array(8), () => {});
  t.open = async () => ({
    get: async () => {
      throw new Error('Request timeout');
    },
  });
  const err = await t.fetch(scope).catch((e) => e);
  assert.match(err.message, /read chat:general: Request timeout/);
  assert.equal(err.cause?.message, 'Request timeout');
  const perr = await t.peek(scope).catch((e) => e);
  assert.match(perr.message, /check chat:general: Request timeout/);
});

test('Registry reads release.hash and ignores a malformed one', () => {
  assert.equal(Registry({ release: { hash: H2.toUpperCase() } }).release.hash, H2);
  assert.equal(Registry({ release: { hash: 'nope' } }).release, null);
  assert.equal(Registry({}).release, null);
});
