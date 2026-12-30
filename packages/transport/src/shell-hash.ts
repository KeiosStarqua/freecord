import { isFreenetShell, setHash } from 'freenet-shell-bridge'

// The Freenet gateway shell only accepts hash updates from the sandboxed
// iframe, and the same hash carries the vault token. Keep both in one
// fragment: `#vault=k.<token>&r=/dm/<peer>` (or `#/discover` without a vault).
export interface ShellHashState {
  /** Raw `#vault=...` fragment, or ''. */
  vault: string
  /** Decoded app path (`/`, `/dm`, `/dm/<peer>`, `/discover`), or ''. */
  route: string
}

export function parseShellHash(hash: string): ShellHashState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  let vault = ''
  let route = ''
  if (raw.startsWith('vault=')) {
    const sep = raw.indexOf('&r=')
    vault = '#' + (sep === -1 ? raw : raw.slice(0, sep))
    if (sep !== -1) route = raw.slice(sep + 3)
  } else if (raw.startsWith('r=')) {
    route = raw.slice(2)
  } else if (raw.startsWith('/')) {
    route = raw
  }
  try {
    route = decodeURIComponent(route)
  } catch {}
  if (route && !route.startsWith('/')) route = '/' + route
  return { vault, route }
}

export function buildShellHash(vault: string, route: string): string {
  const cleanVault = vault ? (vault.startsWith('#') ? vault : '#' + vault) : ''
  const cleanRoute = route && route !== '/' ? route : ''
  if (!cleanVault) return cleanRoute ? '#' + cleanRoute : ''
  return cleanRoute ? `${cleanVault}&r=${cleanRoute}` : cleanVault
}

let vault = ''
let route = '/'
let last = ''

function sync(): void {
  if (!isFreenetShell()) return
  const hash = buildShellHash(vault, route)
  if (!hash) {
    if (!last) return
    last = ''
    setHash('#/')
    return
  }
  if (hash === last) return
  last = hash
  setHash(hash)
}

/** Read the boot hash without echoing it back to the shell. */
export function initShellVault(hash: string): ShellHashState {
  const parsed = parseShellHash(hash)
  vault = parsed.vault
  route = parsed.route || '/'
  last = buildShellHash(vault, route)
  return parsed
}

export function setShellVault(fragment: string): void {
  vault = fragment ? (fragment.startsWith('#') ? fragment : '#' + fragment) : ''
  sync()
}

export function setShellRoute(path: string): void {
  route = path || '/'
  sync()
}
