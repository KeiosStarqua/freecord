import type { ReactNode } from 'react'
import { AvatarBadge } from '@freecord/ui/freecord/shell'
import { useAct } from '@freecord/ui/freecord/primitives'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { avatarIndexFor, contactFor, shortKey, type HomeView } from './model.ts'

function Empty({
  icon,
  head,
  info = '',
  action,
}: {
  icon: string
  head: string
  info?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-10 px-20 py-55 text-center text-sub">
      <span className="flex h-55 w-55 items-center justify-center rounded-full border border-border bg-surface">
        <Icon name={icon} size={26} />
      </span>
      <div className="flex flex-col items-center gap-4">
        <h3 className="text-xl font-semibold text-text">{head}</h3>
        {info ? <p className="max-w-[380px] text-md">{info}</p> : null}
      </div>
      {action ? <div className="mt-4 flex flex-wrap items-center justify-center gap-8">{action}</div> : null}
    </div>
  )
}

function Banner({
  text,
  role = 'alert',
  title = '',
  dismissible = false,
}: {
  text: string
  role?: 'alert' | 'status'
  title?: string
  dismissible?: boolean
}) {
  const bind = useAct()
  const alert = role === 'alert'
  const hint =
    alert && /has not opened Freecord/i.test(text) ? 'Ask them to open Freecord once, then try again.' : ''
  return (
    <div
      role={role}
      className={`flex items-start gap-10 rounded-3xl border bg-surface px-14 py-11 text-md ${
        alert ? 'border-red' : 'border-border'
      }`}
    >
      <span className={`mt-1 flex-none ${alert ? 'text-red' : 'text-sub'}`}>
        <Icon name={alert ? 'TriangleAlert' : 'Info'} size={17} />
      </span>
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold text-text">{title}</p> : null}
        <p className={`${title ? 'mt-2 ' : ''}${alert ? 'text-text' : 'text-sub'}`}>{text}</p>
        {hint ? <p className="mt-2 text-sm text-sub">{hint}</p> : null}
      </div>
      {dismissible ? (
        <button
          type="button"
          {...bind('g-dismiss-error')}
          aria-label="Dismiss message"
          title="Dismiss"
          className="ic flex-none text-sub hover:text-text"
        >
          <Icon name="X" size={15} />
        </button>
      ) : null}
    </div>
  )
}

function Row({
  peer,
  name,
  detail,
  online,
  actions,
}: {
  peer: string
  name: string
  detail: string
  online: boolean
  actions: ReactNode
}) {
  return (
    <div className="flex items-center gap-12 rounded-4xl border border-border bg-surface px-12 py-10">
      <AvatarBadge index={avatarIndexFor(peer)} seed={peer} online={online} size={36} edge="border-surface" />
      <div className="min-w-0 flex-1">
        <strong className="block truncate text-base font-semibold">{name}</strong>
        <small className="block truncate">{detail}</small>
      </div>
      <div className="flex flex-none items-center gap-6">{actions}</div>
    </div>
  )
}

const primary =
  'inline-flex items-center justify-center gap-6 rounded-xl bg-purple px-12 py-8 text-md font-medium text-white hover:bg-accent hover:text-bg disabled:opacity-disabled'
const secondary =
  'inline-flex items-center justify-center gap-6 rounded-xl border border-border px-12 py-8 text-md font-medium text-sub hover:bg-field hover:text-text disabled:opacity-disabled'
const linkButton =
  'flex items-center gap-6 rounded-xl border border-border px-10 py-7 text-md font-medium text-sub hover:bg-field hover:text-text'

