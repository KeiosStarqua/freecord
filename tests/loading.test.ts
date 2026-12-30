import test from 'node:test'
import assert from 'node:assert/strict'
import { withTimeout } from '../apps/web/src/loading.ts'

test('withTimeout resolves when the work finishes first', async () => {
  assert.equal(await withTimeout(Promise.resolve('ok'), 1000, 'timed out'), 'ok')
})

test('withTimeout rejects with the given message when the work hangs', async () => {
  const pending = new Promise<string>(() => {})
  await assert.rejects(withTimeout(pending, 10, 'Timed out loading'), /Timed out loading/)
})

test('withTimeout propagates a rejection from the work', async () => {
  await assert.rejects(withTimeout(Promise.reject(Error('peer error')), 1000, 'timed out'), /peer error/)
})
