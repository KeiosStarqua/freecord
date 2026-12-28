import { MediaError } from '@freecord/media/errors'
import { b64uDecode, b64uEncode } from '@freecord/media/protocol'

export const wireRef = (ref: any) => ({
  code: b64uEncode(ref.code),
  key: b64uEncode(ref.key),
  kind: ref.kind,
  len: ref.len,
  hash: b64uEncode(ref.hash),
})

type Options = {
  native?: any
  token: () => string
  fetchImpl?: typeof fetch
}

/** Browser transport: loopback `/media/*` on the local server, or native Freenet socket in the website container. */
export class WebMediaTransport {
  native: any
  token: () => string
  fetchImpl: typeof fetch
  constructor({ native, token, fetchImpl }: Options) {
    this.native = native
    this.token = token
    this.fetchImpl = fetchImpl || ((...args) => globalThis.fetch(...args))
  }
  async capabilities() {
    return { maxObjectBytes: 1_048_576, correlatedRequests: true, fifo: false }
  }
  async post(path: string, body: any) {
    const res = await this.fetchImpl(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-freecord': this.token() },
      body: JSON.stringify(body),
    })
    let out: any = null
    try {
      out = await res.json()
    } catch {}
    if (!res.ok || out?.error) throw new MediaError(out?.code || 'OFFLINE', out?.error || 'Media request failed')
    return out
  }
  async putImmutable(ref: any, params: Uint8Array, state: Uint8Array) {
    const payload = { ref: wireRef(ref), params: b64uEncode(params), state: b64uEncode(state) }
    if (this.native?.mediaPut) return this.native.mediaPut(payload)
    const out = await this.post('/media/put', payload)
    return { key: out.key, idempotent: !!out.idempotent, scope: 'network' }
  }
  async get(ref: any) {
    const payload = { ref: wireRef(ref) }
    let out: any
    if (this.native?.mediaGet) out = await this.native.mediaGet(payload)
    else out = await this.post('/media/get', payload)
    return {
      state: b64uDecode(out.state),
      params: b64uDecode(out.params),
      ref,
    }
  }
}
