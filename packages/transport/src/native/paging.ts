// Dynamic pagination (v3): deterministic page and journal scopes, head hints,
// and bounded discovery for missing or malicious hints.
import { pub, scope } from '@freecord/crypto'
import { canPost } from '@freecord/web/model'
import { check, now } from '../helpers.ts'
import {
  HEAD_ID,
  JOURNAL_HEAD_ID,
  JOURNAL_ROWS,
  PAGE_HARD_BYTES,
  PAGE_SOFT_BYTES,
  headRecord,
  journalHeadRecord,
  journalSlot,
  mergeHeadHints,
  nextPage,
  pageSlot,
  parseHeadRecord,
  parseJournalHeadRecord,
  parsePage,
} from '../pagination.ts'
import { dec, enc } from '../transport.ts'
import type { Native } from '../native.ts'
import type { Doc, Scope, Space, User } from '../types.ts'

// Head hints live in the channel's existing `activity` scope as signed rows
// with id `pagination`; pages are `chat` scopes at deterministic slots.
export function headScope(_host: Native, room: string, channel: string): Scope {
  return scope(room, 'activity', channel)
}

// Bounded discovery for deterministic chains (pages/journal segments) when a
// hint is missing or malicious: verify hint, probe 0..3, then exponential +
// binary search so a poisoned huge hint cannot hide existing history.
export async function discoverTail(
  host: Native,
  verify: (p: string) => Promise<any>,
  hint: any,
): Promise<any> {
  if (hint !== null && hint !== undefined) {
    const v = await verify(String(hint))
    if (v) return v
  }
  // Probe the first four slots together: on a real peer each missing contract
  // takes seconds, and sequential probes stack that latency on every snapshot.
  const found = await Promise.all(['0', '1', '2', '3'].map((p) => verify(p)))
  let last: any = null
  for (const v of found) if (v) last = v
  if (!last) return null
  let good = BigInt(String(last.page ?? last.segment))
  let probe = good + 1n
  for (let i = 0; i < 20; i++) {
    const v = await verify(probe.toString())
    if (!v) break
    last = v
    good = probe
    probe = good * 2n + 1n
  }
  let lo = good
  let hi = probe - 1n
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n
    const v = await verify(mid.toString())
    if (v) {
      last = v
      lo = mid
    } else hi = mid - 1n
  }
  return last
}

export function pageScope(_host: Native, room: string, channel: string, page: any): Scope {
  return scope(room, 'chat', pageSlot(channel, page))
}

export function atSoft(host: Native, doc: Doc): boolean {
  return doc.rows.length >= host.pageSoft || enc(doc).length >= PAGE_SOFT_BYTES
}

export function atHard(host: Native, doc: Doc): boolean {
  return doc.rows.length >= host.pageHard || enc(doc).length >= PAGE_HARD_BYTES
}

// Current-generation peek: never probes legacy generations, so probing a
// deterministic page that may not exist yet stays cheap.
export async function peekDoc(host: Native, s: Scope): Promise<Doc | null> {
  const { id } = host.net.describe(s), cached = host.cache.get(id)
  if (cached && now() - cached.time < 45000) return cached.doc
  if (!host.net.peek) return null
  const n = host.changes.get(id), bytes = await host.net.peek(s)
  if (!bytes) return null
  const doc = dec(bytes)
  if (host.changes.get(id) === n) host.cache.set(id, { doc, time: now(), kind: s[2] })
  return doc
}

// Snapshot probing is best-effort: a missing/unavailable optional contract must
// never fail the whole channel view. Remember failures briefly so a timed-out
// journal/page candidate is not re-probed on every poll.
const PEEK_TIMEOUT_MS = 3000

