import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pageSlot,
  parsePageSlot,
  parsePage,
  formatPage,
  nextPage,
  headRecord,
  parseHeadRecord,
  mergeHeadHints,
  journalSlot,
  parseJournalSlot,
  journalHeadRecord,
  parseJournalHeadRecord,
} from '../packages/transport/src/pagination.ts'

test('page slots are deterministic, canonical and round-trip', () => {
  assert.equal(pageSlot('general', 0), 'v3p-0-general')
  assert.equal(pageSlot('general', 42), 'v3p-42-general')
  assert.equal(pageSlot('my-channel_2', '1000'), 'v3p-1000-my-channel_2')
  assert.deepEqual(parsePageSlot('v3p-42-general'), { channelId: 'general', page: '42' })
  assert.deepEqual(parsePageSlot(pageSlot('a-b_c', 7)), { channelId: 'a-b_c', page: '7' })
  // Leading zeros, signs, overflow, non-canonical or foreign slots are rejected.
  assert.equal(parsePageSlot('v3p-01-general'), null)
  assert.equal(parsePageSlot('v3p--1-general'), null)
  assert.equal(parsePageSlot('v3p-1-'), null)
  assert.equal(parsePageSlot('general'), null)
  assert.throws(() => pageSlot('general', -1))
  assert.throws(() => pageSlot('bad id', 0))
  assert.equal(formatPage((1n << 64n) - 1n), '18446744073709551615')
  assert.throws(() => formatPage(1n << 64n))
  assert.throws(() => nextPage((1n << 64n) - 1n))
  assert.equal(nextPage('41'), '42')
  assert.equal(parsePage('18446744073709551615') !== null, true)
  assert.equal(parsePage('18446744073709551616'), null)
})

test('head records validate strictly and merge by page hint then signature', () => {
  assert.deepEqual(headRecord('general', 3), { k: 'pagination', channel: 'general', tailHint: '3' })
  assert.deepEqual(parseHeadRecord(headRecord('general', '3'), 'general'), {
    channel: 'general',
    tailHint: '3',
  })
  assert.equal(parseHeadRecord(headRecord('general', 3), 'other'), null)
  assert.equal(parseHeadRecord({ k: 'pagination', channel: 'general', tailHint: '03' }, 'general'), null)
  assert.equal(parseHeadRecord({ k: 'pagination', channel: 'general', tailHint: '1', extra: true }, 'general'), null)
  const rows = [
    { who: 'a', sig: 'sig-b', tailHint: '5' },
    { who: 'b', sig: 'sig-c', tailHint: '2' },
    { who: 'c', sig: 'sig-a', tailHint: '5' },
    { who: 'd', sig: 'sig-z', tailHint: '05' }, // invalid, ignored
  ]
  const forward = mergeHeadHints(rows)
  const reverse = mergeHeadHints([...rows].reverse())
  assert.deepEqual(forward, { who: 'a', sig: 'sig-b', tailHint: '5' })
  assert.deepEqual(reverse, forward)
  assert.equal(mergeHeadHints([]), null)
})

test('journal slots and hints are deterministic and canonical', () => {
  assert.equal(journalSlot('general', 0), 'v3j-0-general')
  assert.equal(journalSlot('general', 12), 'v3j-12-general')
  assert.deepEqual(parseJournalSlot('v3j-12-general'), { channelId: 'general', segment: '12' })
  assert.equal(parseJournalSlot('v3j-01-general'), null)
  assert.equal(parseJournalSlot('v3p-1-general'), null)
  assert.equal(parseJournalSlot('v3j--1-general'), null)
  assert.deepEqual(parseJournalHeadRecord(journalHeadRecord('general', '2'), 'general'), {
    channel: 'general',
    tailHint: '2',
  })
  assert.equal(
    parseJournalHeadRecord({ k: 'journal', channel: 'general', tailHint: '2', extra: 1 }, 'general'),
    null,
  )
  assert.equal(parseJournalHeadRecord(journalHeadRecord('general', 1), 'other'), null)
})
