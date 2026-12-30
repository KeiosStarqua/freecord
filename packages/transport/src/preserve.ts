// Client for the `freecord-preserve-delegate`: it stores the community
// contract instance IDs (base58 ids) the node should keep fetching/subscribing
// to in the background, per calling web app origin.
import { DelegateClient } from './delegate.ts'
import type { Transport } from './transport.ts'

export class PreserveDelegate extends DelegateClient {
  constructor(net: Transport, wasm: Uint8Array, timeout = 8000) {
    super(net, wasm, timeout, 'Preserve delegate')
  }

  async getScopes(): Promise<string[]> {
    const r = await this.call({ op: 'get' })
    if (!r?.ok) throw Error('Preserve delegate refused: ' + (r?.error || 'error'))
    if (!Array.isArray(r.scopes) || !r.scopes.every((x: unknown) => typeof x === 'string')) {
      throw Error('Preserve delegate returned an invalid reply')
    }
    return r.scopes
  }

  async setScopes(scopes: string[]): Promise<void> {
    const r = await this.call({ op: 'set', scopes })
    if (!r?.ok) throw Error('Preserve delegate refused: ' + (r?.error || 'error'))
  }

  async clear(): Promise<void> {
    const r = await this.call({ op: 'clear' })
    if (!r?.ok) throw Error('Preserve delegate refused: ' + (r?.error || 'error'))
  }
}
