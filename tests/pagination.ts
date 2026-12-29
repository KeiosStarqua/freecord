import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { peer } from '../tools/lab/peer.mjs'
import { Client } from '@freecord/sdk'
import { build, pack } from '@freecord/web/model'
import { scope } from '@freecord/crypto'

const home = mkdtempSync(join(tmpdir(), 'freecord-pagination-'))
const port = Number(process.env.TEST_PEER_PORT || 18616)
const proc = await peer(home, port)
const a = new Client(join(home, 'owner'), port)
const b = new Client(join(home, 'member'), port)
const post = (x, text) => x.call('send', { room, text: pack({ k: 'post', c: 'general', text }) })
const snap = async (x) => {
  x.cache.clear()
  return build(await x.call('snapshot', { room }))
}
let room
try {
  ;({ room } = await a.call('create', { name: 'Paging', nick: 'Owner' }))
  await b.call('accept', { ...(await a.call('invite', { room })), nick: 'Member' })
  // Small thresholds make rollover cheap to exercise on a local peer.
  for (const x of [a, b]) {
    x.pageSoft = 3
    x.pageHard = 4
  }

  // Legacy history: primary chat plus a layout-allocated random page stay readable.
  await post(a, 'legacy-1')
  await a.call('page', { room, c: 'general' })
  await post(a, 'legacy-2')
  let view = await snap(b)
  assert.ok(view.posts.some((p) => p.text === 'legacy-1'))
  assert.ok(view.posts.some((p) => p.text === 'legacy-2' && p.data.c === 'general'))
  // Legacy page is still written until the soft limit is reached.
  await post(a, 'legacy-3')
  await post(a, 'legacy-4')
  // Next owner send crosses the soft limit and cuts the channel over to v3 page 0.
  await post(a, 'v3-0-a')
  const ownerView = await snap(a)
  const channel = ownerView.space.channels.find((c) => c.id === 'general')
  assert.equal(channel.paged, true)
  assert.ok(ownerView.posts.some((p) => p.text === 'v3-0-a' && p.data.text === 'v3-0-a'))
  // The newest message lives in the deterministic v3 page contract, not a random id.
  let latest = ownerView.posts.filter((p) => p.text === 'v3-0-a').at(-1)
  assert.ok(latest && latest.physical === 'v3p-0-general')
  const raw = await a.call('snapshot', { room })
  const rec = raw.messages.find((m) => m.physical === 'v3p-0-general')
  assert.ok(rec, 'v3 page 0 contract holds the post')
  assert.ok(!JSON.stringify(raw.activity).includes('pagination'), 'head rows are not activity moves')
  // Member automatically resolves both legacy history and the new page.
  view = await snap(b)
  for (const text of ['legacy-1', 'legacy-2', 'legacy-3', 'legacy-4', 'v3-0-a'])
    assert.ok(view.posts.some((p) => p.text === text), `member sees ${text}`)

  // Fill page 0 to the soft limit; the next owner send rolls to page 1 automatically.
  await post(a, 'v3-0-b')
  await post(a, 'v3-0-c')
  await post(a, 'v3-1-a')
  view = await snap(b)
  assert.ok(view.posts.some((p) => p.text === 'v3-1-a'))
  const raw1 = await b.call('snapshot', { room })
  assert.ok(raw1.messages.some((m) => m.physical === 'v3p-1-general'))
  assert.equal(raw1.messages.filter((m) => m.content.includes('v3-1-a')).length, 1, 'no duplicate logical message')

  // Reactions/deletes target logical IDs across pages.
  const target = view.posts.find((p) => p.text === 'legacy-2')
  await b.call('react', { room, id: target.message_id, emoji: '👍' })
  view = await snap(a)
  assert.equal(view.posts.find((p) => p.text === 'legacy-2').reactions['👍'], 1)

  // Non-owner cannot create a page contract; owner's snapshot auto-provisions it.
  await post(b, 'v3-1-b')
  await post(b, 'v3-1-c') // page 1 reaches the hard limit (reaction counts as a row)
  await assert.rejects(post(b, 'blocked-until-owner'), /owner must open Freecord/i)
  assert.equal((await snap(a)).posts.some((p) => p.text === 'blocked-until-owner'), false)
  await snap(a) // owner client provisioned page 2 in the background
  await post(b, 'v3-2-a')
  view = await snap(a)
  assert.ok(view.posts.some((p) => p.text === 'v3-2-a'))
  assert.ok((await snap(b)).posts.some((p) => p.text === 'v3-2-a'))

  // Head hints are monotonic: a stale lower row cannot regress discovery.
  const headRows = await a.read(scope(room, 'activity', 'general'), true)
  assert.ok(headRows.rows.some((r) => r.id === 'pagination'))
  const fresh = await b.call('snapshot', { room })
  assert.ok(fresh.messages.some((m) => m.physical === 'v3p-2-general'))

  console.log('✓ Dynamic v3 pages: legacy + new resolution, automatic rollover, cross-page reactions and owner provisioning')
} finally {
  for (const c of [a, b]) c.close()
  proc.kill()
  if (proc.exitCode === null && proc.signalCode === null) await once(proc, 'exit')
  rmSync(home, { recursive: true, force: true })
}
