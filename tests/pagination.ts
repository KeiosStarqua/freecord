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
  for (const x of [a, b]) {
    x.pageSoft = 3
    x.pageHard = 4
  }

  // Legacy history: primary chat plus a layout-allocated random page stay readable.
  await post(a, 'legacy-1')
  await post(a, 'legacy-2')
  await a.call('page', { room, c: 'general' })
  await post(a, 'legacy-3')
  await post(b, 'legacy-4')
  await post(b, 'legacy-5')
  // Tail legacy page now at soft limit; member cuts over to deterministic page 0.
  await post(b, 'v3-0-a')
  const raw0 = await b.call('snapshot', { room })
  assert.ok(raw0.messages.some((m: any) => m.physical === 'v3p-0-general' && m.content.includes('v3-0-a')))
  // Owner returns and sends; layout flag flips, same page continues.
  await post(a, 'v3-0-b')
  let view = await snap(a)
  assert.equal(view.space.channels.find((c: any) => c.id === 'general').paged, true)
  await post(b, 'v3-0-c')
  await post(b, 'v3-1-a')
  view = await snap(b)
  for (const text of ['legacy-1', 'legacy-2', 'legacy-3', 'legacy-4', 'legacy-5', 'v3-0-a', 'v3-1-a'])
    assert.ok(view.posts.some((p: any) => p.text === text), `member sees ${text}`)
  const raw1 = await a.call('snapshot', { room })
  assert.ok(raw1.messages.some((m: any) => m.physical === 'v3p-1-general'))
  assert.equal(raw1.messages.filter((m: any) => m.content.includes('v3-1-a')).length, 1, 'no duplicate logical message')

  // Reactions and edits target logical IDs across pages.
  const target = view.posts.find((p: any) => p.text === 'legacy-2')
  await b.call('react', { room, id: target.message_id, emoji: '👍' })
  view = await snap(a)
  assert.equal(view.posts.find((p: any) => p.text === 'legacy-2').reactions['👍'], 1)
  const editable = view.posts.find((p: any) => p.text === 'legacy-5')
  await b.call('edit', { room, id: editable.message_id, text: 'legacy-5-edited' })
  view = await snap(a)
  assert.ok(view.posts.some((p: any) => p.text === 'legacy-5-edited'))

  // Head hints are advisory: a poisoned huge hint does not hide real pages.
  const u = b.users[room]
  await b.putEntry(u, b.headScope(room, 'general'), 'score', { k: 'pagination', channel: 'general', tailHint: '999999' }, 'pagination')
  b.tails.clear()
  view = await snap(b)
  assert.ok(view.posts.some((p: any) => p.text === 'v3-1-a'), 'pages still resolved despite poisoned hint')
  const headRows = await b.read(scope(room, 'activity', 'general'), true)
  assert.ok(headRows.rows.some((r: any) => r.id === 'pagination'))
  console.log('✓ Dynamic v3 pages: legacy + new resolution, cross-page reactions/edits, poisoned hint fallback')
} finally {
  for (const c of [a, b]) c.close()
  proc.kill()
  if (proc.exitCode === null && proc.signalCode === null) await once(proc, 'exit')
  rmSync(home, { recursive: true, force: true })
}
