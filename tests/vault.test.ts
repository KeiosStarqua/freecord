import test from 'node:test'
import assert from 'node:assert/strict'
import {
  deriveRecovery,
  generateRecoveryPhrase,
  migrateV3,
  restore,
  seal,
  validateRecoveryPhrase,
} from '../apps/web/src/vault.ts'
import { pub, secret } from '../packages/crypto/src/keys.mjs'

const sampleProfiles = () => {
  const ownerSeed = secret()
  const otherSeed = secret()
  return {
    [pub(ownerSeed)]: { seed: ownerSeed, nick: 'Sky', name: 'Native', keys: { 1: secret() }, past: {}, epoch: 1 },
    [pub(otherSeed)]: { seed: otherSeed, nick: 'Kai', keys: { 1: secret() }, past: {}, epoch: 1 },
  }
}

async function legacyV3(profiles, pass) {
  const enc = x => new TextEncoder().encode(x)
  const hex = a => Array.from(new Uint8Array(a), x => x.toString(16).padStart(2, '0')).join('')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const base = await crypto.subtle.importKey('raw', enc(pass), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc(JSON.stringify(profiles)))
  return JSON.stringify({ v: 3, pass, salt: hex(salt), iv: hex(iv), ct: hex(ct) })
}

test('BIP-39 recovery phrase is 24 words and deterministic across devices', async () => {
  const phrase = generateRecoveryPhrase()
  assert.equal(phrase.split(' ').length, 24)
  assert.equal(validateRecoveryPhrase(phrase), phrase)
  assert.throws(() => validateRecoveryPhrase('not a valid recovery phrase'), /Invalid 24-word recovery phrase/)
  assert.throws(() => validateRecoveryPhrase('not a valid recovery phrase'), /got 5 words/)
  const words = phrase.split(' ')
  assert.throws(() => validateRecoveryPhrase([...words, words[0]].join(' ')), /got 25 words/)
  const typo = [...words.slice(0, 23), words[23] === 'zoo' ? 'abandon' : 'zoo'].join(' ')
  assert.throws(() => validateRecoveryPhrase(typo), /checksum mismatch/)
  const a = await deriveRecovery(phrase)
  const b = await deriveRecovery(phrase.toUpperCase().replaceAll(' ', '\n'))
  assert.deepEqual(a, b)
  assert.match(a.vaultToken, /^[A-Za-z0-9_-]{43}$/)
  assert.match(a.identitySeed, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(pub(a.identitySeed), pub(b.identitySeed))
  assert.equal(a.encryptionKey, b.encryptionKey)
  assert.equal(a.vaultKey, b.vaultKey)
  const other = await deriveRecovery(generateRecoveryPhrase())
  assert.notEqual(other.vaultToken, a.vaultToken)
  assert.notEqual(other.vaultKey, a.vaultKey)
})

test('v4 encrypted backup uses BIP-39 + Argon2id, hides keys, and restores consistently', async () => {
  const phrase = generateRecoveryPhrase()
  const profiles = sampleProfiles()
  const backup = await seal(profiles, phrase)
  const parsed = JSON.parse(backup)
  assert.equal(parsed.version, 4)
  assert.equal(parsed.format, 'freecord-encrypted-vault')
  assert.equal(parsed.kdf.algorithm, 'argon2id')
  assert.equal(parsed.cipher.algorithm, 'AES-256-GCM')
  for (const field of ['pass', 'mnemonic', 'phrase', 'seed', 'privateKey']) {
    assert.equal(field in parsed, false)
    assert.equal(field in parsed.kdf, false)
    assert.equal(field in parsed.cipher, false)
  }
  assert.ok(!backup.includes(phrase))
  assert.ok(!backup.includes(Object.keys(profiles)[0]))
  assert.deepEqual(await restore(backup, phrase), profiles)
  assert.deepEqual(await restore(backup, phrase), await restore(backup, phrase))
})

test('wrong recovery phrase, tampered ciphertext and malformed v4 backup fail closed', async () => {
  const phrase = generateRecoveryPhrase()
  const backup = await seal(sampleProfiles(), phrase)
  await assert.rejects(restore(backup, generateRecoveryPhrase()), /Wrong recovery phrase or corrupted backup/)
  const tampered = JSON.parse(backup)
  tampered.ciphertext = (tampered.ciphertext[0] === 'A' ? 'B' : 'A') + tampered.ciphertext.slice(1)
  await assert.rejects(restore(JSON.stringify(tampered), phrase), /Wrong recovery phrase or corrupted backup/)
  const tamperedNonce = JSON.parse(backup)
  tamperedNonce.cipher.nonce = (tamperedNonce.cipher.nonce[0] === 'A' ? 'B' : 'A') + tamperedNonce.cipher.nonce.slice(1)
  await assert.rejects(restore(JSON.stringify(tamperedNonce), phrase), /Wrong recovery phrase or corrupted backup/)
  const badKdf = JSON.parse(backup)
  badKdf.kdf.memoryKiB = 1
  await assert.rejects(restore(JSON.stringify(badKdf), phrase), /Unsupported backup KDF parameters/)
})

test('v3 backup migrates to v4 without changing community public keys', async () => {
  const profiles = sampleProfiles()
  const oldBackup = await legacyV3(profiles, 'old-embedded-passphrase')
  assert.deepEqual(await restore(oldBackup), profiles)
  const phrase = generateRecoveryPhrase()
  const { profiles: migratedProfiles, backup } = await migrateV3(oldBackup, phrase)
  assert.deepEqual(migratedProfiles, profiles)
  assert.deepEqual(Object.keys(migratedProfiles), Object.keys(profiles))
  const parsed = JSON.parse(backup)
  assert.equal(parsed.version, 4)
  assert.equal('pass' in parsed, false)
  assert.ok(!backup.includes('old-embedded-passphrase'))
  assert.deepEqual(await restore(backup, phrase), profiles)
})
