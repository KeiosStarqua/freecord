import test from 'node:test'
import assert from 'node:assert/strict'
import { scope } from '@freecord/crypto'
import { Native } from '../packages/transport/src/native.ts'
import { PreserveDelegate } from '../packages/transport/src/preserve.ts'

const ROOM = 'O'.repeat(43)
const ROOM2 = 'P'.repeat(43)
const enc = new TextEncoder()

const layout = () => ({
  k: 'space',
  v: 1,
  channels: [
    { id: 'general', name: 'General', type: 'text' },
    { id: 'dev', name: 'Dev', type: 'text' },
  ],
})

function makeHost(opts: { preserveWasm?: Uint8Array | null; store?: any; data?: Map<string, Uint8Array> } = {}) {
  const saved: { value: any } = { value: opts.store ?? { [ROOM]: { seed: 'S'.repeat(43), nick: 'A' }, [ROOM2]: { seed: 'T'.repeat(43), nick: 'B' } } }
  const n = new Native({
    wasm: new Uint8Array(8),
    url: 'ws://127.0.0.1:1',
    store: { load: () => saved.value, save: (v: any) => (saved.value = JSON.parse(JSON.stringify(v))) },
    preserveWasm: opts.preserveWasm === undefined ? new Uint8Array([1, 2, 3]) : opts.preserveWasm,
  })
  n.users[ROOM] ||= { seed: 'S'.repeat(43), nick: 'A' }
  n.users[ROOM2] ||= { seed: 'T'.repeat(43), nick: 'B' }
  n.layout = async () => layout() as any

  const data = opts.data ?? new Map<string, Uint8Array>()
  const ids = new Map<string, string>()
  let auto = true
  let next = 0
  const keyOf = (s: readonly string[]) => s.join('/')
  const idFor = (s: readonly string[]) => {
    const k = keyOf(s)
    if (!ids.has(k)) ids.set(k, 'id' + ++next + 'x'.repeat(38))
    return ids.get(k)!
  }
  const calls: any[] = []
  let delegateScopes: string[] = []
  const fakeDelegate = {
    async getScopes() {
      return [...delegateScopes]
    },
    async setScopes(scopes: string[]) {
      calls.push(['set', [...scopes]])
      delegateScopes = [...scopes]
    },
    async clear() {
      calls.push(['clear'])
      delegateScopes = []
    },
  }
  n.preserveDelegate = fakeDelegate
  n.net = {
    session: {},
    describe: (s: any) => ({ id: idFor(s) }),
    peek: async (s: any) => {
      const k = keyOf(s)
      if (data.has(k)) return data.get(k)
      if (!auto) return null
      const bytes = enc.encode('state:' + k)
      data.set(k, bytes)
      return bytes
    },
    put: async (s: any, bytes: Uint8Array) => {
      data.set(keyOf(s), new Uint8Array(bytes))
    },
    create: async (s: any, doc: any) => {
      data.set(keyOf(s), enc.encode(JSON.stringify(doc)))
    },
    update: async (s: any, delta: any) => {
      const k = keyOf(s)
      const cur = data.has(k) ? JSON.parse(new TextDecoder().decode(data.get(k)!)) : null
      const rows = cur && Array.isArray(cur.rows) ? [...cur.rows] : []
      for (const r of delta.rows || []) {
        const i = rows.findIndex((x: any) => x.who === r.who && x.id === r.id)
        if (i >= 0) rows[i] = r
        else rows.push(r)
      }
      data.set(k, enc.encode(JSON.stringify({ p: delta.p || cur?.p, rows })))
    },
    read: async () => {
      throw Error('contract not found')
    },
    close() {},
  } as any
  return {
    n,
    saved,
    data,
    calls,
    fakeDelegate,
    idFor,
    freeze() {
      auto = false
    },
    delegateScopes: () => delegateScopes,
  }
}

