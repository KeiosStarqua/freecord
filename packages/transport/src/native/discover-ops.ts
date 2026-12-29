import type { Native } from '../native.ts'
import type { Row, Space, User } from '../types.ts'
import { Transport, dec, enc } from '../transport.ts'
import {
  DISCOVER_CATEGORIES,
  DISCOVER_SCOPE,
  discoverBody,
  makeDiscoverEntry,
  openDiscoverEntries,
  validDiscoverEntry,
} from '../discover.ts'
import { check, isKey, NOT_FOUND, now, validNick } from '../helpers.ts'
import { pub, scope } from '@freecord/crypto'

// Shared Discover directory: a separate frozen contract (`freecord-discover.wasm`)
// holding owner-signed public community listings. Uses its own Transport so the
// main community net's migration/reconcile never touches it.
export function discoverTransport(host: Native): Transport {
  if (!host.discoverWasm) throw Error('Discover contract artifact is missing')
  return host.discoverNet || (host.discoverNet = new Transport(host.url, host.discoverWasm, () => {}, [], {}))
}

export async function discoverReadDoc(host: Native, fresh = true): Promise<any> {
  if (!host.discoverWasm) throw Error('Discover contract artifact is missing')
  try {
    return dec(await host.discoverTransport().fetch(DISCOVER_SCOPE))
  } catch (e: any) {
    if (!NOT_FOUND.test(e?.message || '')) throw e
    return { entries: [] }
  }
}

export async function discoverWriteEntries(host: Native, wrap: any): Promise<void> {
  const net = host.discoverTransport()
  let exists = true
  try {
    await net.fetch(DISCOVER_SCOPE)
  } catch (e: any) {
    if (!NOT_FOUND.test(e?.message || '')) throw e
    exists = false
  }
  if (exists) {
    await net.update(DISCOVER_SCOPE, wrap)
    return
  }
  try {
    await net.put(DISCOVER_SCOPE, enc(wrap))
  } catch (e: any) {
    if (!/exists|missing/i.test(e?.message || '')) throw e
    await net.update(DISCOVER_SCOPE, wrap)
  }
}

// Publish (or close) this community's directory entry after a layout save. Runs
// last so a failure here never undoes the saved settings; the caller surfaces a
// clear "settings saved, Discover failed" error and a retry is safe.
export async function syncDiscover(host: Native, room: string, u: User, space: Space): Promise<void> {
  const open = !!space.openJoin
  const roster = await host.read(scope(room, 'members'), true)
  const members = Math.max(
    1,
    roster.rows.filter(
      (x) => !space.blockedKeys?.includes(x.who) && !space.blockedKeys?.includes(x.auth?.[0] as string),
    ).length,
  )
  const doc = await host.discoverReadDoc(true)
  const existing = doc?.entries?.find((e: any) => e.owner === room)
  if (!open && (!existing || existing.open === false)) return
  const updated = Math.max(now(), (existing?.updated ?? 0) + 1)
  const entry = makeDiscoverEntry(u.seed, {
    owner: room,
    updated,
    name: space.name,
    description: space.description || '',
    category: DISCOVER_CATEGORIES.includes(space.discoverCategory as string) ? space.discoverCategory : 'other',
    tags: Array.isArray(space.discoverTags) ? space.discoverTags : [],
    language: space.discoverLanguage || '',
    members,
    open,
    invite: open ? host.invite(room, u).code : '',
  })
  try {
    await host.discoverWriteEntries({ entries: [entry] })
  } catch (e: any) {
    throw Error('Community settings were saved, but Discover could not be updated: ' + (e?.message || e))
  }
}

export async function discoverList(host: Native): Promise<{ entries: any[] }> {
  if (!host.discoverWasm) return { entries: [] }
  return { entries: openDiscoverEntries(await host.discoverReadDoc(true)) }
}

export async function discoverInfo(host: Native, p: any): Promise<any> {
  const owner = p.owner
  check(isKey(owner) && Object.hasOwn(host.users, owner), 'Unknown community')
  const u = host.users[owner]
  check(pub(u.seed) === owner, 'Only the community owner can manage its Discover listing')
  const space = await host.layout(owner, u)
  return {
    name: space.name || '',
    description: space.description || '',
    category: space.discoverCategory || 'other',
    tags: Array.isArray(space.discoverTags) ? space.discoverTags : [],
    language: space.discoverLanguage || '',
    openJoin: !!space.openJoin,
  }
}

// Publish/hide one owned community without switching the UI's current room.
export async function discoverSet(host: Native, p: any): Promise<{ room: string; openJoin: boolean }> {
  const owner = p.owner
  check(isKey(owner) && Object.hasOwn(host.users, owner), 'Unknown community')
  const u = host.users[owner]
  check(pub(u.seed) === owner, 'Only the community owner can manage its Discover listing')
  const space = await host.layout(owner, u)
  const open = !!p.open
  const fields = open
    ? {
        description: typeof p.description === 'string' ? p.description.trim() : '',
        discoverCategory: DISCOVER_CATEGORIES.includes(p.category) ? p.category : 'other',
        discoverTags: Array.isArray(p.tags) ? p.tags : [],
        discoverLanguage: typeof p.language === 'string' ? p.language.trim().toLowerCase() : '',
      }
    : {}
  if (open)
    discoverBody({
      v: 1,
      owner,
      updated: now(),
      name: space.name || '',
      description: fields.description,
      category: fields.discoverCategory,
      tags: fields.discoverTags,
      language: fields.discoverLanguage,
      members: 1,
      open: true,
      invite: 'FC2.A',
    })
  await host.saveLayout(owner, u, {
    ...space,
    ...fields,
    openJoin: open,
    log: open ? 'Published community on Discover' : 'Hid community from Discover',
    v: space.v + 1,
  })
  return { room: owner, openJoin: open }
}

export async function joinPublic(host: Native, p: any): Promise<any> {
  check(host.discoverWasm, 'Discover contract artifact is missing')
  check(isKey(p.owner), 'Invalid community')
  check(!Object.hasOwn(host.users, p.owner), 'You already joined this community')
  const doc = await host.discoverReadDoc(true)
  const entry = (doc?.entries || []).find(
    (e: any) => e.owner === p.owner && validDiscoverEntry(e) && e.open === true,
  )
  check(entry, 'This community is not public or is no longer listed.')
  const nick = p.nick && String(p.nick).trim() ? validNick(p.nick) : await host.joinNick()
  await host.accept({ code: entry.invite, nick })
  return { room: p.owner, name: entry.name }
}

export async function joinNick(host: Native): Promise<string> {
  try {
    const owner = pub(host.globalKey()), d = await host.readAbsent(scope(owner, 'identity'))
    const r = d?.rows
      .filter((x: Row) => x.who === owner && x.id === 'identity')
      .sort((a: Row, b: Row) => b.rev - a.rev || b.sig.localeCompare(a.sig))[0]
    if (r) {
      const o = JSON.parse(r.data)
      if (typeof o.display_name === 'string' && o.display_name.trim()) return validNick(o.display_name)
    }
  } catch {}
  return 'Member'
}