function FriendList({ g, onlineOnly }: { g: HomeView; onlineOnly: boolean }) {
  const c = useController()
  const bind = useAct()
  const list = g.friends
    .filter((contact) => !onlineOnly || contact.online)
    .sort((a, b) => c.homePeerName(a.peer).localeCompare(c.homePeerName(b.peer)))
  if (!list.length) {
    return onlineOnly ? (
      <Empty
        icon="Users"
        head="No one is online"
        info="Friends who share online presence appear here while they're online."
      />
    ) : (
      <Empty
        icon="UserRoundPlus"
        head="No friends yet"
        info="Add a friend by User ID, or click a member in a community to send a request."
        action={
          <button type="button" {...bind('g-add')} className={primary}>
            <Icon name="UserPlus" size={15} />
            Add a friend
          </button>
        }
      />
    )
  }
  return (
    <div className="flex flex-col gap-8">
      {list.map((contact) => (
        <Row
          key={contact.peer}
          peer={contact.peer}
          name={c.homePeerName(contact.peer)}
          detail={'User ID · ' + shortKey(contact.peer)}
          online={contact.online}
          actions={
            <button type="button" {...bind('g-open', contact.peer)} className={primary}>
              <Icon name="MessageCircle" size={15} />
              Message
            </button>
          }
        />
      ))}
    </div>
  )
}

function PendingList({ g }: { g: HomeView }) {
  const c = useController()
  const bind = useAct()
  const incoming = g.incoming.filter((peer) => !g.blocked.has(peer))
  const outgoing = g.outgoing.filter((peer) => !g.blocked.has(peer))
  if (!incoming.length && !outgoing.length) {
    return (
      <Empty
        icon="Inbox"
        head="No pending requests"
        info="Incoming requests and requests you sent will appear here."
        action={
          <button type="button" {...bind('g-add')} className={primary}>
            <Icon name="UserPlus" size={15} />
            Add a friend
          </button>
        }
      />
    )
  }
  return (
    <div className="flex flex-col gap-18">
      {incoming.length ? (
        <section className="flex flex-col gap-8">
          <div className="cap m-0 p-0">Incoming · {incoming.length}</div>
          {incoming.map((peer) => {
            const contact = contactFor(g, peer)
            return (
              <Row
                key={peer}
                peer={peer}
                name={c.homePeerName(peer)}
                detail={'User ID · ' + shortKey(peer)}
                online={!!contact?.online}
                actions={
                  <>
                    <button type="button" {...bind('g-accept', peer)} className={primary}>
                      <Icon name="Check" size={15} />
                      Accept
                    </button>
                    <button type="button" {...bind('g-decline', peer)} className={secondary}>
                      <Icon name="X" size={15} />
                      Decline
                    </button>
                  </>
                }
              />
            )
          })}
        </section>
      ) : null}
      {outgoing.length ? (
        <section className="flex flex-col gap-8">
          <div className="cap m-0 p-0">Sent · {outgoing.length}</div>
          {outgoing.map((peer) => (
            <Row
              key={peer}
              peer={peer}
              name={c.homePeerName(peer)}
              detail={'Waiting for acceptance · ' + shortKey(peer)}
              online={false}
              actions={
                <button type="button" {...bind('g-cancel', peer)} className={secondary}>
                  <Icon name="X" size={15} />
                  Cancel request
                </button>
              }
            />
          ))}
        </section>
      ) : null}
    </div>
  )
}

