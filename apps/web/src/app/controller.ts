import { seal, restore, generateRecoveryPhrase, deriveRecovery, validateRecoveryPhrase } from '../vault.ts'
import { I } from '../icons.ts'
import { build, pack, canPost, attachment } from '../model.ts'
import { buildDebugInfo } from '../debug.ts'
import { FreeMedia, MemoryStore, decodeReference, checkDescriptorContext } from '@freecord/media'
import { WebMediaTransport } from '../features/media/media-transport.ts'
import { compatBanner, SEND_BLOCK_MESSAGE } from '../compat.ts'
import { esc, cIcon, time, day, emoji, color, avatarIndex, nick, role, hue, rich } from '../view.ts'
import { formatFileSize } from '../format.ts'
import { ROOMS_TIMEOUT_MS, SNAPSHOT_TIMEOUT_MS, withTimeout } from '../loading.ts'
import { consumeIncomingUrl } from '../shell-url.ts'
import { Voice } from '../voice.ts'
import { onShellMessage } from 'freenet-shell-bridge'
import { parseShellHash } from '@freecord/transport/shell-hash'
import type { ReactNode } from 'react'
import {
  MAX_DM_BYTES,
  bytesLength,
  conversationFor,
  newIncomingMessages,
  normalizeHome,
  peerName,
  shortKey,
  unreadCount,
  type HomeTab,
  type HomeView,
} from '../features/home/model.ts'
import { homeProfileForm } from '../features/home/ProfileForm.tsx'
import { discoverPublishForm, hideDiscoverForm } from '../features/discover/PublishForm.tsx'
import { parseSettingsSection, type PreserveStatus } from '../features/settings/model.ts'
import type { AppRoute } from './route.ts'
import {
  addCommunityForm,
  applyCommunityForm,
  backupForm,
  claimForm,
  communityClosedNotice,
  contractsForm,
  createCommunityForm,
  createIdentityForm,
  findCommunityForm,
  identityNeedsRestore,
  joinCommunityForm,
  joinInvitedCommunityForm,
  joinVoiceNotice,
  receiptForm,
  recoverForm,
  restoreForm,
} from './dialogs/identity.tsx'
import {
  reportForm, memberReportsForm, deputyActionsForm, applicationsForm, communityAccessForm, invitePeopleForm,
  leaveCommunityForm, communityRulesForm, rolesModerationForm, filteredWordsForm, roleForm,
  assignRoleForm, historyPageForm, timeoutForm, memberActionForm, restoreMemberForm, bansForm, communityChangesForm,
  peerForm, removeChannelForm, removeMessageForm,
} from './dialogs/moderation.tsx'
import {
  channelDialog,
  copyManuallyForm,
  customEmojiForm,
  emojiPickerForm,
  memberProfileForm,
  messageMenuForm,
  newGroupForm,
  pollEventForm,
  preferencesForm,
  previewForm,
  mediaPreviewForm,
  profileForm,
  rpsGameForm,
  sendInvitationForm,
  shortcutsForm,
  soundboardForm,
} from './dialogs/social.tsx'

const toggle = (list: string[], k: string): void => {
  const i = list.indexOf(k)
  if (i === -1) list.push(k)
  else list.splice(i, 1)
}
const idOf = (): string => crypto.randomUUID().slice(0, 12)
declare const __FREECORD_VERSION__: string
const nativeGlobal = (): any => (globalThis as any).freecordClient
const DISCOVER_CATEGORIES = ['gaming', 'music', 'entertainment', 'tech', 'education', 'student', 'art', 'social', 'sports', 'other']
const DISCOVER_OWNER_RE = /^[A-Za-z0-9_-]{43}$/
const discoverMeta = (v: any): { description: string; category: string; tags: string[]; language: string } => {
  const description = String(v.description || '').trim()
  if (/[\u0000-\u001F\u007F-\u009F]/.test(description))
    throw Error('Description contains invalid control characters.')
  if (bytesLength(description) > 280)
    throw Error('Description must be at most 280 bytes. Shorten it (about 140 Vietnamese characters).')
  const tags = String(v.tags || '')
    .split(',')
    .map((t: string) => t.trim().toLowerCase().replace(/\s+/g, '-'))
    .filter((t: string) => /^[a-z0-9-]+$/.test(t))
    .filter((t: string, i: number, a: string[]) => a.indexOf(t) === i)
    .slice(0, 10)
  const language = String(v.language || '').trim().toLowerCase()
  if (language && !/^[a-z]{2,8}$/.test(language))
    throw Error('Language code must be 2–8 lowercase letters (e.g. en, vi).')
  const category = DISCOVER_CATEGORIES.includes(v.category) ? v.category : 'other'
  return { description, category, tags, language }
}

type ModalCallback = (fields: any) => any
interface ModalProgress { done: number | null; total?: number; text: string }
type Screen = { kind: 'loading'; text: string } | { kind: 'welcome'; message: string }
interface ModalState {
  id: number
  title: string
  description?: string
  body: ReactNode
  callback: ModalCallback | null
  submit: string
  error: string
  progress: ModalProgress | null
  submitText: string
  busy: boolean
  wide: boolean
  splitFooter?: boolean
  dialogClass?: string
}
interface Pref {
  theme: string
  density: boolean
  alerts: boolean
  presence?: boolean
  presenceFriends?: boolean
  private?: boolean
  debug?: boolean
}
interface LocalState {
  blocked: string[]
  saved: string[]
  mute: string[]
  read: Record<string, number>
  dest?: string
  fold?: string[]
}
interface SessionState { mode: string; profile: string; ice?: RTCIceServer[]; token?: string; websiteKey?: string }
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
export type { AppRoute } from './route.ts'

