#!/usr/bin/env node
// @ts-nocheck
// Optional user-owned FreeMedia custodian CLI. Stores opaque exact object
// bytes (ciphertext for private media, no content keys), accepts signed offers,
// verifies local copies, re-PUTs lost objects to original Freenet keys, honors
// quota/TTL and can repair ciphertext shards from an opaque catalog.
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import {
  Custodian,
  FreenetMediaTransport,
  openFreenetWs,
  WASM_CODE_HASH,
  MediaError,
} from '@freecord/media'
// FileStore is exported from the separate store-file subpath to keep it out of browser bundles.
import { FileStore as DiskStore } from '@freecord/media/store-file'

const here = fileURLToPath(new URL('.', import.meta.url))
const wasmPath = resolve(here, '../../packages/contract-artifacts/dist/freecord-media-object.wasm')

function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        out[key] = next
        i++
      } else out[key] = true
    } else out._.push(a)
  }
  return out
}

function usage() {
  console.log(`FreeMedia custodian (optional, user-owned)

Usage: node tools/media-custodian/custodian.ts <command> --dir <storage-dir> [options]

Commands:
  status                         Show custodian key, quota, offers and usage
  list                           List custody records
  offer --offer <file.json>      Verify and accept a signed offer (with optional --port to fetch)
  release --id <offerId>         Drop objects no other active offer references
  expire                         Release expired offers
  check [--port 7509]            Verify local bytes and re-PUT missing objects at original keys
  catalog-repair --catalog <f> [--port 7509]   Reconstruct missing shards from opaque catalog

Options:
  --dir <path>      Persistent custodian directory (0700/0600 files)
  --port <port>     Local Freenet websocket port for check/repair/fetch (default 7509)
  --budget <bytes>  Repair/check budget in bytes
  --help            Show this help`)
}

function makeTransport(port) {
  const wasm = new Uint8Array(readFileSync(wasmPath))
  return new FreenetMediaTransport({
    wasm,
    wasmHash: WASM_CODE_HASH,
    connect: () => openFreenetWs('ws://127.0.0.1:' + port + '/v1/contract/command'),
    timeoutMs: 45_000,
  })
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args._.length) {
    usage()
    process.exit(args.help ? 0 : 2)
  }
  const dir = args.dir
  if (!dir) {
    console.error('custodian: --dir is required')
    process.exit(2)
  }
  const command = args._[0]
  const port = Number(args.port || 7509)
  const transport = ['offer', 'check', 'catalog-repair'].includes(command) && (args.port || command !== 'offer') ? makeTransport(port) : null
  const custodian = new Custodian({ store: new DiskStore(dir), transport, quotaBytes: args.quota ? Number(args.quota) : undefined })
  if (command === 'status') {
    console.log(JSON.stringify(custodian.status(), null, 2))
    return
  }
  if (command === 'list') {
    console.log(JSON.stringify(custodian.list().map((r) => ({ id: r.id, status: r.status, bytes: r.bytes, expiresAt: r.expiresAt, objects: r.objectKeys.length, from: r.from })), null, 2))
    return
  }
  if (command === 'offer') {
    if (!args.offer || args.offer === true) throw new Error('--offer <file.json> is required')
    const offer = JSON.parse(readFileSync(resolve(args.offer), 'utf8'))
    const receipt = await custodian.acceptOffer(offer, { transport: transport || null })
    console.log(JSON.stringify(receipt, null, 2))
    return
  }
  if (command === 'release') {
    if (!args.id || args.id === true) throw new Error('--id <offerId> is required')
    console.log(JSON.stringify(custodian.release(args.id), null, 2))
    return
  }
  if (command === 'expire') {
    console.log(JSON.stringify(custodian.expire(), null, 2))
    return
  }
  if (command === 'check') {
    if (!transport) throw new Error('check requires a Freenet transport')
    const budgetBytes = args.budget ? Number(args.budget) : undefined
    console.log(JSON.stringify(await custodian.check({ transport, budgetBytes }), null, 2))
    return
  }
  if (command === 'catalog-repair') {
    if (!args.catalog || args.catalog === true) throw new Error('--catalog <file.json> is required')
    if (!transport) throw new Error('catalog-repair requires a Freenet transport')
    const catalog = JSON.parse(readFileSync(resolve(args.catalog), 'utf8'))
    console.log(JSON.stringify(await custodian.repairFromCatalog(catalog, { transport }), null, 2))
    return
  }
  throw new Error('Unknown command: ' + command)
}

main().catch((e) => {
  console.error('custodian:', e?.message || e)
  if (e instanceof MediaError) process.exit(1)
  process.exit(1)
})
