import test from 'node:test';
import assert from 'node:assert/strict';
import { Registry, logicalId, keys, verifyPointer, compat } from '@freecord/transport/resolver';
import { Transport, reconcilePlan } from '@freecord/transport/transport';
import { secret, pub, sign } from '@freecord/crypto';
import { enc } from '@freecord/crypto/codec';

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
