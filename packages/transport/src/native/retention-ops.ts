// Retention manifest operations and paged history loading on top of the
// inventory of legacy plus deterministic v3 scopes.
import { allScopes, check, NOT_FOUND } from '../helpers.ts'
import { parsePage } from '../pagination.ts'
import { snapshotManifest, verifyManifest, repairManifest } from '../retention.ts'
import { channelV3Scopes } from './paging.ts'
import type { Native } from '../native.ts'
import type { Scope, User } from '../types.ts'

export function retentionBackend(host: Native) {
  return {
    get: async (scope: any) => {
      try {
        const b = await host.net.peek(scope)
        return b ? new Uint8Array(b) : null
      } catch (e: any) {
        if (NOT_FOUND.test(e?.message || '')) return null
        throw e
      }
    },
    put: async (scope: any, bytes: Uint8Array) => {
      await host.net.put(scope, bytes)
    },
  }
}

export function publicManifest(m: any) {
  return { ...m, items: m.items.map(({ state_b64, ...x }: any) => x) }
}

export async function inventoryScopes(host: Native, room: string, u: User): Promise<Scope[]> {
  const layout = await host.layout(room, u)
  const scopes = [...allScopes(room, layout)]
  for (const c of layout.channels) {
    scopes.push(...(await channelV3Scopes(host, room, u, c.id, !!c.paged)))
  }
  return scopes
}

export async function retentionManifest(host: Native, room: string, u: User, replication = 2) {
  const scopes = await host.inventoryScopes(room, u)
  const manifest = await snapshotManifest(host.retentionBackend(), room, scopes, replication)
  host.retention[room] = manifest
  host.saveStore()
  return host.publicManifest(manifest)
}

export async function retentionVerify(host: Native, room: string, u: User, providers = 1) {
  const manifest = host.retention[room]
  check(manifest, 'Create a retention manifest first')
  const summary = await verifyManifest(host.retentionBackend(), manifest, providers)
  host.saveStore()
  return { summary, items: host.publicManifest(manifest).items }
}

export async function retentionRepair(host: Native, room: string, u: User) {
  const manifest = host.retention[room]
  check(manifest, 'Create a retention manifest first')
  const result = await repairManifest(host.retentionBackend(), manifest)
  host.saveStore()
  return result
}

export async function loadHistory(host: Native, room: string, u: User, p: any = {}) {
  const layout = await host.layout(room, u)
  const c = layout.channels.find((x) => x.id === p.channel)
  check(c, 'Unknown channel')
  const limit = Math.max(1, Math.min(16, Number(p.limit) || 4))
  let before = p.before_page !== undefined ? parsePage(p.before_page) : null
  check(before !== null, 'Invalid history cursor')
  const pages = []
  let next_before = null
  for (let n = 0n; n < BigInt(limit); n++) {
    if (before <= 0n) break
    const page = (before - 1n).toString()
    const s = host.pageScope(room, c.id, page)
    let doc: any = null
    try {
      doc = await host.peekDoc(s)
    } catch {
      doc = null
    }
    if (doc) {
      const entries = []
      for (const r of doc.rows) {
        let x
        try {
          x = host.decode(u, s, doc.p, r)
        } catch {
          x = undefined
        }
        entries.push({ who: r.who, id: r.id, op: r.op, t: r.t, rev: r.rev, data: x ?? null })
      }
      pages.push({ page, slot: s[3], rows: doc.rows.length, version: doc.p.v, entries })
    }
    before = BigInt(page)
    next_before = page
  }
  return {
    channel: c.id,
    before_page: p.before_page,
    pages,
    next_before,
    has_more: BigInt(next_before || '0') > 0n,
  }
}
