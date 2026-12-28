import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@freecord/sdk'

export type FreecordServerContext = {
  client: any
  token: string
  profile: string
  mode: string
  ice: any[]
  label: string
  websiteKey?: string
}

let resolvedWebsiteKey: string | undefined

export function websiteKey(ctx?: FreecordServerContext): string {
  if (ctx?.websiteKey) return ctx.websiteKey
  if (resolvedWebsiteKey !== undefined) return resolvedWebsiteKey
  resolvedWebsiteKey = process.env.FREECORD_WEBSITE_KEY || ''
  if (!resolvedWebsiteKey) {
    try {
      const line = execFileSync('fdev', ['website', 'list'], {
        encoding: 'utf8',
        timeout: 5000,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .split('\n')
        .find((row) => row.trim().startsWith('freecord '))
      resolvedWebsiteKey = line?.trim().split(/\s+/)[1] || ''
    } catch {}
  }
  return resolvedWebsiteKey
}

let fallback: FreecordServerContext | undefined

function profileOf(dir: string) {
  return createHash('sha256').update(dir).digest('hex').slice(0, 16)
}

function createDefaults(): FreecordServerContext {
  const dir = process.env.FREECORD_HOME || join(homedir(), '.freecord', 'v2')
  return {
    client: new Client(dir, Number(process.env.FREENET_PORT || 7509)),
    token: randomBytes(32).toString('hex'),
    profile: profileOf(dir),
    mode: 'Peer',
    ice: JSON.parse(process.env.FREECORD_ICE || '[]'),
    label: 'Freecord',
  }
}

export function getContext(context: any): FreecordServerContext {
  if (context?.freecord) return context.freecord
  fallback ??= createDefaults()
  return fallback
}

export function guard(request: Request): Response | null {
  const url = new URL(request.url)
  const host = request.headers.get('host')
  const local =
    url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]'
  if (!local || host !== url.host) return json({ error: 'Local origin required' }, 403)
  const origin = request.headers.get('origin')
  if (origin && origin !== url.protocol + '//' + host)
    return json({ error: 'Local origin required' }, 403)
  const site = request.headers.get('sec-fetch-site')
  if (site === 'cross-site' || site === 'same-site')
    return json({ error: 'Local origin required' }, 403)
  return null
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
