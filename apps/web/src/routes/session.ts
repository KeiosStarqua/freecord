import { createFileRoute } from '@tanstack/react-router'
import { getContext, guard, json } from '../server/context'

export const Route = createFileRoute('/session')({
  server: {
    handlers: {
      GET: ({ request, context }) => {
        const denied = guard(request)
        if (denied) return denied
        const { token, profile, mode, ice, label } = getContext(context)
        return json({ token, profile, mode, ice, label })
      },
    },
  },
})
