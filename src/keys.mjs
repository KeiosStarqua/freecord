import {ed25519 as ed,x25519} from '@noble/curves/ed25519.js'
import {hkdf} from '@noble/hashes/hkdf.js'
import {sha256} from '@noble/hashes/sha2.js'
import {gcm} from '@noble/ciphers/aes.js'
import {concatBytes,randomBytes} from '@noble/hashes/utils.js'
import {enc,dec} from './transport.mjs'
export function b64(input){
 let s=''
 for(let i=0;i<input.length;i+=8192)s+=String.fromCharCode(...input.subarray(i,i+8192))
 return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
export const raw=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
export const secret=()=>b64(randomBytes(32))
export const pub=seed=>b64(ed.getPublicKey(raw(seed)))
export const sign=(seed,obj)=>b64(ed.sign(enc(obj),raw(seed)))
export const verify=(key,obj,sig)=>ed.verify(raw(sig),enc(obj),raw(key),{zip215:false})
export const ident=obj=>b64(sha256(enc(obj)))
export function encrypt(k,obj,context){
 const nonce=randomBytes(12)
 return b64(concatBytes(nonce,gcm(raw(k),nonce,enc(context)).encrypt(enc(obj))))
}
export function decrypt(k,box,context){
 const a=raw(box)
 return dec(gcm(raw(k),a.subarray(0,12),enc(context)).decrypt(a.subarray(12)))
}
export function pair(seed,other,room){
 const shared=x25519.getSharedSecret(ed.utils.toMontgomerySecret(raw(seed)),ed.utils.toMontgomery(raw(other)))
 return b64(hkdf(sha256,shared,enc(room),enc('Freecord v2 pair'),32))
}
export const scope=(room,kind,slot='main')=>['freecord.v2',room,kind,slot]
export function policy(seed,s,opts={}){
 const {v=1,epoch=1,write=['*'],deny=[],carry=[],boxes={}}=opts
 const sorted=Object.fromEntries(Object.keys(boxes).sort().map(k=>[k,boxes[k]]))
 return {v,epoch,write,deny,carry,boxes:sorted,sig:sign(seed,['policy',s,v,epoch,write,deny,carry,sorted])}
}
export function row(user,s,p,op,id,data,t=Date.now(),rev=t){
 const {seed,auth=[]}=user,who=pub(seed)
 return {who,id,op,t,rev,data,auth,policy:p.sig,sig:sign(seed,['entry',s,p.sig,who,id,op,t,rev,data,auth])}
}
