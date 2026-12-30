import { useAct } from '@freecord/ui/freecord/primitives'
import { CommunityAvatar } from '@freecord/ui/freecord/avatar'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'

export const SETTINGS_SECTIONS = [
  { id: 'general', label: 'General', icon: 'SlidersHorizontal' },
  { id: 'discover', label: 'Discover listing', icon: 'Globe' },
  { id: 'access', label: 'Access & limits', icon: 'ShieldCheck' },
  { id: 'history', label: 'History preservation', icon: 'History' },
] as const

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id']

const SETTINGS_ACTIONS = [
  { op: 'roles', label: 'Roles & moderation', icon: 'ShieldCheck' },
  { op: 'stickers', label: 'Custom emoji', icon: 'SmilePlus' },
  { op: 'requests', label: 'Member applications', icon: 'UserPlus' },
  { op: 'reports', label: 'Member reports', icon: 'Flag' },
  { op: 'moderation', label: 'Moderation queue', icon: 'EyeOff' },
  { op: 'audit', label: 'Community changes', icon: 'History' },
  { op: 'export', label: 'Export messages', icon: 'Download' },
  { op: 'read-all', label: 'Mark all as read', icon: 'CheckCheck' },
]

const SETTINGS_TOOLS = [
  { op: 'contracts', label: 'Contract instances', icon: 'Network' },
  { op: 'directory', label: 'Find community by key', icon: 'Compass' },
  { op: 'claim', label: 'Check application', icon: 'KeyRound' },
  { op: 'game', label: 'Rock, paper, scissors', icon: 'Gamepad2' },
]

/** #side content for the Community settings page. */
export function SettingsSide() {
  const c = useController()
  const bind = useAct()
  if (!c.m) return null
  const room = c.rooms.find((r: any) => r.owner_key === c.room)
  const name = c.m.space.name || room?.name || 'Community'
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="brandline">
        <b>Settings</b>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-12 overflow-y-auto px-12 py-12">
        <div className="flex items-center gap-10 rounded-3xl border border-border bg-surface px-12 py-10">
          <CommunityAvatar seed={c.room} size={34} className="rounded-2xl" />
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-md font-semibold text-text">{name}</strong>
            <small className="block text-sm text-sub">Community owner</small>
          </div>
        </div>
        <nav aria-label="Settings sections" className="flex flex-col gap-2">
          {SETTINGS_SECTIONS.map((s) => {
            const active = c.settingsSection === s.id
            return (
              <button
                key={s.id}
                type="button"
                {...bind('settings-section', s.id)}
                aria-current={active ? 'location' : undefined}
                className={`flex w-full items-center gap-10 rounded-2xl px-12 py-9 text-left text-md font-medium transition-colors ${
                  active ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'
                }`}
              >
                <Icon name={s.icon} size={17} />
                <span className="min-w-0 flex-1 truncate">{s.label}</span>
              </button>
            )
          })}
        </nav>
        {[
          { label: 'Manage', items: SETTINGS_ACTIONS },
          { label: 'Tools', items: SETTINGS_TOOLS },
        ].map((group) => (
          <nav key={group.label} aria-label={group.label} className="flex flex-col gap-2 border-t border-border pt-12">
            <span className="px-12 pb-4 text-xs font-bold uppercase tracking-caps text-sub">{group.label}</span>
            {group.items.map((item) => (
              <button
                key={item.op}
                type="button"
                {...bind(item.op)}
                className="flex w-full items-center gap-10 rounded-2xl px-12 py-9 text-left text-md font-medium text-sub transition-colors hover:bg-surface hover:text-text"
              >
                <Icon name={item.icon} size={17} />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        ))}
        <button
          type="button"
          {...bind('settings-back')}
          className="mt-auto flex w-full items-center gap-10 rounded-2xl border border-border px-12 py-9 text-left text-md font-medium text-sub transition-colors hover:bg-surface hover:text-text"
        >
          <Icon name="ArrowLeft" size={17} />
          Back to community
        </button>
      </div>
    </div>
  )
}
