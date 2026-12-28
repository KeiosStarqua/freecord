import {RelatedContractsT} from '@freenetorg/freenet-stdlib/client-request'
import * as F from '@freenetorg/freenet-stdlib'
import {ContractCodeT} from '@freenetorg/freenet-stdlib/common'
import {blake3} from '@noble/hashes/blake3.js'
import {concatBytes} from '@noble/hashes/utils.js'
export const enc=x=>new TextEncoder().encode(JSON.stringify(x))
export const dec=b=>JSON.parse(new TextDecoder().decode(new Uint8Array(b)))
const noop=()=>{}
export class Transport{
 constructor(url,wasm,notify=noop){
   this.url=url;this.wasm=wasm;this.hash=blake3(wasm);this.notify=notify;this.live=new Set()
 }
 describe(scope){
   const params=enc(scope)
   const key=new F.ContractKey(blake3(concatBytes(this.hash,params)),this.hash)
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
 async create(scope,doc){
   const c=await this.open(),{key,params,id}=this.describe(scope)
   const code=new ContractCodeT(Array.from(this.wasm),Array.from(this.hash))
   const contract=new F.WasmContractV1(code,Array.from(params),key)
   const container=new F.ContractContainer(F.ContractType.WasmContractV1,contract)
   const r=await c.put(new F.PutRequest(container,Array.from(enc(doc)),new RelatedContractsT([]),true))
   if(r.key.encode()!==id)throw Error('Unexpected Freenet instance key')
   await c.subscribe(new F.SubscribeRequest(key,[]))
   this.live.add(id)
   return id
 }
 async read(scope){
   const c=await this.open(),{key,id}=this.describe(scope)
   let out=await c.get(new F.GetRequest(key,false,false))
   if(!this.live.has(id)){
      await c.subscribe(new F.SubscribeRequest(key,[]))
      out=await c.get(new F.GetRequest(key,false,false))
   }
   this.live.add(id)
   return dec(out.state)
 }
 async update(scope,delta){
   const c=await this.open(),{key}=this.describe(scope)
   await c.update(new F.UpdateRequest(key,new F.UpdateData(F.UpdateDataType.DeltaUpdate,new F.DeltaUpdate(Array.from(enc(delta))))))
 }
 close(){
   this.closed=true
   this.client?.ws?.close()
   this.ready=null
 }
}
