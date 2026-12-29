import { ed25519 as ed, x25519 } from '@noble/curves/ed25519.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { gcm } from '@noble/ciphers/aes.js'
import { concatBytes, randomBytes } from '@noble/hashes/utils.js'
import { enc, dec } from './codec.ts'

type Bytes = Uint8Array
type Scope = [string, string, string, string]
type Policy = {
  v: number
  epoch: number
  write: string[]
  deny: string[]
  carry: string[]
  boxes: Record<string, string>
  sig: string
}
type User = { seed: string; auth?: string[] }
type Row = {
  who: string
  id: string
  op: string
  t: number
  rev: number
  data: string
  auth: string[]
  policy: string
  sig: string
}

export function b64(input: Bytes): string {
  let s = ''
  for (let i = 0; i < input.length; i += 8192) s += String.fromCharCode(...input.subarray(i, i + 8192))
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
export const raw = (s: string): Bytes =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
export const secret = (): string => b64(randomBytes(32))
export const pub = (seed: string): string => b64(ed.getPublicKey(raw(seed)))
export const sign = (seed: string, obj: unknown): string => b64(ed.sign(enc(obj), raw(seed)))
export const verify = (key: string, obj: unknown, sig: string): boolean =>
  ed.verify(raw(sig), enc(obj), raw(key), { zip215: false })
export const ident = (obj: unknown): string => b64(sha256(enc(obj)))
export function encrypt(k: string, obj: unknown, context: unknown): string {
  const nonce = randomBytes(12)
  return b64(concatBytes(nonce, gcm(raw(k), nonce, enc(context)).encrypt(enc(obj))))
}
export function decrypt(k: string, box: string, context: unknown): any {
  const a = raw(box)
  return dec(gcm(raw(k), a.subarray(0, 12), enc(context)).decrypt(a.subarray(12)))
}
export function pair(seed: string, other: string, room: string): string {
  const shared = x25519.getSharedSecret(ed.utils.toMontgomerySecret(raw(seed)), ed.utils.toMontgomery(raw(other)))
  return b64(hkdf(sha256, shared, enc(room), enc('Freecord v2 pair'), 32))
}
export const scope = (room: string, kind: string, slot = 'main'): Scope => ['freecord.v2', room, kind, slot]
export function policy(
  seed: string,
  s: Scope,
  opts: Partial<Pick<Policy, 'v' | 'epoch' | 'write' | 'deny' | 'carry' | 'boxes'>> = {},
): Policy {
  const { v = 1, epoch = 1, write = ['*'], deny = [], carry = [], boxes = {} } = opts
  const sorted = Object.fromEntries(Object.keys(boxes).sort().map((k) => [k, boxes[k]]))
  return { v, epoch, write, deny, carry, boxes: sorted, sig: sign(seed, ['policy', s, v, epoch, write, deny, carry, sorted]) }
}
export function row(
  user: User,
  s: Scope,
  p: Policy,
  op: string,
  id: string,
  data: string,
  t = Date.now(),
  rev = t,
): Row {
  const { seed, auth = [] } = user
  const who = pub(seed)
  return { who, id, op, t, rev, data, auth, policy: p.sig, sig: sign(seed, ['entry', s, p.sig, who, id, op, t, rev, data, auth]) }
}
// v3 operation row: signature binds the logical channel stream, not a physical
// page, so the same signed operation is valid in a journal segment or any page
// whose policy signature matches `p.sig`.
export function opRow(
  user: User,
  rootScope: Scope,
  p: Policy,
  op: string,
  id: string,
  data: string,
  t = Date.now(),
  rev = t,
): Row {
  const { seed, auth = [] } = user
  const who = pub(seed)
  return {
    who,
    id,
    op,
    t,
    rev,
    data,
    auth,
    policy: p.sig,
    sig: sign(seed, ['op', rootScope[1], rootScope[3], p.sig, who, id, op, t, rev, data, auth]),
  }
}
