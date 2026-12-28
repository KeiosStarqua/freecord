// Stable logical identity + authenticated upgrade pointer for the Freecord
// protocol. The contract key embeds the wasm hash, so a new wasm means new
// physical addresses; the logical identity (fc:<protocol>:<owner>:<kind>:<slot>)
// is independent of wasm and is what survives an app release.
import * as F from '@freenetorg/freenet-stdlib'
import {blake3} from '@noble/hashes/blake3.js'
import {concatBytes} from '@noble/hashes/utils.js'
import {enc} from '@freecord/crypto/codec'
import {verify} from '@freecord/crypto'

const hex=h=>typeof h==='string'?Uint8Array.from(h.match(/../g)||[],b=>parseInt(b,16)):h
const isHash=s=>typeof s==='string'&&/^[0-9a-fA-F]{64}$/.test(s)

// Stable ID string for a scope, independent of any wasm hash.
export const logicalId=scope=>'fc:'+scope.join(':')

// Physical address for a scope under a specific wasm hash. The contract key is
// the physical address only; `address` is its base64url encoding.
export function physical(scope,hash){
  const params=enc(scope)
  const key=new F.ContractKey(blake3(concatBytes(hash,params)),hash)
  return {params,key,address:key.encode()}
}

// Load and validate a contracts.json (schema v2). v1 files are tolerated:
// protocol/minProtocol/schema default to 1 and pointer defaults to null.
export function Registry(json){
  const r=(json&&typeof json==='object')?json:{}
  const num=(v,d)=>Number.isInteger(v)?v:d
  const current=isHash(r.current)?r.current.toLowerCase():''
  const legacy=Array.isArray(r.legacy)?r.legacy
    .filter(x=>x&&isHash(x.hash))
    .map(x=>({hash:x.hash.toLowerCase(),note:typeof x.note==='string'?x.note:'',protocol:Number.isInteger(x.protocol)?x.protocol:undefined})):[]
  const publisher=(typeof r.publisher==='string'&&r.publisher)?r.publisher:null
  const pointer=(r.pointer&&typeof r.pointer==='object'&&r.pointer.body&&typeof r.pointer.body==='object')?r.pointer:null
  // `release.hash` is the blake3 of the frozen release-registry wasm; together
  // with `publisher` it fixes the registry contract address.
  const release=(r.release&&typeof r.release==='object'&&isHash(r.release.hash))?{hash:r.release.hash.toLowerCase()}:null
  return {protocol:num(r.protocol,1),minProtocol:num(r.minProtocol,1),schema:num(r.schema,1),current,legacy,publisher,pointer,release}
}

// Fold a pointer fetched from the release-registry contract into a registry.
// Only a pointer that verifies against `publisher` AND is strictly newer
// (`issued`) than the one we hold is adopted; anything else returns the
// registry unchanged, so a stale peer or forged record can never downgrade it.
export function adopt(registry,pointer){
  const p=(pointer&&typeof pointer==='object'&&pointer.body&&typeof pointer.body==='object')?pointer:null
  if(!p||!registry.publisher)return registry
  const b=p.body
  if(!Number.isSafeInteger(b.issued)||!Number.isSafeInteger(b.protocol)||!Number.isSafeInteger(b.minProtocol)||!isHash(b.current))return registry
  if(!verifyPointer({...registry,pointer:p}).valid)return registry
  const held=registry.pointer?.body?.issued
  if(Number.isSafeInteger(held)&&held>=b.issued)return registry
  return {...registry,pointer:{body:{current:b.current,protocol:b.protocol,minProtocol:b.minProtocol,issued:b.issued},sig:p.sig}}
}

// Physical addresses for a scope: current first, then legacy newest-first.
export function keys(registry,scope){
  const id=logicalId(scope)
  const hashes=[registry.current,...registry.legacy.map(l=>l.hash)].filter(Boolean)
  return hashes.map((hash,g)=>({generation:g,hash,key:physical(scope,hex(hash)).key,id}))
}

// Authenticate the upgrade pointer. An unsigned, malformed or bad-signature
// pointer is ignored (never trusted). `outdated` is true when a VALID pointer
// names a different current hash, or our protocol is below pointer.minProtocol.
export function verifyPointer(registry){
  const p=registry.pointer
  if(!p||!registry.publisher||typeof p.sig!=='string')return {valid:false,outdated:false,reason:'unsigned or malformed'}
  const b=p.body
  const body={current:b.current,protocol:b.protocol,minProtocol:b.minProtocol,issued:b.issued}
  let ok=false
  try{ok=verify(registry.publisher,body,p.sig)===true}catch{ok=false}
  if(!ok)return {valid:false,outdated:false,reason:'invalid signature'}
  const outdated=b.current!==registry.current||registry.protocol<b.minProtocol
  return {valid:true,outdated,reason:outdated?'outdated':''}
}

// Upgrade policy derived from the pointer (an ignored pointer means "ok").
export function compat(registry){
  const vp=verifyPointer(registry)
  if(!vp.valid)return {status:'ok'}
  const b=registry.pointer.body
  if(registry.protocol<b.minProtocol)return {status:'upgrade-required'}
  if(vp.outdated)return {status:'upgrade-available'}
  return {status:'ok'}
}
