import { parseSettingsSection } from '../features/settings/model.ts'

export type AppRoute = {
  home: boolean
  peer: string
  discover: boolean
  settings: boolean
  settingsSection: string
  about: boolean
  room: string
}

const empty = (): AppRoute => ({
  home: false,
  peer: '',
  discover: false,
  settings: false,
  settingsSection: '',
  about: false,
  room: '',
})

export function parseRoute(pathname: string): AppRoute {
  if (pathname === '/discover' || pathname === '/discover/')
    return { ...empty(), discover: true }
  const settingsMatch = pathname.match(/^\/settings(?:\/([^/]+))?\/?$/)
  if (settingsMatch)
    return {
      ...empty(),
      settings: true,
      settingsSection: parseSettingsSection(settingsMatch[1]) || 'general',
    }
  if (pathname === '/about' || pathname === '/about/') return { ...empty(), about: true }
  const communityMatch = pathname.match(/^\/c\/([^/]+)\/?$/)
  if (communityMatch) {
    let room = communityMatch[1]
    try {
      room = decodeURIComponent(room)
    } catch {
      room = ''
    }
    return room ? { ...empty(), room } : empty()
  }
  const match = pathname.match(/^\/dm(?:\/([^/]+))?\/?$/)
  if (!match) return empty()
  let peer = match[1] || ''
  try {
    peer = decodeURIComponent(peer)
  } catch {}
  return { ...empty(), home: true, peer }
}

export function routePath(route: AppRoute): string {
  if (route.about) return '/about'
  if (route.settings) return '/settings/' + (parseSettingsSection(route.settingsSection) || 'general')
  if (route.discover) return '/discover'
  if (route.home) return route.peer ? '/dm/' + encodeURIComponent(route.peer) : '/dm'
  if (route.room) return '/c/' + encodeURIComponent(route.room)
  return '/'
}