function AddFriend({ g }: { g: HomeView }) {
  const c = useController()
  const bind = useAct()
  const lookupAct = bind('g-lookup')
  const lookup = c.gLookup
  const key = lookup?.result?.key || lookup?.key || ''
  const contact = key ? contactFor(g, key) : undefined
  const incoming = key ? g.incoming.includes(key) : false
  const outgoing = key ? g.outgoing.includes(key) : false
  const friend = key ? g.friends.some((x) => x.peer === key) : false
  const blocked = key ? g.blocked.has(key) : false
  const busy = key ? !!c.gBusy[key] : false
  const display =
    (typeof lookup?.result?.display_name === 'string' && lookup.result.display_name) ||
    (typeof lookup?.result?.name === 'string' && lookup.result.name) ||
    (contact?.label || '')
  const bio = typeof lookup?.result?.bio === 'string' ? lookup.result.bio : ''
  return (
    <div className="flex w-full max-w-[560px] flex-col gap-18">
      <section className="flex flex-col gap-8 rounded-4xl border border-border bg-surface p-14">
        <div className="cap m-0 p-0">Your User ID</div>
        {g.selfKey ? (
          <div className="flex items-center gap-8">
            <code id="g-your-id" className="min-w-0 flex-1 break-all rounded-2xl bg-rail px-10 py-8 text-sm">
              {g.selfKey}
            </code>
            <button
              type="button"
              {...bind('g-copy-id')}
              className={linkButton}
              title="Copy your User ID"
              aria-label="Copy your User ID"
            >
              <Icon name="Copy" size={15} />
              Copy
            </button>
          </div>
        ) : (
          <p className="text-md text-sub">Your User ID will appear here when Home finishes loading.</p>
        )}
        <p className="text-sm text-sub">Share this ID so friends and communities can reach you.</p>
      </section>
      <section className="flex flex-col gap-8">
        <div className="cap m-0 p-0">Add Friend</div>
        <p className="text-md text-sub">Paste a User ID to look up their profile and send a friend request.</p>
        <form
          className="flex items-center gap-8"
          onSubmit={(e) => {
            e.preventDefault()
            c.lookupFriend().catch((err: unknown) => c.error(err))
          }}
        >
          <input
            id="g-friend-id"
            type="text"
            autoComplete="off"
            spellCheck={false}
            aria-label="User ID"
            placeholder="Paste a User ID"
            value={c.gLookupKey}
            onChange={(e) => c.setLookupKey(e.target.value)}
            className="min-w-0 flex-1 rounded-2xl border border-border bg-rail px-12 py-9 font-mono text-md text-text"
          />
          <button
            type="submit"
            {...lookupAct}
            disabled={!c.gLookupKey.trim() || !!lookup?.loading}
            data-loading={lookup?.loading || lookupAct['data-loading'] || undefined}
            aria-busy={lookup?.loading || lookupAct['aria-busy'] || undefined}
            className={primary}
          >
            Look up
          </button>
        </form>
        {lookup?.loading ? (
          <p role="status" className="text-md text-sub">
            Looking up…
          </p>
        ) : null}
        {lookup?.error ? <Banner text={lookup.error} /> : null}
        {lookup?.result && !lookup.loading ? (
          <div className="rounded-4xl border border-border bg-surface p-14">
            <div className="flex items-center gap-12">
              <AvatarBadge index={avatarIndexFor(key)} seed={key} online={false} size={40} edge="border-surface" />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-base font-semibold">
                  {display || shortKey(lookup.result.key || key)}
                </strong>
                <small className="block break-all">{lookup.result.key || key}</small>
              </div>
            </div>
            {bio ? <p className="mt-10 whitespace-pre-wrap break-words text-md text-body">{bio}</p> : null}
            <div className="mt-12 flex items-center gap-8">
              {friend || contact?.state === 'friend' ? (
                <span className={`${secondary} opacity-disabled`}>
                  <Icon name="Check" size={15} />
                  Friends
                </span>
              ) : incoming ? (
                <button
                  type="button"
                  {...bind('g-accept', lookup.result.key || key)}
                  disabled={busy}
                  className={primary}
                >
                  <Icon name="UserCheck" size={15} />
                  Accept request
                </button>
              ) : outgoing || contact?.state === 'requested' ? (
                <span className={`${secondary} opacity-disabled`}>
                  <Icon name="Clock" size={15} />
                  Request sent
                </span>
              ) : blocked || contact?.state === 'blocked' ? (
                <span className={`${secondary} opacity-disabled`}>Blocked</span>
              ) : (
                <button
                  type="button"
                  {...bind('g-add-friend', lookup.result.key || key)}
                  disabled={busy}
                  className={primary}
                >
                  <Icon name="UserPlus" size={15} />
                  {busy ? 'Sending…' : 'Send friend request'}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}

export function FriendsHome() {
  const c = useController()
  const g = c.g
  if (!g) return null
  return (
    <div className="h-full overflow-y-auto px-20 py-14">
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-14">
        {c.gActionError ? (
          <Banner text={c.gActionError} title={c.gActionErrorTitle} dismissible />
        ) : null}
        {c.gError ? <Banner text={c.gError} title="Couldn't refresh Home" role="status" /> : null}
        {c.friendTab === 'online' ? <FriendList g={g} onlineOnly /> : null}
        {c.friendTab === 'all' ? <FriendList g={g} onlineOnly={false} /> : null}
        {c.friendTab === 'pending' ? <PendingList g={g} /> : null}
        {c.friendTab === 'add' ? <AddFriend g={g} /> : null}
      </div>
    </div>
  )
}

export { Banner, Empty }
