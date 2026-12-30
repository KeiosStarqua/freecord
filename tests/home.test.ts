import test from 'node:test'
import assert from 'node:assert/strict'
import { newIncomingMessages, normalizeHome, unreadCount } from '../apps/web/src/features/home/model.ts'

const snapshot = (conversations: unknown[], contacts: unknown[] = []) => ({
  self: { key: 'self-key-0000000000', short: 'self' },
  profile: { display_name: 'Tester', bio: '' },
  contacts,
  conversations,
  requests: { incoming: [], outgoing: [] },
})

test('newIncomingMessages detects only unseen incoming messages and ignores blocked peers', () => {
  const prev = normalizeHome(
    snapshot([
      {
        peer: 'peer-a-0000000000',
        name: 'Alice',
        messages: [{ id: 'old', dir: 'in', text: 'old', t: 1000 }],
      },
    ]),
  )
  const next = normalizeHome(
    snapshot(
      [
        {
          peer: 'peer-a-0000000000',
          name: 'Alice',
          messages: [
            { id: 'old', dir: 'in', text: 'old', t: 1000 },
            { id: 'out', dir: 'out', text: 'mine', t: 2000 },
            { id: 'new', dir: 'in', text: 'hello', t: 3000 },
          ],
        },
        {
          peer: 'peer-b-0000000000',
          name: 'Blocked',
          messages: [{ id: 'blocked-msg', dir: 'in', text: 'spam', t: 4000 }],
        },
      ],
      [{ peer: 'peer-b-0000000000', state: 'blocked', label: '' }],
    ),
  )
  const fresh = newIncomingMessages(prev, next)
  assert.deepEqual(
    fresh.map((x) => [x.peer, x.message.id]),
    [['peer-a-0000000000', 'new']],
  )
  assert.equal(unreadCount(next.conversations[0], 1500), 1)
})

test('normalizeHome exposes g-snapshot contact online presence', () => {
  const view = normalizeHome(
    snapshot([], [
      { peer: 'peer-a-000000000000', state: 'friend', label: '', online: true },
      { peer: 'peer-b-000000000000', state: 'friend', label: '', online: 'yes' },
    ]),
  )
  assert.deepEqual(
    view.contacts.map((c) => c.online),
    [true, false],
  )
})

test('normalizeHome keeps valid read markers from g-snapshot', () => {
  const view = normalizeHome({
    ...snapshot([]),
    read: {
      'peer-a-0000000000': 1700000000000,
      'bad key': 5,
      'peer-b-0000000000': 'nope',
      'peer-c-0000000000': -1,
    },
  })
  assert.deepEqual(view.read, { 'peer-a-0000000000': 1700000000000 })
})