test('preserve-enable with selected channels backs up main + selected scopes and registers their ids', async () => {
  const h = makeHost()
  const status = await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['dev'])
  assert.equal(status.room, ROOM)
  assert.equal(status.enabled, true)
  assert.deepEqual(status.channels, ['dev'])
  assert.equal(typeof status.updated_at, 'number')
  assert.equal(status.last_check, null)
  assert.equal(status.delegate, true)
  const items = h.n.retention[ROOM].items
  const has = (kind: string, slot: string) => items.some((i: any) => i.scope[2] === kind && i.scope[3] === slot)
  assert.ok(has('guild', 'main'))
  assert.ok(has('chat', 'dev'))
  assert.ok(has('files', 'dev'))
  assert.ok(!has('chat', 'general'))
  assert.ok(!has('files', 'general'))

  const expected = [scope(ROOM, 'guild'), scope(ROOM, 'chat', 'dev'), scope(ROOM, 'files', 'dev')].map((s) => h.idFor(s))
  for (const id of expected) assert.ok(status.delegate_scopes.includes(id))
  assert.deepEqual(status.delegate_scopes, [...status.delegate_scopes].sort())
  assert.equal(new Set(status.delegate_scopes).size, status.delegate_scopes.length)
  assert.deepEqual(h.delegateScopes(), status.delegate_scopes)

  // Persisted under _preserve/_retention and excluded from users on reload.
  assert.ok(h.saved.value._preserve[ROOM])
  assert.ok(h.saved.value._retention[ROOM])
  const reloaded = new Native({
    wasm: new Uint8Array(8),
    url: 'ws://127.0.0.1:1',
    store: { load: () => h.saved.value, save() {} },
  })
  assert.equal(reloaded.users._preserve, undefined)
  assert.equal(reloaded.users._retention, undefined)
  assert.equal(reloaded.preserve[ROOM].enabled, true)
  assert.equal(reloaded.users[ROOM].seed, 'S'.repeat(43))
})

test('preserve-enable empty/omitted channels selects all channels with channels=null', async () => {
  const h = makeHost()
  const status = await h.n.preserveEnable(ROOM, h.n.users[ROOM], [])
  assert.equal(status.enabled, true)
  assert.equal(status.channels, null)
  const items = h.n.retention[ROOM].items
  assert.ok(items.some((i: any) => i.scope[2] === 'chat' && i.scope[3] === 'general'))
  assert.ok(items.some((i: any) => i.scope[2] === 'chat' && i.scope[3] === 'dev'))

  const h2 = makeHost()
  const status2 = await h2.n.preserveEnable(ROOM, h2.n.users[ROOM])
  assert.equal(status2.channels, null)
  assert.ok(h2.n.retention[ROOM].items.some((i: any) => i.scope[2] === 'chat' && i.scope[3] === 'general'))
})

test('re-enabling replaces the channel selection and manifest', async () => {
  const h = makeHost()
  await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['dev'])
  const status = await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['general'])
  assert.deepEqual(status.channels, ['general'])
  const items = h.n.retention[ROOM].items
  assert.ok(items.some((i: any) => i.scope[2] === 'chat' && i.scope[3] === 'general'))
  assert.ok(!items.some((i: any) => i.scope[2] === 'chat' && i.scope[3] === 'dev'))
  const scopes = h.delegateScopes()
  assert.ok(scopes.includes(h.idFor(scope(ROOM, 'chat', 'general'))))
  assert.ok(!scopes.includes(h.idFor(scope(ROOM, 'chat', 'dev'))))
})

test('delegate receives the union of all enabled rooms and clear when none remain', async () => {
  const h = makeHost()
  const s1 = await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['dev'])
  const s2 = await h.n.preserveEnable(ROOM2, h.n.users[ROOM2], ['general'])
  assert.ok(h.delegateScopes().includes(h.idFor(scope(ROOM, 'chat', 'dev'))))
  assert.ok(h.delegateScopes().includes(h.idFor(scope(ROOM2, 'chat', 'general'))))
  assert.equal(h.calls.at(-1)[0], 'set')
  assert.equal(s2.delegate, true)
  assert.equal(s1.enabled, true)

  const off = await h.n.preserveDisable(ROOM)
  assert.equal(off.enabled, false)
  assert.equal(off.channels, null)
  assert.equal(off.updated_at, null)
  assert.equal(off.last_check, null)
  assert.equal(h.n.preserve[ROOM], undefined)
  assert.equal(h.n.retention[ROOM], undefined)
  assert.ok(!h.delegateScopes().includes(h.idFor(scope(ROOM, 'chat', 'dev'))))
  assert.ok(h.delegateScopes().includes(h.idFor(scope(ROOM2, 'chat', 'general'))))

  const off2 = await h.n.preserveDisable(ROOM2)
  assert.equal(off2.enabled, false)
  assert.deepEqual(off2.delegate_scopes, [])
  assert.equal(h.calls.at(-1)[0], 'clear')
})

