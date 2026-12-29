import test from 'node:test'
import assert from 'node:assert/strict'
import { opRow, row, policy, scope, secret, pub, verify } from '@freecord/crypto'
import { journalSlot, parseJournalSlot } from '@freecord/transport/pagination'

test('v3 operation rows bind the stable channel stream and not a physical page', () => {
  const seed = secret()
  const owner = 'O'.repeat(43)
  const root = scope(owner, 'chat', 'general')
  const p = policy(seed, root, { write: ['*'] })
  const data = JSON.stringify({ k: 'post', c: 'general', text: 'hi' })
  const r = opRow({ seed }, root, p, 'post', 'm1', data, 100, 100)
  assert.equal(r.who, pub(seed))
  assert.equal(r.policy, p.sig)
  assert.equal(
    verify(
      r.who,
      ['op', owner, 'general', p.sig, r.who, 'm1', 'post', 100, 100, data, []],
      r.sig,
    ),
    true,
  )
  // The old page-scope signature domain does not verify this row.
  const page = scope(owner, 'chat', 'v3p-0-general')
  assert.equal(verify(r.who, ['entry', page, p.sig, r.who, 'm1', 'post', 100, 100, data, []], r.sig), false)
  // Same op row is valid on any page of the same channel.
  const other = scope(owner, 'chat', 'v3p-9-general')
  assert.equal(
    verify(r.who, ['op', other[1], parseJournalSlot(journalSlot('general', 0))!.channelId, p.sig, r.who, 'm1', 'post', 100, 100, data, []], r.sig),
    true,
  )
  // Legacy rows still use the old entry domain.
  const old = row({ seed }, page, p, 'post', 'm2', data, 1, 1)
  assert.equal(verify(old.who, ['entry', page, p.sig, old.who, 'm2', 'post', 1, 1, data, []], old.sig), true)
})
