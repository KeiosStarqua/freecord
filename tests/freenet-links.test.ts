import test from 'node:test'
import assert from 'node:assert/strict'
import { beautifyFreenetLabel, resolveFreenetUrl } from '../apps/web/src/freenet-links.ts'

const ID = '8CxZ1CvAiktBLzFFj3Qv14pxgkMcGfE1kGoGHTwodX68'
const OTHER = 'raAqMhMG7KUpXBU2SxgCQ3Vh4PYjttxdSWd9ftV7RLv'

test('Freenet web-contract URLs resolve to the reader node', () => {
  const cases: [string, string][] = [
    [`http://freenet.localhost/v1/contract/web/${ID}`, `/v1/contract/web/${ID}`],
    [`http://freenet.localhost/v1/contract/web/${ID}/`, `/v1/contract/web/${ID}/`],
    [`http://freenet.localhost/v1/contract/web/${ID}/#join=FC2.abc`, `/v1/contract/web/${ID}/#join=FC2.abc`],
    [`http://127.0.0.1:7509/v1/contract/web/${ID}/a?x=1#y`, `/v1/contract/web/${ID}/a?x=1#y`],
    [`https://gw.example/v1/contract/web/${ID}`, `/v1/contract/web/${ID}`],
    [`https://gw.example/v2/contract/web/${ID}/`, `/v2/contract/web/${ID}/`],
    [`//gw.example/v1/contract/web/${ID}/`, `/v1/contract/web/${ID}/`],
  ]
  for (const [url, want] of cases) assert.equal(resolveFreenetUrl(url), want, url)
})

test('Freenet share links resolve to the reader node', () => {
  assert.equal(resolveFreenetUrl(`https://freenet.org/open#${ID}/?join=FC2.abc`), `/v1/contract/web/${ID}/?join=FC2.abc`)
  assert.equal(resolveFreenetUrl(`HTTPS://FREENET.ORG/open/#${ID}`), `/v1/contract/web/${ID}`)
  assert.equal(resolveFreenetUrl(`freenet:${ID}/x`), `/v1/contract/web/${ID}/x`)
  assert.equal(resolveFreenetUrl(`Freenet://${ID}/x`), `/v1/contract/web/${ID}/x`)
})

test('Pasted gateway URLs get a short freenet label', () => {
  assert.equal(beautifyFreenetLabel(`http://freenet.localhost/v1/contract/web/${ID}`), 'freenet:8CxZ1CvA')
  assert.equal(beautifyFreenetLabel(`http://freenet.localhost/v1/contract/web/${ID}/`), 'freenet:8CxZ1CvA')
  assert.equal(beautifyFreenetLabel(`http://freenet.localhost/v1/contract/web/${ID}/#join=FC2.abc`), 'freenet:8CxZ1CvA/#join=FC2.abc')
  assert.equal(beautifyFreenetLabel(`https://gw.example/v2/contract/web/${ID}/x?y=1`), 'freenet:8CxZ1CvA/x?y=1')
  assert.equal(beautifyFreenetLabel(`https://freenet.org/open#${ID}/`), null)
  assert.equal(beautifyFreenetLabel(`freenet:${ID}/`), null)
  assert.equal(beautifyFreenetLabel(`http://freenet.localhost/v1/contract/web/${ID}/${OTHER}`), null)
})

test('unsafe or non-Freenet URLs are left alone', () => {
  for (const url of [
    `http://freenet.localhost/v1/contract/web/${ID}/../../v1/peer`,
    `http://freenet.localhost/v1/contract/web/${ID}/%2e%2e/x`,
    `http://freenet.localhost/v1/contract/web/${ID}O`,
    `http://freenet.localhost/v1/contract/web/${OTHER.slice(0, 42)}/`,
    `http://freenet.localhost/v1/contract/web/${ID}\\x`,
    `http://freenet.localhost/v1/peer/diagnostics`,
    `https://freenet.org/open?x=1#${ID}`,
    `https://freenet.org/open#`,
    `https://freenet.org/other/open#${ID}`,
    `freenet:/${ID}`,
    `javascript:alert(1)`,
  ]) {
    assert.equal(resolveFreenetUrl(url), null, url)
  }
})
