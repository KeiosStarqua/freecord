import test from 'node:test';
import assert from 'node:assert/strict';
import { Native } from '@freecord/transport';
import { pub } from '@freecord/crypto';
import { gEnsure, gLookup, mailboxPeek } from '../packages/transport/src/native/global.ts';

function setup() {
  const n = new Native({
    wasm: new Uint8Array(8),
    url: 'ws://127.0.0.1:1',
    store: { load: () => ({}), save() {} },
  });
  return n;
}

test('a slow g-lookup does not block snapshot, g-snapshot, rooms or history', async () => {
  const n = setup();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started!: () => void;
  const startedLookup = new Promise<void>((resolve) => {
    started = resolve;
  });
  n.dispatch = async (op: string) => {
    if (op === 'g-lookup') {
      started();
      await gate;
      return 'lookup';
    }
    return op;
  };
  const lookup = n.call('g-lookup', { key: 'a'.repeat(43) });
  await startedLookup;
  const out = await Promise.race([
    Promise.all([
      n.call('snapshot', { room: 'b'.repeat(43) }),
      n.call('g-snapshot'),
      n.call('rooms'),
      n.call('history', { room: 'b'.repeat(43) }),
    ]),
    new Promise((_, reject) => setTimeout(() => reject(Error('blocked by g-lookup')), 500)),
  ]);
  assert.deepEqual(out, ['snapshot', 'g-snapshot', 'rooms', 'history']);
  release();
  assert.equal(await lookup, 'lookup');
});

test('writes serialize per room while other rooms and snapshots stay concurrent', async () => {
  const n = setup();
  let releaseA!: () => void;
  const gateA = new Promise<void>((resolve) => {
    releaseA = resolve;
  });
  let markA!: () => void;
  const aStarted = new Promise<void>((resolve) => {
    markA = resolve;
  });
  let markB!: () => void;
  const bStarted = new Promise<void>((resolve) => {
    markB = resolve;
  });
  const started: string[] = [];
  n.dispatch = async (op: string, p: any) => {
    if (op === 'send') {
      started.push(p.room);
      if (p.room === 'room-a') {
        markA();
        await gateA;
      } else if (p.room === 'room-b') markB();
      return 'sent:' + p.room;
    }
    return op;
  };
  const a1 = n.call('send', { room: 'room-a' });
  await aStarted;
  const a2 = n.call('send', { room: 'room-a' });
  const b = n.call('send', { room: 'room-b' });
  const snap = n.call('snapshot', { room: 'room-a' });
  assert.equal(await snap, 'snapshot');
  await bStarted;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(started.filter((x) => x === 'room-a'), ['room-a']);
  assert.deepEqual(started.filter((x) => x === 'room-b'), ['room-b']);
  releaseA();
  assert.deepEqual(await Promise.all([a1, a2, b]), ['sent:room-a', 'sent:room-a', 'sent:room-b']);
  assert.deepEqual(started.filter((x) => x === 'room-a'), ['room-a', 'room-a']);
});

test('a failed write releases its room lock instead of wedging later calls', async () => {
  const n = setup();
  let fail = true;
  n.dispatch = async () => {
    if (fail) {
      fail = false;
      throw Error('boom');
    }
    return 'ok';
  };
  await assert.rejects(n.call('send', { room: 'r'.repeat(43) }), /boom/);
  assert.equal(await n.call('send', { room: 'r'.repeat(43) }), 'ok');
});

test('concurrent gEnsure calls create the global contracts once', async () => {
  const seed = 'a'.repeat(43);
  const created: string[] = [];
  const host: any = {
    users: {},
    globalKey: () => seed,
    readAbsent: async () => null,
    cache: new Map(),
    gEnsureTask: null,
    net: {
      describe: (s: any) => ({ id: s.join('/') }),
      create: async (s: any) => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        created.push(s.join('/'));
        return s.join('/');
      },
    },
  };
  const [a, b] = await Promise.all([gEnsure(host), gEnsure(host)]);
  assert.deepEqual(a, b);
  assert.deepEqual(
    created.sort(),
    ['contacts', 'identity', 'mailbox', 'read_state'].map((kind) => `freecord.v2/${pub(seed)}/${kind}/main`),
  );
  assert.equal(host.gEnsureTask, null);
});

test('gLookup uses current-generation peek with a miss cooldown and a bounded timeout', async () => {
  const key = 'b'.repeat(43);
  let peeks = 0;
  const host: any = {
    cache: new Map(),
    missingPeek: new Map(),
    net: {
      describe: (s: any) => ({ id: s.join('/') }),
      peek: async () => {
        peeks++;
        return null;
      },
    },
  };
  host.mailboxPeek = (s: any, timeoutMs = 0) => mailboxPeek(host, s, timeoutMs);
  assert.deepEqual(await gLookup(host, { key }), { key, profile: null });
  assert.equal(peeks, 1);
  assert.deepEqual(await gLookup(host, { key }), { key, profile: null });
  assert.equal(peeks, 1, 'not-found result is cached briefly');

  const slow: any = {
    cache: new Map(),
    missingPeek: new Map(),
    net: {
      describe: (s: any) => ({ id: s.join('/') }),
      peek: () => new Promise(() => {}),
    },
  };
  const slowHost: any = slow;
  slowHost.mailboxPeek = (s: any, timeoutMs = 0) => mailboxPeek(slowHost, s, timeoutMs);
  await assert.rejects(gLookup(slowHost, { key }, 20), /timed out/i);
  assert.equal(slowHost.missingPeek.size, 0, 'timeout is not cached as not found');
});
