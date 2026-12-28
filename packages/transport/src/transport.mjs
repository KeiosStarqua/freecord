import {RelatedContractsT} from '@freenetorg/freenet-stdlib/client-request'
import * as F from '@freenetorg/freenet-stdlib'
import {ContractCodeT} from '@freenetorg/freenet-stdlib/common'
import {blake3} from '@noble/hashes/blake3.js'
import {concatBytes} from '@noble/hashes/utils.js'
import {enc,dec} from '@freecord/crypto/codec'
export {enc,dec}
const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i])
const noop=()=>{}
const NOT_FOUND=/not found|missing contract/i
const ABSENT_MS=30000
const hex=h=>typeof h==='string'?Uint8Array.from(h.match(/../g)||[],b=>parseInt(b,16)):h
// Contract keys embed the wasm hash, so a new wasm means new keys. `legacy` lists
// earlier wasm hashes (newest first); a scope missing under the current wasm is
// copied from the first legacy key that still has it (see contracts.json).
export class Transport{
 constructor(url,wasm,notify=noop,legacy=[]){
   this.url=url;this.wasm=wasm;this.hash=blake3(wasm);this.notify=notify;this.live=new Set()
   this.legacy=legacy.map(hex).filter(h=>h.length===32&&!eq(h,this.hash))
   this.moving=new Map();this.absent=new Map()
 }
 describe(scope,hash=this.hash){
   const params=enc(scope)
   const key=new F.ContractKey(blake3(concatBytes(hash,params)),hash)
   return {params,key,id:key.encode()}
 }
 async open(){
   if(!this.ready)this.ready=new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>{this.close();reject(Error('Freenet connection timeout'))},9000)
     this.client=new F.FreenetWsApi(new URL(this.url),{
       onContractPut:noop,onContractGet:noop,onContractUpdate:noop,onDelegateResponse:noop,onContractNotFound:noop,
       onContractUpdateNotification:r=>this.notify(r.key.encode()),
       onErr:err=>this.lastError=err.cause,
       onOpen:()=>{clearTimeout(timer);resolve()},
       onClose:()=>{clearTimeout(timer);this.ready=null;this.live.clear();reject(Error('Freenet disconnected'));if(!this.closed)this.notify(null)}
     },'')
   })
   await this.ready
   return this.client
 }
 create(scope,doc){return this.put(scope,enc(doc))}
 async put(scope,state){
   const c=await this.open(),{key,params,id}=this.describe(scope)
   const code=new ContractCodeT(Array.from(this.wasm),Array.from(this.hash))
   const contract=new F.WasmContractV1(code,Array.from(params),key)
   const container=new F.ContractContainer(F.ContractType.WasmContractV1,contract)
   const r=await c.put(new F.PutRequest(container,Array.from(state),new RelatedContractsT([]),true))
   if(r.key.encode()!==id)throw Error('Unexpected Freenet instance key')
   await c.subscribe(new F.SubscribeRequest(key,[]))
   this.live.add(id)
   this.absent.delete(id)
   return id
 }
 async fetch(scope,hash){
   const c=await this.open(),{key,id}=this.describe(scope,hash)
   let out=await c.get(new F.GetRequest(key,false,false))
   if(!hash&&!this.live.has(id)){
      await c.subscribe(new F.SubscribeRequest(key,[]))
      out=await c.get(new F.GetRequest(key,false,false))
   }
   if(!hash)this.live.add(id)
   return out.state
 }
 async read(scope){
   try{return dec(await this.fetch(scope))}
   catch(e){
     if(!NOT_FOUND.test(e?.message)||!await this.migrate(scope))throw e
     return dec(await this.fetch(scope))
   }
 }
 // Copy a scope's state from the newest legacy contract that has it. Only a
 // definite "not found" moves on; timeouts and disconnects propagate so a flaky
 // peer never triggers a copy of stale state.
 migrate(scope){
   const {id}=this.describe(scope)
   if(Date.now()-(this.absent.get(id)||0)<ABSENT_MS)return Promise.resolve(false)
   if(!this.moving.has(id))this.moving.set(id,this.copyLegacy(scope,id).finally(()=>this.moving.delete(id)))
   return this.moving.get(id)
 }
 async copyLegacy(scope,id){
   for(const hash of this.legacy){
     let state
     try{state=await this.fetch(scope,hash)}
     catch(e){if(NOT_FOUND.test(e?.message))continue;throw e}
     await this.put(scope,state)
     this.migrated?.(id)
     return true
   }
   this.absent.set(id,Date.now())
   return false
 }
 async update(scope,delta){
   try{await this.push(scope,delta)}
   catch(e){
     if(!NOT_FOUND.test(e?.message)||!await this.migrate(scope))throw e
     await this.push(scope,delta)
   }
 }
 async push(scope,delta){
   const c=await this.open(),{key}=this.describe(scope)
   await c.update(new F.UpdateRequest(key,new F.UpdateData(F.UpdateDataType.DeltaUpdate,new F.DeltaUpdate(Array.from(enc(delta))))))
 }
 close(){
   this.closed=true
   this.client?.ws?.close()
   this.ready=null
 }
}
