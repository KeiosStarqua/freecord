import test from 'node:test';
import assert from 'node:assert/strict';
import { pub, scope, secret } from '@freecord/crypto';
import { enc } from '@freecord/crypto/codec';
import { applyCachedUpdate, mergeDocs, update } from '../packages/transport/src/native/records.ts';
import { peekDoc } from '../packages/transport/src/native/paging.ts';
import { journalRecord } from '../packages/transport/src/native/outbox.ts';

const S = scope('a'.repeat(43), 'chat', 'general');

const policy = (sig = 'p1', v = 1) => ({
  v,
  epoch: 1,
  write: ['*'],
  deny: [],
  carry: [],
  boxes: {},
  sig,
});

const row = (id: string, rev = 1) => ({
  who: 'b'.repeat(43),
  id,
  op: 'post',
  t: 100,
  rev,
  data: 'x',
  auth: [],
  policy: 'p1',
  sig: 's' + id + '-' + rev,
});

test('update merges the cached doc locally without a follow-up GET', async () => {
  let updates = 0;
  const host: any = {
    cache: new Map([
      ['k', { doc: { p: policy(), rows: [row('old')] }, time: Date.now(), kind: 'chat' }],
    ]),
    changes: new Map(),
    net: {
      describe: () => ({ id: 'k' }),
      update: async () => {
        updates++;
      },
      read: async () => {
        throw Error('unexpected GET after update');
      },
      peek: async () => {
        throw Error('unexpected PEEK after update');
      },
    },
  };
  const out = await update(host, S, { p: policy(), rows: [row('new')] });
  assert.equal(updates, 1);
  assert.deepEqual(
    out.rows.map((r: any) => r.id),
    ['new', 'old'],
  );
  assert.equal(host.cache.get('k').doc.rows.length, 2);
});

test('notification delta merges cache; evicting kinds and bad payloads invalidate it', () => {
  const host: any = {
    cache: new Map([
      ['chat', { doc: { p: policy(), rows: [row('old')] }, time: 1, kind: 'chat' }],
      ['mail', { doc: { p: policy(), rows: [row('old')] }, time: 1, kind: 'mailbox' }],
      ['empty', { doc: { p: policy(), rows: [row('old')] }, time: 1, kind: 'chat' }],
    ]),
  };
  assert.equal(applyCachedUpdate(host, 'chat', enc({ p: policy(), rows: [row('new')] })), true);
  assert.deepEqual(
    host.cache.get('chat').doc.rows.map((r: any) => r.id),
    ['new', 'old'],
  );
  assert.equal(applyCachedUpdate(host, 'mail', enc({ p: policy(), rows: [row('new')] })), false);
  assert.equal(applyCachedUpdate(host, 'empty', new TextEncoder().encode('not json')), false);
  assert.equal(applyCachedUpdate(host, 'missing', enc({ p: policy(), rows: [] })), true);
  // Higher rev replaces the same (who,id) row, matching the contract merge.
  const merged = mergeDocs(
    { p: policy(), rows: [row('same', 2)] },
    { p: policy(), rows: [row('same', 1)] },
  )!;
  assert.equal(merged.rows[0].rev, 2);
});

test('peekDoc reuses the cache instead of peeking every snapshot', async () => {
  let peeks = 0;
  const doc = { p: policy(), rows: [] };
  const host: any = {
    cache: new Map(),
    changes: new Map(),
    net: {
      describe: () => ({ id: 'page' }),
      peek: async () => {
        peeks++;
        return enc(doc);
      },
    },
  };
  assert.deepEqual(await peekDoc(host, S), doc);
  assert.deepEqual(await peekDoc(host, S), doc);
  assert.equal(peeks, 1);
  assert.equal(host.cache.get('page').kind, 'chat');
});

test('optimistic journalRecord returns pending before delivery and runs it in the background', async () => {
  const recs = new Map<string, any>();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let delivering: any = null;
  let notified = 0;
  const host: any = {
    outbox: recs,
    outboxPut(rec: any) {
      recs.set(rec.op_id, rec);
      return rec;
    },
    saveStore() {},
    async deliverRecord(rec: any) {
      delivering = rec;
      await gate;
      rec.state = 'indexed';
      return { message_id: 'x', state: 'indexed' };
    },
    notifyLocal() {
      notified++;
    },
    delivering: new Map(),
    bgTail: Promise.resolve(),
  };
  const u: any = { seed: secret() };
  const result = await journalRecord(
    host,
    'room',
    u,
    {} as any,
    'general',
    'post',
    'post',
    'logical-1',
    { k: 'post', c: 'general', text: 'hi' },
    { optimistic: true },
  );
  assert.equal(result.state, 'pending');
  assert.equal(result.message_id, pub(u.seed) + '.logical-1');
  // The call resolved while deliverRecord is still parked on the gate.
  assert.ok(delivering === null || delivering.op_id === result.op_id);
  release();
  await host.bgTail;
  assert.equal(delivering?.op_id, result.op_id, 'delivery ran in the background');
  assert.equal(notified, 1, 'successful background delivery wakes local listeners');
});
