// Read the publisher-signed release record from the release-registry contract.
// The contract parameter is the publisher key, so the address depends only on the
// frozen registry wasm and the bundled publisher: an old client finds the newest
// signed pointer without needing a newer build. Nothing here is trusted until
// `adopt` verifies the signature against the bundled publisher key.
import {Transport,dec} from './transport.mjs'
import {adopt} from './resolver.mjs'

const hexStr=h=>Array.from(h,b=>b.toString(16).padStart(2,'0')).join('')

// One-shot GET (no subscription). Returns the raw `{body,sig}` record or null
// when the registry is unreachable, not yet published, or not the expected wasm.
export async function fetchRelease({url,wasm,registry,timeout=15000}){
  if(!registry?.publisher||!registry.release||!wasm)return null
  const t=new Transport(url,wasm)
  let timer
  try{
    if(hexStr(t.hash)!==registry.release.hash)return null
    const state=await Promise.race([
      t.fetch(registry.publisher,t.hash),
      new Promise((_,rej)=>{timer=setTimeout(()=>rej(Error('release timeout')),timeout)})
    ])
    return dec(state)
  }catch{return null}
  finally{clearTimeout(timer);try{t.close()}catch{}}
}

// Fetch and fold into `registry`; always returns a usable registry.
export async function refreshRegistry(opts){
  const pointer=await fetchRelease(opts)
  return pointer?adopt(opts.registry,pointer):opts.registry
}
