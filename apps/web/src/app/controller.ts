import { seal, restore, generateRecoveryPhrase, deriveRecovery, validateRecoveryPhrase } from '../vault.ts'
import { I } from '../icons.ts'
import { build, pack, canPost, attachment } from '../model.ts'
import { compatBanner, SEND_BLOCK_MESSAGE } from '../compat.ts'
import {
  esc, btn, action, secretField, secretWords, cIcon, time, day, emoji, color, face, avatarIndex, avatar, nick, role, hue, empty, rich, media, poll,
  fieldInput, fieldArea, fieldCheck, fieldSelect, iconList,
} from '../view.ts'
import { Voice } from '../voice.ts'

const toggle = (list: string[], k: string): void => {
  const i = list.indexOf(k)
  if (i === -1) list.push(k)
  else list.splice(i, 1)
}
const idOf = (): string => crypto.randomUUID().slice(0, 12)
const nativeGlobal = (): any => (globalThis as any).freecordClient

type ModalCallback = (fields: any) => any
interface ModalProgress { done: number | null; total?: number; text: string }
interface ModalState {
  id: number
  title: string
  html: string
  callback: ModalCallback | null
  submit: string
  error: string
  progress: ModalProgress | null
  submitText: string
  busy: boolean
}
interface Pref { theme: string; density: boolean; alerts: boolean; presence?: boolean; private?: boolean }
interface LocalState {
  blocked: string[]
  saved: string[]
  mute: string[]
  read: Record<string, number>
  dest?: string
  fold?: string[]
}
interface SessionState { mode: string; profile: string; ice?: RTCIceServer[]; token?: string }
interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }
type Listener = () => void
type KeyLike = {
  key: string
  code?: string
  shiftKey?: boolean
  isComposing?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  target: EventTarget & { closest?: (selector: string) => Element | null }
  preventDefault(): void
}
type PasteLike = { clipboardData?: { files?: FileList | null } | null; preventDefault(): void }

export class FreecordController {
  version = 0
  listeners = new Set<Listener>()
  native: any
  storage: StorageLike | null = null
  session: SessionState | null = null
  key = ''
  pref: Pref = { theme: 'dark', density: false, alerts: false }
  m: any = null
  rooms: any[] = []
  room = ''
  dest = 'general'
  thread = ''
  reply = ''
  edit = ''
  file: any = null
  etag = ''
  working = false
  drawer = ''
  mode = 'chat'
  scroll = true
  online = false
  search = ''
  friendTab: 'online' | 'all' | 'pending' | 'add' = 'online'
  friendSearch = ''
  dmQuery = ''
  pendingInvite = ''
  lastSnapshot = 0
  local: LocalState = { blocked: [], saved: [], mute: [], read: {} }
  draftValue = ''
  record: (MediaRecorder & { cancelled?: boolean }) | null = null
  recordTimer: ReturnType<typeof setTimeout> | null = null
  refreshing: Promise<void> | null = null
  statusText = ''
  noticeState = { msg: '', bad: false, show: false }
  noticeTimer: ReturnType<typeof setTimeout> | null = null
  modal: ModalState | null = null
  selectModalText = false
  splash = true
  showSide = false
  showPeople = false
  hidePeople = false
  railHtml = ''
  sideHtml = ''
  topHtml = ''
  peopleHtml = ''
  chatHtml = ''
  contextHtml = ''
  draftPlaceholder = 'Message'
  draftDisabled = false
  resultsHtml = ''
  panelTitle = ''
  pageTitle = 'Freecord'
  sendBusy = false
  sendIcon = 'Send'
  draftEl: HTMLTextAreaElement | null = null
  voice: Voice | null = null
  unmounted = false
  compatStatus = 'ok'
  compatDismissed = false
  releaseChecking = false
  initialized = false
  migratedPhrase = ''
  nextModalId = 0
  onClick!: (e: MouseEvent) => void
  onInput!: (e: Event) => void
  onKeyUp!: (e: KeyboardEvent) => void
  onBlur!: () => void
  onKeyDown!: (e: KeyboardEvent) => void
  onVisibility!: () => void
  onHashChange!: () => void

  constructor() {
    this.version = 0
    this.listeners = new Set()
    this.native = nativeGlobal()
    this.storage = null
    this.session = this.native
      ? { mode: 'Web contract', profile: 'web', ice: [] }
      : null
    this.key = ''
    this.pref = { theme: 'dark', density: false, alerts: false }
    this.m = null
    this.rooms = []
    this.room = ''
    this.dest = 'general'
    this.thread = ''
    this.reply = ''
    this.edit = ''
    this.file = null
    this.etag = ''
    this.working = false
    this.drawer = ''
    this.mode = 'chat'
    this.scroll = true
    this.online = false
    this.search = ''
    this.pendingInvite = ''
    this.lastSnapshot = 0
    this.local = { blocked: [], saved: [], mute: [], read: {} }
    this.draftValue = ''
    this.record = null
    this.recordTimer = null
    this.refreshing = null
    this.statusText = ''
    this.noticeState = { msg: '', bad: false, show: false }
    this.noticeTimer = null
    this.modal = null
    this.selectModalText = false
    this.splash = true
    this.showSide = false
    this.showPeople = false
    this.hidePeople = false
    this.railHtml = ''
    this.sideHtml = ''
    this.topHtml = ''
    this.peopleHtml = ''
    this.chatHtml = ''
    this.contextHtml = ''
    this.draftPlaceholder = 'Message'
    this.draftDisabled = false
    this.resultsHtml = ''
    this.panelTitle = ''
    this.pageTitle = 'Freecord'
    this.sendBusy = false
    this.sendIcon = 'Send'
    this.draftEl = null
    this.voice = null
    this.unmounted = false
    this.compatStatus = 'ok'
    this.compatDismissed = false
  }

  // ---- store -------------------------------------------------------------
  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  emit(): void {
    if (this.unmounted) return
    this.version++
    for (const fn of this.listeners) fn()
  }

  // ---- preferences / local storage --------------------------------------
  get(k: string, d?: any): any {
    try {
      return JSON.parse(this.storage!.getItem(this.key + k) ?? 'null') ?? d
    } catch {
      return d
    }
  }
  set(k: string, v: any): void {
    this.storage!.setItem(this.key + k, JSON.stringify(v))
  }
  loadStored(): void {
    this.pref = { theme: 'dark', density: false, alerts: false, ...this.get('prefs', {}) }
    this.apply()
  }
  apply(): void {
    document.body.dataset.theme = this.pref.theme
    document.body.classList.toggle('dense', !!this.pref.density)
  }
  save(): void {
    this.set('.' + this.room, this.local)
  }
  isDM(): boolean {
    return this.dest.startsWith('@')
  }
  current(): any {
    return this.isDM()
      ? { id: this.dest, type: 'dm', name: nick(this.m, this.dest.slice(1)), topic: 'Private · Freecord direct message' }
      : this.m.space.channels.find((x: any) => x.id === this.dest) || this.m.space.channels[0]
  }
  posts(): any[] {
    return [...this.m.posts, ...this.m.dms].filter(
      (p: any) =>
        !p.join &&
        !this.local.blocked.includes(p.key) &&
        (!p.dm || !this.local.blocked.includes(p.channel.slice(1))),
    )
  }
  recordOf(id: string): any {
    return this.posts().find((p: any) => p.id === id)
  }
  draftKey(): string {
    return this.room + '-' + this.dest + '-' + this.thread
  }
  error(e: any): void {
    this.notice(e?.message || e, true)
  }
  compat(): ReturnType<typeof compatBanner> {
    return compatBanner(this.compatStatus, this.compatDismissed)
  }
  checkCompat(): void {
    this.applyCompat()
    // Ask the release-registry contract for a newer signed pointer in the
    // background (never blocks the UI); re-evaluate if it changed anything.
    if (this.releaseChecking || !this.native?.refreshRelease) return
    this.releaseChecking = true
    this.native
      .refreshRelease()
      .then(() => this.applyCompat())
      .catch(() => {})
      .finally(() => {
        this.releaseChecking = false
      })
  }
  applyCompat(): void {
    let status = 'ok'
    try {
      status = this.native?.compat?.().status || 'ok'
    } catch {
      status = 'ok'
    }
    if (status !== this.compatStatus) {
      this.compatStatus = status
      if (this.m) this.composerState()
      this.emit()
    }
  }
  dismissUpgrade(): void {
    this.compatDismissed = true
    this.emit()
  }
  notice(msg: unknown, bad = false): void {
    clearTimeout(this.noticeTimer ?? undefined)
    this.noticeState = { msg: String(msg), bad, show: true }
    this.noticeTimer = setTimeout(
      () => {
        this.noticeState = { ...this.noticeState, show: false }
        this.emit()
      },
      bad ? 6500 : 3200,
    )
    this.emit()
  }

  // ---- dialogs -----------------------------------------------------------
  dialog(title: string, html: string, callback: ModalCallback | null = null, submit = 'Save'): void {
    this.modal = {
      id: ++this.nextModalId,
      title,
      html,
      callback,
      submit,
      error: '',
      progress: null,
      submitText: '',
      busy: false,
    }
    this.selectModalText = false
    this.emit()
  }
  closeModal(): void {
    if (!this.modal) return
    this.modal = null
    this.emit()
  }
  modalBusy(busy: boolean): void {
    if (this.modal) {
      this.modal.busy = busy
      this.emit()
    }
  }
  modalError(error: string): void {
    if (this.modal) {
      this.modal.error = error
      this.emit()
    }
  }
  modalProgress(progress: ModalProgress, submitText = ''): void {
    if (this.modal) {
      this.modal.progress = progress
      this.modal.submitText = submitText
      this.emit()
    }
  }
  modalSubmitText(text: string): void {
    if (this.modal) {
      this.modal.submitText = text
      this.emit()
    }
  }
  async submitModal(fields: any): Promise<void> {
    const modal = this.modal
    if (!modal || !modal.callback || modal.busy || this.working) return
    modal.error = ''
    modal.busy = true
    this.working = true
    this.emit()
    let next = ''
    try {
      await modal.callback(fields)
      if (this.modal === modal) this.closeModal()
    } catch (e: any) {
      if (this.modal === modal) {
        modal.error = e?.message || String(e)
        next = e?.done != null ? 'Retry' : ''
        this.emit()
      } else this.error(e)
    } finally {
      this.working = false
      if (this.modal === modal) {
        modal.busy = false
        modal.progress = null
        modal.submitText = next
        this.emit()
      }
    }
  }

