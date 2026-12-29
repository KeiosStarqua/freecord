import type { Native } from '../native.ts'
import type { Doc, Row, VaultContext } from '../types.ts'
import { b64, decrypt, encrypt, policy, raw, row, scope, secret, pub } from '@freecord/crypto'
import { VaultDelegate } from '../delegate.ts'
import { check, now, VAULT_SALT } from '../helpers.ts'

// Remember/recall the vault token in the node's delegate so a bare URL reopens
// the identity. Best-effort: a missing delegate or refusal never blocks the app.
export function delegate(host: Native): VaultDelegate | null {
  return host.delegateWasm ? (host.vaultDelegate ||= new VaultDelegate(host.net, host.delegateWasm)) : null
}

export async function recallVaultToken(host: Native): Promise<string> {
  const d = host.delegate()
  if (!d) return ''
  try {
    return await d.recall()
  } catch {
    return ''
  }
}

export async function rememberVaultToken(host: Native, token: string): Promise<boolean> {
  const d = host.delegate()
  if (!d) return false
  try {
    await d.remember(token)
    return true
  } catch (e: any) {
    console.error('vault-delegate remember failed: ' + e.message)
    return false
  }
}

export async function forgetVaultToken(host: Native): Promise<boolean> {
  const d = host.delegate()
  if (!d) return false
  try {
    await d.forget()
    return true
  } catch {
    return false
  }
}

export async function vaultKeys(host: Native, pass: string, salt: string): Promise<{ seed: string; key: string }> {
  check(typeof pass === 'string' && pass.length >= 12, 'Use at least 12 characters for the identity passphrase.')
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits'])
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: raw(salt) as any, iterations: 600000, hash: 'SHA-256' }, base, 512),
  )
  return { seed: b64(bits.subarray(0, 32)), key: b64(bits.subarray(32)) }
}

export async function vaultContext(host: Native, pass: string, salt: string): Promise<VaultContext> {
  const { seed, key } = await host.vaultKeys(pass, salt)
  const owner = pub(seed), s = scope(owner, 'audit'), p = policy(seed, s, { write: [] })
  return { pass, salt, seed, key, owner, s, p, rev: 0 }
}

export async function vaultRow(host: Native, ctx: VaultContext): Promise<Row> {
  const box = encrypt(ctx.key, host.users, [ctx.owner, ctx.salt, 'vault'])
  check(box.length <= 100000, 'Identity vault is too large for this contract')
  ctx.rev = Math.max(now(), ctx.rev + 1)
  return row({ seed: ctx.seed }, ctx.s, ctx.p, 'audit', 'vault', box, ctx.rev, ctx.rev)
}

export async function loadVault(host: Native, ctx: VaultContext): Promise<any> {
  let doc: Doc
  try {
    doc = await host.read(ctx.s, true)
  } catch {
    throw Error('No identity vault found for this identity.')
  }
  const entry = doc.rows
    .filter((r) => r.who === ctx.owner && r.id === 'vault' && r.op === 'audit')
    .sort((a, b) => b.rev - a.rev)[0]
  check(entry && doc.p.sig === ctx.p.sig && entry.policy === doc.p.sig, 'No identity vault found for this identity.')
  let users: any
  try {
    users = decrypt(ctx.key, entry.data, [ctx.owner, ctx.salt, 'vault'])
  } catch {
    throw Error('Wrong identity vault key or corrupted vault.')
  }
  check(users && typeof users === 'object' && !Array.isArray(users), 'Invalid identity vault')
  ctx.rev = entry.rev
  host.vaultCtx = ctx
  host.users = users
  return users
}

export async function openVault(host: Native, pass: string, salt: string): Promise<any> {
  const ctx = await host.vaultContext(pass, salt)
  const users = await host.loadVault(ctx)
  host.vaultSalt = salt
  host.vaultToken = ''
  return users
}

export async function createVault(
  host: Native,
  pass: string,
  salt: string = b64(crypto.getRandomValues(new Uint8Array(16))),
): Promise<string> {
  const ctx = await host.vaultContext(pass, salt)
  await host.createVaultContext(ctx)
  host.vaultSalt = salt
  host.vaultToken = ''
  host.onVaultSalt?.(salt)
  return salt
}

// Random capability kept in the URL fragment; no passphrase prompt on create or reload.
export async function openAutoVault(host: Native, token: string): Promise<any> {
  check(/^[A-Za-z0-9_-]{43}$/.test(token), 'Invalid identity vault key.')
  const ctx = await host.vaultContext(token, VAULT_SALT)
  const users = await host.loadVault(ctx)
  host.vaultToken = token
  host.vaultSalt = ''
  host.onVaultToken?.(token)
  return users
}

export async function createAutoVault(host: Native, token: string = secret()): Promise<string> {
  check(/^[A-Za-z0-9_-]{43}$/.test(token), 'Invalid identity vault key.')
  const ctx = await host.vaultContext(token, VAULT_SALT)
  await host.createVaultContext(ctx)
  host.vaultToken = token
  host.vaultSalt = ''
  host.onVaultToken?.(token)
  return token
}

export async function createVaultContext(host: Native, ctx: VaultContext): Promise<void> {
  const r = await host.vaultRow(ctx)
  await host.net.create(ctx.s, { p: ctx.p, rows: [r] })
  host.vaultCtx = ctx
}

export function vaultSave(host: Native): Promise<void> {
  const ctx = host.vaultCtx
  host.vaultTail = (host.vaultTail || Promise.resolve())
    .then(async () => {
      if (host.vaultCtx !== ctx) return
      const r = await host.vaultRow(ctx as VaultContext)
      await host.update(ctx!.s, { p: ctx!.p, rows: [r] })
    })
    .catch((e: any) => {
      host.vaultError = e
    })
  return host.vaultTail
}
