import test from 'node:test'
import assert from 'node:assert/strict'
import { FreenetMediaTransport } from '../../packages/media/src/transport.ts'
import { MediaError } from '../../packages/media/src/errors.ts'
import { WASM_CODE_HASH, makeObject } from '../../packages/media/src/protocol.ts'

const wasm = new Uint8Array([1])
const obj = makeObject(1, new TextEncoder().encode('ferry-immutable-object'))

test('putImmutable PUTs new objects without a slow pre-GET', async () => {
  const calls: string[] = []
  const client = {
    async put() {
      calls.push('put')
      return { key: { bytes: () => obj.ref.key } }
    },
    async get() {
      calls.push('get')
      throw Error('not found')
    },
  }
  const transport = new FreenetMediaTransport({ client, wasm, wasmHash: WASM_CODE_HASH, timeoutMs: 50 })
  const out = await transport.putImmutable(obj.ref, obj.params, obj.state)
  assert.deepEqual(calls, ['put'])
  assert.equal(out.idempotent, false)
})

test('putImmutable treats a timed-out duplicate PUT as success when state is already stored', async () => {
  const calls: string[] = []
  const client = {
    ws: { readyState: 1, close() {} },
    put() {
      calls.push('put')
      return new Promise(() => {})
    },
    async get() {
      calls.push('get')
      return { state: obj.state }
    },
  }
  const transport = new FreenetMediaTransport({
    client,
    connect: async () => client,
    wasm,
    wasmHash: WASM_CODE_HASH,
    timeoutMs: 20,
  })
  const out = await transport.putImmutable(obj.ref, obj.params, obj.state)
  assert.deepEqual(calls, ['put', 'get'])
  assert.equal(out.idempotent, true)
})

test('putImmutable still reports TIMEOUT when the PUT timed out and the object is not stored', async () => {
  const calls: string[] = []
  const client = {
    put() {
      calls.push('put')
      return new Promise(() => {})
    },
    async get() {
      calls.push('get')
      throw Error('not found')
    },
  }
  const transport = new FreenetMediaTransport({
    client,
    connect: async () => client,
    wasm,
    wasmHash: WASM_CODE_HASH,
    timeoutMs: 20,
  })
  await assert.rejects(
    () => transport.putImmutable(obj.ref, obj.params, obj.state),
    (e: unknown) => e instanceof MediaError && e.code === 'TIMEOUT',
  )
  assert.deepEqual(calls, ['put', 'get'])
})

test('rawClient reconnects when the cached websocket is closed', async () => {
  let connects = 0
  const fresh = {
    async put() {
      return { key: { bytes: () => obj.ref.key } }
    },
  }
  const stale = {
    ws: { readyState: 3, close() {} },
    async put() {
      throw Error('stale socket used')
    },
  }
  const transport = new FreenetMediaTransport({
    client: stale as any,
    connect: async () => {
      connects++
      return fresh as any
    },
    wasm,
    wasmHash: WASM_CODE_HASH,
    timeoutMs: 50,
  })
  await transport.putImmutable(obj.ref, obj.params, obj.state)
  assert.equal(connects, 1)
})
