import { generateMnemonic, mnemonicToSeedWebcrypto, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { argon2idAsync } from '@noble/hashes/argon2.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'

const enc = (x: string) => new TextEncoder().encode(x)
const b64u = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
const fromB64u = (s: unknown): Uint8Array<ArrayBuffer> => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s)) throw Error('Invalid vault encoding')
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
}
const fromHex = (s: unknown): Uint8Array<ArrayBuffer> => {
  if (typeof s !== 'string' || s.length % 2 || !/^[a-f0-9]+$/.test(s)) throw Error('Invalid vault encoding')
  return Uint8Array.from(s.match(/../g) ?? [], v => parseInt(v, 16))
}
const BACKUP_AAD = enc('freecord-encrypted-vault:v4')
const KDF = { memoryKiB: 65536, iterations: 3, parallelism: 4 }

export interface BackupKdf {
  memoryKiB: number
  iterations: number
  parallelism: number
}

export interface RecoveryKeys {
  vaultToken: string
  identitySeed: string
  encryptionKey: string
  vaultKey: string
}

export const normalizeRecoveryPhrase = (phrase: unknown): string =>
  String(phrase ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ')

export function generateRecoveryPhrase(): string {
  return generateMnemonic(wordlist, 256)
}

export function validateRecoveryPhrase(phrase: unknown): string {
  const normalized = normalizeRecoveryPhrase(phrase)
  const words = normalized ? normalized.split(' ') : []
  if (words.length !== 24) throw Error(`Invalid 24-word recovery phrase (got ${words.length} words).`)
  const unknown = words.find(w => !wordlist.includes(w))
  if (unknown) throw Error(`Invalid 24-word recovery phrase ("${unknown}" is not a BIP-39 English word).`)
  if (!validateMnemonic(normalized, wordlist))
    throw Error('Invalid 24-word recovery phrase (checksum mismatch; check word order and spelling).')
  return normalized
}


// BIP-39 seed -> domain-separated keys. Kept deterministic across devices.
export async function deriveRecovery(phrase: unknown): Promise<RecoveryKeys> {
  const normalized = validateRecoveryPhrase(phrase)
  const master = await mnemonicToSeedWebcrypto(normalized)
  const derive = (domain: string, length = 32): Uint8Array =>
    hkdf(sha256, master, enc('freecord-v4'), enc(domain), length)
  return {
    vaultToken: b64u(derive('vault-token')),
    identitySeed: b64u(derive('identity-ed25519')),
    encryptionKey: b64u(derive('encryption-x25519')),
    vaultKey: b64u(derive('vault-aes-256')),
  }
}

async function deriveBackupKey(phrase: unknown, salt: Uint8Array, kdf: BackupKdf): Promise<Uint8Array<ArrayBuffer>> {
  const password = enc(validateRecoveryPhrase(phrase))
  return Uint8Array.from(await argon2idAsync(password, salt, {
    t: kdf.iterations,
    m: kdf.memoryKiB,
    p: kdf.parallelism,
    dkLen: 32,
    maxmem: kdf.memoryKiB * 1024,
  }))
}

function validKdf(kdf: any): BackupKdf {
  if (
    kdf?.algorithm !== 'argon2id' ||
    !Number.isInteger(kdf.memoryKiB) || kdf.memoryKiB < 8192 || kdf.memoryKiB > 131072 ||
    !Number.isInteger(kdf.iterations) || kdf.iterations < 1 || kdf.iterations > 10 ||
    !Number.isInteger(kdf.parallelism) || kdf.parallelism < 1 || kdf.parallelism > 16
  )
    throw Error('Unsupported backup KDF parameters.')
  return { memoryKiB: kdf.memoryKiB, iterations: kdf.iterations, parallelism: kdf.parallelism }
}

export async function seal(profiles: unknown, phrase: unknown): Promise<string> {
  const normalized = validateRecoveryPhrase(phrase)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveBackupKey(normalized, salt, KDF)
  const subtleKey = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: BACKUP_AAD },
    subtleKey,
    enc(JSON.stringify(profiles)),
  )
  // v4 never embeds the recovery phrase, seed, private key or passphrase.
  return JSON.stringify({
    version: 4,
    format: 'freecord-encrypted-vault',
    kdf: {
      algorithm: 'argon2id',
      salt: b64u(salt),
      memoryKiB: KDF.memoryKiB,
      iterations: KDF.iterations,
      parallelism: KDF.parallelism,
    },
    cipher: { algorithm: 'AES-256-GCM', nonce: b64u(nonce) },
    ciphertext: b64u(new Uint8Array(ciphertext)),
  })
}

async function restoreLegacy(text: string): Promise<any> {
  const d = JSON.parse(text)
  if (d?.v === 3) {
    const pass = d.pass
    if (typeof pass !== 'string') throw Error('Legacy backup is missing its embedded key.')
    if (pass.length < 12) throw Error('Legacy backup key is invalid.')
    const base = await crypto.subtle.importKey('raw', enc(pass), 'PBKDF2', false, ['deriveKey'])
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromHex(d.salt), iterations: 600000, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    )
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromHex(d.iv) },
      key,
      fromHex(d.ct),
    )
    return JSON.parse(new TextDecoder().decode(plain))
  }
  if (d?.v === 2) throw Error('This older backup requires its original passphrase and cannot be restored.')
  throw Error('Expected a Freecord identity backup.')
}

export async function restore(text: string, phrase: unknown): Promise<any> {
  const d = JSON.parse(text)
  if (d?.version === 4) {
    if (d.format !== 'freecord-encrypted-vault') throw Error('Unsupported backup format.')
    const kdf = validKdf(d.kdf)
    if (d.cipher?.algorithm !== 'AES-256-GCM') throw Error('Unsupported backup cipher.')
    const salt = fromB64u(d.kdf.salt)
    const nonce = fromB64u(d.cipher.nonce)
    if (salt.length < 16 || nonce.length !== 12) throw Error('Invalid backup parameters.')
    const key = await deriveBackupKey(phrase, salt, kdf)
    const subtleKey = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt'])
    let plain
    try {
      plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: BACKUP_AAD },
        subtleKey,
        fromB64u(d.ciphertext),
      )
    } catch {
      throw Error('Wrong recovery phrase or corrupted backup.')
    }
    const out = JSON.parse(new TextDecoder().decode(plain))
    if (!out || typeof out !== 'object' || Array.isArray(out)) throw Error('Invalid identity backup.')
    return out
  }
  return restoreLegacy(text)
}

export async function migrateV3(text: string, phrase: unknown): Promise<{ profiles: any; backup: string }> {
  const d = JSON.parse(text)
  if (d?.v !== 3) throw Error('Expected a Freecord 3 backup.')
  const profiles = await restoreLegacy(text)
  return { profiles, backup: await seal(profiles, phrase) }
}
