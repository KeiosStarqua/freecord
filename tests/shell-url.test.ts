import test from 'node:test'
import assert from 'node:assert/strict'
import { consumeIncomingUrl, stripGatewayParams } from '../apps/web/src/shell-url.ts'
import { buildShellHash, parseShellHash } from '../packages/transport/src/shell-hash.ts'
import { parseRoute, routePath } from '../apps/web/src/app/route.ts'

test('stripGatewayParams drops gateway-only query params and keeps app state', () => {
  assert.equal(stripGatewayParams('/web/site/?__sandbox=1'), '/web/site/')
  assert.equal(
    stripGatewayParams('/web/site/?x=1&__sandbox=1&authToken=t#vault=k.abc'),
    '/web/site/?x=1#vault=k.abc',
  )
  assert.equal(stripGatewayParams('/web/site/#join=FC2.x'), '/web/site/#join=FC2.x')
})

test('consumeIncomingUrl reads invite query params and preserves vault hash', () => {
  assert.deepEqual(consumeIncomingUrl('/web/site/', '?join=FC2.abc&__sandbox=1', '#vault=k.tok'), {
    invite: 'FC2.abc',
    href: '/web/site/#vault=k.tok',
  })
  assert.deepEqual(consumeIncomingUrl('/web/site/', '?invitation=FC2.old', ''), {
    invite: 'FC2.old',
    href: '/web/site/',
  })
  assert.deepEqual(consumeIncomingUrl('/web/site/', '?join=FC2.new&invitation=FC2.old&x=1', ''), {
    invite: 'FC2.new',
    href: '/web/site/?x=1',
  })
})

test('consumeIncomingUrl reads legacy invite hashes and strips bare gateway params', () => {
  assert.deepEqual(consumeIncomingUrl('/web/site/', '', '#join=FC2.abc'), {
    invite: 'FC2.abc',
    href: '/web/site/',
  })
  assert.deepEqual(consumeIncomingUrl('/web/site/', '', '#invite=FC2%2Eabc'), {
    invite: 'FC2.abc',
    href: '/web/site/',
  })
  assert.deepEqual(consumeIncomingUrl('/web/site/', '?__sandbox=1', '#room/channel'), {
    invite: '',
    href: '/web/site/#room/channel',
  })
})

test('shell hash keeps vault token and app route in one fragment', () => {
  assert.deepEqual(parseShellHash('#vault=k.abc'), { vault: '#vault=k.abc', route: '' })
  assert.deepEqual(parseShellHash('#vault=k.abc&r=/dm/uid'), { vault: '#vault=k.abc', route: '/dm/uid' })
  assert.deepEqual(parseShellHash('#vault=k.abc&r=/about'), { vault: '#vault=k.abc', route: '/about' })
  assert.deepEqual(parseShellHash('#/discover'), { vault: '', route: '/discover' })
  assert.deepEqual(parseShellHash('#join=FC2.x'), { vault: '', route: '' })
  assert.equal(buildShellHash('#vault=k.abc', '/'), '#vault=k.abc')
  assert.equal(buildShellHash('#vault=k.abc', '/dm/uid'), '#vault=k.abc&r=/dm/uid')
  assert.equal(buildShellHash('#vault=k.abc', '/about'), '#vault=k.abc&r=/about')
  assert.equal(buildShellHash('', '/discover'), '#/discover')
  assert.equal(buildShellHash('', '/'), '')
})

test('community route keeps the selected community in the iframe URL', () => {
  const route = parseRoute('/c/tun27_owner')
  assert.equal(route.room, 'tun27_owner')
  assert.equal(route.home, false)
  assert.equal(routePath(route), '/c/tun27_owner')
  assert.equal(routePath(parseRoute('/')), '/')
  assert.equal(routePath(parseRoute('/dm/u-123')), '/dm/u-123')
  assert.equal(routePath(parseRoute('/discover')), '/discover')
  assert.equal(routePath(parseRoute('/about')), '/about')
  assert.equal(routePath(parseRoute('/settings/access')), '/settings/access')
  assert.equal(parseRoute('/c/a%20b').room, 'a b')
  assert.equal(routePath(parseRoute('/c/a%20b')), '/c/a%20b')
})
