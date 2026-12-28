// Real-node integration: private community + DM FreeMedia attachments through
// the native client, verifying small River records, one row per attachment,
// hiding of private metadata in raw contract state, and cross-user download.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { peer } from '../../tools/lab/peer.mjs'
import { seed } from '../../tools/lab/seed.mjs'
import { scope } from '@freecord/crypto'
import { pack, unpack } from '@freecord/web/model'
import {
  FreeMedia,
  FreenetMediaTransport,
  openFreenetWs,
  WASM_CODE_HASH,
  b64uEncode,
  bytesToHex,
  decodeReference,
} from '../../packages/media/src/index.ts'

const port = Number(process.env.TEST_MEDIA_PEER_PORT || 18791)
const dir = mkdtempSync(join(tmpdir(), 'freecord-media-native-'))
const wasm = new Uint8Array(readFileSync(fileURLToPath(new URL('../../packages/contract-artifacts/dist/freecord-media-object.wasm', import.meta.url))))
let node
try {
  node = await peer(dir, port)
  const profiles = await seed(dir, port)
  const kai = profiles[0]
  const mira = profiles[1]
  const kaiRooms = await kai.rooms()
  const room = kaiRooms.find((r) => r.name === 'Orbit Studio').owner_key
  const snapBefore = await kai.call('snapshot', { room })
  if (snapBefore.config.privacy_mode !== 'Private') throw Error('expected seeded private community')
  const kaiMe = snapBefore.me.verifying_key
  const miraMe = (await mira.call('snapshot', { room })).me.verifying_key

  const transport = (client) =>
    new FreenetMediaTransport({
      wasm,
      wasmHash: WASM_CODE_HASH,
      connect: () => openFreenetWs('ws://127.0.0.1:' + port + '/v1/contract/command'),
      timeoutMs: 45_000,
    })
  const fmKai = new FreeMedia({ transport: transport(kai), retryAttempts: 2, retryBaseMs: 150 })
  const fmMira = new FreeMedia({ transport: transport(mira), retryAttempts: 2, retryBaseMs: 150 })
  const rawChat = async () => {
    const doc = await kai.net.fetch(scope(room, 'chat', 'general'))
    return new TextDecoder().decode(new Uint8Array(doc))
  }
  const rawBefore = await rawChat()

  // Private community channel attachment (2-byte over old 512 KiB limit would be
  // large; use 600 KiB to exercise multipart replacement and multiple stripes).
  const bytes = new Uint8Array(600_000)
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 13 + 5) & 0xff
  const ctx = {
    mode: 'private',
    conversationId: `room:${room}|channel:general`,
    authorId: kaiMe,
    epoch: snapBefore.config.epoch ?? 0,
  }
  const job = await fmKai.prepare(
    { name: 'dm-secret-room.bin', mime: 'application/octet-stream', bytes },
    ctx,
  )
  const ref = await fmKai.upload(job.jobId)
  const serialized = JSON.stringify(ref)
  if (serialized.length > 4096) throw Error('reference too large')
  const sent = await kai.call('send', {
    room,
    text: pack({ k: 'post', c: 'general', text: 'attachment', media: ref }),
  })
  const rawAfter = await rawChat()
  for (const needle of ['dm-secret-room.bin', 'fm-aesgcm-v1', b64uEncode(job.descriptor.dek)]) {
    if (rawAfter.includes(needle)) throw Error('private plaintext leaked into raw contract rows: ' + needle)
  }
  const rowDelta = await rowCount(rawAfter) - await rowCount(rawBefore)
  if (rowDelta !== 1) throw Error('expected exactly one new River row, got ' + rowDelta)
  console.log('✓ private channel: one River row delta, reference bytes', serialized.length, 'no part rows/plaintext in raw contract state')

  let post = null
  for (let i = 0; i < 40 && !post; i++) {
    const snapAfter = await mira.call('snapshot', { room })
    post = snapAfter.messages.map((m) => ({ m, o: unpack(m.content) })).find((x) => x.m.message_id === sent.message_id)
    if (!post) await sleep(250)
  }
  if (!post?.o.media) throw Error('recipient snapshot missing media reference')
  const out = await fmMira.download(post.o.media, {
    requireContext: true,
    conversationId: `room:${room}|channel:general`,
    authorId: post.m.author_verifying_key,
  })
  if (bytesToHex(out.bytes) !== bytesToHex(bytes)) throw Error('private channel download mismatch')
  console.log('✓ private channel: recipient retrieved exact 600,000 bytes')

  // DM with media (pairwise-encrypted direct row).
  const dmBytes = new Uint8Array(7000).fill(99)
  const dmCtx = {
    mode: 'private',
    conversationId: `room:${room}|dm:${miraMe}`,
    authorId: kaiMe,
    epoch: 0,
  }
  const dmJob = await fmKai.prepare({ name: 'dm-note.bin', mime: 'application/octet-stream', bytes: dmBytes }, dmCtx)
  const dmRef = await fmKai.upload(dmJob.jobId)
  await kai.call('dm', {
    room,
    target: miraMe,
    text: pack({ k: 'post', c: '@' + miraMe, text: '', media: dmRef }),
  })
  let dmBody = null
  for (let i = 0; i < 40 && !dmBody; i++) {
    const dmSnap = await mira.call('snapshot', { room })
    const thread = dmSnap.inbox.find((t) => t.counterparty === kaiMe)
    dmBody = thread?.messages.map((x) => unpack(x.body)).filter((o) => o.media).at(-1)
    if (!dmBody) await sleep(250)
  }
  if (!dmBody?.media) throw Error('DM media reference missing from recipient inbox')
  const dmOut = await fmMira.download(dmBody.media, {
    requireContext: true,
    conversationId: `room:${room}|dm:${miraMe}`,
    authorId: kaiMe,
  })
  if (bytesToHex(dmOut.bytes) !== bytesToHex(dmBytes)) throw Error('DM download mismatch')
  console.log('✓ DM: pairwise-encrypted attachment retrieved exact', dmBytes.length, 'bytes')
  kai.close()
  mira.close()
} finally {
  node?.kill()
  rmSync(dir, { recursive: true, force: true })
}

async function rowCount(raw) {
  return JSON.parse(raw).rows.length
}
