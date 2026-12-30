import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePresence, presenceMap, presenceScope } from '../packages/transport/src/native/presence-global.ts'

const owner = 'A'.repeat(43)
const other = 'B'.repeat(43)
const env = (status: string, at: number, t = 'freecord.presence.v1') =>
  JSON.stringify({ t, s: 1, p: { status, at } })
const doc = (rows: any[]) => ({ p: {}, rows })

test('parsePresence accepts only a fresh Online row signed by the owner', () => {
  const now = 1_700_000_000_000
  const fresh = doc([{ who: owner, id: 'presence', op: 'set', rev: 5, sig: 'a', data: env('Online', now - 1000) }])
  assert.deepEqual(parsePresence(owner, fresh, now), { status: 'Online', at: now - 1000, online: true })
  assert.equal(parsePresence(owner, fresh, now + 95_000)?.online, false)
  assert.equal(
    parsePresence(owner, doc([{ who: owner, id: 'presence', op: 'set', rev: 5, sig: 'a', data: env('Invisible', now) }]), now)
      ?.online,
    false,
  )
  assert.equal(
    parsePresence(owner, doc([{ who: other, id: 'presence', op: 'set', rev: 5, sig: 'a', data: env('Online', now) }]), now),
    null,
  )
  assert.equal(
    parsePresence(owner, doc([{ who: owner, id: 'presence', op: 'set', rev: 5, sig: 'a', data: env('Online', now, 'other.v1') }]), now),
    null,
  )
  assert.equal(
    parsePresence(owner, doc([{ who: owner, id: 'presence', op: 'set', rev: 5, sig: 'a', data: '{bad' }]), now),
    null,
  )
})

test('parsePresence keeps the newest row by rev then signature', () => {
  const now = 1_700_000_000_000
  const rows = [
    { who: owner, id: 'presence', op: 'set', rev: 1, sig: 'a', data: env('Online', now) },
    { who: owner, id: 'presence', op: 'set', rev: 2, sig: 'a', data: env('Invisible', now) },
  ]
  assert.equal(parsePresence(owner, doc(rows), now)?.status, 'Invisible')
})

test('presenceMap reads friend scopes and caches missing contracts', async () => {
  const now = Date.now()
  let reads = 0
  const host: any = {
    missingPeek: new Map(),
    async mailboxPeek(s: any) {
      reads++
      if (s[1] === owner)
        return doc([{ who: owner, id: 'presence', op: 'set', rev: 1, sig: 'a', data: env('Online', now) }])
      return null
    },
  }
  const first = await presenceMap(host, [owner, other, 'bad key'])
  assert.equal(first.get(owner), true)
  assert.equal(first.get(other), false)
  assert.equal(first.has('bad key'), false)
  assert.equal(reads, 2)
  await presenceMap(host, [other])
  assert.equal(reads, 2)
  assert.ok((host.missingPeek.get(presenceScope(other).join('/')) || 0) > Date.now())
})
