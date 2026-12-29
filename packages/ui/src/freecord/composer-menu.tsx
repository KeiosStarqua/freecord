import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Icon, useActionDispatch } from './primitives'

export type ComposerAddItem = {
  act: string
  label: string
  icon: string
  id?: string
  disabled?: boolean
}

/** The composer "+" menu: a compact anchored action menu instead of a modal. */
export function ComposerAddMenu({
  items,
  label = 'Add to message',
  disabled = false,
}: {
  items: ComposerAddItem[]
  label?: string
  disabled?: boolean
}) {
  const dispatch = useActionDispatch()
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          data-act="add"
          data-react
          aria-label={label}
          title={label}
          disabled={disabled}
          className="grid h-36 w-36 flex-none place-items-center rounded-3xl border border-transparent bg-bg/25 text-sub transition-colors hover:border-border hover:bg-surface hover:text-text data-[state=open]:border-purple/60 data-[state=open]:bg-tint data-[state=open]:text-highlight disabled:opacity-disabled max-mobile:h-28 max-mobile:w-28"
        >
          <Icon name="Plus" size={20} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          aria-label={label}
          className="z-50 max-w-[calc(100vw-24px)] min-w-[232px] rounded-7xl border border-border bg-surface p-8 shadow-notice outline-none data-[state=open]:animate-[freecord-menu-in_130ms_ease-out] motion-reduce:animate-none"
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.act + (item.id ?? '')}
              data-act={item.act}
              {...(item.id ? { 'data-id': item.id } : {})}
              disabled={item.disabled}
              onSelect={() => dispatch(item.act, item.id ?? '', null)}
              className="group flex h-44 w-full cursor-pointer select-none items-center gap-12 rounded-3xl px-10 text-left text-lg font-medium text-body transition-colors outline-none data-[disabled]:cursor-default data-[disabled]:opacity-disabled data-[highlighted]:bg-field data-[highlighted]:text-text"
            >
              <span className="grid h-20 w-20 flex-none place-items-center text-sub transition-colors group-data-[highlighted]:text-highlight">
                <Icon name={item.icon} size={20} />
              </span>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
