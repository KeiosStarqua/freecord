// Public communities + Discover directory against a real local peer:
// turning a community Public publishes an owner-signed directory entry,
// another client can join instantly from it, updates replace the listing,
// turning Public off removes it and rotates access so the old invite is dead,
// and publishing again lists the community with a fresh usable invite.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { peer } from '../tools/lab/peer.mjs'
import { Client } from '@freecord/sdk'
import { build, pack } from '@freecord/web/model'

const home = mkdtempSync(join(tmpdir(), 'freecord-discover-'))
const port = Number(process.env.TEST_PEER_PORT || 18620)
const proc = await peer(home, port)
const clients = ['owner', 'joiner', 'late', 'other'].map((k) => new Client(join(home, k), port))
const [a, b, c, d] = clients
try {
  const { room } = await a.call('create', { name: 'Open Circle', nick: 'Owner' })
  const act = (x, op, args = {}) => x.call(op, { room, ...args })
  const snap = async (x) => {
    x.cache.clear()
    return build(await act(x, 'snapshot'))
  }
  const setSpace = async (x, patch) => {
    x.cache.clear()
    const state = (await snap(x)).space
    await act(x, 'send', { text: pack({ ...state, ...patch, log: 'Updated Open Circle' }) })
  }
  const entryOf = async (x, owner = room) =>
    (await x.call('discover-list')).entries.find((e) => e.owner === owner)

  // Initially private: no directory entry and no public join.
  assert.equal(await entryOf(b), undefined)
  await assert.rejects(b.call('join-public', { owner: room, nick: 'Joiner' }), /not public|not listed/i)
  console.log('✓ private community is absent from Discover and cannot be joined publicly')

  // Turn Public: listed with metadata and a reusable invite, anyone can join.
  await setSpace(a, {
    openJoin: true,
    discoverCategory: 'tech',
    discoverTags: ['freenet', 'public'],
    discoverLanguage: 'en',
    description: 'Anyone is welcome.',
  })
  const first = await entryOf(b)
  assert.ok(first, 'public entry should be visible to another client')
  assert.equal(first.name, 'Open Circle')
  assert.equal(first.description, 'Anyone is welcome.')
  assert.equal(first.category, 'tech')
  assert.deepEqual(first.tags, ['freenet', 'public'])
  assert.equal(first.language, 'en')
  assert.equal(first.open, true)
  assert.ok(first.members >= 1)
  assert.ok(first.invite.startsWith('FC2.'))

  const joined = await b.call('join-public', { owner: room, nick: 'Joiner' })
  assert.equal(joined.room, room)
  assert.equal((await snap(b)).space.name, 'Open Circle')
  await act(b, 'send', { text: pack({ k: 'post', c: 'general', text: 'Hello from Discover' }) })
  assert.ok((await snap(a)).posts.some((p) => p.text === 'Hello from Discover'))
  await assert.rejects(b.call('join-public', { owner: room, nick: 'Joiner' }), /already joined/i)
  console.log('✓ Public community listed in Discover, joined instantly and member posted')

  // Metadata updates replace the owner's entry.
  await setSpace(a, {
    description: 'Updated welcome.',
    discoverTags: ['freenet', 'join'],
    discoverCategory: 'music',
  })
  const second = await entryOf(c)
  assert.ok(second)
  assert.equal(second.description, 'Updated welcome.')
  assert.equal(second.category, 'music')
  assert.deepEqual(second.tags, ['freenet', 'join'])
  assert.ok(second.updated > first.updated)
  console.log('✓ updating Public metadata updates the Discover entry')

  // Turning Public off hides it, rotates access, kills the old invite, and
  // existing members keep working.
  const oldInvite = second.invite
  await setSpace(a, { openJoin: false })
  assert.equal(await entryOf(d), undefined)
  await assert.rejects(c.call('join-public', { owner: room, nick: 'Late' }), /not public|not listed/i)
  await assert.rejects(c.call('accept', { code: oldInvite, nick: 'Late' }), /out of date|revoked|invalid|keys/i)
  await snap(b)
  await act(b, 'send', { text: pack({ k: 'post', c: 'general', text: 'Still here after closing' }) })
  assert.ok((await snap(a)).posts.some((p) => p.text === 'Still here after closing'))
  console.log('✓ turning Public off hides the listing, rotates access and keeps existing members')

  // Publishing again lists the community with a fresh invite.
  await setSpace(a, { openJoin: true, discoverCategory: 'social', description: 'Open again.' })
  const third = await entryOf(d)
  assert.ok(third)
  assert.equal(third.description, 'Open again.')
  assert.notEqual(third.invite, oldInvite)
  await c.call('join-public', { owner: room, nick: 'Late' })
  await snap(c)
  await act(c, 'send', { text: pack({ k: 'post', c: 'general', text: 'Late member joined' }) })
  assert.ok((await snap(a)).posts.some((p) => p.text === 'Late member joined'))
  console.log('✓ publishing again creates a fresh invite that a new member can use')

  // A second public community merges into the same directory; order is stable.
  const { room: room2 } = await d.call('create', { name: 'Second Space', nick: 'Other' })
  d.cache.clear()
  const otherSpace = build(await d.call('snapshot', { room: room2 })).space
  await d.call('send', {
    room: room2,
    text: pack({
      ...otherSpace,
      openJoin: true,
      discoverCategory: 'gaming',
      description: 'Games night.',
      discoverTags: ['indie'],
      log: 'Made Second Space public',
    }),
  })
  const all = (await b.call('discover-list')).entries
  const mine = all.filter((e) => e.owner === room || e.owner === room2)
  assert.equal(mine.length, 2)
  assert.ok(mine.every((e) => e.open))
  console.log('✓ multiple public communities appear in the shared Discover directory')

  // Discover UI ops: the owner can inspect, update and hide a listing by owner key
  // without switching the current room; non-owners and invalid metadata are rejected.
  const info = await a.call('discover-info', { owner: room })
  assert.equal(info.openJoin, true)
  assert.equal(info.description, 'Open again.')
  assert.equal(info.category, 'social')
  await assert.rejects(b.call('discover-info', { owner: room }), /owner/i)
  await assert.rejects(
    b.call('discover-set', { owner: room, open: true, description: 'x', category: 'social', tags: [], language: '' }),
    /owner/i,
  )
  await assert.rejects(
    a.call('discover-set', {
      owner: room,
      open: true,
      description: 'x'.repeat(281),
      category: 'social',
      tags: [],
      language: '',
    }),
    /description/i,
  )
  await assert.rejects(
    a.call('discover-set', { owner: room, open: true, description: 'ok', category: 'social', tags: ['Bad_Tag'], language: '' }),
    /tag/i,
  )
  const updated = await a.call('discover-set', {
    owner: room,
    open: true,
    description: 'Edited from Discover.',
    category: 'education',
    tags: ['learn', 'freenet'],
    language: 'vi',
  })
  assert.equal(updated.openJoin, true)
  const edited = await entryOf(c)
  assert.equal(edited.description, 'Edited from Discover.')
  assert.equal(edited.category, 'education')
  assert.deepEqual(edited.tags, ['learn', 'freenet'])
  assert.equal(edited.language, 'vi')
  const editedInvite = edited.invite
  await a.call('discover-set', { owner: room, open: false })
  assert.equal(await entryOf(c), undefined)
  await assert.rejects(d.call('accept', { code: editedInvite, nick: 'Late4' }), /out of date|revoked|invalid|keys/i)
  assert.equal((await a.call('discover-info', { owner: room })).openJoin, false)
  await a.call('discover-set', {
    owner: room,
    open: true,
    description: 'Back again.',
    category: 'social',
    tags: [],
    language: '',
  })
  const republished = await entryOf(d)
  assert.ok(republished)
  assert.notEqual(republished.invite, editedInvite)
  assert.equal(a.rooms().find((r) => r.owner_key === room).owner, true)
  assert.equal(b.rooms().find((r) => r.owner_key === room).owner, false)
  console.log('✓ owner-only Discover ops update, hide and republish a listing without changing room')
} finally {
  for (const client of clients) client.close()
  proc.kill()
  if (proc.exitCode === null && proc.signalCode === null) await once(proc, 'exit')
  rmSync(home, { recursive: true, force: true })
}