  // ---- API ---------------------------------------------------------------
  async api(op: string, args: any = {}, cache = false): Promise<any> {
    if (this.native) {
      const value = await this.native.call(op, { room: this.room, ...args })
      if (op === 'snapshot') {
        const tag = JSON.stringify([
          value.space.v,
          value.messages.map((x: any) => [x.message_id, x.edited, x.content, x.reactions]),
          value.inbox,
          value.reports,
          value.moderation,
          value.presence,
          value.requests,
          value.activity,
        ])
        if (cache && this.etag === tag) return null
        value.tag = tag
      }
      return value
    }
    const res = await fetch('/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-freecord': this.session!.token ?? '',
        ...(cache && this.etag ? { 'If-None-Match': this.etag } : {}),
      },
      body: JSON.stringify({ op, room: this.room, ...args }),
    })
    if (res.status === 304) return null
    const out = await res.json()
    if (!res.ok) throw Error(out.error)
    if (op === 'snapshot') Object.defineProperty(out, 'tag', { value: res.headers.get('etag') })
    return out
  }

  // ---- identity backup / vault ------------------------------------------
  async newRecoveryIdentity(): Promise<string> {
    const phrase = generateRecoveryPhrase()
    const { vaultToken } = await deriveRecovery(phrase)
    await this.native.createAutoVault(vaultToken)
    return phrase
  }
  async showBackup(phrase?: string): Promise<void> {
    if (!this.native) return
    const recovery = validateRecoveryPhrase(phrase || generateRecoveryPhrase())
    const data = await seal(this.native.users, recovery)
    this.dialog(
      'Your recovery phrase',
      `<p><b>Write down these 24 words in order and keep them somewhere safe.</b> Anyone with these words can recover your identity.</p>` +
        secretWords(recovery, '24-word recovery phrase') +
        `<textarea name="phrase" hidden readonly>${esc(recovery)}</textarea>` +
        `<label>Encrypted backup<textarea name="backup" rows="5" readonly>${esc(data)}</textarea></label>` +
        `<small>Never share your recovery phrase with anyone. The encrypted backup is protected by this phrase and contains no key in plaintext.</small>` +
        action('copy-key', 'Copy recovery phrase', 'Copy', recovery) +
        action('copy-key', 'Copy backup', 'Copy', data),
      async () => {
        const a = document.createElement('a')
        a.download = 'freecord-vault.json'
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 20000)
      },
      'Download',
    )
  }

  // ---- boot / refresh ----------------------------------------------------
  reset(): void {
    this.edit = ''
    this.reply = ''
    this.file = null
    this.thread = ''
    this.drawer = ''
    this.search = ''
    this.scroll = true
    this.mode = 'chat'
  }
  loading(text: string): void {
    this.splash = true
    this.chatHtml =
      '<div class="welcome"><div class="hill"></div><img width="56" src="/logo.svg" alt=""><h1>Freecord</h1><div class="mx-auto mt-14 h-26 w-26 animate-spin rounded-full border-2 border-border border-t-accent" aria-hidden="true"></div><p role="status">' +
      esc(text) +
      '</p><small>A new peer may take a minute to load a room.</small></div>'
    this.emit()
  }
  // strict: rethrow after resetting the screen so a calling dialog can show the error inline.
  async boot(to?: string, strict = false): Promise<void> {
    if (!this.m) this.loading('Connecting to your Freenet peer…')
    try {
      this.rooms = await this.api('rooms')
      this.rooms.sort(
        (a: any, b: any) =>
          Number(b.name === 'Orbit Studio') - Number(a.name === 'Orbit Studio') || a.name.localeCompare(b.name),
      )
      if (!this.rooms.length) {
        if (this.voice?.sid) await this.voice.leave(false)
        this.welcome()
        return
      }
      const target =
        [to, this.get('last', ''), this.rooms.find((x: any) => x.name === 'Orbit Studio')?.owner_key].find((id: any) =>
          this.rooms.some((x: any) => x.owner_key === id),
        ) || this.rooms[0].owner_key
      if (target !== this.room || !this.m) {
        if (this.voice?.sid) await this.voice.leave(this.rooms.some((r: any) => r.owner_key === this.room))
        this.room = target
        this.etag = ''
        this.set('last', this.room)
        this.m = null
        this.reset()
        this.loading('Syncing messages and members…')
        this.resultsHtml = ''
        this.local = this.get('.' + this.room, { blocked: [], saved: [], mute: [], read: {} })
        this.dest = this.local.dest || 'general'
        this.draftValue = this.get(this.draftKey(), '')
        await this.refresh(true)
      } else await this.refresh(true)
    } catch (e: any) {
      if (strict) {
        if (!this.m) this.welcome()
        throw e
      }
      if (!this.m) this.welcome(e.message)
      else this.error(e)
    }
  }
  welcome(msg = ''): void {
    this.m = null
    this.room = ''
    this.splash = true
    this.resultsHtml = ''
    this.railHtml = ''
    this.sideHtml = ''
    this.peopleHtml = ''
    this.topHtml = ''
    this.chatHtml = `<div class="welcome"><div class="hill"></div><img src="/logo.svg" width="56"><h1>Freecord</h1><p>${esc(msg || 'Your communities on Freenet. Create a private space or join one with a Freecord invitation.')}</p><div class="actions">${action('new', 'Create community', 'Plus', '', 'primary')}${action('join', 'Join with code', 'UserPlus')}${action('directory', 'Find by key', 'Compass')}${action('claim', 'Check application', 'KeyRound')}${this.native && !this.native.vaultCtx && this.native.vaultToken ? action('unlock', 'Unlock identity', 'KeyRound') : ''}${this.native ? action('recover', 'Use recovery phrase', 'KeyRound') + action('restore', 'Open identity file', 'KeyRound') : ''}${action('reload', 'Retry', 'RefreshCw')}</div>${this.rooms.map((r: any) => action('room', r.name, 'Orbit', r.owner_key)).join('')}</div>`
    this.pageTitle = 'Freecord'
    this.emit()
  }
  async refresh(force = false): Promise<void> {
    if (!this.room) return
    if (this.refreshing) {
      if (!force) return
      await this.refreshing.catch(() => {})
      return this.refresh(true)
    }
    const before = this.room
    this.refreshing = (async () => {
      const raw = await this.api('snapshot', {}, !force)
      if (this.room !== before) return
      if (!this.online && this.m) {
        this.notice('Peer connected')
        this.checkCompat()
      }
      this.online = true
      this.statusText = ''
      this.lastSnapshot = Date.now()
      if (!raw) {
        if (this.voice?.sid) this.voice.update(this.m, this.local.blocked)
        this.emit()
        return
      }
      const prev = this.m
      this.m = build(raw, prev?.space || this.get('layout.' + this.room, null))
      this.etag = raw.tag
      if (this.m.space.v !== prev?.space.v) this.set('layout.' + this.room, this.m.space)
      if (this.isDM() ? !this.m.byKey.has(this.dest.slice(1)) : !this.m.space.channels.some((c: any) => c.id === this.dest))
        this.dest = 'general'
      if (prev && this.pref.alerts && document.hidden && window.Notification?.permission === 'granted') {
        const old = new Set([...prev.posts, ...prev.dms].map((x: any) => x.id))
        const latest = this.posts()
          .filter((p: any) => p.key !== this.m.self && !old.has(p.id) && !this.local.mute.includes(p.channel))
          .at(-1)
        if (latest)
          new Notification('Freecord · ' + nick(this.m, latest.key), {
            body: this.pref.private ? 'New message' : latest.text.slice(0, 120),
          })
      }
      if (!document.hidden) {
        const now = Date.now()
        for (const c of this.m.space.channels) this.local.read[c.id] ??= now
        for (const person of this.m.members) this.local.read['@' + person.verifying_key] ??= now
        this.local.read[this.dest] = now
      }
      this.save()
      this.splash = false
      this.update()
      if (this.voice?.sid) this.voice.update(this.m, this.local.blocked)
    })()
    try {
      await this.refreshing
    } catch (e: any) {
      this.online = false
      if (this.m) {
        this.statusText = 'Peer unavailable'
        this.emit()
        if (force) throw e
      } else throw e
    } finally {
      this.refreshing = null
    }
  }
  async write(op: string, p: any = {}): Promise<any> {
    const out = await this.api(op, p)
    try {
      await this.refresh(true)
    } catch (e: any) {
      this.error('Action sent. Refresh failed · ' + e.message)
    }
    return out
  }
  async manifest(log: string, fn: (s: any) => any): Promise<void> {
    if (!this.m.admin) throw Error('Owner only')
    const s = structuredClone(this.m.space)
    fn(s)
    s.v++
    s.log = log
    const text = pack(s)
    this.fits(text)
    await this.write('send', { text })
  }
  fits(s: string): void {
    const bytes = new TextEncoder().encode(s).length
    if (bytes > Math.min(62000, this.m.config.max_message_size - 80))
      throw Error('Message exceeds the room limit. Shorten it or use a smaller file.')
  }
  unread(id: string): number {
    return this.posts().filter(
      (p: any) =>
        p.key !== this.m.self &&
        p.channel === id &&
        id !== this.dest &&
        !this.local.mute.includes(id) &&
        this.local.read[id] &&
        Date.parse(p.timestamp) > this.local.read[id],
    ).length
  }
  selectDest(id: string, rootId = ''): void {
    if (!this.m) return
    if (this.record) {
      this.record.cancelled = true
      this.record.stop()
    }
    this.reset()
    this.dest = id
    this.thread = rootId
    this.mode = this.isDM() ? 'dm' : 'chat'
    this.local.read[id] = Date.now()
    this.local.dest = id
    this.save()
    this.draftValue = this.get(this.draftKey(), '')
    this.showSide = false
    this.showPeople = false
    this.update()
    this.draftEl?.focus()
  }
  link(p: any): string {
    return '#' + [this.room, p.channel, p.id].join('/')
  }

  // ---- HTML fragments (all user content escaped via esc/rich) -----------
  isOnline(k: string): boolean {
    return this.m.presence.some(
      (x: any) => x.who === k && x.status === 'Online' && Math.abs(Date.now() - Date.parse(x.at)) < 95000,
    )
  }
  relation(k: string): { sent: boolean; received: boolean; friends: boolean } {
    const f = this.m.friends.get(k) || {}
    return { sent: !!f.sent, received: !!f.received, friends: !!(f.sent && f.received) }
  }
  get friendsView(): boolean {
    return this.mode === 'friends' && !!this.m
  }
  avatarBadge(k: string, size = 32, edge = 'border-side'): string {
    return `<span class="relative flex-none" style="width:${size}px;height:${size}px"><span class="block h-full w-full overflow-hidden rounded-full">${face(avatarIndex(this.m, k))}</span>${this.isOnline(k) ? `<span class="absolute bottom-0 right-0 h-10 w-10 rounded-full border-2 ${edge} bg-green" aria-label="Online"></span>` : ''}</span>`
  }
  pendingCount(): number {
    return this.m.members.filter((x: any) => {
      if (x.verifying_key === this.m.self || this.local.blocked.includes(x.verifying_key)) return false
      const r = this.relation(x.verifying_key)
      return r.received && !r.sent
    }).length
  }
  dmListHtml(): string {
    const m = this.m
    const q = this.dmQuery.trim().toLowerCase()
    const lastAt = new Map<string, number>()
    for (const p of m.dms) lastAt.set(p.channel.slice(1), Math.max(lastAt.get(p.channel.slice(1)) || 0, Date.parse(p.timestamp) || 0))
    const list = m.members
      .filter((x: any) => x.verifying_key !== m.self && !this.local.blocked.includes(x.verifying_key))
      .filter(
        (x: any) =>
          !q ||
          nick(m, x.verifying_key).toLowerCase().includes(q) ||
          String(x.member_id || '').toLowerCase().includes(q) ||
          x.verifying_key.toLowerCase().includes(q),
      )
      .sort(
        (a: any, b: any) =>
          (lastAt.get(b.verifying_key) || 0) - (lastAt.get(a.verifying_key) || 0) ||
          nick(m, a.verifying_key).localeCompare(nick(m, b.verifying_key)),
      )
    if (!list.length)
      return `<p class="px-10 py-14 text-md text-sub">${q ? 'No matches.' : 'No members to message yet.'}</p>`
    return list
      .map((x: any) => {
        const k = x.verifying_key
        const n = this.unread('@' + k)
        const active = this.mode === 'dm' && this.dest === '@' + k
        return `<button class="flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left ${active ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'}" data-act="dm" data-id="${esc(k)}">${this.avatarBadge(k, 32)}<span class="min-w-0 flex-1 truncate text-lg font-medium">${esc(nick(m, k))}</span>${n ? `<b class="rounded-full bg-purple px-6 text-xs font-semibold text-white">${n}</b>` : ''}</button>`
      })
      .join('')
  }
  dmSidebarHtml(): string {
    const pending = this.pendingCount()
    return `<div class="flex flex-col gap-8">
 <input id="dm-search" type="search" autocomplete="off" aria-label="Find or start a conversation" placeholder="Find or start a conversation" value="${esc(this.dmQuery)}" class="w-full rounded-2xl border border-border bg-rail px-12 py-9 text-md text-text">
 <button data-act="friends" class="flex w-full items-center gap-10 rounded-3xl px-10 py-7 text-left text-lg font-medium ${this.mode === 'friends' ? 'bg-tint text-text' : 'text-sub hover:bg-surface hover:text-text'}">${I('Users', 18)}<span class="flex-1">Friends</span>${pending ? `<b class="min-w-18 rounded-full bg-red px-6 text-center text-xs font-bold text-white">${pending}</b>` : ''}</button>
 <div class="mt-8 flex items-center justify-between pl-10 pr-2">
  <span class="text-xs font-bold uppercase tracking-caps text-sub">Direct Messages</span>
  ${btn('new-dm', 'Plus', 'Start a conversation', '', '', 16)}
 </div>
 <div id="dm-list-items" class="flex flex-col gap-2">${this.dmListHtml()}</div>
</div>`
  }
  friendRow(k: string, actions = ''): string {
    const m = this.m
    const bio = m.statuses.get(k)
    return `<div class="flex items-center gap-12 rounded-4xl border border-border bg-surface px-12 py-10">
 ${this.avatarBadge(k, 36, 'border-surface')}
 <div class="min-w-0 flex-1"><strong class="block truncate text-base font-semibold" style="color:${hue(m, k)}">${esc(nick(m, k))}</strong><small class="block truncate">${esc(bio?.bio || bio?.status || m.byKey.get(k)?.member_id || '')}</small></div>
 <div class="flex flex-none items-center gap-6">${actions}</div>
</div>`
  }
  friendsBodyHtml(): string {
    const m = this.m
    const q = this.friendSearch.trim().toLowerCase()
    const match = (k: string) =>
      !q ||
      nick(m, k).toLowerCase().includes(q) ||
      String(m.byKey.get(k)?.member_id || '').toLowerCase().includes(q) ||
      k.toLowerCase().includes(q)
    const members = m.members.filter((x: any) => x.verifying_key !== m.self && !this.local.blocked.includes(x.verifying_key) && match(x.verifying_key))
    const secondary = 'flex items-center gap-6 rounded-xl border border-border px-12 py-8 text-md font-medium text-sub hover:bg-field hover:text-text'
    if (this.friendTab === 'online' || this.friendTab === 'all') {
      const list = members.filter((x: any) => {
        const r = this.relation(x.verifying_key)
        return r.friends && (this.friendTab === 'all' || this.isOnline(x.verifying_key))
      })
      if (!list.length)
        return this.friendTab === 'online'
          ? empty('Users', q ? 'No online friends match' : 'No one is online', q ? 'Try another name.' : 'When a friend is online, they will show up here.')
          : empty('Users', q ? 'No friends match' : 'No friends yet', q ? 'Try another name.' : 'Send a friend request from the Add Friend tab.')
      return list.map((x: any) => this.friendRow(x.verifying_key, action('dm', 'Message', 'MessageCircle', x.verifying_key, 'primary'))).join('')
    }
    if (this.friendTab === 'pending') {
      const incoming = members.filter((x: any) => {
        const r = this.relation(x.verifying_key)
        return r.received && !r.sent
      })
      const outgoing = members.filter((x: any) => {
        const r = this.relation(x.verifying_key)
        return r.sent && !r.received
      })
      if (!incoming.length && !outgoing.length)
        return empty('UserPlus', q ? 'No pending requests match' : 'No pending requests', 'Friend requests you receive or send show up here.')
      return (
        (incoming.length ? `<div class="cap">Incoming · ${incoming.length}</div>` : '') +
        incoming.map((x: any) => this.friendRow(x.verifying_key, action('friend', 'Accept', 'Check', x.verifying_key, 'primary'))).join('') +
        (outgoing.length ? `<div class="cap">Outgoing · ${outgoing.length}</div>` : '') +
        outgoing.map((x: any) => this.friendRow(x.verifying_key, action('friend', 'Cancel request', 'X', x.verifying_key, secondary))).join('')
      )
    }
    const candidates = members.filter((x: any) => {
      const r = this.relation(x.verifying_key)
      return !r.friends
    })
    if (!candidates.length)
      return `<div class="empty">${I('UserRoundPlus', 32)}<h3>${q ? 'No members match' : 'Everyone is already a friend'}</h3><p>${q ? 'Try another name.' : 'Invite more people to this community to add them here.'}</p></div>` + (q ? '' : action('invite', 'Invite people', 'UserRoundPlus', '', 'primary'))
    return (
      '<p class="text-md text-sub">Friends are members of this community. Send a request, then message them directly once accepted.</p>' +
      candidates
        .map((x: any) => {
          const r = this.relation(x.verifying_key)
          const act = r.received
            ? action('friend', 'Accept', 'Check', x.verifying_key, 'primary')
            : r.sent
              ? `<span class="${secondary} opacity-disabled">Request sent</span>`
              : action('friend', 'Send request', 'UserPlus', x.verifying_key, 'primary')
          return this.friendRow(x.verifying_key, act)
        })
        .join('')
    )
  }
  friendsTopHtml(): string {
    const pending = this.pendingCount()
    const tab = (id: string, label: string, extra = '') =>
      `<button data-act="friend-tab" data-id="${id}" class="flex items-center gap-6 rounded-2xl px-12 py-6 text-lg font-medium ${this.friendTab === id ? 'bg-field text-text' : 'text-sub hover:bg-surface hover:text-text'}">${label}${extra}</button>`
    return `${btn('mobile', 'Menu', 'Channels', '', 'mobile')}<div class="title">${I('Users', 23)}<h2>Friends</h2></div><div class="ml-14 flex min-w-0 flex-1 items-center gap-6 overflow-x-auto">${tab('online', 'Online')}${tab('all', 'All')}${tab('pending', 'Pending', pending ? `<b class="rounded-full bg-red px-6 text-xs font-bold text-white">${pending}</b>` : '')}<button data-act="friend-tab" data-id="add" class="flex flex-none items-center gap-6 rounded-2xl bg-purple px-12 py-6 text-lg font-medium text-white hover:bg-purple">Add Friend</button></div><div class="toolbar">${btn('people', 'Users', 'Active Now', '', 'members-btn')}</div>`
  }
  friendsChatHtml(): string {
    return `<div class="flex min-h-full flex-col px-20 py-14">
 <input id="friend-search" type="search" autocomplete="off" aria-label="Search friends" placeholder="Search" value="${esc(this.friendSearch)}" class="w-full rounded-2xl border border-border bg-rail px-12 py-9 text-md text-text">
 <div id="friends-body" class="mt-14 flex flex-col gap-8">${this.friendsBodyHtml()}</div>
</div>`
  }
  activeNowHtml(): string {
    const m = this.m
    const live = [...m.sessions.values()].filter((s: any) => Math.abs(Date.now() - s.at) < 90000)
    const byChannel = new Map<string, string[]>()
    for (const s of live) {
      const list = byChannel.get(s.c) || []
      if (!list.includes(s.key)) list.push(s.key)
      byChannel.set(s.c, list)
    }
    const calls = [...byChannel.entries()]
      .map(([cid, keys]) => {
        const c = m.space.channels.find((x: any) => x.id === cid)
        if (!c) return ''
        return `<div class="rounded-4xl border border-border bg-surface p-12">
 <div class="flex items-center gap-8 text-md font-semibold text-text">${I(cIcon(c.type), 16)}<span class="truncate">${esc(c.name)}</span></div>
 <small class="mt-4 block text-xs text-green">● Voice · ${keys.length} active</small>
 <div class="mt-8 flex flex-col gap-6">${keys.map((k) => `<div class="flex items-center gap-8">${this.avatarBadge(k, 24, 'border-surface')}<span class="truncate text-md text-body">${esc(nick(m, k))}</span></div>`).join('')}</div>
</div>`
      })
      .join('')
    const online = m.members.filter(
      (x: any) =>
        x.verifying_key !== m.self &&
        !this.local.blocked.includes(x.verifying_key) &&
        this.isOnline(x.verifying_key) &&
        !live.some((s: any) => s.key === x.verifying_key),
    )
    const roster = online.length
      ? `<div class="cap">Online · ${online.length}</div>` + online.map((x: any) => this.member(x.verifying_key)).join('')
      : ''
    return `<header><h3>Active Now</h3></header><div class="roster flex flex-col gap-8">${calls}${roster}${!calls && !roster ? empty('Activity', 'Quiet for now', 'Online friends and active voice calls show up here.') : ''}</div>`
  }
  item(c: any): string {
    const n = this.unread(c.id)
    const live = [...this.m.sessions.values()].filter(
      (s: any) => s.c === c.id && Math.abs(Date.now() - s.at) < 90000,
    )
    return `<div class="channel ${this.dest === c.id ? 'active' : ''}"><button data-act="channel" data-id="${esc(c.id)}">${I(cIcon(c.type), 18)}<span>${esc(c.name)}</span>${n ? '<b>' + n + '</b>' : this.local.mute.includes(c.id) ? I('BellOff', 14) : ''}</button>${this.m.admin ? btn('change-channel', 'Settings', 'Edit channel', c.id, '', 15) : ''}</div>${live.map((s: any) => '<small class="live">' + (s.hand ? '✋ ' : '● ') + esc(nick(this.m, s.key)) + '</small>').join('')}`
  }
  member(k: string): string {
    const bio = this.m.statuses.get(k)
    const active = this.m.presence.some(
      (x: any) => x.who === k && x.status === 'Online' && Math.abs(Date.now() - Date.parse(x.at)) < 95000,
    )
    return `<div class="person">${avatar(this.m, k, 36)}<button class="name" data-act="person" data-id="${esc(k)}"><strong style="color:${hue(this.m, k)}">${esc(nick(this.m, k))}${k === this.m.owner ? I('Crown', 14) : ''}</strong><small>${active ? '● Online · ' : ''}${esc(bio?.bio || bio?.status || this.m.byKey.get(k)?.member_id)}</small></button></div>`
  }
  nav(): void {
    const m = this.m
    const c = this.current()
    const dm = this.mode === 'dm' || this.mode === 'friends' || this.isDM()
    const group: string[] = [...new Set<string>(m.space.channels.map((x: any) => x.group as string))]
    const r = this.rooms.find((x: any) => x.owner_key === this.room)
    const name = m.space.name || r?.name || 'Community'
    this.railHtml = `<button data-act="dm-list" title="Direct messages" aria-label="Direct messages" class="brand"><img src="/logo.svg" width="42"></button><hr>${this.rooms.map((r, i) => `<button class="server ${this.room === r.owner_key ? 'chosen' : ''}" style="--h:${[265, 160, 24, 212, 339][i % 5]}" title="${esc(r.name)}" aria-label="${esc(r.name)}" data-id="${r.owner_key}" data-act="room">${I(({ 'Orbit Studio': 'Orbit', 'Dev Garden': 'Leaf', 'Night Shift': 'Moon' } as Record<string, string>)[r.name] || ['Orbit', 'Leaf', 'Moon', 'Code2', 'Rocket'][i % 5], 24)}</button>`).join('')}${btn('add-room', 'Plus', 'Add a community', '', 'server add', 23)}<div class="spacer"></div>${btn('about', 'Network', 'Peer details', '', 'peer', 21)}`
    this.sideHtml = `<div class="brandline"><b>Freecord</b>${btn('inbox', 'Inbox', 'Inbox') + btn('prefs', 'Settings', 'Preferences')}</div>
 <div class="navscroll"><button class="hero" data-act="manage"><span>${esc(name)} ${I('ChevronDown', 18)}</span></button>
 ${this.native ? action('backup', 'Save identity before closing', 'KeyRound', '', 'wide') : ''}
 <div class="shorts">${action('invite', 'Invite people', 'UserRoundPlus') + action('dm-list', dm ? 'Channels' : 'Direct messages', dm ? 'Hash' : 'MessageCircle') + action('events', 'Events', 'CalendarDays')}</div>
 ${
   dm
     ? this.dmSidebarHtml()
     : group
         .map(
           (g: any) =>
             `<div class="cap"><button data-act="fold" data-id="${esc(g)}">${I(this.local.fold?.includes(g) ? 'ChevronRight' : 'ChevronDown', 13)}${esc(g)}</button>${m.admin ? btn('new-channel', 'Plus', 'Add channel', g, '', 16) : ''}</div>${
               this.local.fold?.includes(g)
                 ? ''
                 : m.space.channels
                     .filter((c: any) => c.group === g)
                     .map((c: any) => this.item(c))
                     .join('')
             }`,
         )
         .join('')
 }
 </div>
 <button class="status" data-act="about">${I('Network', 15)}<span id="status">${this.statusText || (this.online ? 'Freenet · ' + esc(this.session?.mode ?? '') : 'Disconnected')}</span>${I(m.config.privacy_mode === 'Private' ? 'Lock' : 'Globe', 13)}</button>
 <div class="me">${avatar(m, m.self, 35)}<button class="name" data-act="profile"><strong>${esc(nick(m, m.self))}</strong><small>${esc(m.statuses.get(m.self)?.status || 'My profile')}</small></button>${btn('profile', 'SlidersHorizontal', 'Edit profile')}</div>`
    if (this.friendsView) {
      this.topHtml = this.friendsTopHtml()
      this.peopleHtml = this.activeNowHtml()
    } else {
      this.topHtml = `${btn('mobile', 'Menu', 'Channels', '', 'mobile')}<div class="title">${I(cIcon(c.type), 23)}<h2>${esc(c.name)}</h2></div><span class="topic">${esc(c.topic)}</span><div class="toolbar">
 ${btn('mute', this.local.mute.includes(this.dest) ? 'BellOff' : 'Bell', 'Channel notifications') + btn('pins', 'Pin', 'Pinned messages') + btn('saved', 'Bookmark', 'Saved messages') + btn('people', 'Users', 'Members', '', 'members-btn')}
 <button class="search" data-act="search">${I('Search', 16)}<span>Search</span><kbd>⌘ K</kbd></button>${btn('manage', 'Ellipsis', 'Community menu')}</div>`
      const nonowners = m.members.filter((x: any) => x.verifying_key !== m.owner)
      const sections: [string, any[]][] = [
        ['Owner', m.members.filter((x: any) => x.verifying_key === m.owner)],
        ...m.space.roles.map((r: any) => [r.name, nonowners.filter((x: any) => role(m, x.verifying_key) === r)]),
        ['Members', nonowners.filter((x: any) => !role(m, x.verifying_key))],
      ]
      this.peopleHtml = `<header><h3>Members <span>${m.members.length}</span></h3>${btn('invite', 'UserPlus', 'Create invite')}</header><div class="roster">${sections
        .filter(([, xs]) => xs.length)
        .map(
          ([n, xs]) =>
            `<div class="cap">${esc(n)} · ${xs.length}</div>${xs.map((x: any) => this.member(x.verifying_key)).join('')}`,
        )
        .join('')}</div>`
    }
    this.pageTitle = (this.friendsView ? 'Friends' : c.name) + ' · ' + name + ' · Freecord'
  }
  bubble(p: any): string {
    const m = this.m
    const id = esc(p.id)
    const name = nick(m, p.key)
    const ref = p.reply_to
    const rr = ref && m.byMessage.get(ref.message_id)
    const count = m.posts.filter((x: any) => x.root === p.id).length
    const reactions = Object.entries(p.reactions || {})
      .map(
        ([e, n]) =>
          `<button data-act="react" data-id="${id}" data-emoji="${esc(e)}" class="reaction ${p.reactors?.[e]?.includes(m.me.member_id) ? 'mine' : ''}">${esc(e)} <span>${esc(n)}</span></button>`,
      )
      .join('')
    return `<article id="p${id}" class="post ${m.space.pins.includes(p.id) ? 'pinned' : ''}">${ref ? `<button data-act="jump" data-id="${esc(ref.message_id)}" class="quote">${I('Reply', 13)}<b>${esc(rr ? nick(m, rr.key) : ref.author)}</b> ${esc(rr && !this.local.blocked.includes(rr.key) ? rr.text.slice(0, 90) : 'Original unavailable')}</button>` : ''}
 <div class="body">${avatar(m, p.key)}<div class="bodytext">
 <div class="by"><button data-act="person" data-id="${esc(p.key)}" style="color:${hue(m, p.key)}">${esc(name)}</button>${p.key === m.owner ? I('Crown', 14) : ''}<time title="${esc(new Date(p.timestamp).toLocaleString())}">${time(p.timestamp)}</time>${p.edited ? '<small>edited</small>' : ''}${m.space.pins.includes(p.id) ? I('Pin', 13) : ''}${this.local.saved.includes(p.id) ? I('Bookmark', 14) : ''}</div>
 <div class="content">${rich(p.text, m)}</div>${media(p)}${poll({ ...p, self: m.self })}
 ${p.invite ? action('accept-dm', 'Accept invitation', 'UserPlus', id) : ''}
 ${reactions ? '<div class="reactions">' + reactions + btn('react-picker', 'SmilePlus', 'Add reaction', p.id, '', 15) + '</div>' : ''}
 ${!this.thread && (count || this.current().type === 'forum') ? action('thread', count ? count + ' replies' : 'Start discussion', 'MessagesSquare', p.id, 'thread') : ''}
 </div></div>
 <div class="tools">${!p.dm ? btn('react-picker', 'SmilePlus', 'React', p.id) + btn('reply', 'Reply', 'Reply', p.id) + btn('thread', 'MessagesSquare', 'Thread', p.id) : ''}${btn('post-menu', 'Ellipsis', 'Message actions', p.id)}</div></article>`
  }
  composeChatHtml(): string {
    if (this.friendsView) return this.friendsChatHtml()
    const m = this.m
    const c = this.current()
    const call = ['voice', 'stage'].includes(c.type)
    const list = this.posts().filter(
      (p: any) =>
        !p.join &&
        p.channel === this.dest &&
        (this.thread ? p.id === this.thread || p.root === this.thread : !p.root),
    )
    let last = ''
    const intro = this.thread
      ? `<div class="ribbon">${action('back', 'Back to ' + c.name, 'ArrowLeft')} Thread</div>`
      : call
        ? `<div class="join">${I(cIcon(c.type), 26)}<h3>${esc(c.name)}</h3>${this.voice?.sid && this.voice.c === this.dest ? action('hangup', 'Disconnect', 'PhoneOff', '', 'danger') : action('voice', c.type === 'stage' && !m.admin && !role(m, m.self)?.speak ? 'Listen' : 'Join voice', 'Headphones', c.id, 'primary')}</div>`
        : ''
    return (
      intro +
      (list.length
        ? list
            .map((p: any) => {
              const today = day(p.timestamp)
              const sep =
                last === today
                  ? ''
                  : `<div class="date"><span>${today === day(Date.now()) ? 'Today' : today}</span></div>`
              last = today
              return sep + this.bubble(p)
            })
            .join('')
        : empty(cIcon(c.type), 'Welcome to ' + c.name, c.topic))
    )
  }
  composerState(): void {
    if (this.friendsView) {
      this.contextHtml = ''
      this.draftDisabled = true
      return
    }
    const c = this.current()
    const outdated = this.compat().blockSend
    const locked = !this.isDM() && !canPost(this.m.space, c, this.m.self, this.m.owner)
    const context = outdated
      ? 'Update required to keep sending messages'
      : this.reply
        ? 'Replying to ' + nick(this.m, this.recordOf(this.reply)?.key)
        : this.edit
          ? 'Editing message'
          : this.file
            ? this.file.name
            : this.record
              ? 'Recording a voice note…'
              : locked
                ? 'Posting restricted in this channel'
                : ''
    this.contextHtml = context
      ? `<div class="row">${esc(context)} ${locked || outdated ? '' : btn('cancel', 'X', 'Cancel')}</div>`
      : ''
    this.draftPlaceholder = outdated
      ? 'Update required to send messages'
      : locked
        ? 'Read only'
        : this.thread
          ? 'Reply in thread'
          : this.isDM()
            ? 'Message @' + c.name
            : c.type === 'forum'
              ? 'Start a discussion'
              : 'Message #' + c.name
    this.draftDisabled = locked || outdated
    this.sendIcon = this.sendBusy ? 'Clock' : 'Send'
  }
  resultsHtmlCompute(): string {
    const m = this.m
    const q = this.search.toLowerCase().trim().split(/\s+/)
    const drawer = this.drawer
    const a = this.posts().filter((p: any) =>
      drawer === 'pins'
        ? m.space.pins.includes(p.id)
        : drawer === 'saved'
          ? this.local.saved.includes(p.id)
          : drawer === 'events'
            ? p.event
            : drawer === 'inbox'
              ? p.dm || p.text.includes('@' + nick(m, m.self))
              : q.every((t: any) =>
                  t.startsWith('in:')
                    ? m.space.channels.find((c: any) => c.id === p.channel)?.name.toLowerCase() === t.slice(3)
                    : t.startsWith('from:')
                      ? nick(m, p.key).toLowerCase().includes(t.slice(5))
                      : t === 'has:file'
                        ? p.file || p.art
                        : p.text.toLowerCase().includes(t),
                ),
    )
    return (
      (drawer === 'events' ? action('event', 'Schedule an event', 'Calendar', '', 'wide') : '') +
        a
          .sort((x, y) =>
            drawer === 'events' ? x.event - y.event : Date.parse(y.timestamp) - Date.parse(x.timestamp),
          )
          .map(
            (p: any) =>
              `<button data-act="jump" data-id="${esc(p.id)}"><strong>${esc(nick(m, p.key))}</strong><small>${esc(p.event ? new Date(p.event).toLocaleString() : day(p.timestamp))}</small><span>${esc(p.text.slice(0, 160) || p.file?.name)}</span></button>`,
          )
          .join('') || empty('Inbox', 'Nothing here yet')
    )
  }
  panelState(): void {
    const label = {
      pins: 'Pinned messages',
      saved: 'Saved messages',
      events: 'Events',
      search: 'Search',
      inbox: 'Inbox',
    }[this.drawer]
    this.panelTitle = label || ''
    this.resultsHtml = this.drawer ? this.resultsHtmlCompute() : ''
  }
  compute(): void {
    if (!this.m) return
    this.nav()
    this.chatHtml = this.composeChatHtml()
    this.composerState()
    this.panelState()
  }
  update(): void {
    if (!this.m) {
      this.emit()
      return
    }
    this.compute()
    this.emit()
  }
  setSearch(value: string): void {
    this.search = value
    if (this.m) {
      this.panelState()
      this.emit()
    }
  }

  // ---- channel / dialogs -------------------------------------------------
  channelForm(existing: any, group?: string): void {
    const m = this.m
    const c = existing || {
      id: idOf(),
      type: 'text',
      name: '',
      group: group || 'Community',
      topic: '',
    }
    this.dialog(
      existing ? 'Edit channel' : 'Create channel',
      fieldInput('Name', 'name', c.name, 32) +
        fieldInput('Category', 'group', c.group, 30) +
        fieldInput('Topic', 'topic', c.topic, 150, 'text', false) +
        (c.id === 'general'
          ? ''
          : fieldSelect(
              'Channel type',
              'type',
              ['text', 'forum', 'voice', 'stage', 'announcement'].map((t: any) => [t, t]),
              c.type,
            )) +
        fieldSelect(
          'Slow mode in Freecord',
          'slow',
          [
            ['0', 'Off'],
            ['5', '5 seconds'],
            ['30', '30 seconds'],
            ['300', '5 minutes'],
          ],
          c.slow,
        ) +
        fieldSelect(
          'Who can post in Freecord',
          'write',
          [['', 'All eligible members'], ...m.space.roles.map((r: any) => [r.id, r.name])],
          c.write,
        ) +
        (c.id === 'general'
          ? ''
          : fieldSelect('Who can decrypt new messages', 'read', [['', 'Community'], ...m.space.roles.map((r: any) => [r.id, r.name])], c.read)) +
        '<small>Restricted channels use a separate key. Changes apply to future messages. Channel names and roles are visible within the community.</small>' +
        (existing ? action('page', 'Add a history page', 'Plus', c.id) : '') +
        (existing && c.id !== 'general' ? action('remove-channel', 'Remove channel', 'Trash2', c.id, 'danger') : ''),
      async (v: any) => {
        await this.manifest('Updated channel ' + v.name, (s: any) => {
          s.channels = s.channels.filter((x: any) => x.id !== c.id)
          s.channels.splice(existing ? m.space.channels.indexOf(c) : s.channels.length, 0, {
            ...c,
            ...v,
          })
        })
        this.selectDest(c.id)
      },
    )
  }
  manage(): void {
    const m = this.m
    const cmds = [
      ...(this.native ? [['backup', 'Save encrypted identity file', 'KeyRound']] : []),
      ...(m.admin ? [['reports', 'Member reports', 'ShieldCheck']] : []),
      ...(m.admin || m.space.deputies?.includes(m.self) ? [['moderation', 'Moderation queue', 'EyeOff']] : []),
      ['directory', 'Find community by key', 'Compass'],
      ['claim', 'Check application', 'KeyRound'],
      ['game', 'Play rock, paper, scissors', 'Gamepad2'],
      ['contracts', 'Contract instances', 'Network'],
      ...(m.admin ? [['invite', 'Invite people', 'UserPlus'], ['requests', 'Member applications', 'UserPlus']] : []),
      ['profile', 'Edit my profile', 'CircleUserRound'],
      ['rules', 'Community rules', 'BookOpen'],
      ['about', 'Peer and room details', 'Network'],
      ['audit', 'Community changes', 'History'],
      ['read-all', 'Mark all as read', 'CheckCheck'],
      ['export', 'Export visible messages', 'Download'],
    ]
    if (m.admin)
      cmds.splice(
        1,
        0,
        ['new-channel', 'Create channel', 'Plus'],
        ['change-channel', 'Edit current channel', 'Settings', this.isDM() ? 'general' : this.dest],
        ['settings', 'Community settings', 'SlidersHorizontal'],
        ['roles', 'Roles & moderation', 'ShieldCheck'],
        ['stickers', 'Custom emoji', 'SmilePlus'],
      )
    else cmds.push(['leave', 'Leave community', 'LogOut', '', 'danger'])
    this.dialog(m.space.name || 'Community', iconList(cmds))
  }
  person(id: string): void {
    const m = this.m
    if (id === m.self) return this.profile()
    const p = m.byKey.get(id)
    if (!p) return this.notice('Member is no longer here')
    const f = m.friends.get(id)
    const blocked = this.local.blocked.includes(id)
    const list = [
      ['dm', 'Direct message', 'MessageCircle', id],
      [
        'friend',
        f?.sent ? 'Withdraw friendship' : f?.received ? 'Accept friend request' : 'Send friend request',
        'Heart',
        id,
      ],
      ['block', blocked ? 'Unblock' : 'Block locally', 'Ban', id],
      ['copy-key', 'Copy full verifying key', 'KeyRound', id],
    ]
    if (this.rooms.length > 1) list.push(['share-room', 'Send invitation via DM', 'UserPlus', id])
    if (m.admin) {
      list.push(
        ['assign', 'Assign role', 'Shield', id],
        ['timeout', 'Set or clear timeout', 'Timer', id],
        p.deputized_by?.includes(m.me.member_id)
          ? ['revoke-deputy', 'Revoke deputy', 'UserMinus', id]
          : ['deputize', 'Grant deputy', 'ShieldCheck', id],
      )
    }
    if (m.admin && id !== m.owner) list.push(['ban', 'Ban from Freecord room', 'Ban', id, 'danger'])
    this.dialog(
      nick(m, id),
      `<small>${esc(p.member_id)} · ${esc(m.statuses.get(id)?.status || 'Member')}</small><p>${esc(m.statuses.get(id)?.bio)}</p><code>${esc(id)}</code>` +
        iconList(list),
    )
  }
  profile(): void {
    const m = this.m
    const p = m.statuses.get(m.self)
    this.dialog(
      'My profile',
      `<div class="faces">${color.map((_, i) => `<label><input type="radio" name="avatar" value="${i}" ${(p?.avatar || 0) === i ? 'checked' : ''}>${face(i)}</label>`).join('')}</div>` +
        fieldInput('Nickname', 'nick', nick(m, m.self), 30) +
        fieldInput('About me', 'bio', p?.bio, 100, 'text', false) +
        fieldSelect(
          'Status shared with this room',
          'status',
          ['Available', 'Away', 'Busy', 'Invisible'].map((t: any) => [t, t]),
          p?.status,
        ) +
        '<small>Saved as a Freecord profile message visible to members. Status is manual.</small>',
      async (v: any) => {
        if (v.nick !== nick(m, m.self)) await this.api('nick', { nick: v.nick })
        await this.write('send', {
          text: pack({ k: 'profile', bio: v.bio, status: v.status, avatar: Number(v.avatar) }),
        })
      },
    )
  }
  messageMenu(id: string): void {
    const m = this.m
    const p = this.recordOf(id)
    if (!p) return
    const cmds = [
      ['save', this.local.saved.includes(id) ? 'Remove bookmark' : 'Save message', 'Bookmark', id],
      ['copy', 'Copy text', 'Copy', id],
      ['link', 'Copy local link', 'Link', id],
    ]
    if (!p.dm) {
      cmds.unshift(
        ['reply', 'Reply', 'Reply', id],
        ['thread', 'Open thread', 'MessagesSquare', p.root || id],
        ['react-picker', 'React', 'SmilePlus', id],
      )
      if (m.admin) cmds.push(['pin', m.space.pins.includes(id) ? 'Unpin' : 'Pin message', 'Pin', id])
      if (p.key !== m.self && !m.admin) cmds.push(['report', 'Report privately to owner', 'Shield', id])
      if (p.key !== m.owner && m.space.deputies?.includes(m.self)) cmds.push(['mod-hide', 'Hide as deputy', 'EyeOff', id])
      if (p.key === m.self) cmds.push(['edit', 'Edit', 'Pencil', id], ['delete', 'Delete', 'Trash2', id, 'danger'])
      else if (m.admin) cmds.push(['hide', 'Hide in Freecord', 'EyeOff', id, 'danger'])
    } else if (p.key !== m.self) cmds.push(['purge', 'Purge incoming DM', 'Trash2', id, 'danger'])
    this.dialog('Message', iconList(cmds))
  }
  picker(id: string): void {
    const m = this.m
    this.dialog(
      id ? 'Add a reaction' : 'Emoji',
      `<div class="emoji">${emoji.map((x: any) => `<button data-act="${id ? 'react' : 'insert'}" data-id="${esc(id)}" data-emoji="${x}">${x}</button>`).join('')}</div>` +
        (id ? '' : m.space.emotes.map((e: any) => action('emote', ':' + e.name + ':', 'Smile', e.name)).join('')),
    )
  }
  insert(s: string): void {
    const el = this.draftEl
    if (el) {
      el.setRangeText(s, el.selectionStart, el.selectionEnd, 'end')
      el.focus()
      this.draftValue = el.value
    } else this.draftValue += s
    if (!this.edit) this.set(this.draftKey(), this.draftValue)
    this.composerState()
    this.emit()
  }
  go(id: string): void {
    const p = this.recordOf(id)
    if (!p) return this.notice('Message outside current history')
    this.selectDest(p.channel, p.root || '')
    requestAnimationFrame(() => {
      const el = document.getElementById('p' + p.id)
      el?.scrollIntoView({ block: 'center' })
      el?.classList.add('flash')
    })
  }
  async copy(t: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(t)
      this.notice('Copied')
    } catch {
      this.dialog('Copy manually', fieldArea('Select and copy', 'manual', t, 20000))
      this.selectModalText = true
      this.emit()
    }
  }
  async sendPost(extra: any): Promise<void> {
    const m = this.m
    const c = this.current()
    if (!this.isDM() && !canPost(m.space, c, m.self, m.owner)) throw Error('Restricted channel')
    if (!m.admin && !this.isDM() && !this.edit && c.slow) {
      const last = m.posts.filter((p: any) => p.key === m.self && p.channel === this.dest).at(-1)
      const wait = Math.ceil((Date.parse(last?.timestamp) + Number(c.slow) * 1000 - Date.now()) / 1000)
      if (wait > 0) throw Error('Slow mode · wait ' + wait + ' seconds')
    }
    if (!m.admin && !this.isDM() && m.space.words.some((w: any) => extra.text.toLowerCase().includes(w.toLowerCase())))
      throw Error('Filtered word. Review community rules.')
    const obj = { k: 'post', c: this.dest, root: this.thread || undefined, ...extra }
    if (obj.file?.url && !this.isDM() && pack(obj).length > 54000) {
      const destination = this.room
      const source = obj.file
      const size = Math.min(54000, m.config.max_message_size - 250)
      if (size < 1 || source.url.length > size * 16) throw Error('File too large for this room.')
      const parts = []
      for (let i = 0; i < source.url.length; i += size) {
        if (this.room !== destination) throw Error('Community changed. Upload stopped.')
        this.notice('Sending file · ' + (parts.length + 1) + ' / ' + Math.ceil(source.url.length / size))
        const res = await this.api('send', {
          room: destination,
          text: pack({ k: 'part', c: obj.c, data: source.url.slice(i, i + size) }),
        })
        parts.push(res.message_id)
      }
      if (this.room !== destination || this.dest !== obj.c)
        throw Error('Channel changed. Reselect the file to retry.')
      obj.file = { name: source.name, parts }
    }
    const text = pack(obj)
    this.fits(text)
    if (this.isDM()) await this.api('dm', { text, target: this.dest.slice(1) })
    else if (this.edit) await this.api('edit', { id: this.edit, text })
    else if (this.reply) await this.api('reply', { id: this.reply, text })
    else await this.api('send', { text })
  }
  async send(): Promise<any> {
    if (this.record) {
      this.record.stop()
      return
    }
    if (this.compat().blockSend) throw Error(SEND_BLOCK_MESSAGE)
    if (this.working || this.draftDisabled || (!this.draftValue.trim() && !this.file)) return
    let text = this.draftValue.trim()
    if (!this.edit && !this.file && /^\/(poll|event|help|invite|nick|search)$/.test(text)) {
      this.setDraft('')
      return this.handle(text.slice(1) === 'nick' ? 'profile' : text.slice(1))
    }
    if (/^\/roll\b/.test(text)) text = '🎲 Rolled **' + (1 + Math.floor(Math.random() * 6)) + '**'
    if (text.startsWith('/me ')) text = '*' + nick(this.m, this.m.self) + ' ' + text.slice(4) + '*'
    const d = this.draftKey()
    const before = this.draftValue
    this.working = true
    this.sendBusy = true
    this.composerState()
    this.emit()
    try {
      await this.sendPost(this.edit ? { ...this.recordOf(this.edit).data, text } : { text, file: this.file || undefined })
      if (d === this.draftKey()) {
        if (before === this.draftValue) this.setDraft('')
        this.edit = this.reply = ''
        this.file = null
        this.scroll = true
        this.composerState()
        this.emit()
      }
      await this.refresh(true)
    } finally {
      this.working = false
      this.sendBusy = false
      if (this.m) {
        this.composerState()
        this.emit()
      }
    }
  }
  setDraft(value: string, save = true): void {
    this.draftValue = value
    if (save && !this.edit) this.set(this.draftKey(), value)
    this.emit()
  }
  async encodeFile(f: any, limit: number): Promise<any> {
    let blob = f
    if (f.type.startsWith('image/') && f.size > limit && f.type !== 'image/svg+xml') {
      const bmp = await createImageBitmap(f)
      const canvas = document.createElement('canvas')
      for (let width = 950; width > 64; width = Math.floor(width * 0.7)) {
        const ratio = Math.min(1, width / Math.max(bmp.width, bmp.height))
        canvas.width = bmp.width * ratio
        canvas.height = bmp.height * ratio
        canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
        blob = await new Promise((ok: any) => canvas.toBlob(ok, 'image/webp', 0.78))
        if (blob.size <= limit) break
      }
      bmp.close()
    }
    if (blob.size > limit)
      throw Error('File too large. Maximum ' + Math.floor(limit / 1024) + ' KiB after compression.')
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result as string)
      r.onerror = reject
      r.readAsDataURL(blob)
    })
    const name = f.name || 'Voice message.webm'
    const fixed = url.replace(/;codecs=[^;]+;/, ';')
    return (
      attachment({ name, url: fixed }) || {
        name,
        url: 'data:application/octet-stream;base64,' + url.split(',')[1],
      }
    )
  }
  async attach(f: any): Promise<void> {
    const key = this.draftKey()
    const result = await this.encodeFile(
      f,
      Math.max(
        64,
        Math.min(
          this.isDM() ? 8000 : 524288,
          Math.floor((this.m.config.max_message_size - 300) * (this.isDM() ? 0.7 : 10)),
        ),
      ),
    )
    if (key !== this.draftKey()) return
    this.file = result
    this.composerState()
    this.emit()
  }
  async voiceNote(): Promise<void> {
    if (this.record) {
      this.record.stop()
      return
    }
    if (this.native) throw Error('Use the local media client to record audio.')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const format = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((x: any) =>
      MediaRecorder.isTypeSupported(x),
    )
    try {
      const chunks: Blob[] = []
      const d = this.draftKey()
      const recorder: MediaRecorder & { cancelled?: boolean } = (this.record = new MediaRecorder(stream, {
        mimeType: format,
        audioBitsPerSecond: 16000,
      }))
      recorder.ondataavailable = (e: any) => chunks.push(e.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((t: any) => t.stop())
        clearTimeout(this.recordTimer ?? undefined)
        this.record = null
        this.composerState()
        this.emit()
        if (!recorder.cancelled && d === this.draftKey())
          this.attach(new Blob(chunks, { type: recorder.mimeType })).catch(this.error.bind(this))
      }
      recorder.start()
      this.recordTimer = setTimeout(() => recorder.stop(), this.isDM() ? 2600 : 15000)
      this.composerState()
      this.emit()
    } catch (e: any) {
      stream.getTracks().forEach((t: any) => t.stop())
      throw e
    }
  }

  inviteLink(code: string): string {
    const query = '?invitation=' + encodeURIComponent(code)
    const contract = location.pathname.match(/^\/v1\/contract\/web\/([^/]+)(?:\/|$)/)
    return contract ? 'https://freenet.org/open#' + contract[1] + '/' + query : location.origin + '/' + query
  }
  validInvite(code: any): string {
    return typeof code === 'string' && code.startsWith('FC2.') && code.length <= 20000 ? code : ''
  }
  readInviteUrl(): string {
    const params = new URLSearchParams(location.search)
    const fromQuery = params.get('invitation')
    if (fromQuery !== null) {
      params.delete('invitation')
      const query = params.toString()
      try {
        history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash)
      } catch {}
      const code = this.validInvite(fromQuery)
      if (code) return code
    }
    const match = location.hash.match(/^#invite=(.+)$/)
    if (!match) return ''
    try {
      history.replaceState(null, '', location.pathname + location.search)
    } catch {}
    try {
      return this.validInvite(decodeURIComponent(match[1]))
    } catch {
      return ''
    }
  }
  async follow(): Promise<void> {
    const invite = this.readInviteUrl()
    if (invite) {
      this.pendingInvite = invite
      return this.handle('join')
    }
    const [r, , id] = location.hash.slice(1).split('/')
    if (id && this.rooms.some((x: any) => x.owner_key === r)) {
      if (r !== this.room) await this.boot(r)
      this.go(id)
    }
  }

  // ---- actions -----------------------------------------------------------
  async handle(op: string, id = '', el: any = null): Promise<any> {
    const m = this.m
    if (
      this.working &&
      ['room', 'channel', 'edit', 'send', 'upload', 'reply', 'add-room', 'dm', 'leave', 'new', 'join'].includes(op)
    )
      return
    if (this.modal && !['reveal', 'copy-key', 'secret-toggle'].includes(op)) this.closeModal()
    if (op === 'close') return
    if (op === 'unlock' && this.native) {
      if (this.native.vaultToken && !this.native.vaultSalt)
        return this.native.openAutoVault(this.native.vaultToken).then(() => this.boot())
      return this.dialog(
        'Identity needs restore',
        '<p>This link uses an older vault format that cannot be opened automatically. Use <b>Open identity file</b> with your backup file.</p>',
      )
    }
    if (op === 'backup' && this.native) return this.showBackup()
    if (op === 'recover' && this.native)
      return this.dialog(
        'Restore from recovery phrase',
        secretField('Recovery phrase · 24 words', 'phrase') +
          '<small>Your identity is restored from your encrypted vault on Freenet. Never share these words.</small>',
        async (v: any) => {
          this.modalProgress({ done: null, text: 'Deriving your keys…' }, 'Restoring…')
          const { vaultToken } = await deriveRecovery(v.phrase)
          this.modalProgress({ done: null, text: 'Looking for your vault on Freenet… this can take up to a minute.' }, 'Restoring…')
          await this.native.openAutoVault(vaultToken)
          this.modalProgress({ done: null, text: 'Loading your communities…' }, 'Restoring…')
          await this.boot(undefined, true)
          if (!this.rooms.length) throw Error('Vault opened, but it has no communities. Check that the phrase is correct.')
        },
        'Restore',
      )
    if (op === 'restore' && this.native)
      return this.dialog(
        'Open identity file',
        '<input name="vault" type="file">' +
          secretField('Recovery phrase · 24 words (for v4 backups)', 'phrase', { required: false }) +
          '<small>Choose a backup file, or leave it empty and enter only your recovery phrase to restore from Freenet. Version 3 backups migrate automatically; new v4 backups also need their recovery phrase.</small>',
        async (v: any) => {
          if (!v.vault?.size) {
            if (!String(v.phrase || '').trim()) throw Error('Choose a backup file or enter your recovery phrase.')
            this.modalProgress({ done: null, text: 'Looking for your vault on Freenet… this can take up to a minute.' }, 'Restoring…')
            const { vaultToken } = await deriveRecovery(v.phrase)
            await this.native.openAutoVault(vaultToken)
            this.modalProgress({ done: null, text: 'Loading your communities…' }, 'Restoring…')
            await this.boot(undefined, true)
            if (!this.rooms.length) throw Error('Vault opened, but it has no communities. Check that the phrase is correct.')
            return
          }
          const text = await v.vault.text()
          const d = JSON.parse(text)
          const out = await restore(text, v.phrase)
          const entries = Object.entries(out) as [string, any][]
          if (!entries.length || !entries.every(([k, u]: [string, any]) => /^[A-Za-z0-9_-]{43}$/.test(k) && typeof u.seed === 'string'))
            throw Error('Invalid identity file')
          const legacy = d?.v === 3
          const phrase = legacy ? generateRecoveryPhrase() : validateRecoveryPhrase(v.phrase)
          const { vaultToken } = await deriveRecovery(phrase)
          const merged = { ...this.native.users, ...out }
          if (!legacy) {
            try {
              await this.native.openAutoVault(vaultToken)
            } catch {
              this.native.users = merged
              await this.native.createAutoVault(vaultToken)
              await this.boot()
              return
            }
            for (const [k, u] of entries) this.native.users[k] = u
            this.native.persist()
          } else {
            this.native.users = merged
            await this.native.createAutoVault(vaultToken)
          }
          await this.boot()
          if (legacy) await this.showBackup(phrase)
        },
        'Open',
      )
    if (op === 'claim')
      return this.dialog(
        'Check application',
        fieldArea('Private receipt', 'receipt', '', 2048),
        async (v: any) => {
          const out = await this.api('claim', { receipt: v.receipt })
          const created = this.native && !this.native.vaultCtx
          const phrase = created ? await this.newRecoveryIdentity() : ''
          await this.boot(out.room)
          if (created) await this.showBackup(phrase)
          else if (this.native) this.notice('Identity encrypted in your contract vault.')
        },
        'Check and join',
      )
    if (op === 'directory')
      return this.dialog(
        'Find community',
        fieldInput('Community owner key', 'owner', '', 48),
        async (v: any) => {
          const result = await this.api('lookup', { owner: v.owner })
          if (!result.open)
            return this.dialog(result.name, '<p>' + esc(result.description) + '</p><small>Applications closed.</small>')
          this.dialog(
            result.name,
            '<p>' + esc(result.description) + '</p>' +
              fieldInput('Your nickname', 'nick') +
              fieldArea('Why do you want to join? Sent privately to the owner.', 'note', '', 320),
            async (x: any) => {
              const { receipt } = await this.api('apply', { owner: v.owner, ...x })
              this.dialog(
                'Save your private receipt',
                fieldArea('Anyone holding this can claim your membership', 'code', receipt, 2048) +
                  '<small>Keep this secret. Use Check application with this receipt after approval.</small>' +
                  action('copy-key', 'Copy receipt', 'Copy', receipt),
              )
            },
            'Apply',
          )
        },
        'Look up',
      )
    if (op === 'reload') return this.boot()
    if (op === 'add-room')
      return this.dialog(
        'Add community',
        iconList([
          ['new', 'Create a community', 'Plus'],
          ['join', 'Join with invite code', 'UserPlus'],
        ]),
      )
    if (op === 'new' || op === 'join') {
      const invite = op === 'join' ? this.pendingInvite : ''
      this.pendingInvite = ''
      return this.dialog(
        op === 'new' ? 'Create community' : 'Join community',
        fieldInput('Your nickname', 'nick', m ? nick(m, m.self) : '', 25) +
          (op === 'new'
            ? fieldInput('Community name', 'name') +
              fieldCheck('Public room · anyone with the key may read', 'public') +
              '<small>Encrypted by default. Each community is a Freecord room.</small>'
            : fieldArea('Portable Freecord invite code', 'code', invite, 20000)),
        async (v: any) => {
          const step = (done: any, total: any) => {
            if (!this.modal) return
            const text = !done
              ? 'Contacting Freenet… this can take up to a minute.'
              : done >= total
                ? 'Almost done…'
                : `Setting up your community · ${done} of ${total}`
            this.modalProgress({ done, total: total || 1, text }, done >= total ? 'Finishing…' : op === 'new' ? 'Creating…' : 'Joining…')
          }
          if (op === 'new') step(0, 1)
          else this.modalSubmitText('Joining…')
          const out = await this.api(op === 'new' ? 'create' : 'accept', {
            ...v,
            public: !!v.public,
            progress: step,
          })
          const created = this.native && !this.native.vaultCtx
          const phrase = created ? await this.newRecoveryIdentity() : ''
          await this.boot(out.room)
          if (out.warning) this.error(out.warning)
          if (created) await this.showBackup(phrase)
          else if (this.native)
            this.notice(
              this.native.vaultCtx
                ? 'Identity encrypted in your contract vault.'
                : 'Save your identity before closing · Community menu → Save encrypted identity file',
            )
        },
        op === 'new' ? 'Create' : 'Join',
      )
    }
    if (op === 'room') {
      this.showSide = false
      if (id === this.room) return this.selectDest('general')
      return this.boot(id)
    }
    if (!m) return
    if (op === 'contracts')
      return this.dialog(
        'Native Freenet contracts',
        m.topics
          .map(
            (t: any) =>
              '<small>' +
              esc(t.kind) +
              ' / ' +
              esc(t.slot) +
              ' · ' +
              t.rows +
              ' records · policy ' +
              t.version +
              '</small><code>' +
              esc(t.key) +
              '</code>',
          )
          .join(''),
      )
    if (op === 'report')
      return this.dialog(
        'Report a message',
        fieldArea('Reason · encrypted for the owner', 'note', '', 800),
        (v: any) => this.write('report', { id, note: v.note }),
        'Send report',
      )
    if (op === 'reports')
      return this.dialog(
        'Member reports',
        m.reports
          .map((r: any) => '<p><b>' + esc(nick(m, r.who)) + '</b> · ' + esc(r.note) + '</p>' + action('jump', 'View reported message', 'MessageCircle', r.message))
          .join('') || '<p>No reports.</p>',
      )
    if (op === 'moderation')
      return this.dialog(
        'Deputy actions',
        m.moderation
          .map(
            (r: any) =>
              '<p>' +
              esc(nick(m, r.who)) +
              ' · ' +
              esc(new Date(r.at).toLocaleString()) +
              '</p><code>' +
              esc(r.message) +
              '</code>' +
              (r.who === m.self ? action('mod-show', 'Undo hiding', 'Eye', r.message) : ''),
          )
          .join('') || '<p>No hidden posts.</p>',
      )
    if (op === 'mod-hide' || op === 'mod-show') return this.write('moderate', { id, hidden: op === 'mod-hide' })
    if (op === 'approve' || op === 'decline') return this.write('decide', { target: id, allow: op === 'approve' })
    if (op === 'requests')
      return this.dialog(
        'Applications',
        m.requests
          .map(
            (v: any) =>
              '<div><b>' +
              esc(v.name) +
              '</b><p>' +
              esc(v.note) +
              '</p>' +
              (v.decision === 'pending'
                ? action('approve', 'Approve', 'UserPlus', v.who) + action('decline', 'Decline', 'UserMinus', v.who)
                : esc(v.decision)) +
              '</div>',
          )
          .join('') || '<p>No applications yet. Enable applications in community settings.</p>',
      )
    if (op === 'game') {
      if (this.isDM()) throw Error('Open a channel to play.')
      const moves = m.activity.filter((x: any) => x.c === this.dest && ['rock', 'paper', 'scissors'].includes(x.move))
      const mine = moves.find((x: any) => x.who === m.self)
      const verdict = (other: any) =>
        !mine ? '' : mine.move === other ? 'Draw' : ({ rock: 'scissors', scissors: 'paper', paper: 'rock' } as Record<string, string>)[mine.move] === other ? 'You win' : 'You lose'
      return this.dialog(
        'Rock, paper, scissors',
        '<small>Open moves in this channel. Play again to change your move.</small>' +
          iconList(['rock', 'paper', 'scissors'].map((x: any) => ['move', x, 'Gamepad2', x])) +
          moves
            .map((x: any) => '<p>' + esc(nick(m, x.who)) + ' · ' + esc(x.move) + ' ' + (x.who === m.self ? '' : verdict(x.move)) + '</p>')
            .join(''),
      )
    }
    if (op === 'move') {
      await this.write('move', { c: this.dest, move: id })
      return this.handle('game')
    }
    if (op === 'soundboard')
      return this.dialog(
        'Soundboard',
        '<small>Plays into the call, including when your microphone is muted.</small>' +
          iconList(['bell', 'drop', 'jingle', 'ping'].map((x: any) => ['tone', x, 'CirclePlay', x])),
      )
    if (op === 'tone') return this.voice?.tone(id)
    if (['ptt', 'hand', 'mic', 'deaf', 'share', 'camera', 'hangup'].includes(op)) return this.voice?.control(op)
    if (['search', 'saved', 'events', 'pins', 'inbox', 'close-drawer'].includes(op)) {
      this.drawer = op === 'close-drawer' || op === this.drawer ? '' : op
      this.search = ''
      this.panelState()
      this.emit()
      requestAnimationFrame(() => document.querySelector<HTMLElement>('#panel input')?.focus())
      return
    }
    if (op === 'mobile') {
      this.showSide = !this.showSide
      this.emit()
      return
    }
    if (op === 'close-side') {
      this.showSide = false
      this.showPeople = false
      this.emit()
      return
    }
    if (op === 'people') {
      if (matchMedia('(max-width: 1100px)').matches) this.showPeople = !this.showPeople
      else this.hidePeople = !this.hidePeople
      this.emit()
      return
    }
    if (op === 'channel') return this.selectDest(id)
    if (op === 'dm') {
      if (this.local.blocked.includes(id)) throw Error('Unblock the member to chat.')
      return this.selectDest('@' + id)
    }
    if (op === 'dm-list') {
      if (this.mode === 'dm' || this.mode === 'friends' || this.isDM()) return this.selectDest('general')
      this.mode = 'dm'
      this.update()
      this.showSide = true
      this.emit()
      return
    }
    if (op === 'thread') return this.selectDest(this.dest, this.recordOf(id)?.root || id)
    if (op === 'back') return this.selectDest(this.dest)
    if (op === 'jump') return this.go(id)
    if (op === 'manage') return this.manage()
    if (op === 'profile') return this.profile()
    if (op === 'person') return this.person(id)
    if (op === 'post-menu') return this.messageMenu(id)
    if (op === 'new-channel') {
      if (m.space.channels.length >= 150) throw Error('Community channel limit reached.')
      return this.channelForm(null, id)
    }
    if (op === 'change-channel') return this.channelForm(m.space.channels.find((x: any) => x.id === id))
    if (op === 'remove-channel')
      return this.dialog(
        'Remove channel',
        '<p>' + esc('Messages remain in Freecord history.') + '</p>',
        async () => {
          await this.manifest('Removed a channel', (s: any) => (s.channels = s.channels.filter((x: any) => x.id !== id)))
          this.selectDest('general')
        },
        'Remove',
      )
    if (op === 'invite' && !m.admin)
      return this.dialog('Community access', '<p>Ask the owner to generate a signed invitation.</p>' + action('copy-key', 'Copy community key', 'Copy', this.room))
    if (op === 'invite') {
      const { code } = await this.api('invite')
      const link = this.inviteLink(code)
      return this.dialog(
        'Invite people',
        fieldArea('Freecord invite · reusable until revoked', 'code', code, 20000) +
          `<label>Invite link<input type="text" name="link" value="${esc(link)}" readonly></label>` +
          '<small>Share privately. The link opens Freecord with this invitation prefilled. Every recipient who joins creates their own member identity.</small>' +
          action('copy-invite-link', 'Copy invite link', 'Link', link, 'primary') +
          action('copy-invite', 'Copy code', 'Copy', code),
      )
    }
    if (op === 'leave')
      return this.dialog(
        'Leave community',
        '<p>' + esc('This removes the local membership. Back up your identity first.') + '</p>',
        async () => {
          await this.api('leave')
          await this.boot()
        },
        'Leave',
      )
    if (op === 'rules')
      return this.dialog('Community rules', `<p class="content">${esc(m.space.rules || 'No rules set.')}</p>`)
    if (op === 'settings')
      return this.dialog(
        'Community settings',
        fieldInput('Name', 'name', m.space.name || this.rooms.find((x: any) => x.owner_key === this.room).name) +
          fieldArea('Rules', 'rules', m.space.rules, 1500, false) +
          fieldCheck('Allow key lookup of this community', 'listed', m.space.listed) +
          fieldCheck('Allow public applications', 'requests', m.space.openRequests) +
          fieldInput('Public description', 'description', m.space.description || '', 180, 'text', false) +
          fieldInput('Message bytes · 1000–64000', 'size', m.config.max_message_size, 5, 'number') +
          '<small>Listings are public. Applications are encrypted for the owner. The message size setting applies to this client.</small>',
        async (v: any) => {
          if (+v.size < 1000 || +v.size > 64000) throw Error('Use 1,000 to 64,000 bytes')
          await this.manifest('Changed community settings', (s: any) => {
            s.listed = !!v.listed
            s.openRequests = !!v.requests
            s.description = v.description
            s.size = +v.size
            s.rules = v.rules
            s.name = v.name
          })
          this.rooms = await this.api('rooms')
          this.update()
        },
      )
    if (op === 'roles')
      return this.dialog(
        'Roles & moderation',
        '<small>Contracts enforce signed membership, bans and channel posting access. Slow mode, filters and timeouts are client rules.</small>' +
          iconList([
            ['role', 'New role', 'Plus'],
            ...m.space.roles.map((r: any) => ['role', r.name, 'Shield', r.id]),
            ['filter', 'Word filter', 'ShieldAlert'],
            ['bans', 'Freecord bans', 'Ban'],
          ]) +
          '<small>Deputies can hide posts and publish announcements. Only the owner can ban members.</small>',
      )
    if (op === 'filter')
      return this.dialog(
        'Filtered words',
        fieldArea('One phrase per line', 'words', m.space.words.join('\n'), 512, false),
        (v: any) =>
          this.manifest('Changed word filter', (s: any) => {
            s.words = v.words
              .split('\n')
              .map((w: any) => w.trim())
              .filter(Boolean)
          }),
      )
    if (op === 'role') {
      const r = m.space.roles.find((v: any) => v.id === id)
      return this.dialog(
        'Role',
        fieldInput('Name', 'name', r?.name, 25) +
          fieldInput('Display color', 'color', r?.color || '#ab91ff', 8, 'color') +
          fieldCheck('Publish announcements', 'announce', r?.announce) +
          fieldCheck('Speak on stage after joining', 'speak', r?.speak) +
          (r ? action('drop-role', 'Delete role', 'Trash2', id, 'danger') : ''),
        (v: any) =>
          this.manifest('Updated ' + v.name, (s: any) => {
            s.roles = [
              ...s.roles.filter((x: any) => x.id !== id),
              { id: id || idOf(), ...v, announce: !!v.announce, speak: !!v.speak },
            ]
          }),
      )
    }
    if (op === 'drop-role')
      return this.manifest('Removed role', (s: any) => {
        if (s.channels.some((c: any) => c.write === id || c.read === id))
          throw Error('Update channel permissions before deleting this role.')
        s.roles = s.roles.filter((x: any) => x.id !== id)
        for (const k in s.assign) if (s.assign[k] === id) delete s.assign[k]
      })
    if (op === 'assign')
      return this.dialog(
        'Assign role',
        fieldSelect(
          'Role',
          'role',
          [['', 'Member'], ...m.space.roles.map((r: any) => [r.id, r.name])],
          m.space.assign[id],
        ),
        (v: any) => this.manifest('Changed role for ' + nick(m, id), (s: any) => (s.assign[id] = v.role)),
      )
    if (op === 'page')
      return this.dialog(
        'Add a history page',
        '<p>' +
          esc('Create four new contracts for future posts, polls, votes and attachments. The current history stays visible.') +
          '</p>',
        () => this.write('page', { c: id }),
        'Add storage',
      )
    if (op === 'timeout')
      return this.dialog(
        'Freecord timeout',
        fieldSelect('Duration', 'mins', [
          ['0', 'Clear'],
          ['5', '5 minutes'],
          ['60', 'One hour'],
          ['1440', 'One day'],
        ]) + '<small>Applies in this client. It cannot block a custom client.</small>',
        (v: any) =>
          this.manifest('Timeout changed for ' + nick(m, id), (s: any) => {
            s.timeouts[id] = {
              start: Date.now(),
              end: v.mins === '0' ? 0 : Date.now() + v.mins * 60000,
            }
          }),
      )
    if (['ban', 'deputize', 'revoke-deputy'].includes(op))
      return this.dialog(
        op + ' · ' + nick(m, id),
        '<p>' +
          esc('Freecord will apply this moderation action to the full key ' + id + '. Banning also revokes the shared invitation credential.') +
          '</p>',
        () => this.write(op, { target: id }),
      )
    if (op === 'unban')
      return this.dialog(
        'Restore member',
        '<p>' +
          esc('Restore this signer and their invitation credential. Anyone who kept the same invitation can use its membership rights again.') +
          '</p>',
        () => this.write('unban', { target: id }),
        'Restore',
      )
    if (op === 'bans')
      return this.dialog(
        'Freecord bans',
        (await this.api('bans'))
          .map((b: any) => '<p>' + esc(b.time) + '</p><code>' + esc(b.key) + '</code>' + action('unban', 'Restore access', 'UserPlus', b.key))
          .join('') || '<p>No bans.</p>',
      )
    if (op === 'audit')
      return this.dialog(
        'Community changes',
        '<small>Owner updates still in Freecord history</small>' +
          m.logs
            .slice()
            .reverse()
            .map((l: any) => `<div>${esc(l.what)} <small>${esc(new Date(l.at).toLocaleString())}</small></div>`)
            .join(''),
      )
    if (op === 'about')
      return this.dialog(
        'Freenet peer',
        `<p>${esc(this.session?.mode ?? '')} · ${esc(m.config.privacy_mode)} room</p><label>Room owner key<code>${this.room}</code></label><label>My verifying key<code>${esc(m.self)}</code></label><p>${m.messages.length} visible records · ${m.config.max_message_size} bytes each</p><small>Last sync ${time(this.lastSnapshot)}. ${esc(m.warning || '')} Restricted channels have separate keys.</small>` +
          action('reload', 'Refresh peer', 'RefreshCw'),
      )
    if (op === 'prefs')
      return this.dialog(
        'Preferences',
        fieldSelect(
          'Color theme',
          'theme',
          [
            ['dark', 'Midnight'],
            ['light', 'Daylight'],
            ['ink', 'Black'],
          ],
          this.pref.theme,
        ) +
          fieldCheck('Compact messages', 'density', this.pref.density) +
          fieldCheck('Share online status in the active community', 'presence', this.pref.presence) +
          fieldCheck('Desktop alerts while in background', 'alerts', this.pref.alerts) +
          fieldCheck('Hide notification previews', 'private', this.pref.private) +
          action('help', 'Keyboard & commands', 'Keyboard'),
        async (v: any) => {
          if (v.alerts && (!window.Notification || (await Notification.requestPermission()) !== 'granted'))
            throw Error('Allow notifications in the browser first.')
          Object.assign(this.pref, {
            theme: v.theme,
            density: !!v.density,
            presence: !!v.presence,
            alerts: !!v.alerts,
            private: !!v.private,
          })
          this.set('prefs', this.pref)
          this.heartbeat()
          this.apply()
        },
      )
    if (op === 'help')
      return this.dialog(
        'Shortcuts & commands',
        '<p>Ctrl / ⌘ + K · Search<br>Enter · Send<br>Shift + Enter · New line<br>Esc · Cancel or close panel<br>↑ · Edit last post</p><code>/poll /invite /event /roll /me /nick /search</code><p>**bold** · *italic* · ~~deleted~~ · ||spoiler|| · `code`</p>',
      )
    if (op === 'read-all') {
      for (const p of this.posts()) this.local.read[p.channel] = Date.now()
      this.save()
      this.update()
      return
    }
    if (op === 'export') {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(this.posts().filter((p: any) => !p.dm), null, 2)], { type: 'application/json' }),
      )
      a.download = 'freecord-' + this.room.slice(0, 8) + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      return
    }
    if (op === 'block' || op === 'fold' || op === 'mute' || op === 'save') {
      const list = ({ block: 'blocked', fold: 'fold', mute: 'mute', save: 'saved' } as Record<string, 'blocked' | 'fold' | 'mute' | 'saved'>)[op]
      const values = (this.local[list] ??= [])
      toggle(values, op === 'mute' ? this.dest : id)
      this.save()
      this.update()
      return
    }
    if (op === 'group') {
      const candidates = m.members.filter((x: any) => x.verifying_key !== m.self && !this.local.blocked.includes(x.verifying_key))
      if (!candidates.length) throw Error('Invite a member first.')
      return this.dialog(
        'New encrypted group',
        fieldInput('Group name', 'title') +
          '<small>Creates a new private Freecord room and sends individual invitations in this community.</small>' +
          candidates.map((x: any) => fieldCheck(nick(m, x.verifying_key), 'to-' + x.verifying_key)).join(''),
        async (v: any) => {
          const targets = candidates.filter((x: any) => v['to-' + x.verifying_key])
          if (!targets.length) throw Error('Select a recipient.')
          const carrier = this.room
          const result = await this.api('create', { name: v.title, nick: nick(m, m.self) })
          const failed = []
          for (const user of targets) {
            try {
              await this.api('dm-invite', { room: carrier, other: result.room, target: user.verifying_key })
            } catch {
              failed.push(user.nickname)
            }
          }
          await this.boot(result.room)
          if (failed.length) this.error('Group created. Invite manually · ' + failed.join(', '))
        },
        'Create & invite',
      )
    }
    if (op === 'friend')
      return this.write('dm', { target: id, text: pack({ k: 'friend', add: !m.friends.get(id)?.sent }) })
    if (op === 'friends') {
      this.edit = ''
      this.reply = ''
      this.file = null
      this.thread = ''
      this.drawer = ''
      this.search = ''
      this.mode = 'friends'
      this.showSide = false
      this.showPeople = false
      this.update()
      return
    }
    if (op === 'friend-tab') {
      if (['online', 'all', 'pending', 'add'].includes(id)) this.friendTab = id as any
      this.update()
      return
    }
    if (op === 'new-dm') {
      const candidates = m.members.filter(
        (x: any) => x.verifying_key !== m.self && !this.local.blocked.includes(x.verifying_key),
      )
      return this.dialog(
        'Start a conversation',
        (candidates.length
          ? iconList(candidates.map((x: any) => ['dm', nick(m, x.verifying_key), 'MessageCircle', x.verifying_key]))
          : '<p>Invite a member first.</p>') +
          '<div class="mt-10 border-t border-border pt-10">' +
          action('group', 'New private group', 'UserPlus') +
          '</div>',
      )
    }
    if (op === 'share-room')
      return this.dialog(
        'Send invitation',
        fieldSelect(
          'Community',
          'other',
          this.rooms.filter((r: any) => r.owner_key !== this.room).map((r: any) => [r.owner_key, r.name]),
        ),
        (v: any) => this.write('dm-invite', { other: v.other, target: id }),
        'Send',
      )
    if (op === 'accept-dm') {
      const invite = this.recordOf(id)
      const other = invite.text.match(/room ([A-Za-z0-9_-]{8})/)?.[1]
      return this.dialog(
        'Join invited community',
        fieldInput('Nickname', 'nick', nick(m, m.self)),
        async (v: any) => {
          const r = await this.api('dm-accept', { nick: v.nick, target: invite.key, other })
          await this.boot(r.room_owner_key)
        },
        'Join',
      )
    }
    if (op === 'copy-invite' || op === 'copy-invite-link' || op === 'copy-key') return this.copy(id)
    if (op === 'copy') return this.copy(this.recordOf(id).text)
    if (op === 'link') return this.copy(location.origin + '/' + this.link(this.recordOf(id)))
    if (op === 'secret-toggle') {
      const box = el?.closest('.secret')
      if (!box) return
      const shown = box.classList.toggle('shown')
      box.querySelector('input[data-secret]')?.setAttribute('type', shown ? 'text' : 'password')
      el.setAttribute('aria-pressed', String(shown))
      el.setAttribute('aria-label', el.getAttribute('aria-label').replace(/^(Show|Hide)/, shown ? 'Hide' : 'Show'))
      el.title = shown ? 'Hide' : 'Show'
      el.innerHTML = I(shown ? 'EyeOff' : 'Eye', 17)
      return
    }
    if (op === 'reveal') {
      el?.classList.toggle('revealed')
      return
    }
    if (op === 'pin' || op === 'hide')
      return this.manifest(op === 'pin' ? 'Changed pins' : 'Hid a message', (s: any) =>
        toggle(op === 'pin' ? s.pins : s.hidden, id),
      )
    if (op === 'delete' || op === 'purge')
      return this.dialog(
        'Remove message',
        '<p>' +
          esc('This operation updates Freecord. Others may retain copies. Uploaded chunks can remain in their file contract.') +
          '</p>',
        () => this.write(op, { id }),
        'Remove',
      )
    if (op === 'preview') {
      const p = this.recordOf(id)
      const url = p.art ? '/field.svg' : p.file.url
      return this.dialog(
        p.file?.name || 'Twilight',
        `<img class="full" alt="Preview" src="${url}"><a href="${url}" download="${esc(p.file?.name || 'Twilight.svg')}">Save image</a>`,
      )
    }
    if (op === 'reply' || op === 'edit') {
      if (this.record) throw Error('Finish recording first.')
      this.file = null
      this.edit = this.reply = ''
      if (op === 'reply') this.reply = id
      else {
        this.edit = id
        this.draftValue = this.recordOf(id).text
        this.emit()
      }
      this.composerState()
      this.emit()
      requestAnimationFrame(() => this.draftEl?.focus())
      return
    }
    if (op === 'cancel') {
      if (this.edit) this.draftValue = this.get(this.draftKey(), '')
      if (this.record) {
        this.record.cancelled = true
        this.record.stop()
      }
      this.reply = this.edit = ''
      this.file = null
      this.composerState()
      this.emit()
      return
    }
    if (op === 'emoji' || op === 'react-picker') return this.picker(id)
    if (op === 'insert') return this.insert(el.dataset.emoji)
    if (op === 'emote') return this.insert(':' + id + ':')
    if (op === 'react') {
      const emojiVal = el.dataset.emoji
      return this.write(
        this.recordOf(id).reactors?.[emojiVal]?.includes(m.me.member_id) ? 'unreact' : 'react',
        { id, emoji: emojiVal },
      )
    }
    if (op === 'add')
      return this.dialog(
        'Add to message',
        iconList([
          ['upload', this.isDM() ? 'Attach file · up to 8,000 bytes' : 'Attach file · up to 512 KiB', 'Paperclip'],
          ['record', 'Voice note', 'Mic'],
          ...(!this.isDM()
            ? [
                ['poll', 'Create poll', 'ChartNoAxesColumn'],
                ['event', 'Schedule event', 'CalendarDays'],
              ]
            : []),
          ['help', 'Commands & formatting', 'Keyboard'],
        ]),
      )
    if (op === 'upload') {
      if (this.edit) throw Error('Finish editing first')
      document.querySelector<HTMLElement>('#upload')?.click()
      return
    }
    if (op === 'record') {
      if (this.edit) throw Error('Finish editing first')
      return this.voiceNote()
    }
    if (op === 'stickers')
      return this.dialog(
        'Custom emoji',
        fieldInput('Short name', 'name', '', 16) +
          '<input type="file" name="icon" accept="image/*" required>' +
          m.space.emotes.map((e: any) => action('drop-emote', 'Remove :' + e.name + ':', 'Trash2', e.name)).join(''),
        async (v: any) => {
          const f = await this.encodeFile(v.icon, 3200)
          if (!/^[a-z0-9_-]+$/i.test(v.name) || !f.url.startsWith('data:image/'))
            throw Error('Use a simple name and a small image.')
          await this.manifest('Added emoji ' + v.name, (s: any) => s.emotes.push({ name: v.name, src: f.url }))
        },
      )
    if (op === 'drop-emote')
      return this.manifest('Removed emoji', (s: any) => (s.emotes = s.emotes.filter((e: any) => e.name !== id)))
    if (op === 'vote') {
      const p = this.recordOf(id)
      const i = Number(el.dataset.option)
      if (!p.options || (p.deadline && p.deadline <= Date.now())) throw Error('Poll closed')
      return this.write('send', {
        text: pack({ k: 'vote', id, option: p.votes.get(m.self) === i ? -1 : i }),
      })
    }
    if (op === 'event' || op === 'poll') {
      if (this.isDM()) this.selectDest(m.space.channels.some((c: any) => c.id === 'events') ? 'events' : 'general')
      if (this.edit || this.reply) throw Error('Finish editing or replying first')
      return this.dialog(
        op === 'poll' ? 'Create a poll' : 'Schedule an event',
        fieldInput(op === 'poll' ? 'Question' : 'Event name', 'text', '', 160) +
          (op === 'poll'
            ? fieldArea('Options · one per line', 'choices', '', 600) +
              fieldSelect('Close after', 'hours', [
                ['0', 'No deadline'],
                ['1', '1 hour'],
                ['24', '1 day'],
                ['168', '1 week'],
              ])
            : fieldInput('Local date & time', 'date', '', 30, 'datetime-local')) +
          '<small>Votes are visible to room members.</small>',
        async (v: any) => {
          const options = v.choices
            ? v.choices
                .split('\n')
                .map((x: any) => x.trim())
                .filter(Boolean)
            : ['Going', 'Maybe', 'Can’t go']
          if (options.length < 2 || options.length > 10) throw Error('Choose 2 to 10 options')
          if (v.date && new Date(v.date).getTime() <= Date.now()) throw Error('Pick a future date')
          await this.sendPost({
            text: v.text,
            options,
            event: v.date ? new Date(v.date).getTime() : 0,
            deadline: +v.hours ? Date.now() + v.hours * 3600000 : 0,
          })
          this.scroll = true
          await this.refresh(true)
        },
        'Publish',
      )
    }
    if (op === 'voice' && this.native && !navigator.mediaDevices?.getUserMedia)
      throw Error('This sandbox cannot open your mic. Use the local client for calls.')
    if (op === 'voice')
      return this.dialog(
        'Join ' + this.current().name,
        '<p>' +
          esc('Direct WebRTC calls may reveal your IP to participants. Voice sessions are announced in this room. Signaling travels in Freecord DMs.') +
          '</p>',
        () => this.voice?.join(m, this.current()),
        'Join',
      )
    if (op === 'send') return this.send()
  }

  // ---- input events ------------------------------------------------------
  draftInput(value: string): void {
    this.draftValue = value
    if (!this.edit) this.set(this.draftKey(), value)
    this.emit()
  }
  draftKeyDown(e: KeyLike): void {
    if (e.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      this.send().catch((err: any) => this.error(err))
    }
    if (e.key === 'ArrowUp' && !this.draftValue && !this.isDM()) {
      const last = this.m?.posts.filter((p: any) => p.channel === this.dest && p.key === this.m.self).at(-1)
      if (last) this.handle('edit', last.id)
    }
  }
  async draftPaste(e: PasteLike): Promise<void> {
    const f = e.clipboardData?.files?.[0]
    if (f) {
      e.preventDefault()
      await this.attach(f)
    }
  }
  async uploadFile(f: File | null): Promise<void> {
    if (f) await this.attach(f)
  }
  keydown(e: KeyboardEvent): void {
    if (
      this.voice?.ptt &&
      e.code === 'KeyV' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !(e.target instanceof Element && e.target.closest('input,textarea,select')) &&
      !this.modal
    )
      this.voice.talk(true)
    if (this.modal || !this.m) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      this.handle('search').catch(this.error.bind(this))
    }
    if (e.key === 'Escape') {
      this.drawer = ''
      this.panelState()
      this.emit()
      this.handle('cancel').catch(this.error.bind(this))
      this.showSide = false
      this.showPeople = false
      this.emit()
    }
  }
  keyup(e: KeyboardEvent): void {
    if (e.code === 'KeyV') this.voice?.talk(false)
  }
  blur(): void {
    this.voice?.talk(false)
  }

  // ---- lifecycle ---------------------------------------------------------
  heartbeat(): void {
    if (this.m && this.pref.presence && !document.hidden && this.m.statuses.get(this.m.self)?.status !== 'Invisible')
      this.api('presence', { status: 'Online' }).catch((e: any) => this.error(e))
  }
  async init(): Promise<void> {
    if (this.initialized) return
    this.initialized = true
    this.loading('Connecting to Freecord…')
    this.checkCompat()
    if (this.native) {
      this.session = { mode: 'Web contract', profile: 'web', ice: [] }
      const cacheMem = new Map()
      this.storage = { getItem: (k: any) => cacheMem.get(k) ?? null, setItem: (k, v) => cacheMem.set(k, v) }
      this.key = 'freecord-web'
    } else {
      this.storage = localStorage
      this.session = await (await fetch('/session')).json()
      this.key = 'freecord-' + this.session!.profile
    }
    this.loadStored()
    this.voice = new Voice(
      (op, args, cache) => this.api(op, args, cache),
      (msg, bad) => this.notice(msg, bad),
      (force: any) => this.refresh(force),
      this.session!.ice,
    )
    this.voice!.el = document.querySelector('#call') as HTMLElement

    // Bind DOM listeners once.
    this.onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest('[data-act]') as HTMLElement | null
      if (!el || (el as HTMLButtonElement).disabled) return
      e.preventDefault()
      this.handle(el.dataset.act ?? '', el.dataset.id, el).catch((err: any) => this.error(err))
    }
    this.onInput = (e: Event) => {
      const el = e.target as HTMLInputElement | null
      if (!this.m || !el?.id) return
      if (el.id === 'dm-search') {
        this.dmQuery = el.value
        const list = document.querySelector('#dm-list-items')
        if (list) list.innerHTML = this.dmListHtml()
      } else if (el.id === 'friend-search') {
        this.friendSearch = el.value
        const body = document.querySelector('#friends-body')
        if (body) body.innerHTML = this.friendsBodyHtml()
      }
    }
    this.onKeyUp = (e: KeyboardEvent) => this.keyup(e)
    this.onBlur = () => this.blur()
    this.onKeyDown = (e: KeyboardEvent) => this.keydown(e)
    this.onVisibility = () => {
      if (!document.hidden && this.m) this.refresh(true).catch((err: any) => this.error(err))
    }
    this.onHashChange = () => {
      this.follow().catch((err: any) => this.error(err))
    }
    document.addEventListener('click', this.onClick)
    document.addEventListener('input', this.onInput)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    document.addEventListener('keydown', this.onKeyDown)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('hashchange', this.onHashChange)

    this.migratedPhrase = ''
    let vaultError = ''
    if (this.native && !this.native.vaultCtx) {
      try {
        if (this.native.vaultToken) {
          this.loading('Opening your encrypted identity…')
          await this.native.openAutoVault(this.native.vaultToken)
        }
        else if (Object.keys(this.native.users).length) this.migratedPhrase = await this.newRecoveryIdentity()
        else if (this.native.vaultSalt)
          vaultError = 'This link uses an older vault format. Open your identity backup file instead.'
      } catch (e: any) {
        vaultError = e.message
      }
    }
    this.pendingInvite = this.readInviteUrl()
    await this.boot()
    if (vaultError) this.error(vaultError)
    else if (this.migratedPhrase) await this.showBackup(this.migratedPhrase)
    if (this.m) {
      if (this.isDM()) {
        this.mode = 'dm'
        this.update()
      }
      await this.follow()
    }
    if (this.pendingInvite) this.handle('join').catch((err: any) => this.error(err))
    else if (
      !vaultError &&
      this.native &&
      this.native.vaultToken &&
      !this.native.vaultCtx &&
      !this.m &&
      !this.modal
    )
      this.handle('unlock').catch((err: any) => this.error(err))

    let pendingPush: ReturnType<typeof setTimeout> | undefined
    const wake = () => {
      clearTimeout(pendingPush)
      pendingPush = setTimeout(async () => {
        if (this.refreshing) await this.refreshing.catch(() => {})
        if (this.m) this.refresh().catch((err: any) => this.error(err))
      }, 125)
    }
    if (this.native) this.native.changed(wake)
    else {
      const updates = new EventSource('/changes')
      updates.onmessage = wake
      updates.onopen = wake
    }
    setInterval(() => this.heartbeat(), 45000)
    this.heartbeat()
    setInterval(() => {
      if (this.m && this.voice?.sid) this.voice.update(this.m, this.local.blocked)
    }, 8000)
    setInterval(() => {
      if (this.m) this.refresh().catch(() => {})
    }, 60000)
  }
}
