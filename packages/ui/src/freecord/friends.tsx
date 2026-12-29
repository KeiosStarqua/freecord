import type { ReactNode } from 'react'
import { ActionButton, Empty } from './primitives'
import { AvatarBadge } from './shell'

const secondaryAction =
  'flex items-center gap-6 rounded-xl border border-border px-12 py-8 text-md font-medium text-sub hover:bg-field hover:text-text'

export type FriendAction =
  | { kind: 'message' | 'accept' | 'send' | 'cancel'; id: string }
  | { kind: 'sent' }

export interface FriendRowData {
  id: string
  name: string
  hue: string
  avatarIndex: number
  online: boolean
  detail: string
  action: FriendAction
}

function FriendAct({ a }: { a: FriendAction }) {
  if (a.kind === 'sent') return <span className={`${secondaryAction} opacity-disabled`}>Request sent</span>
  if (a.kind === 'message') return <ActionButton act="dm" label="Message" icon="MessageCircle" id={a.id} className="primary" />
  if (a.kind === 'accept') return <ActionButton act="friend" label="Accept" icon="Check" id={a.id} className="primary" />
  if (a.kind === 'send') return <ActionButton act="friend" label="Send request" icon="UserPlus" id={a.id} className="primary" />
  return <ActionButton act="friend" label="Cancel request" icon="X" id={a.id} className={secondaryAction} />
}

export function FriendRow({ row }: { row: FriendRowData }) {
  return (
    <div className="flex items-center gap-12 rounded-4xl border border-border bg-surface px-12 py-10">
      <AvatarBadge index={row.avatarIndex} seed={row.id} online={row.online} size={36} edge="border-surface" />
      <div className="min-w-0 flex-1">
        <strong className="block truncate text-base font-semibold" style={{ color: row.hue }}>
          {row.name}
        </strong>
        <small className="block truncate">{row.detail}</small>
      </div>
      <div className="flex flex-none items-center gap-6">
        <FriendAct a={row.action} />
      </div>
    </div>
  )
}

export type FriendsBody =
  | { kind: 'list'; rows: FriendRowData[]; emptyIcon: string; emptyHead: string; emptyInfo: string }
  | { kind: 'pending'; incoming: FriendRowData[]; outgoing: FriendRowData[]; emptyHead: string }
  | { kind: 'add'; rows: FriendRowData[]; searching: boolean }

export function FriendsView({ query, onQuery, body }: { query: string; onQuery: (v: string) => void; body: FriendsBody }) {
  let content: ReactNode
  if (body.kind === 'list') {
    content = body.rows.length ? (
      body.rows.map((r) => <FriendRow key={r.id} row={r} />)
    ) : (
      <Empty icon={body.emptyIcon} head={body.emptyHead} info={body.emptyInfo} />
    )
  } else if (body.kind === 'pending') {
    content =
      !body.incoming.length && !body.outgoing.length ? (
        <Empty icon="UserPlus" head={body.emptyHead} info="Friend requests you receive or send show up here." />
      ) : (
        <>
          {body.incoming.length ? <div className="cap">Incoming · {body.incoming.length}</div> : null}
          {body.incoming.map((r) => (
            <FriendRow key={r.id} row={r} />
          ))}
          {body.outgoing.length ? <div className="cap">Outgoing · {body.outgoing.length}</div> : null}
          {body.outgoing.map((r) => (
            <FriendRow key={r.id} row={r} />
          ))}
        </>
      )
  } else if (!body.rows.length) {
    content = (
      <>
        <Empty
          icon="UserRoundPlus"
          head={body.searching ? 'No members match' : 'Everyone is already a friend'}
          info={body.searching ? 'Try another name.' : 'Invite more people to this community to add them here.'}
        />
        {body.searching ? null : <ActionButton act="invite" label="Invite people" icon="UserRoundPlus" className="primary" />}
      </>
    )
  } else {
    content = (
      <>
        <p className="text-md text-sub">
          Friends are members of this community. Send a request, then message them directly once accepted.
        </p>
        {body.rows.map((r) => (
          <FriendRow key={r.id} row={r} />
        ))}
      </>
    )
  }
  return (
    <div className="flex min-h-full flex-col px-20 py-14">
      <input
        id="friend-search"
        type="search"
        autoComplete="off"
        aria-label="Search friends"
        placeholder="Search"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        className="w-full rounded-2xl border border-border bg-rail px-12 py-9 text-md text-text"
      />
      <div id="friends-body" className="mt-14 flex flex-col gap-8">
        {content}
      </div>
    </div>
  )
}
