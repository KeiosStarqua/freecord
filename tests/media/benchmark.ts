// FreeMedia benchmark: measured with synthetic data on MemoryMediaTransport
// (no network latency); real network timings vary by peer and topology.
import { performance } from 'node:perf_hooks'
import { FreeMedia, MemoryMediaTransport, chooseShardCapacity } from '../../packages/media/src/index.ts'

const pattern = (n, seed = 1) => {
  const out = new Uint8Array(n)
  let x = seed >>> 0
  for (let i = 0; i < n; i++) {
    x = (x * 1664525 + 1013904223) >>> 0
    out[i] = x >>> 24
  }
  return out
}
const sizes = [
  ['32 KiB', 32 * 1024, 'application/octet-stream'],
  ['512 KiB', 512 * 1024, 'application/octet-stream'],
  ['3 MiB', 3 * 1024 * 1024, 'application/octet-stream'],
  ['20 MiB image', 20 * 1024 * 1024, 'image/png'],
  ['100 MiB file', 100 * 1024 * 1024, 'application/octet-stream'],
]
const only = process.argv[2]
const rows = []
for (const [label, size, mime] of sizes) {
  if (only && !label.includes(only)) continue
  const transport = new MemoryMediaTransport()
  const fm = new FreeMedia({ transport, sleepFn: async () => {} })
  const ctx = { conversationId: 'bench/room/general', authorId: 'bench-author', epoch: 0 }
  const bytes = pattern(size)
  const t0 = performance.now()
  const job = await fm.prepare(
    {
      name: mime.startsWith('image/') ? 'bench-image.png' : 'bench-file.bin',
      mime,
      bytes,
      ...(mime.startsWith('image/') ? { width: 1000, height: 1000 } : {}),
    },
    { mode: 'public', ...ctx },
  )
  const prepMs = performance.now() - t0
  const t1 = performance.now()
  const ref = await fm.upload(job.jobId)
  const uploadMs = performance.now() - t1
  const t2 = performance.now()
  const out = await new FreeMedia({ transport, sleepFn: async () => {} }).download(ref, ctx)
  const downloadMs = performance.now() - t2
  if (out.bytes.length !== size) throw Error('benchmark roundtrip mismatch')
  const states = [...transport.store.values()].reduce((n, e) => n + e.state.length, 0)
  rows.push({
    input: label,
    inputBytes: size,
    mime,
    objects: job.objectCount,
    shardCapacity: chooseShardCapacity(size),
    stateBytes: states,
    overheadFactor: +(states / size).toFixed(2),
    referenceBytes: JSON.stringify(ref).length,
    prepMs: Math.round(prepMs),
    uploadMs: Math.round(uploadMs),
    downloadMs: Math.round(downloadMs),
    memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
  })
  // release large arrays before the next size
  transport.store.clear()
}
console.table(rows)
