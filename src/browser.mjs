// In a Freenet website, the shell proxies this socket to the serving peer.
// Its opaque iframe has no persistent Web Storage; the shell only keeps a URL
// fragment, so the fragment holds the public salt of an encrypted identity
// vault stored in a Freenet contract.
import wasm from '../app/freecord.wasm'
import {Native} from './native.mjs'
const url=(location.protocol==='https:'?'wss://':'ws://')+location.host+'/v1/contract/command'
let data={}
const client=new Native({wasm,url,store:{load:()=>data,save:v=>{data=v}}})
const match=location.hash.match(/^#vault=([A-Za-z0-9_-]{16,64})$/)
client.vaultSalt=match?match[1]:''
client.onVaultSalt=salt=>{
  client.vaultSalt=salt
  try{
    if(window.parent!==window)window.parent.postMessage({__freenet_shell__:true,type:'hash',hash:'#vault='+salt},'*')
  }catch{}
}
globalThis.freecordClient=client
