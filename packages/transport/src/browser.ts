// In a Freenet website, the shell proxies this socket to the serving peer.
// Its opaque iframe has no persistent Web Storage; the shell only keeps a URL
// fragment, so the fragment holds a random vault key (or legacy data) and the
// encrypted identity vault itself lives in a Freenet contract.
import wasm from '../../contract-artifacts/dist/freecord.wasm'
import releaseWasm from '../../contract-artifacts/dist/freecord-registry.wasm'
import delegateWasm from '../../contract-artifacts/dist/freecord-vault-delegate.wasm'
import preserveWasm from '../../contract-artifacts/dist/freecord-preserve-delegate.wasm'
import mediaWasm from '../../contract-artifacts/dist/freecord-media-object.wasm'
import discoverWasm from '../../contract-artifacts/dist/freecord-discover.wasm'
import contracts from '../../contract-artifacts/contracts.json'
import { isFreenetShell, setFavicon } from 'freenet-shell-bridge'
import { initShellVault, setShellVault } from './shell-hash.ts'
import { Native } from './native.ts'

const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/v1/contract/command'
const b64ToBytes = (s: string): Uint8Array => {
  const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
let data: Record<string, unknown> = {}
const shellHash = initShellVault(location.hash)
const auto = shellHash.vault.match(/^#vault=k\.([A-Za-z0-9_-]{43})$/)
const salt = shellHash.vault.match(/^#vault=([A-Za-z0-9_-]{16,64})$/)
if (shellHash.vault.startsWith('#vault=') && !auto && !salt) {
  // Migrate the pre-contract fragment that stored the identity JSON directly.
  try {
    const out = JSON.parse(new TextDecoder().decode(b64ToBytes(shellHash.vault.slice(7))))
    if (out && typeof out === 'object' && !Array.isArray(out)) data = out
  } catch {}
}
const client = new Native({
  wasm,
  releaseWasm,
  delegateWasm,
  preserveWasm,
  mediaWasm,
  discoverWasm,
  url,
  registry: contracts,
  store: {
    load: () => data,
    save: (v) => {
      data = v
    },
  },
})
if (auto) client.vaultToken = auto[1]
else if (salt) client.vaultSalt = salt[1]
client.onVaultToken = (token) => {
  client.vaultToken = token
  client.vaultSalt = ''
  client.rememberVaultToken(token)
  // The node delegate keeps the token; never leave it in the visible URL.
  if (isFreenetShell()) setShellVault('')
}
client.onVaultSalt = (salt) => {
  client.vaultSalt = salt
  client.vaultToken = ''
  if (isFreenetShell()) setShellVault('#vault=' + salt)
}
if (isFreenetShell()) {
  // The Freenet gateway shell cannot see the iframe's <link rel="icon">, so
  // forward it as a data: URI (the container build inlines logo.svg there).
  const href = (document.querySelector('link[rel="icon"]') as HTMLLinkElement | null)?.href
  if (href?.startsWith('data:')) setFavicon(href)
}
;(globalThis as any).freecordClient = client
