import { createFileRoute } from '@tanstack/react-router'
import { getContext, guard, json, websiteKey } from '../server/context'

export const Route = createFileRoute('/session')({
  server: {
    handlers: {
      GET: ({ request, context }) => {
        const denied = guard(request)
        if (denied) return denied
        const current = getContext(context)
        const { token, profile, mode, ice, label } = current
        return json({ token, profile, mode, ice, label, websiteKey: websiteKey(current) })
      },
    },
  },
})
