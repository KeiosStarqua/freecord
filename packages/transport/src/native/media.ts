import type { Native } from '../native.ts'
import {
  FreenetMediaTransport,
  openFreenetWs,
  WASM_CODE_HASH,
  b64uEncode,
  b64uDecode,
  validateRefShape,
} from '@freecord/media'

export function mediaClient(host: Native): any {
  if (!host.mediaTransport) {
    if (!host.mediaWasm) throw Error('Media contract artifact is missing')
    host.mediaTransport = new FreenetMediaTransport({
      wasm: host.mediaWasm,
      wasmHash: WASM_CODE_HASH,
      connect: () => openFreenetWs(host.url),
      timeoutMs: 30000,
    } as any)
  }
  return host.mediaTransport
}

export function _wireRef(host: Native, r: any): any {
  return validateRefShape({
    code: b64uDecode(r.code),
    key: b64uDecode(r.key),
    kind: r.kind,
    len: r.len,
    hash: b64uDecode(r.hash),
  })
}

export async function mediaPut(host: Native, p: any = {}): Promise<{ key: any; idempotent: boolean }> {
  const ref = host._wireRef(p.ref), params = b64uDecode(p.params), state = b64uDecode(p.state)
  const out = await host.mediaClient().putImmutable(ref, params, state)
  return { key: out.key, idempotent: !!out.idempotent }
}

export async function mediaGet(host: Native, p: any = {}): Promise<{ state: string; params: string }> {
  const ref = host._wireRef(p.ref)
  const out = await host.mediaClient().get(ref)
  return { state: b64uEncode(out.state), params: b64uEncode(out.params) }
}
