import test from 'node:test'
import assert from 'node:assert/strict'
import {
  snapshotManifest,
  verifyManifest,
  repairManifest,
  replicationReport,
  checksum,
  makeManifest,
  type RetentionBackend,
} from '@freecord/transport/retention'
import { scope } from '@freecord/crypto'

function memBackend(initial: Record<string, Uint8Array> = {}) {
  const data = new Map(Object.entries(initial))
  const key = (s: readonly string[]) => s.join('|')
  const backend: RetentionBackend = {
    async get(s) {
      return data.get(key(s)) ?? null
    },
    async put(s, bytes) {
      data.set(key(s), new Uint8Array(bytes))
    },
  }
  return { backend, data, key }
}

test('retention manifest checksums, detects loss and repairs only missing contracts', async () => {
  const owner = 'O'.repeat(43)
  const a = scope(owner, 'chat', 'v3p-0-general')
  const b = scope(owner, 'chat', 'v3p-1-general')
  const ba = new TextEncoder().encode('{"state":"a"}')
  const bb = new TextEncoder().encode('{"state":"b"}')
  const { backend, data, key } = memBackend({ [a.join('|')]: ba, [b.join('|')]: bb })

  const manifest = await snapshotManifest(backend, owner, [a, b], 2)
  assert.equal(manifest.items.length, 2)
  assert.equal(manifest.items[0].checksum, checksum(ba))
  assert.equal(manifest.items[1].bytes, bb.length)

  let summary = await verifyManifest(backend, manifest, 1)
  assert.deepEqual(summary, { total: 2, available: 2, missing: 0, corrupt: 0, changed: 0 })

  // Lose one contract; verification reports missing, repair restores backup.
  data.delete(key(b))
  summary = await verifyManifest(backend, manifest, 1)
  assert.equal(summary.missing, 1)
  assert.equal(manifest.items[1].status, 'missing')
  const repaired = await repairManifest(backend, manifest)
  assert.deepEqual(repaired.repaired, [b.join(':')])
  assert.deepEqual(repaired.skipped_changed, [])
  assert.deepEqual(data.get(key(b)), bb)
  summary = await verifyManifest(backend, manifest, 1)
  assert.equal(summary.available, 2)

  // A newer/different state is reported changed and never overwritten.
  const newer = new TextEncoder().encode('{"state":"newer"}')
  await backend.put(a, newer)
  const r2 = await repairManifest(backend, manifest)
  assert.deepEqual(r2.skipped_changed, [a.join(':')])
  assert.deepEqual(data.get(key(a)), newer)
})

test('manifest backup/repair works without Node Buffer (browser bundle)', async () => {
  const owner = 'O'.repeat(43)
  const a = scope(owner, 'chat', 'v3p-0-general')
  const bytes = new Uint8Array(0x8000 + 7).fill(0xab)
  const { backend, data, key } = memBackend({ [a.join('|')]: bytes })
  const saved = (globalThis as any).Buffer
  ;(globalThis as any).Buffer = undefined
  try {
    const manifest = await snapshotManifest(backend, owner, [a], 2)
    assert.ok(manifest.items[0].state_b64.length > 0)
    data.delete(key(a))
    const repaired = await repairManifest(backend, manifest)
    assert.deepEqual(repaired.repaired, [a.join(':')])
    assert.deepEqual(data.get(key(a)), bytes)
  } finally {
    ;(globalThis as any).Buffer = saved
  }
})

test('replication requires independent providers with the same checksum', () => {
  const owner = 'O'.repeat(43)
  const s = scope(owner, 'chat', 'v3p-0-general')
  const id = s.join(':')
  const bytes = new TextEncoder().encode('state')
  const m1 = makeManifest(owner, 2)
  m1.items.push({
    logical_id: id,
    scope: [...s],
    kind: 'chat',
    bytes: bytes.length,
    checksum: checksum(bytes),
    state_b64: '',
    checked_at: 1,
    status: 'available',
  })
  const same = { ...m1, items: [{ ...m1.items[0] }] }
  assert.deepEqual(replicationReport([same]), { replicated: [], under_replicated: [id] })
  assert.deepEqual(replicationReport([same, m1]), { replicated: [id], under_replicated: [] })
  const different = {
    ...m1,
    items: [{ ...m1.items[0], checksum: checksum(new Uint8Array([1, 2, 3])) }],
  }
  assert.deepEqual(replicationReport([m1, different]), { replicated: [], under_replicated: [id] })
})
