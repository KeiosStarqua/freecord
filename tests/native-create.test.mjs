import test from 'node:test';
import assert from 'node:assert/strict';
import { Native } from '@freecord/transport';

// Stub transport: lets us script slow/failed PUTs without a Freenet peer.
function setup(behavior) {
  const n = new Native({ wasm: new Uint8Array(8), url: 'ws://127.0.0.1:1', store: { load: () => ({}), save() {} } });
  const stats = { calls: 0, active: 0, peak: 0, ok: new Set(), attempts: new Map() };
  n.retryDelay = 0;
  n.net = {
    async create(s) {
      const id = s.join('/');
      stats.calls++;
      stats.attempts.set(id, (stats.attempts.get(id) || 0) + 1);
      stats.active++;
      stats.peak = Math.max(stats.peak, stats.active);
      try {
        await new Promise((r) => setImmediate(r));
        await behavior(id, stats.attempts.get(id));
        stats.ok.add(id);
        return id;
      } finally {
        stats.active--;
      }
    },
    close() {},
  };
  return { n, stats };
}

test('create limits concurrent PUTs so the peer is not flooded', async () => {
  const { n, stats } = setup(async () => {});
  const seen = [];
  const { room } = await n.call('create', { name: 'Starqua', nick: 'Keios', progress: (d, t) => seen.push([d, t]) });
  assert.ok(room);
  assert.ok(stats.peak <= 4, `peak concurrency ${stats.peak}`);
  assert.deepEqual(seen.at(-1), [stats.ok.size, stats.ok.size]);
  assert.ok(seen.every(([d, t], i) => d <= t && (i === 0 || d >= seen[i - 1][0])));
});

test('create retries a transient Request timeout instead of failing', async () => {
  const { n, stats } = setup(async (id, attempt) => {
    if (id.endsWith('/dm/main') && attempt < 3) throw Error('Request timeout');
  });
  await n.call('create', { name: 'Starqua', nick: 'Keios' });
  assert.equal([...stats.attempts].find(([k]) => k.endsWith('/dm/main'))[1], 3);
});

test('a hard failure reports progress and the retry resumes without redoing finished scopes', async () => {
  let failing = true;
  const { n, stats } = setup(async (id) => {
    if (failing && id.endsWith('/presence/main')) throw Error('Request timeout');
  });
  const args = { name: 'Starqua', nick: 'Keios' };
  const err = await n.call('create', args).catch((e) => e);
  assert.ok(err instanceof Error);
  assert.match(err.message, /\d+ of \d+/);
  assert.match(err.message, /Retry/);
  assert.ok(err.done > 0 && err.done < err.total);
  const before = new Map(stats.attempts),finished = new Set(stats.ok);
  failing = false;
  const out = await n.call('create', args);
  assert.ok(out.room);
  assert.ok(finished.size > 0);
  for (const id of finished) assert.equal(stats.attempts.get(id), before.get(id), `${id} was re-sent`);
  assert.equal(stats.ok.size, err.total);
});

test('changing the form starts a fresh community instead of resuming', async () => {
  let failing = true;
  const { n } = setup(async (id) => {
    if (failing && id.endsWith('/presence/main')) throw Error('Request timeout');
  });
  const first = await n.call('create', { name: 'A', nick: 'Keios' }).catch((e) => e);
  assert.ok(first instanceof Error);
  failing = false;
  const a = await n.call('create', { name: 'B', nick: 'Keios' });
  const b = await n.call('create', { name: 'A', nick: 'Keios' });
  assert.notEqual(a.room, b.room);
});
