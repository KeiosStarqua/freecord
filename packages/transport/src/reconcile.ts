// Pure legacy-reconcile planning and checkpoint persistence helpers.
import type { ReconcileCheckpoint, ReconcileCheckpoints } from './types.ts'

export const CHECKPOINT_MAX = 2000

export interface ReconcilePlanPush {
  hash: string
  row: any
}

export interface ReconcilePlan {
  push: ReconcilePlanPush[]
  skipped: number
}

// Load a persisted reconcile record safely: `{current, scopes}` with `current`
// the wasm hash it was computed against. A different current (a new wasm) means a
// new generation, so start empty; malformed entries are dropped or normalised and
// never throw. A bare scopes map (no `current`) is tolerated for older stores.
export function restoreCheckpoints(raw: unknown, current: string): ReconcileCheckpoints {
  const out: ReconcileCheckpoints = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const r = raw as any
  if (r.current !== undefined && r.current !== current) return out
  const scopes = r.scopes && typeof r.scopes === 'object' && !Array.isArray(r.scopes) ? r.scopes : r
  for (const [lid, cp] of Object.entries<any>(scopes)) {
    if (!cp || typeof cp !== 'object' || Array.isArray(cp)) continue
    const gens: Record<string, { done: boolean; lastRowCount: number }> = {}
    if (cp.gens && typeof cp.gens === 'object' && !Array.isArray(cp.gens)) {
      for (const [h, g] of Object.entries<any>(cp.gens)) {
        if (!g || typeof g !== 'object' || Array.isArray(g)) continue
        gens[h] = { done: g.done === true, lastRowCount: Number.isInteger(g.lastRowCount) ? g.lastRowCount : 0 }
      }
    }
    out[lid] = { last: Number.isFinite(cp.last) ? cp.last : 0, gens }
  }
  return out
}

export function clampCheckpoints(
  checkpoints: ReconcileCheckpoints,
): Record<string, ReconcileCheckpoint> {
  let keys = Object.keys(checkpoints)
  if (keys.length > CHECKPOINT_MAX) {
    keys = keys
      .sort((a, b) => (checkpoints[a]?.last || 0) - (checkpoints[b]?.last || 0))
      .slice(keys.length - CHECKPOINT_MAX)
  }
  const scopes: Record<string, ReconcileCheckpoint> = {}
  for (const k of keys) scopes[k] = checkpoints[k]
  return scopes
}

// Pure merge plan: given current rows and legacy generations (newest first),
// decide which legacy rows must be pushed to make current a superset. Dedup by
// (who,id); a row already present with equal-or-higher (rev,sig) is skipped so a
// tombstone/edit in current is never resurrected by an older live row; malformed
// rows are skipped. Mirrors the contract merge's (rev,sig) ordering.
const rowKey = (r: any): string => r.who + '\u0000' + r.id
const validRow = (r: any): boolean =>
  r &&
  typeof r === 'object' &&
  typeof r.who === 'string' &&
  r.who.length === 43 &&
  typeof r.id === 'string' &&
  typeof r.rev === 'number' &&
  typeof r.sig === 'string' &&
  typeof r.policy === 'string'
const better = (a: any, b: any): boolean =>
  !a || b.rev > a.rev || (b.rev === a.rev && (b.sig || '') > (a.sig || ''))

export function reconcilePlan(
  currentRows: any[],
  generations: { hash: string; rows: any[] }[],
): ReconcilePlan {
  const have = new Map<string, any>()
  for (const r of currentRows)
    if (validRow(r)) {
      const k = rowKey(r)
      if (better(have.get(k), r)) have.set(k, r)
    }
  const push: ReconcilePlanPush[] = []
  let skipped = 0
  for (const g of generations)
    for (const r of g.rows) {
      if (!validRow(r)) {
        skipped++
        continue
      }
      const k = rowKey(r)
      const cur = have.get(k)
      if (cur && !better(cur, r)) {
        skipped++
        continue
      }
      have.set(k, r)
      push.push({ hash: g.hash, row: r })
    }
  return { push, skipped }
}
