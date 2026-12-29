export const enc = (x: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(x))
export const dec = (b: Uint8Array | ArrayBuffer | readonly number[]): any =>
  JSON.parse(new TextDecoder().decode(new Uint8Array(b as any)))
