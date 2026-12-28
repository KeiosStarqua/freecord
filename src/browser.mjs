// In a Freenet website, the shell proxies this socket to the serving peer.
// Its opaque iframe has no persistent Web Storage, so persist the identity in
// the top-level URL fragment through the shell's hash bridge instead.
import wasm from '../app/freecord.wasm'
import {Native} from './native.mjs'
const url=(location.protocol==='https:'?'wss://':'ws://')+location.host+'/v1/contract/command'
const PREFIX='#vault='
const text=s=>String.fromCharCode(...s)
const bytesToB64=a=>btoa(text(a)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const b64ToBytes=s=>{
  const bin=atob(s.replaceAll('-','+').replaceAll('_','/'))
  return Uint8Array.from(bin,c=>c.charCodeAt(0))
}
let data={}
try{
  if(location.hash.startsWith(PREFIX)){
    const raw=location.hash.slice(PREFIX.length)
    const out=JSON.parse(new TextDecoder().decode(b64ToBytes(raw)))
    if(out&&typeof out==='object'&&!Array.isArray(out))data=out
  }
}catch{}
const client=new Native({wasm,url,store:{load:()=>data,save:v=>{
  data=v
  try{
    const hash=PREFIX+bytesToB64(new TextEncoder().encode(JSON.stringify(v)))
    if(hash.length>8192)return
    if(window.parent!==window)window.parent.postMessage({__freenet_shell__:true,type:'hash',hash},'*')
  }catch{}
}}})
globalThis.freecordClient=client
