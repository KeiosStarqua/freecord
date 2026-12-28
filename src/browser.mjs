// In a Freenet website, the shell proxies this socket to the serving peer.
// Its opaque iframe has no persistent Web Storage. Export the encrypted vault.
import wasm from '../app/freecord.wasm'
import {Native} from './native.mjs'
const url=(location.protocol==='https:'?'wss://':'ws://')+location.host+'/v1/contract/command'
let data={}
const client=new Native({wasm,url,store:{load:()=>data,save:v=>{data=v}}})
globalThis.freecordClient=client