export class FreecordController {
  version = 0
  listeners = new Set<Listener>()
  native: any
  storage: StorageLike | null = null
  session: SessionState | null = null
  key = ''
  pref: Pref = { theme: 'dark', density: false, alerts: false }
  m: any = null
  snapshots = new Map<string, { m: any; etag: string }>()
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
  debugOpen = false
  mode = 'chat'
  scroll = true
  jump = ''
  online = false
  search = ''
  friendTab: HomeTab = 'online'
  friendSearch = ''
  dmQuery = ''
  home = false
  discover = false
  settings = false
  about = false
  settingsSection: string = 'general'
  settingsPreserveStatus: PreserveStatus | null = null
  settingsPreserveLoading = false
  discoverEntries: any[] = []
  discoverLoading = false
  discoverLoaded = false
  discoverError = ''
  discoverCategory = 'home'
  discoverQuery = ''
  discoverJoining: Record<string, boolean> = {}
  discoverRefreshing: Promise<void> | null = null
  route: AppRoute = {
    home: false,
    peer: '',
    discover: false,
    settings: false,
    settingsSection: '',
    about: false,
    room: '',
  }
  navigateTo: ((route: AppRoute) => void) | null = null
  g: HomeView | null = null
  gEtag = ''
  gLoading = false
  gError = ''
  gActionError = ''
  gActionErrorTitle = ''
  gRefreshing: Promise<void> | null = null
  gPeer = ''
  gDraft = ''
  gDrafts: Record<string, string> = {}
  gSending = false
  gBusy: Record<string, boolean> = {}
  gRead: Record<string, number> = {}
  gReadSaved: Record<string, number> = {}
  gReadBusy = new Set<string>()
  gLookupKey = ''
  gLookup: { key: string; loading: boolean; error: string; result: any } | null = null
  pendingInvite = ''
  pendingPosts: any[] = []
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
  screen: Screen | null = null
  showSide = false
  showPeople = false
  hidePeople = false
  draftPlaceholder = 'Message'
  draftDisabled = false
  panelTitle = ''
  pageTitle = 'Freecord'
  sendBusy = false
  sendProgress: number | null = null
  sendIcon = 'Send'
  draftEl: HTMLTextAreaElement | null = null
  voice: Voice | null = null
  unmounted = false
  compatStatus = 'ok'
  compatDismissed = false
  releaseChecking = false
  mediaSession: any = null
  mediaHydrating = new Set<string>()
  mediaUrls = new Set<string>()
  initialized = false
  ready = false
  pendingRoute: AppRoute | null = null
  migratedPhrase = ''
  nextModalId = 0
  onClick!: (e: MouseEvent) => void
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
    this.jump = ''
    this.online = false
    this.search = ''
    this.pendingInvite = ''
    this.pendingPosts = []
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
    this.draftPlaceholder = 'Message'
    this.draftDisabled = false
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
    this.pref = { theme: 'dark', density: false, alerts: false, debug: false, ...this.get('prefs', {}) }
    this.debugOpen = !!this.pref.debug
    this.apply()
  }
  debugInfo() {
    return buildDebugInfo(this.home || this.discover || this.about ? null : this.m, {
      build: typeof __FREECORD_VERSION__ === 'string' ? __FREECORD_VERSION__ : '',
      capturedAt: this.lastSnapshot ? new Date(this.lastSnapshot).toLocaleString() : '',
      activeChannel: this.m && !this.isDM() ? this.dest : '',
    })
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
    return [
      ...this.m.posts,
      ...this.m.dms,
      ...this.pendingPosts.filter((p: any) => p.room === this.room),
    ].filter(
      (p: any) =>
        !p.join &&
        !this.local.blocked.includes(p.key) &&
        (!p.dm || !this.local.blocked.includes(p.channel.slice(1))),
    )
  }
  dropPending(localId: string): void {
    this.pendingPosts = this.pendingPosts.filter((p: any) => p.localId !== localId)
  }
  watchPending(pending: any): void {
    let tries = 0
    const tick = (): void => {
      if (this.unmounted || !this.pendingPosts.includes(pending) || tries >= 8) return
      tries++
      this.refresh()
        .catch(() => {})
        .finally(() => {
          if (!this.unmounted && this.pendingPosts.includes(pending)) setTimeout(tick, 1000)
        })
    }
    setTimeout(tick, 800)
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
  dialog(
    title: string,
    body: ReactNode,
    callback: ModalCallback | null = null,
    submit = 'Save',
    wide = false,
    options: { description?: string; splitFooter?: boolean; dialogClass?: string } = {},
  ): void {
    this.modal = {
      id: ++this.nextModalId,
      title,
      ...(options.description ? { description: options.description } : {}),
      body,
      callback,
      submit,
      error: '',
      progress: null,
      submitText: '',
      busy: false,
      wide,
      ...(options.splitFooter ? { splitFooter: true } : {}),
      ...(options.dialogClass ? { dialogClass: options.dialogClass } : {}),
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

  // ---- FreeMedia attachments --------------------------------------------
  mediaConversationId(dest: string): string {
    return dest.startsWith('@') ? `room:${this.room}|dm:${dest.slice(1)}` : `room:${this.room}|channel:${dest}`
  }
  mediaClient(): any {
    if (!this.mediaSession) {
      const transport = new WebMediaTransport({
        native: this.native,
        token: () => this.session?.token || '',
      })
      this.mediaSession = new FreeMedia({
        transport,
        store: new MemoryStore(),
        retryAttempts: 2,
        retryBaseMs: 700,
      })
    }
    return this.mediaSession
  }
  mediaSendContext(): any {
    const m = this.m
    const isDM = this.isDM()
    const mode = isDM || m.config?.privacy_mode === 'Private' ? 'private' : 'public'
    return {
      mode,
      conversationId: this.mediaConversationId(this.dest),
      authorId: m.self,
      epoch: isDM ? 0 : Number.isInteger(m.config?.epoch) ? m.config.epoch : 0,
    }
  }
  mediaPostContext(p: any): any {
    return { conversationId: this.mediaConversationId(p.channel), authorId: p.key }
  }
  revokeMediaUrls(): void {
    for (const url of this.mediaUrls) {
      try {
        URL.revokeObjectURL(url)
      } catch {}
    }
    this.mediaUrls.clear()
    for (const p of [...(this.m?.posts || []), ...(this.m?.dms || [])]) {
      if (p?.media) {
        p.mediaHydrated = false
        p.mediaError = ''
        p.file = null
      }
    }
    this.mediaHydrating.clear()
  }
  async makeThumbnail(bmp: ImageBitmap): Promise<{ blob: Blob; width: number; height: number }> {
    const max = 512
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    let w = Math.max(1, Math.round(bmp.width * scale))
    let h = Math.max(1, Math.round(bmp.height * scale))
    for (let attempt = 0; attempt < 6; attempt++) {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      c.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
      for (const q of [0.8, 0.6, 0.4]) {
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', q))
        if (blob && blob.size <= 32768) return { blob, width: w, height: h }
      }
      w = Math.max(1, Math.floor(w * 0.7))
      h = Math.max(1, Math.floor(h * 0.7))
    }
    throw Error('Could not build a thumbnail for this image')
  }
  async prepareBrowserMedia(source: any): Promise<any> {
    const mimeIn = String(source?.type || '').toLowerCase()
    let name = String(source?.name || 'Attachment')
    if (mimeIn.startsWith('image/')) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(mimeIn)) throw Error('Unsupported image type')
      let bmp: ImageBitmap
      try {
        bmp = await createImageBitmap(source)
      } catch {
        throw Error('Could not decode this image')
      }
      try {
        if (bmp.width > 16384 || bmp.height > 16384 || bmp.width * bmp.height > 40000000)
          throw Error('Image dimensions exceed limits')
        // Re-encode raster images to WebP, which strips EXIF/GPS/ICC metadata.
        const canvas = document.createElement('canvas')
        canvas.width = bmp.width
        canvas.height = bmp.height
        canvas.getContext('2d')!.drawImage(bmp, 0, 0)
        const blob = await new Promise<Blob>((ok, fail) =>
          canvas.toBlob((b) => (b ? ok(b) : fail(Error('Image encoding failed'))), 'image/webp', 0.86),
        )
        if (blob.size > 20 * 1024 * 1024) throw Error('Image too large after optimization')
        const thumb = await this.makeThumbnail(bmp)
        name = (name.replace(/\.[^.]+$/, '') || 'image') + '.webp'
        return {
          name,
          mime: 'image/webp',
          bytes: new Uint8Array(await blob.arrayBuffer()),
          width: bmp.width,
          height: bmp.height,
          thumbnail: {
            bytes: new Uint8Array(await thumb.blob.arrayBuffer()),
            mime: 'image/webp',
            width: thumb.width,
            height: thumb.height,
          },
        }
      } finally {
        bmp.close()
      }
    }
    let mime = mimeIn
    if (!/^(audio\/(webm|ogg|mpeg|mp4)|video\/(mp4|webm)|application\/(pdf|octet-stream|zip)|text\/plain)$/.test(mime))
      mime = 'application/octet-stream'
    const bytes = new Uint8Array(await source.arrayBuffer())
    return { name, mime, bytes }
  }
  scheduleMediaHydration(): void {
    if (!this.m || this.home) return
    const room = this.room
    const dest = this.dest
    setTimeout(() => {
      if (this.room !== room || this.dest !== dest || !this.m) return
      for (const p of this.posts()) {
        if (p.channel === dest && p.media && !p.mediaHydrated) this.hydrateMedia(p).catch(() => {})
      }
    }, 0)
  }
  async hydrateMedia(p: any): Promise<void> {
    if (!p?.media || p.mediaHydrated) return
    const key = this.room + '|' + p.id
    if (this.mediaHydrating.has(key)) return
    this.mediaHydrating.add(key)
    try {
      const fm = this.mediaClient()
      const ctx = this.mediaPostContext(p)
      const desc = decodeReference(p.media)
      checkDescriptorContext(desc, ctx)
      const info = await fm.describe(desc, { ...ctx, requireContext: true })
      let url = ''
      let image = false
      if (info.manifest?.thumbnail) {
        const thumb = await fm.thumbnail(desc, { ...ctx, requireContext: true })
        if (thumb) {
          const blob = new Blob([thumb.bytes], { type: thumb.mime })
          url = URL.createObjectURL(blob)
          this.mediaUrls.add(url)
          image = true
        }
      }
      p.mediaHydrated = true
      p.mediaError = info.manifest ? '' : info.error || 'MANIFEST_UNAVAILABLE'
      p.mediaName = info.manifest?.name || 'Attachment'
      if (info.manifest) {
        p.file = {
          url,
          name: info.manifest.name,
          media: true,
          image,
          mime: info.manifest.mime,
          sizeLabel: formatFileSize(info.manifest.originalSize),
        }
        // The 32 KiB thumbnail is a quick placeholder; swap in the full image for a sharp preview.
        if (image && /^image\/(png|jpeg|webp)$/.test(info.manifest.mime))
          this.loadFullImagePreview(p, fm, ctx, desc, url).catch(() => {})
      }
    } catch (e: any) {
      p.mediaHydrated = true
      p.mediaError = e?.code || 'UNAVAILABLE'
      p.mediaName = 'Attachment'
    } finally {
      this.mediaHydrating.delete(key)
      this.emit()
    }
  }
  async loadFullImagePreview(p: any, fm: any, ctx: any, desc: any, thumbUrl: string): Promise<void> {
    const out = await fm.download(desc, { ...ctx, requireContext: true })
    if (!thumbUrl || !this.mediaUrls.has(thumbUrl) || p.file?.url !== thumbUrl) return
    const url = URL.createObjectURL(new Blob([out.bytes], { type: out.manifest.mime }))
    this.mediaUrls.add(url)
    this.mediaUrls.delete(thumbUrl)
    URL.revokeObjectURL(thumbUrl)
    p.file = { ...p.file, url }
    this.emit()
  }
  async previewMedia(p: any): Promise<void> {
    this.notice('Loading ' + (p.file?.name || 'attachment') + '\u2026')
    try {
      const fm = this.mediaClient()
      const ctx = this.mediaPostContext(p)
      const out = await fm.download(p.media, { ...ctx, requireContext: true })
      const blob = new Blob([out.bytes], { type: out.manifest.mime })
      const url = URL.createObjectURL(blob)
      this.mediaUrls.add(url)
      this.dialog(
        out.manifest.name,
        mediaPreviewForm({
          url,
          name: out.manifest.name,
          mime: out.manifest.mime,
          size: formatFileSize(out.manifest.originalSize),
        }),
        null,
        'Save',
        true,
      )
    } catch (e: any) {
      this.error(e)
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
      } else if (op === 'g-snapshot') {
        const tag = JSON.stringify(value)
        if (cache && this.gEtag === tag) return null
        Object.defineProperty(value, 'tag', { value: tag })
      }
      return value
    }
    const cachedTag = op === 'snapshot' ? this.etag : op === 'g-snapshot' ? this.gEtag : ''
    const res = await fetch('/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-freecord': this.session!.token ?? '',
        ...(cache && cachedTag ? { 'If-None-Match': cachedTag } : {}),
      },
      body: JSON.stringify({ op, room: this.room, ...args }),
    })
    if (res.status === 304) return null
    const out = await res.json()
    if (!res.ok) throw Error(out.error)
    if (op === 'snapshot' || op === 'g-snapshot') {
      const tag = res.headers.get('etag')
      if (op === 'g-snapshot' && cache && tag && tag === this.gEtag) return null
      Object.defineProperty(out, 'tag', { value: tag })
    }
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
      backupForm({ phrase: recovery, backup: data }),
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
    this.releaseFile()
    this.thread = ''
    this.drawer = ''
    this.search = ''
    this.scroll = true
    this.mode = 'chat'
  }
  loading(text: string): void {
    this.splash = true
    this.screen = { kind: 'loading', text }
    if (!this.m) {
      this.draftDisabled = true
      this.draftPlaceholder = 'Loading messages…'
    }
    this.emit()
  }
  // strict: rethrow after resetting the screen so a calling dialog can show the error inline.
  async boot(to?: string, strict = false, keepHome = false): Promise<void> {
    const keepSettings = !!this.route.settings && !to && !keepHome
    const keepAbout = !!this.route.about && !to && !keepHome
    this.revokeMediaUrls()
    if (!this.m) this.loading('Connecting to your Freenet peer…')
    try {
      this.rooms = await withTimeout(
        this.api('rooms'),
        ROOMS_TIMEOUT_MS,
        'Timed out reaching your Freenet peer. Check that the node is running, then try again.',
      )
      this.rooms.sort(
        (a: any, b: any) =>
          Number(b.name === 'Orbit Studio') - Number(a.name === 'Orbit Studio') || a.name.localeCompare(b.name),
      )
      if (!this.rooms.length) {
        if (this.voice?.sid) await this.voice.leave(false)
        // A native client without any identity yet still needs the welcome flow
        // to create, unlock, or restore its vault. Everything else opens Home.
        if (this.native && !this.native.vaultCtx && !this.native.vaultToken && !this.native.vaultSalt) {
          this.welcome()
          return
        }
        this.room = ''
        this.m = null
        this.snapshots.clear()
        this.etag = ''
        this.settings = false
        if (this.route.about) {
          this.home = false
          this.discover = false
          this.settings = false
          this.about = true
          this.gPeer = ''
          this.draftValue = ''
          this.screen = null
          this.splash = false
          this.showSide = false
          this.showPeople = false
          this.goRoute({
            home: false,
            peer: '',
            discover: false,
            settings: false,
            settingsSection: '',
            about: true,
            room: '',
          })
          this.titleState()
          this.emit()
          return
        }
        if (this.route.discover) {
          this.home = false
          this.discover = true
          this.about = false
          this.gPeer = ''
          this.draftValue = ''
          this.screen = null
          this.splash = false
          this.showSide = false
          this.goRoute({
            home: false,
            peer: '',
            discover: true,
            settings: false,
            settingsSection: '',
            about: false,
            room: '',
          })
          this.titleState()
          this.emit()
          await this.refreshDiscover(true)
          return
        }
        this.home = true
        this.discover = false
        this.about = false
        if (!this.route.home) this.gPeer = ''
        this.draftValue = ''
        this.screen = null
        this.splash = false
        this.showSide = false
        this.goRoute({
          home: true,
          peer: this.gPeer,
          discover: false,
          settings: false,
          settingsSection: '',
          about: false,
          room: '',
        })
        this.titleState()
        this.emit()
        await this.refreshGlobal(true)
        return
      }
      if (keepHome) {
        this.home = true
        this.discover = false
        this.settings = false
        this.about = false
        this.splash = false
        this.screen = null
        this.showSide = false
        this.showPeople = false
        this.titleState()
        this.emit()
        await this.refreshGlobal(true)
        return
      }
      const target =
        [to, this.route.room, this.get('last', ''), this.rooms.find((x: any) => x.name === 'Orbit Studio')?.owner_key].find((id: any) =>
          this.rooms.some((x: any) => x.owner_key === id),
        ) || this.rooms[0].owner_key
      if (target !== this.room || !this.m) {
        if (this.voice?.sid) await this.voice.leave(this.rooms.some((r: any) => r.owner_key === this.room))
        this.home = false
        this.discover = false
        this.settings = false
        if (!keepAbout) this.about = false
        this.gPeer = ''
        if (!keepSettings && !keepAbout)
          this.goRoute({
            home: false,
            peer: '',
            discover: false,
            settings: false,
            settingsSection: '',
            about: false,
            room: target,
          })
        const switching = !!this.room && target !== this.room
        const cached = this.snapshots.get(target)
        this.room = target
        this.set('last', this.room)
        this.pendingPosts = []
        this.reset()
        this.m = cached?.m ?? null
        this.etag = cached?.etag ?? ''
        this.local = this.get('.' + this.room, { blocked: [], saved: [], mute: [], read: {} })
        this.dest = this.local.dest || 'general'
        this.draftValue = this.get(this.draftKey(), '')
        // Switching communities must not look like a full app reload: render the
        // cached snapshot immediately and sync in place when data is already held.
        if (this.m || switching) {
          this.splash = false
          this.screen = this.m ? null : { kind: 'loading', text: 'Syncing messages and members…' }
        } else {
          this.loading('Syncing messages and members…')
        }
        this.update()
        if (this.m) this.scheduleMediaHydration()
        await this.refresh(true)
      } else {
        this.home = false
        this.discover = false
        this.settings = false
        if (!keepAbout) this.about = false
        this.gPeer = ''
        if (!keepSettings && !keepAbout)
          this.goRoute({
            home: false,
            peer: '',
            discover: false,
            settings: false,
            settingsSection: '',
            about: false,
            room: target,
          })
        await this.refresh(true)
      }
      if (keepSettings && this.route.settings) {
        if (this.m?.admin) this.openSettings(false, this.route.settingsSection)
        else {
          this.settings = false
          this.goRoute({
            home: false,
            peer: '',
            discover: false,
            settings: false,
            settingsSection: '',
            about: false,
            room: target,
          })
        }
      }
      if (keepAbout && this.route.about) this.openAbout(false)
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
    this.screen = { kind: 'welcome', message: msg }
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
      const raw = await withTimeout(
        this.api('snapshot', {}, !force),
        SNAPSHOT_TIMEOUT_MS,
        'Timed out loading this community. Check that your Freenet peer is running, then try again.',
      )
      if (this.room !== before) return
      if (!this.online && this.m) {
        this.notice('Peer connected')
        this.checkCompat()
      }
      this.online = true
      this.statusText = ''
      this.lastSnapshot = Date.now()
      if (!raw) {
        if (!this.m) throw Error('No community data returned by your Freenet peer.')
        if (this.voice?.sid) this.voice.update(this.m, this.local.blocked)
        this.emit()
        return
      }
      if (this.pendingPosts.length) {
        const delivered = new Set((raw.messages || []).map((x: any) => x.message_id))
        this.pendingPosts = this.pendingPosts.filter((p: any) => p.room !== before || !delivered.has(p.id))
      }
      const prev = this.m
      this.m = build(raw, prev?.space || this.get('layout.' + this.room, null))
      if (prev) {
        // build() produces fresh post objects; keep hydrated media so refresh
        // (visibility return, poll, live update) does not flash images away.
        const prior = new Map([...prev.posts, ...prev.dms].map((p: any) => [p.id, p]))
        for (const p of [...this.m.posts, ...this.m.dms]) {
          const old = prior.get(p.id)
          if (!old?.mediaHydrated || JSON.stringify(p.media) !== JSON.stringify(old.media)) continue
          p.mediaHydrated = true
          p.mediaError = old.mediaError
          p.mediaName = old.mediaName
          p.file = old.file
        }
      }
      this.etag = raw.tag
      this.snapshots.set(before, { m: this.m, etag: this.etag })
      if (this.m.space.v !== prev?.space.v) this.set('layout.' + this.room, this.m.space)
      if (this.isDM() ? !this.m.byKey.has(this.dest.slice(1)) : !this.m.space.channels.some((c: any) => c.id === this.dest))
        this.dest = 'general'
      if (prev) {
        const old = new Set([...prev.posts, ...prev.dms].map((x: any) => x.id))
        const latest = this.posts()
          .filter((p: any) => p.key !== this.m.self && !old.has(p.id) && !this.local.mute.includes(p.channel))
          .at(-1)
        if (latest)
          this.notify('Freecord · ' + nick(this.m, latest.key), this.pref.private ? 'New message' : latest.text.slice(0, 120))
      }
      if (!document.hidden) {
        const now = Date.now()
        for (const c of this.m.space.channels) this.local.read[c.id] ??= now
        for (const person of this.m.members) this.local.read['@' + person.verifying_key] ??= now
        this.local.read[this.dest] = now
      }
      this.save()
      this.splash = false
      this.screen = null
      this.update()
      this.scheduleMediaHydration()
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
  // ---- global Home (room-independent) -----------------------------------
  async refreshGlobal(force = false): Promise<void> {
    if (this.gRefreshing) {
      if (!force) return this.gRefreshing
      await this.gRefreshing.catch(() => {})
      return this.refreshGlobal(true)
    }
    if (!this.g) {
      this.gLoading = true
      this.emit()
    }
    this.gRefreshing = (async () => {
      try {
        const raw = await this.api('g-snapshot', {}, !force)
        if (!raw) return
        const prev = this.g
        this.gEtag = raw.tag || this.gEtag
        this.g = normalizeHome(raw)
        for (const [peer, at] of Object.entries(this.g.read)) {
          if (at > (this.gRead[peer] || 0)) this.gRead[peer] = at
          if (at > (this.gReadSaved[peer] || 0)) this.gReadSaved[peer] = at
        }
        this.gError = ''
        if (prev) {
          const latest = newIncomingMessages(prev, this.g).at(-1)
          if (latest)
            this.notify(
              'Freecord · ' + peerName(this.g, latest.peer),
              this.pref.private ? 'New direct message' : latest.message.text.slice(0, 120),
            )
        }
        if (this.home && this.gPeer && !document.hidden) this.markRead(this.gPeer)
        this.titleState()
        this.emit()
      } catch (e: any) {
        this.gError = e?.message || String(e)
        this.emit()
      } finally {
        this.gLoading = false
        this.gRefreshing = null
      }
    })()
    await this.gRefreshing
  }
  private canRefreshGlobal(): boolean {
    return !this.native || !!this.native.vaultCtx || !!this.g || this.home || !!this.room
  }
  private notify(title: string, body: string): void {
    if (!this.pref.alerts || !document.hidden) return
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    try {
      new Notification(title, { body })
    } catch {}
  }
  homeUnread(): number {
    const g = this.g
    if (!g) return 0
    return g.conversations.reduce(
      (n, conv) => n + (g.blocked.has(conv.peer) ? 0 : unreadCount(conv, this.gRead[conv.peer])),
      0,
    )
  }
  private goRoute(target: AppRoute): void {
    const same =
      this.route.home === target.home &&
      this.route.peer === target.peer &&
      this.route.discover === target.discover &&
      this.route.settings === target.settings &&
      this.route.settingsSection === target.settingsSection &&
      this.route.about === target.about &&
      this.route.room === target.room
    this.route = target
    if (!same) this.navigateTo?.(target)
  }
  applyRoute(target: AppRoute): void {
    if (
      target.home === this.route.home &&
      target.peer === this.route.peer &&
      target.discover === this.route.discover &&
      target.settings === this.route.settings &&
      target.settingsSection === this.route.settingsSection &&
      target.about === this.route.about &&
      target.room === this.route.room
    )
      return
    this.route = target
    if (!this.ready) {
      this.pendingRoute = target
      this.home = target.home
      this.discover = target.discover
      this.settings = target.settings
      this.about = target.about
      if (target.settings) this.settingsSection = parseSettingsSection(target.settingsSection) || 'general'
      this.gPeer = target.peer
      return
    }
    this.syncRoute(target)
  }
  private syncRoute(target: AppRoute): void {
    if (target.about) {
      this.openAbout(false)
      return
    }
    if (target.settings) {
      if (!this.m) {
        this.boot().catch((e: any) => this.error(e))
        return
      }
      if (this.m.admin) {
        this.openSettings(false, target.settingsSection)
        return
      }
      this.notice('Only the community owner can change settings')
      this.closeSettings()
      return
    }
    if (target.discover) {
      this.openDiscover(false)
      return
    }
    if (target.home) {
      this.openHome(target.peer, false)
      return
    }
    if (target.room) {
      const wasOverlay = this.discover || this.home || this.settings || this.about
      this.discover = false
      this.home = false
      this.settings = false
      this.about = false
      this.gPeer = ''
      this.showSide = false
      this.showPeople = false
      if (this.room !== target.room || !this.m) {
        this.boot(target.room).catch((e: any) => this.error(e))
        return
      }
      if (wasOverlay) {
        this.titleState()
        this.update()
      }
      return
    }
    if (this.discover || this.home || this.settings || this.about) {
      this.discover = false
      this.home = false
      this.settings = false
      this.about = false
      this.gPeer = ''
      this.showSide = false
      this.showPeople = false
      if (this.m) {
        this.titleState()
        this.update()
      } else this.boot().catch((e: any) => this.error(e))
    }
  }
  openHome(peer = '', sync = true): void {
    if (this.record) {
      this.record.cancelled = true
      this.record.stop()
    }
    this.reset()
    this.home = true
    this.discover = false
    this.settings = false
    this.about = false
    this.showSide = false
    this.showPeople = false
    this.gPeer = peer
    if (sync)
      this.goRoute({
        home: true,
        peer,
        discover: false,
        settings: false,
        settingsSection: '',
        about: false,
        room: '',
      })
    this.gActionError = ''
    this.gActionErrorTitle = ''
    this.gDraft = peer && this.gDrafts[peer] ? this.gDrafts[peer] : ''
    if (peer && !document.hidden) this.markRead(peer)
    this.titleState()
    this.emit()
    if (!this.g && !this.gLoading) this.refreshGlobal(true).catch(() => {})
    if (peer) requestAnimationFrame(() => document.getElementById('g-draft')?.focus())
  }
  openDiscover(sync = true): void {
    if (this.record) {
      this.record.cancelled = true
      this.record.stop()
    }
    this.reset()
    this.home = false
    this.discover = true
    this.settings = false
    this.about = false
    this.gPeer = ''
    this.showSide = false
    this.showPeople = false
    if (sync)
      this.goRoute({
        home: false,
        peer: '',
        discover: true,
        settings: false,
        settingsSection: '',
        about: false,
        room: '',
      })
    this.titleState()
    this.emit()
    if (!this.discoverLoaded) this.refreshDiscover(true).catch(() => {})
  }
  openSettings(sync = true, section: string = 'general'): void {
    if (!this.m) return
    if (!this.m.admin) {
      this.notice('Only the community owner can change settings')
      this.closeSettings()
      return
    }
    const next = parseSettingsSection(section) || 'general'
    if (this.settings && this.settingsSection === next) return
    const entering = !this.settings
    if (entering) {
      if (this.record) {
        this.record.cancelled = true
        this.record.stop()
      }
      this.reset()
      this.home = false
      this.discover = false
      this.settings = true
      this.about = false
      this.gPeer = ''
      this.showSide = false
      this.showPeople = false
    }
    this.settingsSection = next
    if (sync)
      this.goRoute({
        home: false,
        peer: '',
        discover: false,
        settings: true,
        settingsSection: next,
        about: false,
        room: '',
      })
    this.titleState()
    this.emit()
    if (entering) this.loadSettingsPreserveStatus().catch(() => {})
  }
  async loadSettingsPreserveStatus(): Promise<void> {
    this.settingsPreserveLoading = true
    this.settingsPreserveStatus = null
    this.emit()
    const status = await this.preserveStatus()
    if (!this.settings) return
    this.settingsPreserveStatus = status
    this.settingsPreserveLoading = false
    this.emit()
  }
  closeSettings(sync = true): void {
    if (!this.settings && !this.route.settings) return
    this.settings = false
    if (sync)
      this.goRoute({
        home: false,
        peer: '',
        discover: false,
        settings: false,
        settingsSection: '',
        about: false,
        room: this.room,
      })
    this.titleState()
    this.emit()
  }
  openAbout(sync = true): void {
    if (this.record) {
      this.record.cancelled = true
      this.record.stop()
    }
    this.reset()
    this.home = false
    this.discover = false
    this.settings = false
    this.about = true
    this.gPeer = ''
    this.showSide = false
    this.showPeople = false
    if (sync)
      this.goRoute({
        home: false,
        peer: '',
        discover: false,
        settings: false,
        settingsSection: '',
        about: true,
        room: '',
      })
    this.titleState()
    this.emit()
  }
  closeAbout(sync = true): void {
    if (!this.about && !this.route.about) return
    this.about = false
    if (!this.m) {
      if (sync) this.openHome('')
      else {
        this.titleState()
        this.emit()
      }
      return
    }
    if (sync)
      this.goRoute({
        home: false,
        peer: '',
        discover: false,
        settings: false,
        settingsSection: '',
        about: false,
        room: this.room,
      })
    this.titleState()
    this.emit()
  }
  async saveCommunitySettings(v: {
    name: string
    rules: string
    description: string
    openJoin: boolean
    category: string
    tags: string
    language: string
    listed: boolean
    requests: boolean
    size: string | number
    preserve: boolean | null
  }): Promise<void> {
    const m = this.m
    if (!m?.admin) throw Error('Only the community owner can change settings')
    const name = String(v.name || '').trim()
    if (!name) throw Error('Enter a community name.')
    if (name.length > 48) throw Error('Name must be at most 48 characters.')
    const size = Number(v.size)
    if (!Number.isInteger(size) || size < 1000 || size > 64000) throw Error('Use 1,000 to 64,000 bytes')
    const meta = discoverMeta(v)
    const current = this.settingsPreserveStatus
    const preserveChanged = v.preserve != null && !!current && !!v.preserve !== !!current.enabled
    if (preserveChanged) {
      if (v.preserve) await this.api('preserve-enable')
      else await this.api('preserve-disable')
    }
    await this.manifest('Changed community settings', (s: any) => {
      s.listed = !!v.listed
      s.openRequests = !!v.requests
      s.description = meta.description
      s.size = size
      s.rules = String(v.rules || '')
      s.name = name
      s.openJoin = !!v.openJoin
      s.discoverCategory = meta.category
      s.discoverTags = meta.tags
      s.discoverLanguage = meta.language
    })
    this.rooms = await this.api('rooms')
    if (this.discover) await this.refreshDiscover(true)
    this.update()
    if (preserveChanged) await this.loadSettingsPreserveStatus()
  }
  async refreshDiscover(force = false): Promise<void> {
    if (this.discoverRefreshing) {
      if (!force) return this.discoverRefreshing
      await this.discoverRefreshing.catch(() => {})
      return this.refreshDiscover(true)
    }
    this.discoverLoading = true
    this.emit()
    this.discoverRefreshing = (async () => {
      try {
        const raw = await this.api('discover-list', {})
        const clean = (s: unknown, n: number): string => (typeof s === 'string' ? s.slice(0, n) : '')
        this.discoverEntries = Array.isArray(raw?.entries)
          ? raw.entries
              .filter((e: any) => e && typeof e === 'object' && DISCOVER_OWNER_RE.test(e.owner))
              .map((e: any) => ({
                ...e,
                owner: String(e.owner),
                name: clean(e.name, 72),
                description: clean(e.description, 280),
                category: clean(e.category, 24),
                language: clean(e.language, 8),
                invite: clean(e.invite, 2048),
                tags: Array.isArray(e.tags)
                  ? e.tags
                      .filter((t: unknown) => typeof t === 'string')
                      .map((t: string) => t.slice(0, 32))
                      .slice(0, 10)
                  : [],
              }))
          : []
        this.discoverLoaded = true
        this.discoverError = ''
        this.emit()
      } catch (e: any) {
        this.discoverError = e?.message || String(e)
        this.emit()
      } finally {
        this.discoverLoading = false
        this.discoverRefreshing = null
        this.emit()
      }
    })()
    await this.discoverRefreshing
  }
  setDiscoverCategory(category: string): void {
    this.discoverCategory = category
    this.emit()
  }
  setDiscoverQuery(value: string): void {
    this.discoverQuery = value
    this.emit()
  }
  isJoined(owner: string): boolean {
    return this.rooms.some((r: any) => r.owner_key === owner)
  }
  async joinPublic(owner: string): Promise<void> {
    if (!owner || this.discoverJoining[owner]) return
    this.discoverJoining = { ...this.discoverJoining, [owner]: true }
    this.emit()
    try {
      const out = await this.api('join-public', { owner, nick: this.g?.displayName || '' })
      const created = this.native && !this.native.vaultCtx
      const phrase = created ? await this.newRecoveryIdentity() : ''
      if (created) await this.api('g-init', {}).catch(() => {})
      await this.boot(out.room)
      if (created) await this.showBackup(phrase)
      else if (this.native) this.notice('Identity encrypted in your contract vault.')
    } catch (e: any) {
      this.error(e)
    } finally {
      delete this.discoverJoining[owner]
      this.discoverJoining = { ...this.discoverJoining }
      this.emit()
    }
  }
  async discoverPublish(owner: string): Promise<void> {
    const room = this.rooms.find((r: any) => r.owner_key === owner)
    if (!room || !room.owner) throw Error('Only the community owner can publish it.')
    const info = await this.api('discover-info', { owner })
    const open = !!info.openJoin
    this.dialog(
      open ? 'Discover listing' : 'Make community public',
      discoverPublishForm({
        owner,
        name: info.name || room.name || 'Community',
        description: info.description || '',
        category: info.category || 'other',
        tags: Array.isArray(info.tags) ? info.tags.join(', ') : '',
        language: info.language || '',
        open,
      }),
      async (v: any) => {
        const meta = discoverMeta(v)
        await this.api('discover-set', { owner, open: true, ...meta })
        if (this.room === owner && this.m) await this.refresh(true).catch(() => {})
        if (this.discover) await this.refreshDiscover(true)
        this.notice(open ? 'Discover listing updated' : 'Community is now public on Discover')
      },
      open ? 'Save listing' : 'Make public',
      false,
      {
        description: open
          ? 'Update how your community appears in Discover.'
          : 'Everyone will be able to find and join it from Discover.',
      },
    )
  }
  confirmHideDiscover(owner: string): void {
    const name = this.rooms.find((r: any) => r.owner_key === owner)?.name || 'this community'
    if (!this.rooms.some((r: any) => r.owner_key === owner && r.owner))
      throw Error('Only the community owner can hide it.')
    this.dialog(
      'Hide from Discover',
      hideDiscoverForm(),
      async () => {
        await this.api('discover-set', { owner, open: false })
        if (this.room === owner && this.m) await this.refresh(true).catch(() => {})
        if (this.discover) await this.refreshDiscover(true)
        this.notice('Hidden from Discover')
      },
      'Hide',
      false,
      { description: name + ' will no longer be listed in Discover.' },
    )
  }
  markRead(peer: string): void {
    if (!peer) return
    const conversation = conversationFor(this.g, peer)
    if (!conversation) return
    let at = 0
    for (const m of conversation.messages) if (m.dir === 'in') at = Math.max(at, m.t + 1)
    if (!at) return
    if (at > (this.gRead[peer] || 0)) this.gRead[peer] = at
    this.persistRead(peer)
  }
  private persistRead(peer: string): void {
    const at = this.gRead[peer] || 0
    if (!at || at <= (this.gReadSaved[peer] || 0) || this.gReadBusy.has(peer)) return
    this.gReadBusy.add(peer)
    this.api('g-mark-read', { peer, at })
      .then(() => {
        if (at > (this.gReadSaved[peer] || 0)) this.gReadSaved[peer] = at
      })
      .catch(() => {})
      .finally(() => this.gReadBusy.delete(peer))
  }
  setDmQuery(value: string): void {
    this.dmQuery = value
    this.emit()
  }
  setLookupKey(value: string): void {
    this.gLookupKey = value
    if (this.gLookup && this.gLookup.key !== value.trim()) this.gLookup = null
    this.emit()
  }
  setGlobalDraft(value: string): void {
    this.gDraft = value
    if (this.gPeer) {
      this.gDrafts[this.gPeer] = value
      try {
        if (this.storage) this.set('gdrafts', this.gDrafts)
      } catch {}
    }
    this.emit()
  }
  contactState(peer: string): string {
    return this.g?.contacts.find((c) => c.peer === peer)?.state || ''
  }
  homePeerName(peer: string): string {
    if (!this.g) return peerName(this.g, peer)
    const conversation = this.g.conversations.find((c) => c.peer === peer)
    const label = this.g.contacts.find((c) => c.peer === peer)?.label
    return conversation?.name || label || this.labelForPeer(peer) || peerName(this.g, peer)
  }
  labelForPeer(peer: string): string {
    const contact = this.g?.contacts.find((c) => c.peer === peer)
    if (contact?.label) return contact.label
    if (this.gLookup?.result && (this.gLookup.result.key || this.gLookup.key) === peer) {
      const display = this.gLookup.result.display_name || this.gLookup.result.name
      if (typeof display === 'string' && display.trim()) return display.trim().slice(0, 80)
    }
    if (this.m) {
      const member = this.m.members.find((x: any) => x?.uid === peer)
      if (member) return nick(this.m, member.verifying_key)
    }
    return ''
  }
  async lookupFriend(): Promise<void> {
    const key = this.gLookupKey.trim()
    if (!key) {
      this.gLookup = { key, loading: false, error: 'Paste a User ID first.', result: null }
      this.emit()
      return
    }
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(key)) {
      this.gLookup = { key, loading: false, error: 'That does not look like a Freecord User ID.', result: null }
      this.emit()
      return
    }
    if (this.g?.selfKey && key === this.g.selfKey) {
      this.gLookup = { key, loading: false, error: 'That is your own User ID.', result: null }
      this.emit()
      return
    }
    this.gLookup = { key, loading: true, error: '', result: null }
    this.emit()
    try {
      const res: any = await this.api('g-lookup', { key })
      const profile = res?.profile && typeof res.profile === 'object' && !Array.isArray(res.profile) ? res.profile : {}
      const displayName =
        typeof profile.display_name === 'string'
          ? profile.display_name
          : typeof res?.display_name === 'string'
            ? res.display_name
            : typeof res?.name === 'string'
              ? res.name
              : ''
      const bio = typeof profile.bio === 'string' ? profile.bio : typeof res?.bio === 'string' ? res.bio : ''
      const resultKey = [res?.key, res?.peer, res?.uid].find(
        (v: any) => typeof v === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(v),
      )
      const ok =
        !!res &&
        typeof res === 'object' &&
        !Array.isArray(res) &&
        res.found !== false &&
        !!resultKey &&
        !!(displayName.trim() || bio.trim())
      this.gLookup = {
        key,
        loading: false,
        error: ok ? '' : 'No Freecord user found for that User ID.',
        result: ok ? { ...res, ...profile, key: resultKey || key, display_name: displayName, bio } : null,
      }
    } catch (e: any) {
      this.gLookup = { key, loading: false, error: e?.message || 'Lookup failed.', result: null }
    }
    this.emit()
  }
  setGlobalError(title: string, e: unknown): void {
    this.gActionErrorTitle = title
    this.gActionError = e instanceof Error ? e.message || String(e) : String(e)
    this.emit()
  }
  dismissGlobalError(): void {
    if (!this.gActionError) return
    this.gActionError = ''
    this.gActionErrorTitle = ''
    this.emit()
  }
  async homeContact(peer: string, state: 'requested' | 'friend' | 'blocked' | 'none', label?: string): Promise<void> {
    if (!peer || this.gBusy[peer]) return
    this.gBusy = { ...this.gBusy, [peer]: true }
    this.gActionError = ''
    this.gActionErrorTitle = ''
    this.emit()
    try {
      await this.api('g-contact', { peer, state, label: label ?? (state === 'none' ? '' : this.labelForPeer(peer)) })
      await this.refreshGlobal(true)
      if (state === 'requested') this.notice('Friend request sent')
      else if (state === 'friend') this.notice('Friend request accepted')
      else if (state === 'none') this.notice('Request removed')
    } catch (e: any) {
      const title =
        state === 'requested'
          ? 'Friend request not sent'
          : state === 'friend'
            ? 'Friend request not accepted'
            : 'Friend request not updated'
      this.setGlobalError(title, e)
      this.error(e)
    } finally {
      delete this.gBusy[peer]
      this.gBusy = { ...this.gBusy }
      this.emit()
    }
  }
  async sendGlobal(): Promise<void> {
    if (this.gSending || !this.gPeer) return
    const to = this.gPeer
    const text = this.gDraft.trim()
    if (!text) return
    if (bytesLength(text) > MAX_DM_BYTES) {
      this.gActionErrorTitle = 'Message not sent'
      this.gActionError = 'Messages can be at most 2,000 bytes.'
      this.emit()
      return
    }
    if (this.g?.blocked.has(to)) {
      this.gActionErrorTitle = 'Message not sent'
      this.gActionError = 'You blocked this user.'
      this.emit()
      return
    }
    this.gSending = true
    this.gActionError = ''
    this.gActionErrorTitle = ''
    this.composerState()
    this.emit()
    try {
      await this.api('g-send', { to, text })
      if (this.gPeer === to) {
        this.gDraft = ''
        delete this.gDrafts[to]
        try {
          if (this.storage) this.set('gdrafts', this.gDrafts)
        } catch {}
      }
      await this.refreshGlobal(true)
      if (this.home && this.gPeer === to && !document.hidden) {
        this.markRead(to)
        this.emit()
      }
    } catch (e: any) {
      this.setGlobalError('Message not sent', e)
      this.error(e)
    } finally {
      this.gSending = false
      this.composerState()
      this.emit()
    }
  }
  profileHome(): void {
    const g = this.g
    this.dialog(
      'Global profile',
      homeProfileForm({ displayName: g?.displayName || '', bio: g?.bio || '' }),
      async (v: any) => {
        await this.api('g-profile', { display_name: String(v.display_name || '').trim(), bio: String(v.bio || '').trim() })
        await this.refreshGlobal(true)
      },
    )
  }
  async preserveStatus(): Promise<PreserveStatus> {
    try {
      return await this.api('preserve-status')
    } catch {
      return { enabled: false, delegate: false, delegate_scopes: [], last_check: null }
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
    this.modalProgress({ done: null, text: 'Saving changes on Freenet…' })
    try {
      await this.write('send', { text })
    } catch (e) {
      // The layout may have been saved before a later step (e.g. Discover sync)
      // failed; refresh so Save/Retry sends a fresh version instead of stale v.
      await this.refresh(true).catch(() => {})
      throw e
    }
  }
  fits(s: string): void {
    const bytes = new TextEncoder().encode(s).length
    if (bytes > Math.min(62000, this.m.config.max_message_size - 80))
      throw Error('Message exceeds the community limit. Shorten it or use a smaller file.')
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
    this.scheduleMediaHydration()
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
  titleState(): void {
    if (this.about) {
      this.pageTitle = 'About · Freecord'
      return
    }
    if (this.settings) {
      const r = this.rooms.find((x: any) => x.owner_key === this.room)
      const name = this.m?.space.name || r?.name || 'Community'
      this.pageTitle = 'Community settings · ' + name + ' · Freecord'
      return
    }
    if (this.discover) {
      this.pageTitle = 'Discover · Freecord'
      return
    }
    if (this.home) {
      this.pageTitle =
        (this.gPeer ? peerName(this.g, this.gPeer) + ' · Direct message' : 'Friends') + ' · Freecord'
      return
    }
    if (!this.m) {
      this.pageTitle = 'Freecord'
      return
    }
    const c = this.current()
    const r = this.rooms.find((x: any) => x.owner_key === this.room)
    const name = this.m.space.name || r?.name || 'Community'
    this.pageTitle = c.name + ' · ' + name + ' · Freecord'
  }
  composerState(): void {
    if (this.home) {
      this.draftDisabled = true
      this.sendIcon = this.sendBusy ? 'Clock' : 'Send'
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
  panelState(): void {
    const label = {
      pins: 'Pinned messages',
      saved: 'Saved messages',
      events: 'Events',
      search: 'Search',
      inbox: 'Inbox',
    }[this.drawer]
    this.panelTitle = label || ''
  }
  compute(): void {
    if (!this.m) {
      this.titleState()
      return
    }
    this.titleState()
    if (!this.home) this.composerState()
    this.panelState()
  }
  update(): void {
    if (!this.m && !this.home) {
      this.titleState()
      this.draftDisabled = true
      if (this.screen?.kind === 'loading') this.draftPlaceholder = 'Loading messages…'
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
    const community = m.space.name || this.rooms.find((x: any) => x.owner_key === this.room)?.name || 'Community'
    this.dialog(
      existing ? 'Edit Channel' : 'Create Channel',
      channelDialog({
        existing: !!existing,
        id: c.id,
        name: c.name,
        group: c.group,
        topic: c.topic,
        type: c.type,
        slow: c.slow,
        write: c.write,
        read: c.read,
        roles: m.space.roles,
      }),
      async (v: any) => {
        const name = String(v.name || '').trim()
        if (!name) throw Error('Enter a channel name.')
        const type = ['text', 'voice', 'forum', 'announcement', 'stage'].includes(v.type) ? v.type : 'text'
        const privateChannel = c.id !== 'general' && !!v.private
        const roles: any[] = m.space.roles
        const roleId = (value: any): string => {
          const id = String(value || '')
          return roles.some((r) => r.id === id) ? id : ''
        }
        let read = privateChannel ? roleId(v.read) : ''
        if (privateChannel && !read) throw Error('Choose a role that can view this private channel.')
        const write = roleId(v.write)
        await this.manifest(existing ? 'Updated channel ' + name : 'Created channel ' + name, (s: any) => {
          s.channels = s.channels.filter((x: any) => x.id !== c.id)
          s.channels.splice(existing ? m.space.channels.indexOf(c) : s.channels.length, 0, {
            ...c,
            name,
            group: String(v.group || '').trim() || c.group || 'Community',
            topic: String(v.topic || '').trim(),
            type: c.id === 'general' ? 'text' : type,
            slow: ['0', '5', '30', '300'].includes(String(v.slow)) ? String(v.slow) : '0',
            write,
            read,
          })
        })
        this.selectDest(c.id)
      },
      existing ? 'Save' : 'Create Channel',
      false,
      {
        description: 'in ' + community,
        splitFooter: true,
        dialogClass: 'w-[min(calc(100vw_-_32px),600px)]!',
      },
    )
  }
  person(id: string): void {
    const m = this.m
    if (id === m.self) return this.profile()
    const p = m.byKey.get(id)
    if (!p) return this.notice('Member is no longer here')
    const blocked = this.local.blocked.includes(id)
    const list: string[][] = []
    // Only a signature-verified global uid (exposed by the room projection) may
    // open a global DM or send a global friend request; unverified => no buttons.
    const uid = typeof p.uid === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(p.uid) ? p.uid : ''
    if (uid) {
      list.push(['g-open', 'Message', 'MessageCircle', uid])
      const state = this.contactState(uid)
      if (this.g?.incoming.includes(uid)) list.push(['g-accept', 'Accept friend request', 'UserCheck', uid])
      else if (this.g?.outgoing.includes(uid) || state === 'requested')
        list.push(['g-cancel', 'Cancel friend request', 'UserMinus', uid])
      else if (state === 'blocked') list.push(['g-unblock', 'Unblock user', 'UserCheck', uid])
      else if (state !== 'friend') list.push(['g-add-friend', 'Add friend', 'UserPlus', uid])
    }
    list.push(['block', blocked ? 'Unblock' : 'Block locally', 'Ban', id])
    list.push(['copy-key', 'Copy full verifying key', 'KeyRound', id])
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
    if (m.admin && id !== m.owner) list.push(['ban', 'Ban from Freecord community', 'Ban', id, 'danger'])
    this.dialog(
      nick(m, id),
      memberProfileForm({
        memberId: p.member_id,
        status: m.statuses.get(id)?.status,
        bio: m.statuses.get(id)?.bio,
        memberKey: id,
        items: list,
      }),
    )
  }
  profile(): void {
    const m = this.m
    const p = m.statuses.get(m.self)
    this.dialog(
      'My profile',
      profileForm({
        avatar: p?.avatar || 0,
        nickname: nick(m, m.self),
        bio: p?.bio,
        status: p?.status,
        seed: m.self,
      }),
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
    this.dialog('Message', messageMenuForm(cmds))
  }
  picker(id: string): void {
    const m = this.m
    this.dialog(
      id ? 'Add a reaction' : 'Emoji',
      emojiPickerForm({ id, emotes: m.space.emotes }),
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
    this.jump = p.id
    this.selectDest(p.channel, p.root || '')
  }
  async copy(t: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(t)
      this.notice('Copied')
      return true
    } catch {
      this.dialog('Copy manually', copyManuallyForm(t))
      this.selectModalText = true
      this.emit()
      return false
    }
  }
  async sendPost(extra: any, opts: { optimistic?: boolean } = {}): Promise<any> {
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
    const obj: any = { k: 'post', c: this.dest, root: this.thread || undefined, ...extra }
    const mediaSource = obj.file?.mediaSource
    if (mediaSource) {
      if (this.edit) throw Error('Finish editing first')
      delete obj.file
    }
    const startedRoom = this.room
    const startedDest = this.dest
    const deliver = async (payload: any) => {
      if (payload.file?.url && !this.isDM() && pack(payload).length > 54000)
        throw Error('Legacy multipart uploads are no longer supported. Attach the file again.')
      const text = pack(payload)
      this.fits(text)
      const optimistic = opts.optimistic ? { optimistic: true } : {}
      if (this.isDM()) return this.api('dm', { text, target: startedDest.slice(1) })
      else if (this.edit) return this.api('edit', { id: this.edit, text })
      else if (this.reply) return this.api('reply', { id: this.reply, text, ...optimistic })
      else return this.api('send', { text, ...optimistic })
    }
    if (!mediaSource) return deliver(obj)
    if (this.room !== startedRoom || this.dest !== startedDest) throw Error('Channel changed. Reselect the file to retry.')
    this.sendProgress = 0
    this.emit()
    const fm = this.mediaClient()
    const ctx = this.mediaSendContext()
    const prepared = await this.prepareBrowserMedia(mediaSource)
    const job = await fm.prepare(prepared, ctx)
    const label = 'Sending ' + prepared.name
    this.notice(label + ' · preparing')
    await fm.upload(job.jobId, {
      audience: { room: startedRoom, dest: startedDest },
      verifyCommitAudience: async () => {
        if (this.room !== startedRoom || this.dest !== startedDest) throw Error('Community changed. Upload stopped.')
      },
      onProgress: (e: any) => {
        if (e?.phase === 'SHARDS_PUT' && e.totalBytes) {
          const pct = Math.min(100, Math.round((e.doneBytes / e.totalBytes) * 100))
          if (this.sendProgress !== pct) {
            this.sendProgress = pct
            this.emit()
          }
        }
      },
      commit: async (reference: any) => {
        if (this.room !== startedRoom || this.dest !== startedDest) throw Error('Community changed. Upload stopped.')
        await deliver({ ...obj, media: reference })
      },
    })
  }
  async send(): Promise<any> {
    if (this.record) {
      this.record.stop()
      return
    }
    if (this.compat().blockSend) throw Error(SEND_BLOCK_MESSAGE)
    if (!this.m || this.working || this.draftDisabled || (!this.draftValue.trim() && !this.file)) return
    let text = this.draftValue.trim()
    if (!this.edit && !this.file && /^\/(poll|event|help|invite|nick|search)$/.test(text)) {
      this.setDraft('')
      return this.handle(text.slice(1) === 'nick' ? 'profile' : text.slice(1))
    }
    if (/^\/roll\b/.test(text)) text = '🎲 Rolled **' + (1 + Math.floor(Math.random() * 6)) + '**'
    if (text.startsWith('/me ')) text = '*' + nick(this.m, this.m.self) + ' ' + text.slice(4) + '*'
    const d = this.draftKey()
    const before = this.draftValue
    const startedRoom = this.room
    const startedDest = this.dest
    const reply = this.reply
    const edit = this.edit
    const thread = this.thread
    const extra = edit ? { ...this.recordOf(edit).data, text } : { text, file: this.file || undefined }
    // Text community posts/replies go optimistic like River: show the pending
    // bubble before the network, clear the composer, and let the outbox deliver
    // in the background. Files, edits and DMs keep the awaited path.
    const optimistic = !edit && !this.file && !this.isDM() && !!text && !!this.m
    this.working = true
    this.sendBusy = true
    this.composerState()
    this.emit()
    let pending: any = null
    let sending: Promise<any> | null = null
    if (optimistic) {
      const localId = idOf()
      pending = {
        room: startedRoom,
        localId,
        id: 'pending-' + localId,
        message_id: 'pending-' + localId,
        key: this.m.self,
        author_verifying_key: this.m.self,
        channel: startedDest,
        text,
        root: thread || null,
        reply_to: reply ? { message_id: reply } : null,
        timestamp: new Date().toISOString(),
        edited: false,
        reactions: {},
        reactors: {},
        data: {},
        pending: true,
      }
      // Start before clearing reply/edit: sendPost reads them synchronously
      // to pick send vs reply and encode the row.
      sending = this.sendPost(extra, { optimistic: true })
      this.pendingPosts.push(pending)
      if (d === this.draftKey()) {
        if (before === this.draftValue) this.setDraft('')
        this.edit = ''
        this.reply = ''
        this.releaseFile()
        this.scroll = true
        this.composerState()
        this.emit()
      }
    }
    try {
      if (optimistic && pending && sending) {
        const out = await sending
        if (out?.message_id) {
          pending.id = out.message_id
          pending.message_id = out.message_id
          if (this.m?.byMessage?.has(out.message_id)) this.dropPending(pending.localId)
          this.emit()
          this.watchPending(pending)
        }
      } else {
        await this.sendPost(extra, { optimistic: false })
        if (d === this.draftKey()) {
          if (before === this.draftValue) this.setDraft('')
          this.edit = this.reply = ''
          this.releaseFile()
          this.scroll = true
          this.composerState()
          this.emit()
        }
        await this.refresh(true)
      }
    } catch (e) {
      if (pending) {
        this.dropPending(pending.localId)
        if (this.room === startedRoom && this.draftKey() === d) {
          this.draftValue = before
          this.edit = edit
          this.reply = reply
          this.composerState()
          this.emit()
        }
      }
      throw e
    } finally {
      this.working = false
      this.sendBusy = false
      this.sendProgress = null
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
  releaseFile(): void {
    const preview = this.file?.previewUrl
    if (preview) {
      this.mediaUrls.delete(preview)
      try {
        URL.revokeObjectURL(preview)
      } catch {}
    }
    this.file = null
  }
  async attach(f: any): Promise<void> {
    if (!f) return
    const name = String(f.name || 'Attachment')
    const isImage = String(f.type || '').startsWith('image/')
    const max = isImage ? 20 * 1024 * 1024 : 100 * 1024 * 1024
    if (Number(f.size || 0) > max)
      throw Error('File too large. Maximum ' + Math.floor(max / 1024 / 1024) + ' MiB' + (isImage ? '.' : ' for files.'))
    const key = this.draftKey()
    this.releaseFile()
    const previewUrl = isImage ? URL.createObjectURL(f) : ''
    if (previewUrl) this.mediaUrls.add(previewUrl)
    this.file = { name, size: Number(f.size || 0), previewUrl, mediaSource: f }
    if (key !== this.draftKey()) return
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

  inviteLinks(code: string): { id: string; label: string; hint: string; url: string }[] {
    const key =
      location.pathname.match(/^\/v1\/contract\/web\/([^/]+)(?:\/|$)/)?.[1] || this.session?.websiteKey
    if (!key) return []
    const encoded = encodeURIComponent(code)
    return [
      {
        id: 'freenet',
        label: 'Freenet link',
        hint: 'Opens in the Freenet browser',
        url: 'http://freenet.localhost/v1/contract/web/' + key + '/#join=' + encoded,
      },
      {
        id: 'web',
        label: 'freenet.org link',
        hint: 'Opens in a web browser',
        url: 'https://freenet.org/open#' + key + '/?join=' + encoded,
      },
    ]
  }
  validInvite(code: any): string {
    return typeof code === 'string' && code.startsWith('FC2.') && code.length <= 20000 ? code : ''
  }
  readInviteUrl(): string {
    const current = location.pathname + location.search + location.hash
    const url = consumeIncomingUrl(location.pathname, location.search, location.hash)
    if (url.href !== current) {
      try {
        history.replaceState(null, '', url.href)
      } catch {}
    }
    return this.validInvite(url.invite)
  }
  async follow(): Promise<void> {
    const invite = this.readInviteUrl()
    if (invite) {
      this.pendingInvite = invite
      return this.handle('join')
    }
    const legacy = location.hash.startsWith('#vault=') ? '' : location.hash.slice(1)
    const [r, , id] = legacy.split('/')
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
    if (this.modal && !['reveal', 'copy-key'].includes(op)) this.closeModal()
    if (op === 'close') return
    if (op === 'settings-back' || op === 'settings-close') return this.closeSettings()
    if (op === 'about-page') return this.openAbout()
    if (op === 'about-back') return this.closeAbout()
    if (op === 'settings-section') {
      const section = parseSettingsSection(id)
      if (!section) return
      return this.openSettings(true, section)
    }
    if (op === 'discover') return this.openDiscover()
    if (op === 'discover-category') return this.setDiscoverCategory(id)
    if (op === 'discover-refresh') return this.refreshDiscover(true)
    if (op === 'discover-clear') {
      this.discoverQuery = ''
      this.discoverCategory = 'home'
      this.emit()
      return
    }
    if (op === 'discover-join') return this.joinPublic(id)
    if (op === 'discover-publish') return this.discoverPublish(id)
    if (op === 'discover-hide') return this.confirmHideDiscover(id)
    if (op === 'unlock' && this.native) {
      if (this.native.vaultToken && !this.native.vaultSalt)
        return this.native
          .openAutoVault(this.native.vaultToken)
          .then(() => {
            this.snapshots.clear()
            return this.boot()
          })
      return this.dialog('Identity needs restore', identityNeedsRestore())
    }
    if (op === 'backup' && this.native) return this.showBackup()
    if (op === 'recover' && this.native)
      return this.dialog(
        'Restore from recovery phrase',
        recoverForm(),
        async (v: any) => {
          this.modalProgress({ done: null, text: 'Deriving your keys…' }, 'Restoring…')
          const { vaultToken } = await deriveRecovery(v.phrase)
          this.modalProgress({ done: null, text: 'Looking for your vault on Freenet… this can take up to a minute.' }, 'Restoring…')
          await this.native.openAutoVault(vaultToken)
          this.modalProgress({ done: null, text: 'Opening your Freecord account…' }, 'Restoring…')
          this.snapshots.clear()
          await this.boot(undefined, true)
        },
        'Restore',
      )
    if (op === 'restore' && this.native)
      return this.dialog(
        'Open identity file',
        restoreForm(),
        async (v: any) => {
          if (!v.vault?.size) {
            if (!String(v.phrase || '').trim()) throw Error('Choose a backup file or enter your recovery phrase.')
            this.modalProgress({ done: null, text: 'Looking for your vault on Freenet… this can take up to a minute.' }, 'Restoring…')
            const { vaultToken } = await deriveRecovery(v.phrase)
            await this.native.openAutoVault(vaultToken)
            this.modalProgress({ done: null, text: 'Opening your Freecord account…' }, 'Restoring…')
            this.snapshots.clear()
            await this.boot(undefined, true)
            return
          }
          const text = await v.vault.text()
          const d = JSON.parse(text)
          const out = await restore(text, v.phrase)
          const entries = Object.entries(out) as [string, any][]
          if (!entries.every(([k, u]: [string, any]) => /^[A-Za-z0-9_-]{43}$/.test(k) && typeof u.seed === 'string'))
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
              this.snapshots.clear()
              await this.boot()
              return
            }
            for (const [k, u] of entries) this.native.users[k] = u
            this.native.persist()
          } else {
            this.native.users = merged
            await this.native.createAutoVault(vaultToken)
          }
          this.snapshots.clear()
          await this.boot()
          if (legacy) await this.showBackup(phrase)
        },
        'Open',
      )
    if (op === 'claim')
      return this.dialog(
        'Check application',
        claimForm(),
        async (v: any) => {
          const out = await this.api('claim', { receipt: v.receipt })
          const created = this.native && !this.native.vaultCtx
          const phrase = created ? await this.newRecoveryIdentity() : ''
          if (created) await this.api('g-init', {}).catch(() => {})
          await this.boot(out.room)
          if (created) await this.showBackup(phrase)
          else if (this.native) this.notice('Identity encrypted in your contract vault.')
        },
        'Check and join',
      )
    if (op === 'directory')
      return this.dialog(
        'Find community',
        findCommunityForm(),
        async (v: any) => {
          const result = await this.api('lookup', { owner: v.owner })
          if (!result.open) return this.dialog(result.name, communityClosedNotice(result.description))
          this.dialog(
            result.name,
            applyCommunityForm(result.description),
            async (x: any) => {
              const { receipt } = await this.api('apply', { owner: v.owner, ...x })
              this.dialog('Save your private receipt', receiptForm(receipt))
            },
            'Apply',
          )
        },
        'Look up',
      )
    if (op === 'reload') return this.boot(undefined, false, this.route.home)
    if (op === 'identity' && this.native) {
      if (this.native.vaultCtx) return this.boot()
      return this.dialog(
        'Create your identity',
        createIdentityForm(),
        async (v: any) => {
          this.modalProgress(
            { done: null, text: 'Setting up your encrypted identity on Freenet… this can take up to a minute.' },
            'Creating…',
          )
          const hadVault = !!this.native.vaultCtx
          const phrase = hadVault ? '' : await this.newRecoveryIdentity()
          this.modalProgress({ done: null, text: 'Creating your profile on Freenet…' }, 'Creating…')
          await this.api('g-init', { nick: String(v.nick || '').trim() }).catch(() => {})
          await this.boot()
          if (phrase) await this.showBackup(phrase)
        },
        'Create identity',
      )
    }
    if (op === 'add-room')
      return this.dialog('Add community', addCommunityForm())
    if (op === 'new' || op === 'join') {
      const invite = op === 'join' ? this.pendingInvite : ''
      this.pendingInvite = ''
      const selfNick = m ? nick(m, m.self) : this.g?.displayName || ''
      return this.dialog(
        op === 'new' ? 'Create community' : 'Join community',
        op === 'new' ? createCommunityForm(selfNick) : joinCommunityForm(selfNick, invite),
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
          if (created) await this.api('g-init', {}).catch(() => {})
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
      this.home = false
      this.discover = false
      this.settings = false
      this.about = false
      this.gPeer = ''
      this.goRoute({
        home: false,
        peer: '',
        discover: false,
        settings: false,
        settingsSection: '',
        about: false,
        room: id,
      })
      if (id === this.room && this.m) return this.selectDest('general')
      return this.boot(id)
    }
    if (op === 'home') return this.openHome('')
    if (op === 'g-open') return this.openHome(id)
    if (op === 'g-friends') return this.openHome('')
    if (op === 'g-add') {
      this.friendTab = 'add'
      return this.openHome('')
    }
    if (op === 'friend-tab') {
      if (['online', 'all', 'pending', 'add'].includes(id)) {
        this.friendTab = id as HomeTab
        return this.openHome('')
      }
      return
    }
    if (op === 'g-retry') return this.refreshGlobal(true)
    if (op === 'g-dismiss-error') return this.dismissGlobalError()
    if (op === 'g-copy-id') return this.copy(this.g?.selfKey || '')
    if (op === 'g-lookup') return this.lookupFriend()
    if (op === 'g-add-friend') return this.homeContact(id, 'requested')
    if (op === 'g-accept') return this.homeContact(id, 'friend')
    if (op === 'g-decline' || op === 'g-cancel' || op === 'g-unblock') return this.homeContact(id, 'none')
    if (op === 'g-send') return this.sendGlobal()
    if (op === 'g-profile') return this.profileHome()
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
    if (op === 'prefs') {
      const debugInfo = this.debugInfo()
      return this.dialog(
        'Preferences',
        preferencesForm({ ...this.pref, debugInfo }),
        async (v: any) => {
          if (v.alerts && (!window.Notification || (await Notification.requestPermission()) !== 'granted'))
            throw Error('Allow notifications in the browser first.')
          const hadFriendsPresence = !!this.pref.presenceFriends
          Object.assign(this.pref, {
            theme: v.theme,
            density: !!v.density,
            presence: !!v.presence,
            presenceFriends: !!v.presenceFriends,
            alerts: !!v.alerts,
            private: !!v.private,
            debug: !!v.debug,
          })
          this.debugOpen = !!v.debug
          this.set('prefs', this.pref)
          if (hadFriendsPresence && !this.pref.presenceFriends && (!this.native || this.native.vaultCtx))
            this.api('g-presence', { status: 'Invisible' }).catch(() => {})
          this.heartbeat()
          this.apply()
        },
        'Save',
        false,
        {
          description: 'Personal settings saved on this device. They do not change your community.',
          dialogClass: 'w-[min(calc(100vw_-_32px),720px)]!',
        },
      )
    }
    if (op === 'debug-panel') {
      this.debugOpen = !this.debugOpen
      this.drawer = ''
      this.panelState()
      this.emit()
      return
    }
    if (!m) return
    if (op === 'contracts')
      return this.dialog('Native Freenet contracts', contractsForm(m.topics))
    if (op === 'report')
      return this.dialog(
        'Report a message',
        reportForm(),
        (v: any) => this.write('report', { id, note: v.note }),
        'Send report',
      )
    if (op === 'reports')
      return this.dialog(
        'Member reports',
        memberReportsForm(m.reports.map((r: any) => ({ who: nick(m, r.who), note: r.note, message: r.message }))),
      )
    if (op === 'moderation')
      return this.dialog(
        'Deputy actions',
        deputyActionsForm(
          m.moderation.map((r: any) => ({
            who: nick(m, r.who),
            at: new Date(r.at).toLocaleString(),
            message: r.message,
            mine: r.who === m.self,
          })),
        ),
      )
    if (op === 'mod-hide' || op === 'mod-show') return this.write('moderate', { id, hidden: op === 'mod-hide' })
    if (op === 'approve' || op === 'decline') return this.write('decide', { target: id, allow: op === 'approve' })
    if (op === 'requests')
      return this.dialog(
        'Applications',
        applicationsForm(
          m.requests.map((v: any) => ({ name: v.name, note: v.note, who: v.who, decision: v.decision })),
        ),
      )
    if (op === 'game') {
      if (this.isDM()) throw Error('Open a channel to play.')
      const moves = m.activity.filter((x: any) => x.c === this.dest && ['rock', 'paper', 'scissors'].includes(x.move))
      const mine = moves.find((x: any) => x.who === m.self)
      const verdict = (other: any) =>
        !mine ? '' : mine.move === other ? 'Draw' : ({ rock: 'scissors', scissors: 'paper', paper: 'rock' } as Record<string, string>)[mine.move] === other ? 'You win' : 'You lose'
      return this.dialog(
        'Rock, paper, scissors',
        rpsGameForm({
          moves: moves.map((x: any) => ({
            name: nick(m, x.who),
            move: x.move,
            result: x.who === m.self ? '' : verdict(x.move),
          })),
        }),
      )
    }
    if (op === 'move') {
      await this.write('move', { c: this.dest, move: id })
      return this.handle('game')
    }
    if (op === 'soundboard')
      return this.dialog('Soundboard', soundboardForm())
    if (op === 'tone') return this.voice?.tone(id)
    if (['ptt', 'hand', 'mic', 'deaf', 'share', 'camera', 'hangup'].includes(op)) return this.voice?.control(op)
    if (['search', 'saved', 'events', 'pins', 'inbox', 'close-drawer'].includes(op)) {
      this.drawer = op === 'close-drawer' || op === this.drawer ? '' : op
      if (this.drawer) this.debugOpen = false
      this.search = ''
      this.panelState()
      this.emit()
      requestAnimationFrame(() => document.querySelector<HTMLElement>('#panel input')?.focus())
      return
    }
    if (op === 'people') {
      if (matchMedia('(max-width: 1100px)').matches) this.showPeople = !this.showPeople
      else this.hidePeople = !this.hidePeople
      this.emit()
      return
    }
    if (op === 'channel') return this.selectDest(id)
    if (op === 'thread') return this.selectDest(this.dest, this.recordOf(id)?.root || id)
    if (op === 'back') return this.selectDest(this.dest)
    if (op === 'jump') return this.go(id)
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
        removeChannelForm(),
        async () => {
          await this.manifest('Removed a channel', (s: any) => (s.channels = s.channels.filter((x: any) => x.id !== id)))
          this.selectDest('general')
        },
        'Remove',
      )
    if (op === 'invite' && !m.admin)
      return this.dialog('Community access', communityAccessForm(this.room))
    if (op === 'invite') {
      const { code } = await this.api('invite')
      const links = this.inviteLinks(code)
      return this.dialog('Invite people', invitePeopleForm({ code, links }))
    }
    if (op === 'leave')
      return this.dialog(
        'Leave community',
        leaveCommunityForm(),
        async () => {
          await this.api('leave')
          this.snapshots.delete(this.room)
          await this.boot()
        },
        'Leave',
      )
    if (op === 'rules')
      return this.dialog('Community rules', communityRulesForm(m.space.rules || 'No rules set.'))
    if (op === 'settings') return this.openSettings()
    if (op === 'roles')
      return this.dialog(
        'Roles & moderation',
        rolesModerationForm(m.space.roles.map((r: any) => ({ id: r.id, name: r.name }))),
      )
    if (op === 'filter')
      return this.dialog(
        'Filtered words',
        filteredWordsForm(m.space.words),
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
        roleForm({ id, role: r ? { name: r.name, color: r.color, announce: r.announce, speak: r.speak } : null }),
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
        assignRoleForm({
          roles: m.space.roles.map((r: any) => ({ id: r.id, name: r.name })),
          value: m.space.assign[id],
        }),
        (v: any) => this.manifest('Changed role for ' + nick(m, id), (s: any) => (s.assign[id] = v.role)),
      )
    if (op === 'page')
      return this.dialog(
        'Add a history page',
        historyPageForm(),
        () => this.write('page', { c: id }),
        'Add storage',
      )
    if (op === 'timeout')
      return this.dialog(
        'Freecord timeout',
        timeoutForm(),
        (v: any) =>
          this.manifest('Timeout changed for ' + nick(m, id), (s: any) => {
            s.timeouts[id] = {
              start: Date.now(),
              end: v.mins === '0' ? 0 : Date.now() + v.mins * 60000,
            }
          }),
      )
    if (['ban', 'deputize', 'revoke-deputy'].includes(op))
      return this.dialog(op + ' · ' + nick(m, id), memberActionForm(id), () => this.write(op, { target: id }))
    if (op === 'unban')
      return this.dialog(
        'Restore member',
        restoreMemberForm(),
        () => this.write('unban', { target: id }),
        'Restore',
      )
    if (op === 'bans')
      return this.dialog(
        'Freecord bans',
        bansForm((await this.api('bans')).map((b: any) => ({ time: b.time, key: b.key }))),
      )
    if (op === 'audit')
      return this.dialog(
        'Community changes',
        communityChangesForm(
          m.logs
            .slice()
            .reverse()
            .map((l: any) => ({ what: l.what, at: new Date(l.at).toLocaleString() })),
        ),
      )
    if (op === 'about')
      return this.dialog(
        'Freenet peer',
        peerForm({
          mode: this.session?.mode ?? '',
          privacy: m.config.privacy_mode,
          room: this.room,
          selfKey: m.self,
          messageCount: m.messages.length,
          maxSize: m.config.max_message_size,
          lastSync: time(this.lastSnapshot),
          warning: m.warning || '',
        }),
      )
    if (op === 'help')
      return this.dialog('Shortcuts & commands', shortcutsForm())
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
        newGroupForm({
          members: candidates.map((x: any) => ({ key: x.verifying_key, name: nick(m, x.verifying_key) })),
        }),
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
    if (op === 'share-room')
      return this.dialog(
        'Send invitation',
        sendInvitationForm(
          this.rooms
            .filter((r: any) => r.owner_key !== this.room)
            .map((r: any): [string, string] => [r.owner_key, r.name]),
        ),
        (v: any) => this.write('dm-invite', { other: v.other, target: id }),
        'Send',
      )
    if (op === 'accept-dm') {
      const invite = this.recordOf(id)
      const other = invite.text.match(/(?:room|community) ([A-Za-z0-9_-]{8})/)?.[1]
      return this.dialog(
        'Join invited community',
        joinInvitedCommunityForm(nick(m, m.self)),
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
        removeMessageForm(),
        () => this.write(op, { id }),
        'Remove',
      )
    if (op === 'preview') {
      const p = this.recordOf(id)
      if (!p) return
      if (p.media) return this.previewMedia(p)
      const url = p.art ? '/field.svg' : p.file?.url
      if (!url) {
        this.notice('Attachment unavailable right now', true)
        return
      }
      return this.dialog(
        p.file?.name || 'Twilight',
        previewForm({ url, name: p.file?.name || 'Twilight.svg', size: p.file?.sizeLabel }),
        null,
        'Save',
        true,
      )
    }
    if (op === 'reply' || op === 'edit') {
      if (this.record) throw Error('Finish recording first.')
      this.releaseFile()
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
      this.releaseFile()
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
        customEmojiForm({ emotes: m.space.emotes }),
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
        pollEventForm({ poll: op === 'poll' }),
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
        joinVoiceNotice(),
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
    if (this.modal) return
    if (e.key === 'Escape' && !this.m) {
      if (!this.debugOpen) return
      this.debugOpen = false
      this.emit()
      return
    }
    if (!this.m) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      this.handle('search').catch(this.error.bind(this))
    }
    if (e.key === 'Escape') {
      this.drawer = ''
      this.debugOpen = false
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
    if (this.pref.presenceFriends && !document.hidden && (!this.native || this.native.vaultCtx))
      this.api('g-presence', { status: 'Online' }).catch(() => {})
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
    this.gRead = {}
    const storedDrafts = this.get('gdrafts', null)
    this.gDrafts =
      storedDrafts && typeof storedDrafts === 'object' && !Array.isArray(storedDrafts) ? storedDrafts : {}
    this.voice = new Voice(
      (op, args, cache) => this.api(op, args, cache),
      (msg, bad) => this.notice(msg, bad),
      (force: any) => this.refresh(force),
      this.session!.ice,
    )

    // Bind DOM listeners once.
    this.onKeyUp = (e: KeyboardEvent) => this.keyup(e)
    this.onBlur = () => this.blur()
    this.onKeyDown = (e: KeyboardEvent) => this.keydown(e)
    this.onVisibility = () => {
      if (document.hidden) return
      if (this.canRefreshGlobal()) this.refreshGlobal(true).catch(() => {})
      if (this.discover) this.refreshDiscover(true).catch(() => {})
      if (this.m) this.refresh(true).catch((err: any) => this.error(err))
      this.heartbeat()
    }
    this.onHashChange = () => {
      this.follow().catch((err: any) => this.error(err))
    }
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    document.addEventListener('keydown', this.onKeyDown)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('hashchange', this.onHashChange)
    onShellMessage((msg) => {
      if (msg.type !== 'hash' || !msg.hash.startsWith('#')) return
      if (parseShellHash(msg.hash).route) return
      try {
        history.replaceState(null, '', location.pathname + location.search + msg.hash)
      } catch {}
      this.follow().catch((err: any) => this.error(err))
    })

    this.migratedPhrase = ''
    let vaultError = ''
    if (this.native && !this.native.vaultCtx) {
      try {
        // Bare URL (no #vault fragment): ask the node's vault delegate for this site's token.
        if (!this.native.vaultToken && !this.native.vaultSalt && !Object.keys(this.native.users).length) {
          this.loading('Looking for your identity…')
          const remembered = await this.native.recallVaultToken?.()
          if (remembered) this.native.vaultToken = remembered
        }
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
    const startOnDiscover = this.route.discover
    const startOnAbout = this.route.about
    await this.boot(undefined, false, this.route.home || this.route.discover)
    this.ready = true
    if (this.pendingRoute) {
      const pending = this.pendingRoute
      this.pendingRoute = null
      this.syncRoute(pending)
    }
    // Ensure this user's global mailbox/identity exists even if Home is never opened (others may DM them).
    // Native clients without an identity yet must not create one before the vault exists.
    if (!this.native || this.native.vaultCtx) this.api('g-init', {}).catch(() => {})
    if (!this.g && this.canRefreshGlobal()) this.refreshGlobal().catch(() => {})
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

    if (startOnDiscover && !this.screen) this.openDiscover(false)
    if (startOnAbout && !this.screen) this.openAbout(false)

    let pendingPush: ReturnType<typeof setTimeout> | undefined
    const wake = () => {
      clearTimeout(pendingPush)
      pendingPush = setTimeout(async () => {
        if (this.refreshing) await this.refreshing.catch(() => {})
        if (this.canRefreshGlobal()) await this.refreshGlobal().catch(() => {})
        if (this.discover) await this.refreshDiscover().catch(() => {})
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
      if (!this.home || document.hidden || this.gRefreshing) return
      this.refreshGlobal().catch(() => {})
    }, 1800)
    setInterval(() => {
      if (this.gRefreshing || !this.canRefreshGlobal()) return
      if (this.home && !document.hidden) return
      this.refreshGlobal().catch(() => {})
    }, 5000)
    setInterval(() => {
      if (!this.discover || document.hidden || this.discoverRefreshing) return
      this.refreshDiscover().catch(() => {})
    }, 5000)
    setInterval(() => {
      if (this.m) this.refresh().catch(() => {})
    }, 60000)
  }
}
