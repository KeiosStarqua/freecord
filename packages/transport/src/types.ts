// Shared domain types for the Freecord transport and Native facade.
import type { Channel as ModelChannel, Space as ModelSpace } from '@freecord/web/model'

export type Bytes = Uint8Array
export type Scope = [string, string, string, string]
export type Channel = ModelChannel
export type Space = ModelSpace

export interface Policy {
  v: number
  epoch: number
  write: string[]
  deny: string[]
  carry: string[]
  boxes: Record<string, string>
  sig: string
}

export interface Row {
  who: string
  id: string
  op: string
  t: number
  rev: number
  data: string
  auth: string[]
  policy: string
  sig: string
  [key: string]: any
}

export interface Doc {
  p: Policy
  rows: Row[]
  [key: string]: any
}

export interface User {
  seed: string
  nick?: string
  name?: string
  public?: boolean
  auth?: string[]
  epoch?: number
  keys?: Record<number, string>
  past?: Record<string, string>
  [key: string]: any
}

export interface Ban {
  key: string
  ticket: string
  time: string
}

export interface LegacyEntry {
  hash: string
  note: string
  protocol?: number
}

export interface PointerBody {
  current: string
  protocol: number
  minProtocol: number
  issued: number
}

export interface Pointer {
  body: PointerBody
  sig: string
}

export interface RegistryState {
  protocol: number
  minProtocol: number
  schema: number
  current: string
  legacy: LegacyEntry[]
  publisher: string | null
  pointer: Pointer | null
  release: { hash: string } | null
}

export interface NativeStore {
  load?: () => any
  save?: (value: any) => void
}

export interface ReconcileGenCheckpoint {
  done: boolean
  lastRowCount: number
}

export interface ReconcileCheckpoint {
  last: number
  gens: Record<string, ReconcileGenCheckpoint>
}

export interface ReconcileCheckpoints {
  [logicalId: string]: ReconcileCheckpoint
}

export interface VaultContext {
  pass: string
  salt: string
  seed: string
  key: string
  owner: string
  s: Scope
  p: Policy
  rev: number
}

export interface OutboxRecord {
  op_id: string
  room: string
  channel: string
  kind: string
  page_op: string
  logical_id: string
  payload: any
  t: number
  rev: number
  state: string
  error?: string | null
  journaled?: boolean
  journal_scope?: string
  indexed?: boolean
  index_scope?: string
  force_scope?: string | null
  page_t?: number | null
  rev_for?: boolean
  [key: string]: any
}

export interface Draft {
  key: string
  room: string
  u: User
  layout: Space
  scopes: Scope[]
  done: Set<string>
}

export interface CachedDoc {
  doc: Doc
  time: number
  kind?: string
}

export interface PreserveCheck {
  at: number
  total: number
  available: number
  missing: number
  corrupt: number
  changed: number
  repaired: string[]
  skipped_changed: string[]
  failed: { logical_id: string; error: string }[]
}

export interface PreserveRoomState {
  enabled: boolean
  channels: string[] | null
  updated_at: number | null
  last_check: PreserveCheck | null
}

export interface NativeMessages {
  message_id: string
  author: string
  content: string
  source: string
  slot: string
  timestamp: string
  [key: string]: any
}