test('preserve-refresh verifies, repairs missing contracts, skips changed and records last_check', async () => {
  const h = makeHost()
  await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['dev'])
  h.freeze()
  const missing = scope(ROOM, 'guild')
  const changed = scope(ROOM, 'chat', 'dev')
  const missingKey = missing.join('/')
  const changedKey = changed.join('/')
  const missingBackup = h.data.get(missingKey)!
  h.data.delete(missingKey)
  const newer = enc.encode('newer-state')
  h.data.set(changedKey, newer)

  const out = await h.n.preserveRefresh(ROOM, h.n.users[ROOM])
  assert.equal(out.enabled, true)
  assert.equal(out.delegate, true)
  assert.deepEqual(out.repaired, [missing.join(':')])
  assert.deepEqual(out.skipped_changed, [changed.join(':')])
  assert.deepEqual(out.failed, [])
  assert.equal(out.summary.missing, 1)
  assert.equal(out.summary.changed, 1)
  assert.equal(out.summary.corrupt, 1)
  assert.deepEqual(h.data.get(missingKey), missingBackup, 'missing contract restored from backup')
  assert.deepEqual(h.data.get(changedKey), newer, 'newer state was not overwritten')
  assert.ok(out.status.last_check)
  assert.equal(typeof out.status.last_check.at, 'number')
  assert.equal(out.status.last_check.available, out.summary.available)
  assert.equal(out.status.last_check.missing, 1)
  assert.deepEqual(out.status.last_check.repaired, out.repaired)
  assert.deepEqual(out.status.last_check.skipped_changed, out.skipped_changed)
  assert.equal(out.status.enabled, true)
  assert.equal(h.n.preserve[ROOM].last_check.missing, 1)
  assert.equal(h.calls.at(-1)[0], 'set', 'current scopes re-registered on refresh')
  assert.ok(h.saved.value._preserve[ROOM].last_check)
})

test('preserve-refresh rejects disabled rooms and missing manifests', async () => {
  const h = makeHost()
  await assert.rejects(() => h.n.preserveRefresh(ROOM, h.n.users[ROOM]), /Enable preservation first/)
  await h.n.preserveEnable(ROOM, h.n.users[ROOM])
  delete h.n.retention[ROOM]
  await assert.rejects(() => h.n.preserveRefresh(ROOM, h.n.users[ROOM]), /backup|manifest/i)
})

test('delegate absence or failure is best-effort and never blocks local preservation', async () => {
  const h = makeHost({ preserveWasm: null })
  h.n.preserveDelegate = undefined
  const status = await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['dev'])
  assert.equal(status.enabled, true)
  assert.equal(status.delegate, false)
  assert.deepEqual(status.delegate_scopes, [])
  assert.ok(h.n.retention[ROOM].items.length > 0)

  const h2 = makeHost()
  h2.n.preserveDelegate = {
    async getScopes() {
      throw Error('refused')
    },
    async setScopes() {
      throw Error('refused')
    },
    async clear() {
      throw Error('refused')
    },
  }
  const status2 = await h2.n.preserveEnable(ROOM, h2.n.users[ROOM], ['dev'])
  assert.equal(status2.enabled, true)
  assert.equal(status2.delegate, false)
  assert.deepEqual(status2.delegate_scopes, [])
})

test('channel selection validates input and filters unknown ids when some are valid', async () => {
  const h = makeHost()
  await assert.rejects(() => h.n.preserveEnable(ROOM, h.n.users[ROOM], 'dev' as any), /Invalid channels/)
  await assert.rejects(() => h.n.preserveEnable(ROOM, h.n.users[ROOM], ['nope']), /Unknown channel/)
  await assert.rejects(() => h.n.preserveEnable(ROOM, h.n.users[ROOM], [1] as any), /Invalid channel/)
  const status = await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['nope', 'general'])
  assert.deepEqual(status.channels, ['general'])
})

