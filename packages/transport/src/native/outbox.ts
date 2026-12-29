// Durable local outbox: every mutation is written here (persisted by the
// profile store) before its journal row is sent. States follow the protocol:
// pending -> journaled -> indexed -> available, or failed with retry.
import { opRow, pub, scope } from '@freecord/crypto'
import { check, newId, now } from '../helpers.ts'
import { parsePageSlot } from '../pagination.ts'
import type { Native } from '../native.ts'
import type { OutboxRecord, Space, User } from '../types.ts'

export function outboxPut(host: Native, rec: OutboxRecord): OutboxRecord {
  ;(host.outbox ||= new Map()).set(rec.op_id, rec)
  host.saveStore()
  return rec
}

export function outboxList(host: Native, room?: string) {
  const out = [...(host.outbox?.values() || [])]
  return (room ? out.filter((r) => r.room === room) : out).map((r) => ({
    op_id: r.op_id,
    room: r.room,
    channel: r.channel,
    kind: r.kind,
    logical_id: r.logical_id,
    state: r.state,
    error: r.error || null,
  }))
}

export async function journalRecord(
  host: Native,
  room: string,
  u: User,
  space: Space,
  channel: string,
  kind: string,
  pageOp: string,
  logicalId: string,
  payload: any,
  opts: any = {},
): Promise<any> {
  const op_id = opts.opId || newId()
  const t = opts.t ?? now()
  const rev = opts.rev ?? t
  const rec: OutboxRecord = {
    op_id,
    room,
    channel,
    kind,
    page_op: pageOp,
    logical_id: logicalId,
    payload,
    t,
    rev,
    state: 'pending',
    force_scope: opts.forceScope?.join('/') || null,
    page_t: opts.pageT ?? null,
    rev_for: !!opts.revFor,
  }
  host.outboxPut(rec)
  const deliverOpts = {
    forceScope: opts.forceScope || null,
    pageT: opts.pageT,
    revFor: !!opts.revFor,
  }
  if (opts.optimistic) {
    // The op is durable in the outbox; return at once and let the background
    // queue deliver journal + index while the UI shows the pending message.
    scheduleDelivery(host, rec, u, space, deliverOpts)
    const message_id = rec.logical_id.includes('.') ? rec.logical_id : pub(u.seed) + '.' + rec.logical_id
    return {
      message_id,
      message_row_id: rec.logical_id,
      purge_token: message_id,
      op_id: rec.op_id,
      state: rec.state,
    }
  }
  return host.deliverRecord(rec, u, space, deliverOpts)
}

// Background delivery queue: one record at a time (the WebSocket stdlib
// matches responses by contract key, so concurrent updates to one key would
// cross-resolve) without blocking foreground reads/snapshots. Failures stay in
// the outbox for snapshot/retry to pick up.
export function scheduleDelivery(
  host: Native,
  rec: OutboxRecord,
  u: User,
  space: Space,
  opts: any = {},
): Promise<any> {
  const running = host.delivering?.get(rec.op_id)
  if (running) return running
  const run = (host.bgTail || Promise.resolve())
    .then(async () => {
      try {
        const out = await host.deliverRecord(rec, u, space, opts)
        host.notifyLocal?.()
        return out
      } catch {
        return null
      }
    })
    .finally(() => {
      if (host.delivering?.get(rec.op_id) === run) host.delivering.delete(rec.op_id)
    })
  ;(host.delivering ||= new Map()).set(rec.op_id, run)
  host.bgTail = run.then(
    () => {},
    () => {},
  )
  return run
}

export async function deliverRecord(
  host: Native,
  rec: OutboxRecord,
  u: User,
  space: Space,
  opts: any = {},
): Promise<any> {
  const root = host.users[rec.room] || u
  try {
    // Stage 1: journal row (durable operation record) before any chat page.
    if (!rec.journaled) {
      const jt = await host.journalWriteTarget(rec.room, u, space, rec.channel)
      const js = jt.scope
      const jp = jt.doc.p
      const dataStr = host.sealData(u, js, jp, 'op', rec.op_id, rec.payload, {
        who: pub(u.seed),
        t: rec.t,
        rev: rec.rev,
      })
      const env = JSON.stringify({ op: rec.kind, id: rec.logical_id, data: dataStr })
      const entry = opRow(u, scope(rec.room, 'chat', rec.channel), jp, 'op', rec.op_id, env, rec.t, rec.rev)
      await host.update(js, { p: jp, rows: [entry] })
      rec.journaled = true
      rec.journal_scope = js.join('/')
      rec.state = 'journaled'
      rec.error = null
      host.outboxPut(rec)
    }
    // Stage 2: materialize the index row in the chat target.
    let target
    if (opts.forceScope) {
      const doc = await host.read(opts.forceScope)
      // callers may supply a per-op revision decision via opts.revFor
      target = { scope: opts.forceScope, doc, page: parsePageSlot(opts.forceScope[3])?.page ?? null }
    } else {
      target = await host.chatWriteTarget(u, rec.room, space, rec.channel)
    }
    if (rec.kind === 'reaction' || rec.kind === 'post') {
      // For a fresh target, make the logical row id match the operation id sent
      // on the wire; callers pass it explicitly for posts/reactions.
    }
    const doc = target.doc
    const p = doc.p
    const isPage = target.page !== null
    const priorRow = doc.rows.find((r) => r.who === pub(u.seed) && r.id === rec.logical_id)
    if (opts.revFor && priorRow) rec.rev = Math.max(now(), priorRow.rev + 1)
    else if (priorRow) rec.rev = Math.max(rec.rev, priorRow.rev + 1)
    const entryT = opts.pageT ?? rec.t
    const entry = isPage
      ? host.encodeOp(u, target.scope, p, rec.page_op, rec.logical_id, rec.payload, { t: entryT, rev: rec.rev })
      : host.encode(u, target.scope, p, rec.page_op, rec.logical_id, rec.payload, { t: entryT, rev: rec.rev })
    await host.update(target.scope, { p, rows: [entry] })
    rec.indexed = true
    rec.state = 'indexed'
    rec.error = null
    rec.index_scope = target.scope.join('/')
    host.outboxPut(rec)
    return {
      message_id: rec.logical_id.includes('.') ? rec.logical_id : pub(u.seed) + '.' + rec.logical_id,
      message_row_id: rec.logical_id,
      purge_token: pub(u.seed) + '.' + rec.logical_id,
      op_id: rec.op_id,
      state: rec.state,
    }
  } catch (e: any) {
    rec.state = rec.journaled ? 'recovering' : 'pending'
    rec.error = e?.message || String(e)
    host.outboxPut(rec)
    throw e
  }
}

export async function retryOutbox(host: Native, room: string): Promise<{ results: any[] }> {
  const u = host.users[room]
  check(u, 'Unknown community')
  const space = await host.layout(room, u)
  const results = []
  for (const rec of [...(host.outbox?.values() || [])]) {
    if (rec.room !== room || rec.state === 'indexed' || rec.state === 'available') continue
    if (host.delivering?.has(rec.op_id)) continue
    try {
      const fs = rec.force_scope ? rec.force_scope.split('/') : null
      const r = await host.deliverRecord(rec, u, space, {
        forceScope: fs,
        pageT: rec.page_t ?? undefined,
        revFor: !!rec.rev_for,
      })
      results.push({ op_id: rec.op_id, state: rec.state, ...r })
    } catch (e: any) {
      results.push({
        op_id: rec.op_id,
        state: host.outbox.get(rec.op_id)?.state || 'failed',
        error: e?.message || String(e),
      })
    }
  }
  return { results }
}
