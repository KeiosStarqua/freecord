// Data-availability manifest, verification and repair helpers (Freecord v3).
// A successful GET/PUT is only evidence that one node answered; an item is
// reported `available` after it was fetched and its bytes matched the manifest
// checksum. Replication is a count of independent providers that confirmed the
// same checksum, never inferred from a single peer acknowledgement.
import { blake3 } from '@noble/hashes/blake3.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export type RetentionScope = readonly string[]

export interface ManifestItem {
  logical_id: string
  scope: string[]
  kind: string
  bytes: number
  checksum: string
  state_b64: string
  checked_at: number
  status: 'pending' | 'available' | 'missing' | 'corrupt'
}

export interface RetentionManifest {
  v: 1
  room: string
  created_at: number
  replication: number
  items: ManifestItem[]
}

export interface RetentionBackend {
  // Raw current-generation contract state bytes, or null when absent.
  get(scope: RetentionScope): Promise<Uint8Array | null>
  put(scope: RetentionScope, bytes: Uint8Array): Promise<void>
}

export function checksum(bytes: Uint8Array): string {
  return bytesToHex(blake3(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as any)))
}

// Browser-safe base64 (Node's Buffer is not defined in the website bundle).
function base64Encode(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function base64Decode(value: string): Uint8Array {
  const bin = atob(value)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function makeManifest(room: string, replication = 2): RetentionManifest {
  return { v: 1, room, created_at: Date.now(), replication, items: [] }
}

export async function snapshotManifest(
  backend: RetentionBackend,
  room: string,
  scopes: RetentionScope[],
  replication = 2,
): Promise<RetentionManifest> {
  const manifest = makeManifest(room, replication)
  const seen = new Set<string>()
  for (const scope of scopes) {
    const logical = scope.join(':')
    if (seen.has(logical)) continue
    seen.add(logical)
    const raw = await backend.get(scope)
    if (!raw || raw.length === 0) continue
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as any)
    manifest.items.push({
      logical_id: logical,
      scope: [...scope],
      kind: scope[2],
      bytes: bytes.length,
      checksum: checksum(bytes),
      state_b64: base64Encode(bytes),
      checked_at: Date.now(),
      status: 'pending',
    })
  }
  return manifest
}

export interface VerificationSummary {
  total: number
  available: number
  missing: number
  corrupt: number
  changed: number
}

// Verify every manifest item. `providers` counts independent retention
// backends that returned the expected checksum; with one backend the result is
// `available` but not proof of replication.
export async function verifyManifest(
  backend: RetentionBackend,
  manifest: RetentionManifest,
  providers = 1,
): Promise<VerificationSummary> {
  const summary: VerificationSummary = { total: manifest.items.length, available: 0, missing: 0, corrupt: 0, changed: 0 }
  for (const item of manifest.items) {
    const bytes = await backend.get(item.scope)
    item.checked_at = Date.now()
    if (!bytes) {
      item.status = 'missing'
      summary.missing++
      continue
    }
    const sum = checksum(bytes)
    if (sum === item.checksum) {
      item.status = 'available'
      summary.available++
    } else {
      // A different valid state may be a legitimate newer merge. Never treat it
      // as corruption to overwrite; report changed and refresh the manifest
      // only when the caller explicitly adopts it.
      item.status = 'corrupt'
      summary.corrupt++
      summary.changed++
      void providers
    }
  }
  return summary
}

export interface RepairResult {
  repaired: string[]
  skipped_changed: string[]
  failed: { logical_id: string; error: string }[]
}

// Re-publish locally held verified state only when the contract is absent.
// Existing contracts with different bytes are never overwritten with stale
// backup state: the contract merge would either reject it or preserve newer
// rows, so we surface the difference instead.
export async function repairManifest(backend: RetentionBackend, manifest: RetentionManifest): Promise<RepairResult> {
  const out: RepairResult = { repaired: [], skipped_changed: [], failed: [] }
  for (const item of manifest.items) {
    try {
      const current = await backend.get(item.scope)
      if (current) {
        if (checksum(current) !== item.checksum) out.skipped_changed.push(item.logical_id)
        else item.status = 'available'
        continue
      }
      const bytes = base64Decode(item.state_b64)
      if (checksum(bytes) !== item.checksum) {
        out.failed.push({ logical_id: item.logical_id, error: 'backup checksum mismatch' })
        continue
      }
      await backend.put(item.scope, bytes)
      const after = await backend.get(item.scope)
      if (!after || checksum(after) !== item.checksum) {
        out.failed.push({ logical_id: item.logical_id, error: 'restored state not retrievable' })
        continue
      }
      item.status = 'available'
      out.repaired.push(item.logical_id)
    } catch (e: any) {
      out.failed.push({ logical_id: item.logical_id, error: e?.message ?? String(e) })
    }
  }
  return out
}

// Merge independently produced manifests (one per retention provider). An
// item counts as replicated only when at least `replication` providers hold a
// state with the same checksum.
export function replicationReport(manifests: RetentionManifest[]): {
  replicated: string[]
  under_replicated: string[]
} {
  const counts = new Map<string, Map<string, number>>()
  for (const m of manifests) {
    for (const item of m.items) {
      if (item.status !== 'available') continue
      const bySum = counts.get(item.logical_id) ?? new Map<string, number>()
      bySum.set(item.checksum, (bySum.get(item.checksum) ?? 0) + 1)
      counts.set(item.logical_id, bySum)
    }
  }
  const replicated: string[] = []
  const under_replicated: string[] = []
  const required = manifests[0]?.replication ?? 2
  for (const [id, bySum] of counts) {
    if ([...bySum.values()].some((n) => n >= required)) replicated.push(id)
    else under_replicated.push(id)
  }
  return { replicated, under_replicated }
}

// Expose independent-confirmation metadata for UI/delivery: only `available`
// items are retrievable; `replicated` requires provider confirmations.
export function availabilityStatus(item: ManifestItem): 'missing' | 'available' | 'unverified' {
  if (item.status === 'missing') return 'missing'
  if (item.status === 'available') return 'available'
  return 'unverified'
}