test('dispatch routes preserve ops and validates the room', async () => {
  const h = makeHost()
  await h.n.preserveEnable(ROOM, h.n.users[ROOM])
  const status = await h.n.call('preserve-status', { room: ROOM })
  assert.equal(status.enabled, true)
  assert.equal(status.room, ROOM)
  await assert.rejects(() => h.n.call('preserve-status', { room: 'X'.repeat(43) }), /Unknown community/)
  await assert.rejects(() => h.n.call('preserve-enable', { room: 'short' }), /Unknown community/)
})

test('preserve-status does not contact/register the delegate until a room is enabled', async () => {
  const h = makeHost()
  let gets = 0
  h.n.preserveDelegate = {
    async getScopes() {
      gets++
      return []
    },
    async setScopes() {},
    async clear() {},
  }
  const status = await h.n.preserveStatus(ROOM)
  assert.equal(status.enabled, false)
  assert.equal(status.delegate, true)
  assert.equal(gets, 0)
  const off = makeHost({ preserveWasm: null })
  off.n.preserveDelegate = undefined
  const statusOff = await off.n.preserveStatus(ROOM)
  assert.equal(statusOff.delegate, false)
})

test('PreserveDelegate speaks the get/set/clear JSON protocol and registers once', async () => {
  const requests: any[] = []
  const replies: any[] = []
  const net = {
    session: {},
    async delegateRequest(req: any) {
      requests.push(req)
      if (req.delegateRequestType === 2) return {}
      const payload = req.delegateRequest.inbound[0].inbound.payload
      const msg = JSON.parse(new TextDecoder().decode(Uint8Array.from(payload)))
      requests.at(-1).msg = msg
      return { values: [{ inbound: { payload: Array.from(enc.encode(JSON.stringify(replies.shift()))) } }] }
    },
  } as any
  const d = new PreserveDelegate(net, new Uint8Array([9, 9, 9]))
  assert.equal(d.timeout, 8000)

  replies.push({ ok: true, scopes: ['abc'] })
  assert.deepEqual(await d.getScopes(), ['abc'])
  assert.deepEqual(requests.at(-1).msg, { op: 'get' })
  assert.equal(requests.filter((r) => r.delegateRequestType === 2).length, 1)

  replies.push({ ok: true })
  await d.setScopes(['abc', 'def'])
  assert.deepEqual(requests.at(-1).msg, { op: 'set', scopes: ['abc', 'def'] })
  replies.push({ ok: true })
  await d.clear()
  assert.deepEqual(requests.at(-1).msg, { op: 'clear' })
  assert.equal(requests.filter((r) => r.delegateRequestType === 2).length, 1, 'registered once per session')

  replies.push({ ok: false, error: 'size' })
  await assert.rejects(() => d.setScopes([]), /Preserve delegate refused: size/)
  replies.push({ ok: true, scopes: 'bad' })
  await assert.rejects(() => d.getScopes(), /invalid reply/)
})

test('preserve opt-in survives reload with an empty local store and keeps delegate ids', async () => {
  const h = makeHost()
  await h.n.preserveEnable(ROOM, h.n.users[ROOM], ['dev'])
  assert.ok(h.saved.value.global?.seed, 'global identity seed persisted')
  const savedGlobal = h.saved.value.global
  const users = { [ROOM]: { seed: 'S'.repeat(43), nick: 'A' }, [ROOM2]: { seed: 'T'.repeat(43), nick: 'B' }, global: savedGlobal }

  // Website container reload: fresh in-memory store, node contracts still there.
  const h2 = makeHost({ data: h.data, store: structuredClone(users) })
  const status = await h2.n.preserveStatus(ROOM)
  assert.equal(status.enabled, true)
  assert.deepEqual(status.channels, ['dev'])
  assert.equal(h2.n.preserve[ROOM].enabled, true)
  assert.equal(h2.n.retention[ROOM], undefined)

  // Enabling another room re-registers both rooms from persisted state.
  await h2.n.preserveEnable(ROOM2, h2.n.users[ROOM2], ['general'])
  assert.ok(h2.delegateScopes().includes(h2.idFor(scope(ROOM, 'chat', 'dev'))))
  assert.ok(h2.delegateScopes().includes(h2.idFor(scope(ROOM2, 'chat', 'general'))))

  // Disabling persists as well.
  await h2.n.preserveDisable(ROOM)
  const h3 = makeHost({ data: h.data, store: structuredClone(users) })
  const off = await h3.n.preserveStatus(ROOM)
  assert.equal(off.enabled, false)
})
