// URL helpers for the Freenet gateway iframe, modeled on better-atlas's
// consumeIncomingSearch: consume gateway-forwarded params once at boot and
// keep only the app's own URL state.

const GATEWAY_PARAMS = ['__sandbox', 'authToken']

/** Drop gateway-internal query params while keeping app params and the fragment. */
export function stripGatewayParams(href: string): string {
  const hashIndex = href.indexOf('#')
  const beforeHash = hashIndex === -1 ? href : href.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : href.slice(hashIndex)
  const queryIndex = beforeHash.indexOf('?')
  if (queryIndex === -1) return href
  const params = new URLSearchParams(beforeHash.slice(queryIndex + 1))
  for (const key of GATEWAY_PARAMS) params.delete(key)
  const query = params.toString()
  return `${beforeHash.slice(0, queryIndex)}${query ? `?${query}` : ''}${hash}`
}

export interface ConsumedUrl {
  /** Raw invite code from ?join=/?invitation=/#join=/#invite=, or ''. */
  invite: string
  /** Canonical iframe URL after removing the consumed invite and gateway params. */
  href: string
}

/**
 * Reads invite data from the iframe URL (query params forwarded by the gateway
 * or a legacy invite hash) and returns the URL to replaceState with. The
 * #vault= fragment is preserved unless the invite lives in the hash.
 */
export function consumeIncomingUrl(pathname: string, search: string, hash: string): ConsumedUrl {
  const params = new URLSearchParams(search)
  let invite = ''
  if (params.has('join')) {
    invite = params.get('join') ?? ''
    params.delete('join')
  }
  if (params.has('invitation')) {
    if (!invite) invite = params.get('invitation') ?? ''
    params.delete('invitation')
  }
  for (const key of GATEWAY_PARAMS) params.delete(key)
  let nextHash = hash
  if (!invite && /^#(?:join|invite)=/.test(hash)) {
    const match = /^#(?:join|invite)=(.+)$/.exec(hash)
    if (match) {
      try {
        invite = decodeURIComponent(match[1])
      } catch {
        invite = ''
      }
    }
    nextHash = ''
  }
  const query = params.toString()
  return { invite, href: `${pathname}${query ? `?${query}` : ''}${nextHash}` }
}
