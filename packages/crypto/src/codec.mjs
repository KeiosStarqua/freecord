export const enc=x=>new TextEncoder().encode(JSON.stringify(x))
export const dec=b=>JSON.parse(new TextDecoder().decode(new Uint8Array(b)))
