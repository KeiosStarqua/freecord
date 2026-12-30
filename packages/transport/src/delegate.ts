// Client for the frozen `freecord-vault-delegate`: it keeps the vault token in
// the node's secret store, one slot per web app contract (attested by the
// node, so a website only ever reads back its own token). The opaque website
// iframe has no Web Storage, so this is what lets a bare URL reopen the identity.
import { blake3 } from '@noble/hashes/blake3.js'
import * as CR from '@freenetorg/freenet-stdlib/client-request'
import { ApplicationMessageT } from '@freenetorg/freenet-stdlib/common'
import type { Transport } from './transport.ts'

const TOKEN = /^[A-Za-z0-9_-]{43}$/
const enc = new TextEncoder()
const dec = new TextDecoder()
// Fixed legacy registration fields (the node wants a 32-byte cipher and a 24-byte nonce).
const CIPHER = Array.from(blake3(enc.encode('freecord.vault.cipher.v1')))
const NONCE = Array.from(blake3(enc.encode('freecord.vault.nonce.v1')).slice(0, 24))

// Shared registration + JSON ApplicationMessages wire for wasm delegates.
export class DelegateClient {
  net: Transport
  wasm: Uint8Array
  timeout: number
  label: string
  codeHash: Uint8Array
  params: Uint8Array
  key: any
  tail: Promise<unknown> = Promise.resolve()
  registered: { net: unknown } | null = null

  // `net` is a Transport; `wasm` the delegate bytes.
  constructor(net: Transport, wasm: Uint8Array, timeout = 8000, label = 'Delegate') {
    this.net = net
    this.wasm = wasm
    this.timeout = timeout
    this.label = label
    this.codeHash = blake3(wasm)
    this.params = new Uint8Array(0)
    this.key = new CR.DelegateKeyT(
      Array.from(blake3(new Uint8Array([...this.codeHash, ...this.params]))),
      Array.from(this.codeHash),
    )
  }

  send(type: any, body: any): Promise<any> {
    const task = this.tail.then(() => this.net.delegateRequest(new CR.DelegateRequestT(type, body), this.timeout))
    this.tail = task.catch(() => {})
    return task
  }

  async register(): Promise<void> {
    if (this.registered && this.registered.net === this.net.session) return
    const code = new CR.DelegateCodeT(Array.from(this.wasm), Array.from(this.codeHash))
    const wd = new CR.WasmDelegateV1T(Array.from(this.params), code, this.key)
    const cont = new CR.DelegateContainerT(CR.DelegateType.WasmDelegateV1, wd)
    await this.send(CR.DelegateRequestType.RegisterDelegate, new CR.RegisterDelegateT(cont, CIPHER, NONCE))
    this.registered = { net: this.net.session }
  }

  async call(req: unknown): Promise<any> {
    await this.register()
    const msg = new CR.InboundDelegateMsgT(
      CR.InboundDelegateMsgType.common_ApplicationMessage,
      new ApplicationMessageT(Array.from(enc.encode(JSON.stringify(req))), [], false),
    )
    const out: any = await this.send(
      CR.DelegateRequestType.ApplicationMessages,
      new CR.ApplicationMessagesT(this.key, Array.from(this.params), [msg]),
    )
    for (const v of out.values || []) {
      const p = v?.inbound?.payload
      if (!p) continue
      try {
        return JSON.parse(dec.decode(Uint8Array.from(p)))
      } catch {}
    }
    throw Error(this.label + ' returned no reply')
  }
}

export class VaultDelegate extends DelegateClient {
  constructor(net: Transport, wasm: Uint8Array, timeout = 8000) {
    super(net, wasm, timeout, 'Vault delegate')
  }

  async recall(): Promise<string> {
    const r = await this.call({ op: 'get' })
    if (!r.ok) throw Error('Vault delegate refused: ' + r.error)
    return typeof r.token === 'string' && TOKEN.test(r.token) ? r.token : ''
  }

  async remember(token: string): Promise<void> {
    if (!TOKEN.test(token)) throw Error('Invalid identity vault key.')
    const r = await this.call({ op: 'set', token })
    if (!r.ok) throw Error('Vault delegate refused: ' + r.error)
  }

  async forget(): Promise<void> {
    const r = await this.call({ op: 'clear' })
    if (!r.ok) throw Error('Vault delegate refused: ' + r.error)
  }
}
