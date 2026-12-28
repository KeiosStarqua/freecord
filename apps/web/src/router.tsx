import '#native-boot'
import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

const basepath =
  typeof location !== 'undefined'
    ? location.pathname.match(/^\/v1\/contract\/web\/[^/]+/)?.[0]
    : undefined

export function getRouter() {
  return createRouter({
    routeTree,
    basepath,
    defaultPreload: 'intent',
    scrollRestoration: true,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
