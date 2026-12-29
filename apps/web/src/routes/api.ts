import { createHash, timingSafeEqual } from 'node:crypto'
import { createFileRoute } from '@tanstack/react-router'
import { getContext, guard, json } from '../server/context'

function sameToken(given: string | null, expected: string) {
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export const Route = createFileRoute('/api')({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const denied = guard(request)
        if (denied) return denied
        const { client, token } = getContext(context)
        if (
          !sameToken(request.headers.get('x-freecord'), token) ||
          request.headers.get('content-type') !== 'application/json'
        )
          return json({ error: 'Reload Freecord to reconnect.' }, 403)
        const body = await request.text()
        if (body.length > 160000) return json({ error: 'Request too large' }, 400)
        try {
          const { op, ...p } = JSON.parse(body)
          const out = await client.call(op, p)
          const encoded = JSON.stringify(out)
          const tag = '"' + createHash('sha256').update(encoded).digest('hex') + '"'
          if (op === 'snapshot' && request.headers.get('if-none-match') === tag) {
            return new Response(null, { status: 304 })
          }
          return new Response(encoded, {
            status: 200,
            headers: { 'Content-Type': 'application/json', ETag: tag },
          })
        } catch (e: any) {
          return json({ error: e?.message || 'Request failed' }, 400)
        }
      },
    },
  },
})
