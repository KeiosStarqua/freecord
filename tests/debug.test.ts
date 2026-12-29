import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDebugInfo } from '../apps/web/src/debug.ts'

const snapshot = {
  owner: 'ownerKey',
  self: 'selfKey',
  space: {
    name: 'Debug room',
    v: 7,
    openJoin: false,
    channels: [
      { id: 'general', name: 'General', type: 'text', pages: ['legacyPage1'] },
      { id: 'dev', name: 'Dev', type: 'text', paged: true, pages: [] },
    ],
  },
  config: { epoch: 3, privacy_mode: 'Private', max_recent_messages: 500, max_message_size: 64000 },
  topics: [
    { kind: 'guild', slot: 'main', key: 'K-guild', rows: 1, version: 12 },
    { kind: 'chat', slot: 'general', key: 'K-chat-legacy', rows: 30, version: 4 },
    { kind: 'chat', slot: 'legacyPage1', key: 'K-chat-legacy-page', rows: 5, version: 3 },
    { kind: 'activity', slot: 'general', key: 'K-act-general', rows: 2, version: 1 },
    { kind: 'chat', slot: 'v3p-0-dev', key: 'K-v3p0-dev', rows: 20, version: 6 },
    { kind: 'journal', slot: 'v3j-0-dev', key: 'K-v3j0-dev', rows: 10, version: 2 },
    { kind: 'journal', slot: 'v3j-1-dev', key: 'K-v3j1-dev', rows: 3, version: 8 },
    { kind: 'files', slot: 'dev', key: 'K-files-dev', rows: 1, version: 5 },
    // duplicate topic entries must not double-count contracts
    { kind: 'guild', slot: 'main', key: 'K-guild', rows: 1, version: 12 },
  ],
  messages: [
    { source: 'chat', physical: 'general', slot: 'general', timestamp: '2026-01-01T00:00:00.000Z' },
    { source: 'chat', physical: 'legacyPage1', slot: 'general', timestamp: '2026-01-01T00:01:00.000Z' },
    { source: 'chat', physical: 'v3p-0-dev', slot: 'dev', timestamp: '2026-01-01T00:02:00.000Z' },
    { source: 'chat', physical: 'v3p-0-dev', slot: 'dev', timestamp: '2026-01-01T00:03:00.000Z' },
    { source: 'chat', physical: 'journal', slot: 'dev', timestamp: '2026-01-01T00:04:00.000Z' },
    { source: 'files', physical: 'dev', slot: 'dev', timestamp: '2026-01-01T00:05:00.000Z' },
  ],
}

test('debug info projects community, channel and message contract metadata', () => {
  const info = buildDebugInfo(snapshot, { build: 'abc123', capturedAt: 'now', activeChannel: 'dev' })
  assert.equal(info.build, 'abc123')
  assert.equal(info.capturedAt, 'now')
  assert.equal(info.activeChannel, 'dev')
  assert.deepEqual(info.community, {
    name: 'Debug room',
    ownerKey: 'ownerKey',
    layoutVersion: 7,
    epoch: 3,
    privacy: 'Private',
    openJoin: false,
    historyBudget: 500,
    maxMessageSize: 64000,
    selfKey: 'selfKey',
    loadedRecords: 6,
  })
  assert.deepEqual(
    info.communityContracts.map((c) => [c.kind, c.role, c.version, c.rows]),
    [['guild', 'Community layout', 12, 1]],
  )

  const general = info.channels.find((c) => c.id === 'general')!
  assert.equal(general.mode, 'Legacy index')
  assert.equal(general.legacyPages, 1)
  assert.equal(general.loadedRecords, 2)
  assert.deepEqual(
    general.contracts.map((c) => [c.kind, c.role, c.version]),
    [
      ['activity', 'Activity & head hints · legacy index', 1],
      ['chat', 'Chat · legacy index', 4],
      ['chat', 'Chat · legacy page', 3],
    ],
  )

  const dev = info.channels.find((c) => c.id === 'dev')!
  assert.equal(dev.mode, 'v3 pages')
  assert.equal(dev.paged, true)
  assert.deepEqual(dev.journalSegments, ['0', '1'])
  assert.equal(dev.loadedRecords, 4)
  assert.deepEqual(
    dev.contracts.map((c) => [c.kind, c.role, c.key, c.version]),
    [
      ['chat', 'Chat · page 0 (v3)', 'K-v3p0-dev', 6],
      ['files', 'Files · legacy index', 'K-files-dev', 5],
      ['journal', 'Journal segment 0', 'K-v3j0-dev', 2],
      ['journal', 'Journal segment 1', 'K-v3j1-dev', 8],
    ],
  )

  const groups = info.messageGroups.map((g) => ({
    source: g.source,
    slot: g.slot,
    contract: g.contract,
    version: g.version,
    messages: g.messages,
  }))
  assert.deepEqual(
    groups.sort((a, b) => a.contract.localeCompare(b.contract)),
    [
      { source: 'chat', slot: 'general', contract: 'K-chat-legacy', version: 4, messages: 1 },
      { source: 'chat', slot: 'legacyPage1', contract: 'K-chat-legacy-page', version: 3, messages: 1 },
      { source: 'files', slot: 'dev', contract: 'K-files-dev', version: 5, messages: 1 },
      { source: 'chat', slot: 'v3j-1-dev', contract: 'K-v3j1-dev', version: 8, messages: 1 },
      { source: 'chat', slot: 'v3p-0-dev', contract: 'K-v3p0-dev', version: 6, messages: 2 },
    ],
  )
})

test('debug info handles missing snapshot data', () => {
  const info = buildDebugInfo(null, { build: 'dev', activeChannel: 'dev' })
  assert.equal(info.build, 'dev')
  assert.equal(info.activeChannel, 'dev')
  assert.equal(info.community, null)
  assert.deepEqual(info.channels, [])
  assert.deepEqual(info.messageGroups, [])
  assert.deepEqual(info.communityContracts, [])
})