export async function snapshotPeek(host: Native, s: Scope): Promise<Doc | null> {
  const key = s.join('/')
  const t = Date.now()
  if ((host.missingPeek.get(key) || 0) > t) return null
  const pending = host.peekDoc(s)
  pending.catch(() => {})
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const doc = await Promise.race([
      pending,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), PEEK_TIMEOUT_MS)
      }),
    ])
    if (doc) host.missingPeek.delete(key)
    else markMissingPeek(host, key, t)
    return doc
  } catch {
    markMissingPeek(host, key, t)
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function markMissingPeek(host: Native, key: string, t = Date.now()): void {
  if (host.missingPeek.size >= 512) {
    const oldest = host.missingPeek.keys().next().value
    if (oldest !== undefined) host.missingPeek.delete(oldest)
  }
  host.missingPeek.set(key, t + 30000)
}

export function headFromDoc(
  host: Native,
  u: User,
  s: Scope,
  d: Doc | null | undefined,
  channel: string,
): { who: any; sig: any; tailHint: string } | null {
  if (!d) return null
  if (Object.keys(d.p.boxes).length) {
    const key = host.key(u, s, d.p)
    if (key && !u.past![d.p.sig]) {
      u.past![d.p.sig] = key
      host.persist()
    }
  }
  const hints: any[] = []
  for (const r of d.rows) {
    let x
    try {
      x = host.decode(u, s, d.p, r)
    } catch {
      continue
    }
    const rec = parseHeadRecord(x, channel)
    if (rec) hints.push({ who: r.who, sig: r.sig, tailHint: rec.tailHint })
  }
  return mergeHeadHints(hints)
}

export async function readHead(
  host: Native,
  room: string,
  u: User,
  channel: string,
  d?: Doc | null,
): Promise<{ who: any; sig: any; tailHint: string } | null> {
  const s = host.headScope(room, channel)
  if (!d) {
    try {
      d = await host.readAbsent(s)
    } catch {
      return null
    }
  }
  if (!d) return null
  return host.headFromDoc(u, s, d, channel)
}

export async function putHead(host: Native, room: string, u: User, channel: string, tail: any): Promise<any> {
  const rec = headRecord(channel, tail)
  return host.putEntry(u, host.headScope(room, channel), 'score', rec, HEAD_ID)
}

export function journalHeadFromDoc(
  host: Native,
  u: User,
  s: Scope,
  d: Doc | null | undefined,
  channel: string,
): { who: any; sig: any; tailHint: string } | null {
  if (!d) return null
  if (Object.keys(d.p.boxes).length) {
    const key = host.key(u, s, d.p)
    if (key && !u.past![d.p.sig]) {
      u.past![d.p.sig] = key
      host.persist()
    }
  }
  const hints: any[] = []
  for (const r of d.rows) {
    let x
    try {
      x = host.decode(u, s, d.p, r)
    } catch {
      continue
    }
    const rec = parseJournalHeadRecord(x, channel)
    if (rec) hints.push({ who: r.who, sig: r.sig, tailHint: rec.tailHint })
  }
  return mergeHeadHints(hints)
}

export async function readJournalHead(
  host: Native,
  room: string,
  u: User,
  channel: string,
  d?: Doc | null,
): Promise<{ who: any; sig: any; tailHint: string } | null> {
  const s = host.headScope(room, channel)
  if (!d) {
    try {
      d = await host.readAbsent(s)
    } catch {
      return null
    }
  }
  if (!d) return null
  return host.journalHeadFromDoc(u, s, d, channel)
}

export async function putJournalHead(host: Native, room: string, u: User, channel: string, tail: any): Promise<any> {
  return host.putEntry(u, host.headScope(room, channel), 'score', journalHeadRecord(channel, tail), JOURNAL_HEAD_ID)
}

export async function rosterKeys(host: Native, room: string, space: Space): Promise<string[]> {
  const roster = await host.read(scope(room, 'members'), true)
  return roster.rows
    .filter((x) => !space.blockedKeys?.includes(x.who) && !space.blockedKeys?.includes(x.auth?.[0]))
    .map((r) => r.who)
}

// Provision a deterministic v3 page contract. The policy snapshot is the
// owner-signed channel-root policy stored in the channel's chat root; any
// authorized member can create a page while the owner is offline.
export async function ensureV3Page(
  host: Native,
  room: string,
  u: User,
  space: Space,
  channel: string,
  page: any,
): Promise<Scope> {
  const c = space.channels.find((x) => x.id === channel)
  const who = pub(u.seed)
  check(c && canPost(space, c, who, room), 'You cannot post in this channel')
  const s = host.pageScope(room, channel, page)
  if (await host.peekDoc(s)) return s
  const root = await host.readAbsent(scope(room, 'chat', channel))
  check(root, 'Channel storage is unavailable. Retry later.')
  try {
    await host.net.create(s, { p: root.p, rows: [] })
  } catch (e: any) {
    let exists
    try {
      exists = await host.peekDoc(s)
    } catch {
      exists = null
    }
    if (!exists) throw e
  }
  return s
}

export async function enablePaged(
  host: Native,
  room: string,
  u: User,
  space: Space,
  channel: string,
): Promise<Space> {
  const c = space.channels.find((x) => x.id === channel)
  if (!c || c.paged) return space
  check(pub(u.seed) === room, 'Only the community owner can enable history pages')
  const channels = space.channels.map((x) => (x.id === channel ? { ...x, paged: true } : x))
  await host.saveLayout(room, u, {
    ...space,
    channels,
    v: space.v + 1,
    log: 'Enabled automatic history pages for ' + c.name,
  })
  return host.layout(room, u)
}

// Choose (or provision) the chat scope a new post/reaction should go to.
export async function chatWriteTarget(
  host: Native,
  u: User,
  room: string,
  space: Space,
  channel: string,
): Promise<{ scope: Scope; space: Space; doc: Doc; page: any }> {
  const who = pub(u.seed)
  const c = space.channels.find((x) => x.id === channel)
  check(c && canPost(space, c, who, room), 'You cannot post in this channel')
  if (c.paged) return host.pagedWriteTarget(u, room, space, channel)
  const legacySlot = c.pages?.at(-1) || c.id
  const legacyScope = scope(room, 'chat', legacySlot)
  const d = await host.read(legacyScope)
  if (!host.atSoft(d)) return { scope: legacyScope, space, doc: d, page: null }
  await host.ensureV3Page(room, u, space, channel, '0')
  await host.putHead(room, u, channel, '0')
  if (who === room) space = await host.enablePaged(room, u, space, channel)
  return host.pagedWriteTarget(u, room, space, channel)
}

export async function pagedWriteTarget(
  host: Native,
  u: User,
  room: string,
  space: Space,
  channel: string,
): Promise<{ scope: Scope; space: Space; doc: Doc; page: any }> {
  const who = pub(u.seed)
  let head = await host.readHead(room, u, channel)
  const rootDoc = await host.readAbsent(scope(room, 'chat', channel))
  if (!rootDoc) throw Error('Channel storage is unavailable. Retry later.')
  let tail: any = head?.tailHint ?? null
  let doc: any = null
  // Locate a verifiable tail page; hints are advisory and may be stale or bad.
  const verify = async (p: any) => {
    if (parsePage(p) === null) return null
    const s = host.pageScope(room, channel, p)
    let d
    try {
      d = await host.peekDoc(s)
    } catch {
      d = null
    }
    if (!d || !host.freshPolicy(rootDoc, d)) return null
    return { page: p, scope: s, doc: d }
  }
  let v: any = tail !== null ? await verify(tail) : null
  if (!v) {
    const cached = host.tails.get(room + ':' + channel)
    if (cached) v = await verify(cached)
  }
  if (!v) v = await host.discoverTail(verify, null)
  if (v) {
    tail = v.page
    doc = v.doc
    if (v.scope) await host.read(v.scope)
  }
  if (doc === null) {
    if (head) throw Error('History page unavailable. Retry when the community is back online.')
    await host.ensureV3Page(room, u, space, channel, '0')
    await host.putHead(room, u, channel, '0')
    tail = '0'
    doc = await host.read(host.pageScope(room, channel, '0'))
  }
  if (head === null) {
    // A page exists without an advertised hint (e.g. crash before head update).
    try {
      await host.putHead(room, u, channel, tail)
    } catch {}
  }
  // Advance over full pages (bounded loop; each iteration is a distinct page).
  // Any authorized writer may provision the next page and advertise it.
  for (let guard = 0; guard < 32; guard++) {
    if (!host.atSoft(doc)) break
    const next = nextPage(tail)
    await host.ensureV3Page(room, u, space, channel, next)
    await host.putHead(room, u, channel, next)
    const v = await verify(next)
    if (!v) throw Error('History page unavailable. Retry when the community is back online.')
    tail = next
    doc = v.doc
  }
  host.tails.set(room + ':' + channel, tail)
  return { scope: host.pageScope(room, channel, tail), space, doc, page: tail }
}

// Background provisioning: any authorized channel writer (not only the owner)
// creates the next deterministic page when the tail fills; the owner client
// additionally flips the legacy `paged` layout flag once.
export async function autoProvision(host: Native, room: string, u: User, space: Space, soft: any): Promise<void> {
  if (!soft?.length) return
  for (const item of soft) {
    const key = room + ':' + item.channel
    if (host.rollovers.has(key)) continue
    const job = (async () => {
      const cur = await host.layout(room, u)
      const c = cur.channels.find((x) => x.id === item.channel)
      if (!c || !canPost(cur, c, pub(u.seed), room)) return
      const head = await host.readHead(room, u, item.channel)
      if (c.paged || head) {
        if (!head) {
          let exists
          try {
            exists = await host.peekDoc(host.pageScope(room, item.channel, '0'))
          } catch {
            exists = null
          }
          if (!exists) await host.ensureV3Page(room, u, cur, item.channel, '0')
          await host.putHead(room, u, item.channel, '0')
          return
        }
        const s = host.pageScope(room, item.channel, head.tailHint)
        let d
        try {
          d = await host.peekDoc(s)
        } catch {
          return
        }
        if (!d) return
        let tail = head.tailHint
        for (let guard = 0; guard < 32 && host.atSoft(d); guard++) {
          const next = nextPage(tail)
          await host.ensureV3Page(room, u, cur, item.channel, next)
          await host.putHead(room, u, item.channel, next)
          tail = next
          try {
            d = await host.peekDoc(host.pageScope(room, item.channel, tail))
          } catch {
            break
          }
          if (!d) break
        }
      } else {
        const slot = c.pages?.at(-1) || c.id
        const d = await host.read(scope(room, 'chat', slot))
        if (!host.atSoft(d)) return
        await host.ensureV3Page(room, u, cur, c.id, '0')
        await host.putHead(room, u, c.id, '0')
        if (pub(u.seed) === room) await host.enablePaged(room, u, cur, c.id)
      }
    })().finally(() => host.rollovers.delete(key))
    host.rollovers.set(key, job)
    try {
      await job
    } catch {}
  }
}

export function journalScope(_host: Native, room: string, channel: string, segment: any): Scope {
  return scope(room, 'journal', journalSlot(channel, segment))
}

// Create a deterministic journal segment if missing, using the owner-signed
// channel-root policy from the legacy chat root. Any authorized member can do it.
export async function ensureJournalSegment(
  host: Native,
  room: string,
  u: User,
  space: Space,
  channel: string,
  segment: any,
): Promise<Scope> {
  const c = space.channels.find((x) => x.id === channel)
  const who = pub(u.seed)
  check(c && canPost(space, c, who, room), 'You cannot post in this channel')
  const s = host.journalScope(room, channel, segment)
  if (await host.peekDoc(s)) return s
  const root = await host.readAbsent(scope(room, 'chat', channel))
  check(root, 'Channel storage is unavailable. Retry later.')
  try {
    await host.net.create(s, { p: root.p, rows: [] })
  } catch (e: any) {
    let exists
    try {
      exists = await host.peekDoc(s)
    } catch {
      exists = null
    }
    if (!exists) throw e
  }
  return s
}

// Pre-create the first journal segment and head hint when a channel is created
// so the first post skips missing-contract probes and provisioning writes.
export async function provisionChannelJournal(
  host: Native,
  room: string,
  u: User,
  space: Space,
  channel: string,
): Promise<void> {
  const c = space.channels.find((x) => x.id === channel)
  const who = pub(u.seed)
  check(c && canPost(space, c, who, room), 'You cannot post in this channel')
  const root = await host.readAbsent(scope(room, 'chat', channel))
  check(root, 'Channel storage is unavailable. Retry later.')
  const s = host.journalScope(room, channel, '0')
  const doc: Doc = { p: root.p, rows: [] }
  try {
    await host.net.create(s, doc)
    host.cache.set(host.net.describe(s).id, { doc, time: now(), kind: s[2] })
  } catch (e) {
    let exists
    try {
      exists = await host.peekDoc(s)
    } catch {
      exists = null
    }
    if (!exists) throw e
  }
  if (!(await host.readJournalHead(room, u, channel))) await host.putJournalHead(room, u, channel, '0')
  ;(host.journalTails ||= new Map()).set(room + ':' + channel, '0')
}

export async function journalWriteTarget(
  host: Native,
  room: string,
  u: User,
  space: Space,
  channel: string,
): Promise<{ segment: any; scope: Scope; doc: Doc }> {
  let head = await host.readJournalHead(room, u, channel)
  const rootDoc = await host.readAbsent(scope(room, 'chat', channel))
  if (!rootDoc) throw Error('Channel storage is unavailable. Retry later.')
  let tail: any = head?.tailHint ?? null
  let doc: any = null
  const verify = async (seg: any) => {
    if (parsePage(seg) === null) return null
    const s = host.journalScope(room, channel, seg)
    let d
    try {
      d = await host.peekDoc(s)
    } catch {
      d = null
    }
    if (!d || !host.freshPolicy(rootDoc, d)) return null
    return { segment: seg, page: seg, scope: s, doc: d }
  }
  let v: any = tail !== null ? await verify(tail) : null
  if (!v) {
    const cached = host.journalTails?.get(room + ':' + channel)
    if (cached) v = await verify(cached)
  }
  if (!v) v = await host.discoverTail(verify, null)
  if (v) {
    tail = v.segment
    doc = v.doc
  }
  if (doc === null) {
    if (head) throw Error('Journal segment unavailable. Retry when the community is back online.')
    await host.ensureJournalSegment(room, u, space, channel, '0')
    await host.putJournalHead(room, u, channel, '0')
    tail = '0'
    doc = await host.read(host.journalScope(room, channel, '0'))
  }
  if (head === null) {
    try {
      await host.putJournalHead(room, u, channel, tail)
    } catch {}
  }
  for (let guard = 0; guard < 32; guard++) {
    if (doc.rows.length < JOURNAL_ROWS && enc(doc).length < PAGE_HARD_BYTES) break
    const next = nextPage(tail)
    await host.ensureJournalSegment(room, u, space, channel, next)
    await host.putJournalHead(room, u, channel, next)
    const v = await verify(next)
    if (!v) throw Error('Journal segment unavailable. Retry when the community is back online.')
    tail = next
    doc = v.doc
  }
  ;(host.journalTails ||= new Map()).set(room + ':' + channel, tail)
  return { segment: tail, scope: host.journalScope(room, channel, tail), doc }
}

// Per-channel v3 page and journal scopes enumerated from the channel head
// hints, in page-then-journal order with the same 100000 bound as inventory.
export async function channelV3Scopes(
  host: Native,
  room: string,
  u: User,
  channelId: string,
  paged = false,
): Promise<Scope[]> {
  const scopes: Scope[] = []
  const hs = host.headScope(room, channelId)
  let hd
  try {
    hd = await host.readAbsent(hs)
  } catch {
    hd = null
  }
  if (!hd) return scopes
  const head = host.headFromDoc(u, hs, hd, channelId)
  const verifyP = async (p: string) => {
    if (parsePage(p) === null) return null
    const s = host.pageScope(room, channelId, p)
    let d
    try {
      d = await host.peekDoc(s)
    } catch {
      d = null
    }
    return d ? { page: p, scope: s, doc: d } : null
  }
  const pv = head || paged ? await host.discoverTail(verifyP, head?.tailHint ?? null) : null
  if (pv) {
    const tail = BigInt(pv.page)
    if (tail <= 100000n)
      for (let p = 0n; p <= tail; p++) {
        const s = host.pageScope(room, channelId, p.toString())
        let exists
        try {
          exists = await host.peekDoc(s)
        } catch {
          exists = null
        }
        if (!exists) break
        scopes.push(s)
      }
  }
  const jhead = host.journalHeadFromDoc(u, hs, hd, channelId)
  const verifyJ = async (p: string) => {
    if (parsePage(p) === null) return null
    const s = host.journalScope(room, channelId, p)
    let d
    try {
      d = await host.peekDoc(s)
    } catch {
      d = null
    }
    return d ? { page: p, scope: s, doc: d } : null
  }
  const jhint = jhead?.tailHint ?? host.journalTails?.get(room + ':' + channelId) ?? null
  const jv = jhead || jhint ? await host.discoverTail(verifyJ, jhint) : null
  if (jv) {
    const tail = BigInt(jv.page)
    if (tail <= 100000n)
      for (let p = 0n; p <= tail; p++) {
        const s = host.journalScope(room, channelId, p.toString())
        let exists
        try {
          exists = await host.peekDoc(s)
        } catch {
          exists = null
        }
        if (!exists) break
        scopes.push(s)
      }
  }
  return scopes
}
