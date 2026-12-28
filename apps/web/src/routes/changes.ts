import { createFileRoute } from '@tanstack/react-router'
import { getContext, guard } from '../server/context'

export const Route = createFileRoute('/changes')({
  server: {
    handlers: {
      GET: ({ request, context }) => {
        const denied = guard(request)
        if (denied) return denied
        const { client } = getContext(context)
        const encoder = new TextEncoder()
        let off = () => {}
        let tick: ReturnType<typeof setInterval> | undefined
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(': connected\n\n'))
            off = client.changed(() => {
              try {
                controller.enqueue(encoder.encode('data: changed\n\n'))
              } catch {}
            })
            tick = setInterval(() => {
              try {
                controller.enqueue(encoder.encode(': ping\n\n'))
              } catch {}
            }, 15000)
            tick.unref?.()
          },
          cancel() {
            if (tick) clearInterval(tick)
            off()
          },
        })
        return new Response(stream, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-store',
            Connection: 'keep-alive',
          },
        })
      },
    },
  },
})
