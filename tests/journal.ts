import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { peer } from '../tools/lab/peer.mjs'
import { Client } from '@freecord/sdk'
import { build, pack } from '@freecord/web/model'
import { scope, pub, ident, opRow } from '@freecord/crypto'
import {
  headRecord,
  journalSlot,
  parseJournalSlot,
} from '../packages/transport/src/pagination.ts'

const home = mkdtempSync(join(tmpdir(), 'freecord-journal-'))
const port = Number(process.env.TEST_PEER_PORT || 18618)
const proc = await peer(home, port)
const a = new Client(join(home, 'owner'), port)
const b = new Client(join(home, 'member'), port)
const c = new Client(join(home, 'member2'), port)
const d = new Client(join(home, 'member3'), port)
const post = (x, text) => x.call('send', { room, text: pack({ k: 'post', c: 'general', text }) })
const snap = async (x) => {
  x.cache.clear()
  return build(await x.call('snapshot', { room }))
}
let room
try {
  ;({ room } = await a.call('create', { name: 'Journal', nick: 'Owner' }))
  for (const [x, nick, inviter] of [
    [b, 'Member', a],
    [c, 'Member2', a],
    [d, 'Member3', a],
  ] as const) {
    await x.call('accept', { ...(await inviter.call('invite', { room })), nick })
  }
  for (const x of [a, b, c, d]) {
    x.pageSoft = 3
    x.pageHard = 4
  }

  // Creating a channel pre-provisions its first journal segment and head hint,
  // so the first post does not pay missing-contract probes or a create PUT.
  const space0 = (await a.call('snapshot', { room })).space
  await a.call('send', {
    room,
    text: pack({
      ...space0,
      v: space0.v + 1,
      log: 'Created channel preprov',
      channels: [...space0.channels, { id: 'preprov', name: 'Preprov', group: 'Community', topic: '', type: 'text' }],
    }),
  })
  const preprovJournal = scope(room, 'journal', journalSlot('preprov', '0'))
  const preprovDoc = await b.read(preprovJournal, true)
  assert.equal(preprovDoc.rows.length, 0, 'new channel journal segment exists before first post')
  const preprovHead = await b.readJournalHead(
    room,
    b.users[room],
    'preprov',
    await b.read(scope(room, 'activity', 'preprov'), true),
  )
  assert.equal(preprovHead?.tailHint, '0', 'new channel advertises its journal head hint')
  let creates = 0
  const origCreate = a.net.create.bind(a.net)
  a.net.create = async (...args: any[]) => {
    creates++
    return origCreate(...args)
  }
  try {
    await a.call('send', { room, text: pack({ k: 'post', c: 'preprov', text: 'first-preprov' }) })
    assert.equal(creates, 0, 'first post on a new channel reuses the pre-provisioned journal')
  } finally {
    a.net.create = origCreate
  }
  console.log('✓ new channel pre-provisions journal segment/head; first post creates no contracts')

  // Legacy rows before cutover.
  await post(a, 'legacy-1')
  await post(a, 'legacy-2')

  // Owner goes offline for the rest of rollover: members keep writing.
  await post(b, 'legacy-3')
  await post(b, 'v3-0-a')
  let raw = await b.call('snapshot', { room })
  assert.ok(
    raw.messages.some((m: any) => m.physical === 'v3p-0-general' && m.content.includes('v3-0-a')),
    'authorized member provisions deterministic page 0 with owner offline',
  )
  // Owner returns and continues; layout flag flips but member writes already work.
  await post(a, 'v3-0-b')
  await post(b, 'v3-0-c')
  await post(b, 'v3-1-a') // page 0 soft (3 rows after v3-0-a/b/c)
  raw = await b.call('snapshot', { room })
  assert.ok(raw.messages.some((m: any) => m.physical === 'v3p-1-general'), 'member rolls over to page 1')
  await post(c, 'v3-1-b')
  await post(c, 'v3-1-c')
  await post(c, 'v3-2-a') // owner still offline, page 1 fills, member creates page 2
  raw = await c.call('snapshot', { room })
  assert.ok(raw.messages.some((m: any) => m.physical === 'v3p-2-general'), 'member provisions multiple pages')
  const view = await snap(a)
  for (const text of ['legacy-1', 'legacy-2', 'legacy-3', 'v3-0-a', 'v3-1-a', 'v3-2-a'])
    assert.ok(view.posts.some((p: any) => p.text === text), `owner later sees ${text}`)
  console.log('✓ v3 permissionless pages: member rollover with owner offline (pages 0..2)')

  // Journal rows exist and carry immutable op envelopes before/alongside page index.
  const js = scope(room, 'journal', journalSlot('general', '0'))
  const jd = await b.read(js, true)
  assert.ok(jd.rows.length >= 9, 'journal segment 0 stores operations')
  assert.ok(jd.rows.some((r: any) => {
    try {
      const e = JSON.parse(r.data)
      return e.op === 'post' && JSON.parse(r.data).id
    } catch {
      return false
    }
  }), 'journal row data is a strict operation envelope')
  assert.equal(parseJournalSlot(js[3])?.channelId, 'general')

  // Delivery states advance to available after verification.
  const del = await b.call('delivery', { room })
  assert.ok(del.items.length >= 4)
  assert.ok(del.items.every((x: any) => ['available', 'indexed', 'journaled', 'pending', 'recovering', 'failed'].includes(x.state)))
  assert.ok(del.items.some((x: any) => x.state === 'available'), 'delivery exposes available state')

  // Retry with the same operation ID is idempotent: no duplicate messages or rows.
  const rec = [...b.outbox.values()].find((r: any) => r.room === room && r.kind === 'post')
  assert.ok(rec)
  const text = rec.payload.text
  rec.state = 'journaled'
  const retried = await b.call('retry', { room })
  assert.ok(retried.results.some((r: any) => r.op_id === rec.op_id && r.state === 'indexed'))
  raw = await b.call('snapshot', { room })
  assert.equal(raw.messages.filter((m: any) => m.content.includes(text)).length, 1, 'retry kept one logical message')
  const jd2 = await b.read(js, true)
  assert.equal(jd2.rows.filter((r: any) => r.id === rec.op_id).length, 1, 'journal op not duplicated')
  await b.call('delivery', { room })
  console.log('✓ FreeJournal: durable op envelope, retry idempotency, delivery states')

  // Journal-only recovery: an operation acknowledged to the journal but missing
  // from every chat page is materialized by readers from the journal.
  const u = b.users[room]
  const space = await b.layout(room, u)
  const jt = await b.journalWriteTarget(room, u, space, 'general')
  const js2 = jt.scope, jp = jt.doc.p
  const now = Date.now()
  const opId = ident(['journal-only', now])
  const logicalId = ident(['journal-only-message', now])
  const sealed = b.sealData(u, js2, jp, 'op', opId, { k: 'post', c: 'general', text: 'journal-only-recovered' }, { who: pub(u.seed), t: now, rev: now })
  const env = JSON.stringify({ op: 'post', id: logicalId, data: sealed })
  const entry = opRow(u, scope(room, 'chat', 'general'), jp, 'op', opId, env, now, now)
  await b.update(js2, { p: jp, rows: [entry] })
  const recovered = await snap(a)
  assert.ok(recovered.posts.some((p: any) => p.text === 'journal-only-recovered'), 'reader recovers journal-only op')
  console.log('✓ FreeJournal fallback materializes an operation absent from chat pages')

  // Malicious head hint: poisoned huge tail hint is not trusted; clients still
  // validate and find real pages (fallback) and can keep writing.
  const hu = d.users[room]
  await d.putEntry(hu, d.headScope(room, 'general'), 'score', headRecord('general', '999999'), 'pagination')
  d.tails.clear()
  d.cache.clear()
  await post(d, 'after-poison-hint')
  const dv = await snap(d)
  assert.ok(dv.posts.some((p: any) => p.text === 'after-poison-hint'))
  assert.ok(dv.posts.some((p: any) => p.text === 'v3-0-a'), 'fresh client ignores malicious head hint')
  const av = await snap(a)
  assert.ok(av.posts.some((p: any) => p.text === 'after-poison-hint'))
  console.log('✓ malicious head hint rejected; bounded fallback still discovers real pages')

  // New client (fresh profile) reads history via head/fallback and sees messages.
  const fresh = new Client(join(home, 'fresh'), port)
  try {
    const room2 = await a.call('invite', { room })
    await fresh.call('accept', { ...room2, nick: 'Fresh' })
    const fv = await snap(fresh)
    assert.ok(fv.posts.some((p: any) => p.text === 'v3-0-a'))
  } finally {
    fresh.close()
  }

  // Lazy history loader is bounded and reads older pages on demand.
  const hist = await d.call('history', { room, channel: 'general', before_page: '3', limit: 2 })
  assert.ok(hist.pages.length <= 2)
  assert.equal(hist.pages[0].page, '2')
  assert.ok(hist.pages.some((p: any) => p.entries.some((e: any) => e.op === 'post')))
  const none = await d.call('history', { room, channel: 'general', before_page: '0', limit: 2 })
  assert.equal(none.pages.length, 0)
  console.log('✓ bounded lazy history loader returns older pages on demand')

  // 64 KB text limit still fits the journal/page row budget.
  const longText = 'L'.repeat(62000)
  await post(b, longText)
  const longView = await snap(a)
  assert.ok(longView.posts.some((p: any) => p.text === longText), 'long text survives journal + page index')

  // An unavailable journal segment (e.g. timed-out GET for v3j-3-general) must
  // degrade to the older reachable segments instead of failing the snapshot.
  await a.putJournalHead(room, a.users[room], 'general', '3')
  const origPeek = a.net.peek.bind(a.net)
  let journalHits = 0
  a.net.peek = async (s: any) => {
    if (s?.[2] === 'journal' && s?.[3] === 'v3j-3-general') {
      journalHits++
      throw Error('check journal:v3j-3-general: Request timeout')
    }
    return origPeek(s)
  }
  try {
    const rawUnavailable = await a.call('snapshot', { room })
    assert.ok(rawUnavailable.messages.length > 0, 'snapshot survives a timed-out journal segment')
    assert.ok(rawUnavailable.messages.some((m: any) => m.content.includes('v3-0-a')))
    const rawAgain = await a.call('snapshot', { room })
    assert.ok(rawAgain.messages.length > 0)
    assert.equal(journalHits, 1, 'timed-out segment is backed off instead of retried every poll')
  } finally {
    a.net.peek = origPeek
  }
  console.log('✓ unavailable journal segment falls back to reachable history without failing snapshot')

  // A timed-out legacy activity scope must not block opening the snapshot.
  // Clear the peek cache so the forced timeout is actually probed this run.
  a.cache.clear()
  const origActivityPeek = a.net.peek.bind(a.net)
  let activityHits = 0
  a.net.peek = async (s: any) => {
    if (s?.[2] === 'activity') {
      activityHits++
      throw Error('check activity:general: Request timeout')
    }
    return origActivityPeek(s)
  }
  try {
    const rawActivity = await a.call('snapshot', { room })
    assert.ok(rawActivity.messages.length > 0, 'snapshot survives a timed-out activity scope')
    const firstHits = activityHits
    assert.ok(firstHits > 0, 'snapshot probed the activity scope')
    await a.call('snapshot', { room })
    assert.equal(activityHits, firstHits, 'timed-out activity scopes are backed off instead of retried every poll')
  } finally {
    a.net.peek = origActivityPeek
  }
  console.log('✓ unavailable activity scope does not block snapshot and is backed off')

  // Optimistic send returns after the durable outbox write and delivers the
  // journal + index rows in the background, exactly once.
  const pendingSend = await b.call('send', {
    room,
    text: pack({ k: 'post', c: 'general', text: 'optimistic-send' }),
    optimistic: true,
  })
  assert.equal(pendingSend.state, 'pending', 'optimistic send returns before journal/index writes')
  assert.ok(pendingSend.message_id.startsWith(pub(b.users[room].seed) + '.'))
  let delivered = false
  for (let i = 0; i < 60 && !delivered; i++) {
    const raw = await b.call('snapshot', { room })
    delivered = raw.messages.some((m: any) => m.content.includes('optimistic-send'))
    if (!delivered) await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.ok(delivered, 'background delivery materializes the optimistic message')
  const optimisticRaw = await b.call('snapshot', { room })
  assert.equal(
    optimisticRaw.messages.filter((m: any) => m.content.includes('optimistic-send')).length,
    1,
    'optimistic retry/delivery does not duplicate the message',
  )
  console.log('✓ optimistic send returns pending and delivers in the background once')

  // Retention manifest on a real peer verifies availability; repair is a no-op
  // when all contracts are present (loss simulation is covered by unit test).
  const manifest = await d.call('retention-manifest', { room, replication: 2 })
  assert.ok(manifest.items.some((i: any) => i.scope[2] === 'journal'))
  assert.ok(manifest.items.some((i: any) => i.scope[2] === 'chat' && i.scope[3]?.startsWith('v3p-')))
  const vr = await d.call('retention-verify', { room })
  assert.equal(vr.summary.available, manifest.items.length)
  const rep = await d.call('retention-repair', { room })
  assert.deepEqual(rep.repaired, [])
  assert.deepEqual(rep.skipped_changed, [])
  console.log('✓ retention manifest records checksums and verifies all live contracts')
} finally {
  for (const x of [a, b, c, d]) x.close()
  proc.kill()
  if (proc.exitCode === null && proc.signalCode === null) await once(proc, 'exit')
  rmSync(home, { recursive: true, force: true })
}
