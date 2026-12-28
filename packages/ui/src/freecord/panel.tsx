import { ActionButton, Empty } from './primitives'

export type ResultItem = { id: string; author: string; meta: string; text: string }

/** Contents of the results drawer: optional leading action plus jump-to-message results. */
export function Results({
  action,
  items,
}: {
  action?: { act: string; label: string; icon: string; id?: string; className?: string }
  items: ResultItem[]
}) {
  return (
    <>
      {action ? (
        <ActionButton
          act={action.act}
          label={action.label}
          icon={action.icon}
          id={action.id ?? ''}
          className={action.className}
        />
      ) : null}
      {items.length ? (
        items.map((it) => (
          <ActionButton key={it.id} act="jump" id={it.id}>
            <strong>{it.author}</strong>
            <small>{it.meta}</small>
            <span>{it.text}</span>
          </ActionButton>
        ))
      ) : (
        <Empty icon="Inbox" head="Nothing here yet" />
      )}
    </>
  )
}
