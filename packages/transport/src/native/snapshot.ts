import { ident, pub, scope, verify } from '@freecord/crypto'
import { memberUid, pack, unpack } from '@freecord/web/model'
import { allScopes, direct, mid, pageChannel, stamp } from '../helpers.ts'
import type { Native } from '../native.ts'
import { markMissingPeek } from './paging.ts'
import type { Scope, User } from '../types.ts'

const SCOPE_READ_TIMEOUT_MS = 4000

// One slow/missing optional scope (e.g. moderation absent on an older
// community) must not block the whole snapshot or fail opening the app.
export async function readSnapshotScope(host: Native, s: Scope, timeoutMs = SCOPE_READ_TIMEOUT_MS): Promise<any | null> {
  const key = s.join('/')
  const t = Date.now()
  if ((host.missingPeek.get(key) || 0) > t) return null
  if (s[2] === 'activity') return host.snapshotPeek(s)
  const pending = host.read(s)
  pending.catch(() => {})
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const doc = await Promise.race([
      pending,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs)
      }),
    ])
    if (doc) {
      host.missingPeek.delete(key)
      return doc
    }
    markMissingPeek(host, key, t)
    return null
  } catch {
    markMissingPeek(host, key, t)
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function snapshot(host: Native, room: string, u: User): Promise<any> {
  const layout = await host.layout(room, u), me = pub(u.seed)
  const members: any[] = [], inbox = new Map<string, any>(), topics: any[] = [], logs: any[] = [], requests: any[] = [], activity: any[] = [], presence: any[] = [], reports: any[] = [], moderation: any[] = []
  let messages: any[] = []
  const decisions = new Map<string, any>(), indexes = new Map<string, any>(), reactions: any[] = [], purged = new Set<string>(), docs = new Map<string, any>(), profileFixes: any[] = [], soft: any[] = []
  let save = false
  const scopes = allScopes(room, layout).filter((s) => (!['requests', 'admissions'].includes(s[2]) || me === room))
  await Promise.all(scopes.map(async (s) => {
    const doc = await readSnapshotScope(host, s)
    if (doc) docs.set(s.join('/'), doc)
  }))
  // ---- v3 dynamic page discovery (legacy layout pages were already loaded) --
  const historyTarget = Number(layout.history) || 500
  const pageMemo = new Map<string, any>()
  const verifyPage = async (channel: string, page: string) => {
    const key = channel + '|' + page
    if (pageMemo.has(key)) return pageMemo.get(key)
    const s = host.pageScope(room, channel, page)
    const docKey = s.join('/')
    if (docs.has(docKey)) { const v = { page, s, doc: docs.get(docKey) }; pageMemo.set(key, v); return v }
    const doc = await host.snapshotPeek(s)
    if (!doc || !host.freshPolicy(rootPol.get(channel), doc)) { pageMemo.set(key, null); return null }
    const v = { page, s, doc }; pageMemo.set(key, v); return v
  }
  const journalMemo = new Map<string, any>()
  const journalDocs: any[] = []
  const rootPol = new Map<string, any>()
  const verifyJournal = async (channel: string, segment: string) => {
    const key = channel + '|' + segment
    if (journalMemo.has(key)) return journalMemo.get(key)
    const s = host.journalScope(room, channel, segment)
    const doc = await host.snapshotPeek(s)
    if (!doc || !host.freshPolicy(rootPol.get(channel), doc)) { journalMemo.set(key, null); return null }
    const v = { s, doc, segment }; journalMemo.set(key, v); return v
  }
  for (const c of layout.channels) {
    const chHeadScope = host.headScope(room, c.id)
    const headDoc = docs.get(chHeadScope.join('/'))
    rootPol.set(c.id, docs.get(scope(room, 'chat', c.id).join('/'))?.p)
    if (!c.paged) {
      const lastSlot = c.pages?.at(-1) || c.id
      const lastScope = scope(room, 'chat', lastSlot)
      const d = docs.get(lastScope.join('/'))
      if (d && host.atSoft(d)) soft.push({ channel: c.id })
    }
    const head = host.headFromDoc(u, chHeadScope, headDoc, c.id)
    if (c.paged || head) {
      let tail: any = head?.tailHint ?? null
      let tailDoc: any = null
      if (tail !== null) {
        const v = await verifyPage(c.id, tail)
        if (v) tailDoc = v.doc
        else tail = null
      }
      if (tail === null) {
        const cached = host.tails.get(room + ':' + c.id)
        if (cached) {
          const v = await verifyPage(c.id, cached)
          if (v) { tail = cached; tailDoc = v.doc }
        }
      }
      if (tail === null) {
        const v = await host.discoverTail((p: string) => verifyPage(c.id, p), null)
        if (v) { tail = v.page; tailDoc = v.doc }
      }
      if (tail === null || !tailDoc) { soft.push({ channel: c.id }) }
      else {
        host.tails.set(room + ':' + c.id, tail)
        if (host.atSoft(tailDoc)) soft.push({ channel: c.id })
        // Only v3 rows count toward the history budget: a large legacy archive
        // must never hide the newest deterministic pages.
        let loaded = 0, p: any = tail
        for (let attempts = 0; attempts < host.maxLoadPages && p !== null && loaded < historyTarget; attempts++) {
          const v = await verifyPage(c.id, p)
          if (v) {
            const key = v.s.join('/')
            if (!docs.has(key)) { docs.set(key, v.doc); scopes.push(v.s) }
            loaded += v.doc.rows.length
          }
          if (p === '0') break
          p = (BigInt(p) - 1n).toString()
        }
      }
    }
    // FreeJournal segments: immutable operation records discoverable via the
    // activity journal head hint. Loaded newest-first within the same bound.
    const jhead = host.journalHeadFromDoc(u, chHeadScope, headDoc, c.id)
    const jkey = room + ':' + c.id
    let jseg = jhead?.tailHint ?? host.journalTails.get(jkey) ?? null
    let jv = jseg !== null ? await verifyJournal(c.id, jseg) : null
    // Probe journal segments only when a head hint or cached tail says a journal
    // exists; legacy channels without journals must not pay 4 network probes each.
    if (!jv && (jhead || jseg !== null)) {
      const v = await host.discoverTail((seg: string) => verifyJournal(c.id, seg), null)
      if (v) { jseg = v.segment; jv = v }
    }
    if (jv && jseg) {
      host.journalTails.set(jkey, jseg)
      let jp: any = jseg, loadedJ = 0
      for (let attempts = 0; attempts < host.maxLoadPages && jp !== null && loadedJ < historyTarget; attempts++) {
        const v = await verifyJournal(c.id, jp)
        if (v) { journalDocs.push(v); loadedJ += v.doc.rows.length }
        if (jp === '0') break
        jp = (BigInt(jp) - 1n).toString()
      }
    }
  }
  for (const s of scopes) {
    const d = docs.get(s.join('/')), kind = s[2], slot = pageChannel(layout, s[3])?.id || s[3]
    if (!d) continue
    topics.push({ kind, slot: s[3], key: host.net.describe(s).id, rows: d.rows.length, version: d.p.v })
    if (kind === 'guild') continue
    if (Object.keys(d.p.boxes).length) {
      const key = host.key(u, s, d.p)
      if (!key) continue
      if (!u.past![d.p.sig]) { u.past![d.p.sig] = key; save = true }
    }
    for (const r of d.rows) {
      let x: any
      try { x = host.decode(u, s, d.p, r) } catch { continue }
      if (!x && kind === 'members') x = { nickname: r.who.slice(0, 8), bio: '', status: 'Earlier member' }
      if (!x || typeof x !== 'object' || Array.isArray(x)) continue
      const who = r.who, id = mid(r), at = stamp(r.t)
      if (kind === 'admissions') { if (who === room) decisions.set(x.to, x.allow ? 'approved' : 'declined'); continue }
      if (kind === 'reports') {
        if (me === room && x.to === room && typeof x.message === 'string') reports.push({ id, who, at, message: x.message, note: String(x.note || '') })
        continue
      }
      if (kind === 'moderation') {
        if ((who === room || layout.deputies?.includes(who)) && typeof x.message === 'string' && x.hidden === true) moderation.push({ who, at, message: x.message })
        continue
      }
      if (kind === 'listing') continue
      if (kind === 'audit') { logs.push({ who, what: String(x.log), at }); continue }
      if (kind === 'requests') { requests.push({ who, name: String(x.name || ''), note: String(x.note || '') }); continue }
      if (kind === 'presence') { presence.push({ who, at, status: String(x.status || '') }); continue }
      if (kind === 'activity') { if (x.k === 'pagination' || x.k === 'journal') continue; activity.push({ who, at, c: slot, id, move: x.move, game: x.game }); continue }
      if (kind === 'members') {
        if (layout.blockedKeys?.includes(who) || layout.blockedKeys?.includes(r.auth[0])) continue
        if (who === me) {
          const link = host.linkFor(room, me)
          if (x.uid !== link.uid || x.link !== link.link) {
            x.uid = link.uid; x.link = link.link
            profileFixes.push({ ...x, k: 'profile', uid: link.uid, link: link.link })
          }
        }
        const uid = memberUid(room, who, x.uid, x.link, verify)
        const member: any = { member_id: who, verifying_key: who, nickname: String(x.nickname || who.slice(0, 8)).slice(0, 48), deputized_by: layout.deputies?.includes(who) ? [room] : [], ticket: r.auth[0] }
        if (uid) member.uid = uid
        members.push(member)
        x.k = 'profile'
      }
      if (direct.has(kind)) {
        if (r.op === 'purge') { if (who === me) purged.add(x.id); continue }
        const other = who === me ? x.to : who
        if (!inbox.has(other)) inbox.set(other, { counterparty: other, messages: [] })
        const body = kind === 'signals' ? pack({ ...x.payload, k: 'rtc' }) : kind === 'social' ? pack({ k: 'friend', add: x.add }) : r.op === 'invite' ? '[Invitation to community ' + String(x.room).slice(0, 8) + '…]' : pack({ k: 'post', text: String(x.text || ''), file: x.file, ...(x.media ? { media: x.media } : {}) })
        inbox.get(other).messages.push({ direction: who === me ? 'outgoing' : 'incoming', body, timestamp: at, purge_token: id, is_invitation: r.op === 'invite', code: r.op === 'invite' ? x.code : undefined })
        continue
      }
      if (r.op === 'delete') continue
      if (r.op === 'reaction') { if (r.id !== ident(['reaction', x.post, x.emoji])) continue; reactions.push({ who, post: x.post, emoji: x.emoji, enabled: x.enabled, slot }); continue }
      if (kind === 'chat' || kind === 'events') {
        x.k = 'post'; x.c = slot
        if (kind === 'chat') { delete x.options; delete x.event }
      }
      if (kind === 'files') { x.k = 'part'; x.c = slot }
      if (kind === 'calls') { x.k = 'call'; x.c = slot }
      if (kind === 'votes') { if (r.id !== ident(x.id ?? null)) continue; x.k = 'vote'; x.c = slot }
      const item = { physical: s[3], message_id: id, author: who, author_verifying_key: who, content: pack(x), timestamp: at, edited: !!x.edited, reply_to: x.parent ? { message_id: x.parent } : null, reactions: {}, reactors: {}, source: kind, slot }
      messages.push(item); indexes.set(id, item)
    }
  }
  // FreeJournal fallback materializes operations whose chat page index row is
  // missing/displaced. Page rows win when present; the journal keeps the
  // operation recoverable and deduped by logical message id.
  const journalFallback = new Set<string>()
  const journalOps: any[] = []
  for (const { s: js, doc: jd } of journalDocs) {
    topics.push({ kind: 'journal', slot: js[3], key: host.net.describe(js).id, rows: jd.rows.length, version: jd.p.v })
    if (Object.keys(jd.p.boxes).length) {
      const key = host.key(u, js, jd.p)
      if (key && !u.past![jd.p.sig]) { u.past![jd.p.sig] = key; save = true }
      if (!key) continue
    }
    for (const r of jd.rows) {
      let env: any
      try { env = JSON.parse(r.data) } catch { continue }
      if (!env || typeof env.op !== 'string' || typeof env.id !== 'string' || typeof env.data !== 'string') continue
      let payload: any
      try { payload = host.openData(u, js, jd.p, env.data, r.who, r.id, 'op', r.t, r.rev) } catch { continue }
      if (payload === undefined || payload === null) continue
      journalOps.push({ who: r.who, t: r.t, rev: r.rev, op: env.op, id: env.id, payload })
    }
  }
  journalOps.sort((a: any, b: any) => a.t - b.t || a.rev - b.rev || a.who.localeCompare(b.who) || a.id.localeCompare(b.id))
  for (const o of journalOps) {
    const logical = o.who + '.' + o.id
    if (o.op === 'post') {
      if (indexes.has(logical)) continue
      if (!o.payload || typeof o.payload !== 'object' || typeof o.payload.text !== 'string') continue
      const channel = typeof o.payload.c === 'string' ? o.payload.c : null
      if (!channel || !layout.channels.some((c) => c.id === channel)) continue
      const x: any = { ...o.payload, k: 'post', c: channel }
      delete x.options; delete x.event
      const item = { physical: 'journal', message_id: logical, author: o.who, author_verifying_key: o.who, content: pack(x), timestamp: stamp(o.t), edited: !!x.edited, reply_to: x.parent ? { message_id: x.parent } : null, reactions: {}, reactors: {}, source: 'chat', slot: channel }
      messages.push(item); indexes.set(logical, item); journalFallback.add(logical)
    } else if (o.op === 'reaction') {
      const p = o.payload
      if (!p || typeof p.post !== 'string' || !journalFallback.has(p.post)) continue
      if (typeof p.emoji !== 'string' || p.emoji.length > 40 || Object.hasOwn(Object.prototype, p.emoji)) continue
      const slot = indexes.get(p.post)?.slot
      if (slot) reactions.push({ who: o.who, post: p.post, emoji: p.emoji, enabled: !!p.enabled, slot })
    } else if (o.op === 'edit') {
      const item = indexes.get(logical)
      if (!item || !journalFallback.has(logical)) continue
      if (o.payload && typeof o.payload === 'object' && typeof o.payload.text === 'string') {
        const x = { ...unpack(item.content), ...o.payload, k: 'post', c: item.slot, edited: true }
        item.content = pack(x); item.edited = true
      }
    } else if (o.op === 'delete') {
      const item = indexes.get(logical)
      if (!item || !journalFallback.has(logical)) continue
      messages = messages.filter((m: any) => m.message_id !== logical); indexes.delete(logical)
    }
  }
  // Repair own member profile signed by an older ephemeral global key (e.g. a
  // join that created the vault after the membership link was written).
  for (const profile of profileFixes) await host.putEntry(u, scope(room, 'members'), 'profile', profile, 'profile')
  for (const r of requests) r.decision = decisions.get(r.who) || 'pending'
  if (save) host.persist()
  for (const t of inbox.values()) t.messages = t.messages.filter((v: any) => !purged.has(v.purge_token)).sort((a: any, b: any) => a.timestamp.localeCompare(b.timestamp))
  for (const r of reactions) {
    const item = indexes.get(r.post)
    if (!item || item.slot !== r.slot || typeof r.emoji !== 'string' || r.emoji.length > 40 || Object.hasOwn(Object.prototype, r.emoji)) continue
    const list = item.reactors[r.emoji] ?? []
    if (!r.enabled && list.includes(r.who)) list.splice(list.indexOf(r.who), 1)
    if (r.enabled && !list.includes(r.who)) list.push(r.who)
    if (list.length) {
      item.reactors[r.emoji] = list
      item.reactions[r.emoji] = list.length
    } else {
      delete item.reactors[r.emoji]
      delete item.reactions[r.emoji]
    }
  }
  const seenMsg = new Set<string>()
  messages = messages.filter((m: any) => { if (seenMsg.has(m.message_id)) return false; seenMsg.add(m.message_id); return true })
  messages.sort((a: any, b: any) => a.timestamp.localeCompare(b.timestamp) || a.message_id.localeCompare(b.message_id))
  // Any authorized channel writer can provision the next deterministic page
  // (and journal segment) when a tail is nearly full; the owner is optional.
  if (soft.length) {
    const unique = [...new Map<string, any>(soft.map((x: any): [string, any] => [x.channel, x])).values()]
    await host.autoProvision(room, u, layout, unique)
  }
  // Best-effort automatic retry of pending/recovering outbox operations.
  if ([...(host.outbox?.values() || [])].some((r: any) => r.room === room && ['pending', 'recovering'].includes(r.state))) {
    try { await host.retryOutbox(room) } catch {}
  }
  const effective = { ...layout, channels: layout.channels.filter((c) => !c.read || me === room || layout.assign![me] === c.read) }
  const meInfo = { verifying_key: me, member_id: me, nickname: u.nick, room, is_owner: me === room }
  return { space: effective, logs, reports, moderation, requests, activity, presence, topics, me: meInfo, members, messages, inbox: [...inbox.values()], config: { max_message_size: layout.size || 64000, max_recent_messages: layout.history || 500, privacy_mode: u.public ? 'Public' : 'Private', epoch: u.epoch } }
}
