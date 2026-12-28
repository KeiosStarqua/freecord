import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import tokensCss from '@freecord/design-tokens/css?url'
import tailwindCss from '../tailwind.css?url'
import uiCss from '../ui.css?url'
import { FreecordApp } from '../app/App'

declare const __FREECORD_CONTAINER__: boolean
const container = typeof __FREECORD_CONTAINER__ !== 'undefined' && __FREECORD_CONTAINER__

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { title: 'Freecord' },
      { name: 'theme-color', content: '#14141c' },
    ],
    links: [
      { rel: 'icon', href: '/logo.svg' },
      ...(container
        ? []
        : [
            { rel: 'manifest', href: '/install.webmanifest' },
            { rel: 'stylesheet', href: tokensCss },
            { rel: 'stylesheet', href: tailwindCss },
            { rel: 'stylesheet', href: uiCss },
          ]),
    ],
  }),
  shellComponent: RootDocument,
  component: RootApp,
})

function RootApp() {
  return (
    <>
      <Outlet />
      <FreecordApp />
    </>
  )
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
