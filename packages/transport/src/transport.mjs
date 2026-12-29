import {RelatedContractsT,ClientRequestT,ClientRequestType} from '@freenetorg/freenet-stdlib/client-request'
import * as F from '@freenetorg/freenet-stdlib'
import {ContractCodeT} from '@freenetorg/freenet-stdlib/common'
import {blake3} from '@noble/hashes/blake3.js'
import {enc,dec} from '@freecord/crypto/codec'
import {physical,logicalId} from './resolver.mjs'
export {enc,dec}
const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i])
const noop=()=>{}
const NOT_FOUND=/not found|missing contract/i
const TRANSIENT=/timeout|disconnect/i
const ABSENT_MS=30000
const scopeLabel=s=>Array.isArray(s)?`${s[2]??'?'}${s[3]&&s[3]!=='main'?':'+s[3]:''}`:'?'
// Prefix network failures with the contract action/scope and keep the original
// error as `cause` so timeout reports say which read/write hung.
const withScope=(action,scope,e)=>{
  const msg=e?.message||String(e)
  const pref=`${action} ${scopeLabel(scope)}`
  if(msg.startsWith(pref+':'))return e
  return new Error(`${pref}: ${msg}`,{cause:e})
}
const RECONCILE_MS=30000
const CHECKPOINT_MAX=2000
const hex=h=>typeof h==='string'?Uint8Array.from(h.match(/../g)||[],b=>parseInt(b,16)):h
const hexStr=h=>typeof h==='string'?h:Array.from(h,b=>b.toString(16).padStart(2,'0')).join('')
// Load a persisted reconcile record safely: `{current, scopes}` with `current`
// the wasm hash it was computed against. A different current (a new wasm) means a
// new generation, so start empty; malformed entries are dropped or normalised and
// never throw. A bare scopes map (no `current`) is tolerated for older stores.
function restoreCheckpoints(raw,current){
  const out={}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return out
  if(raw.current!==undefined&&raw.current!==current)return out
  const scopes=(raw.scopes&&typeof raw.scopes==='object'&&!Array.isArray(raw.scopes))?raw.scopes:raw
  for(const [lid,cp] of Object.entries(scopes)){
    if(!cp||typeof cp!=='object'||Array.isArray(cp))continue
    const gens={}
    if(cp.gens&&typeof cp.gens==='object'&&!Array.isArray(cp.gens)){
      for(const [h,g] of Object.entries(cp.gens)){
        if(!g||typeof g!=='object'||Array.isArray(g))continue
        gens[h]={done:g.done===true,lastRowCount:Number.isInteger(g.lastRowCount)?g.lastRowCount:0}
      }
    }
    out[lid]={last:Number.isFinite(cp.last)?cp.last:0,gens}
  }
  return out
}
// Contract keys embed the wasm hash, so a new wasm means new keys. `legacy` lists
// earlier wasm hashes (newest first); a scope missing under the current wasm is
// copied from the first legacy key that still has it, then later legacy writes are
// reconciled into the current key (see reconcile below and contracts.json).
export class Transport{
  constructor(url,wasm,notify=noop,legacy=[],opts){
    opts=opts||{}
    this.url=url;this.wasm=wasm;this.hash=blake3(wasm);this.notify=notify;this.live=new Set()
    this.legacy=legacy.map(hex).filter(h=>h.length===32&&!eq(h,this.hash))
    this.moving=new Map();this.absent=new Map()
    this.reconciled=opts.reconciled||noop
    this.reconcileInterval=opts.reconcileInterval||RECONCILE_MS
    this.cpStore=opts.store||null
    this.checkpoints=this.loadCheckpoints()
    this.reconciling=new Map();this.reconcileQueue=Promise.resolve();this.reconcilePending=0
  }
  loadCheckpoints(){
    if(!this.cpStore?.load)return {}
    let raw
    try{raw=this.cpStore.load()}catch{return {}}
    return restoreCheckpoints(raw,hexStr(this.hash))
  }
  // Shape of the persisted record; also caps the number of scopes so an old
  // profile never grows the checkpoint store without bound (oldest .last lost).
  checkpointRecord(){
    let keys=Object.keys(this.checkpoints)
    if(keys.length>CHECKPOINT_MAX){
      keys=keys.sort((a,b)=>(this.checkpoints[a]?.last||0)-(this.checkpoints[b]?.last||0)).slice(keys.length-CHECKPOINT_MAX)
    }
    const scopes={}
    for(const k of keys)scopes[k]=this.checkpoints[k]
    return {current:hexStr(this.hash),scopes}
  }
  cpSave(){if(this.cpStore?.save)try{this.cpStore.save(this.checkpointRecord())}catch{}}
  describe(scope,hash=this.hash){
    const {params,key,address}=physical(scope,hash)
    return {params,key,id:address}
  }
  async open(){
    if(!this.ready)this.ready=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.close();reject(Error('Freenet connection timeout'))},9000)
      this.client=new F.FreenetWsApi(new URL(this.url),{
        onContractPut:noop,onContractGet:noop,onContractUpdate:noop,onDelegateResponse:r=>this.delegateDone?.(null,r),onContractNotFound:noop,
        onContractUpdateNotification:r=>this.notify(r.key.encode()),
        onErr:err=>{this.lastError=err.cause;if(/delegate/i.test(err.cause))this.delegateDone?.(Error(err.cause))},
        onOpen:()=>{clearTimeout(timer);resolve()},
        onClose:()=>{clearTimeout(timer);this.ready=null;this.session=null;this.live.clear();this.delegateDone?.(Error('Freenet disconnected'));reject(Error('Freenet disconnected'));if(!this.closed)this.notify(null)}
      },'')
    })
    await this.ready
    return this.client
  }
  // One in-flight delegate request at a time (the caller serialises); the
  // reply or the first host error ends it, otherwise it times out.
  async delegateRequest(request,timeout=8000){
    const c=await this.open()
    this.session=this.session||{}
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>done(Error('Vault delegate timeout')),timeout)
      const done=(err,res)=>{clearTimeout(timer);this.delegateDone=null;err?reject(err):resolve(res)}
      this.delegateDone=done
      try{c.sendRequest(new ClientRequestT(ClientRequestType.DelegateRequest,request))}catch(e){done(e)}
    })
  }
  create(scope,doc){return this.put(scope,enc(doc))}
  async put(scope,state){
    try{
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
    }catch(e){throw withScope('create',scope,e)}
  }
  async fetch(scope,hash){
    try{
      const c=await this.open(),{key,id}=this.describe(scope,hash)
      let out=await c.get(new F.GetRequest(key,false,false))
      if(!hash&&!this.live.has(id)){
         await c.subscribe(new F.SubscribeRequest(key,[]))
         out=await c.get(new F.GetRequest(key,false,false))
      }
      if(!hash)this.live.add(id)
      return out.state
    }catch(e){throw withScope('read',scope,e)}
  }
  async peek(scope){
    try{
      const c=await this.open(),{key}=this.describe(scope)
      const out=await c.get(new F.GetRequest(key,false,false));return out.state
    }catch(e){if(NOT_FOUND.test(e?.message||''))return null;throw withScope('check',scope,e)}
  }
  // Read historical pages without subscribing: keeps the live subscription set
  // bounded while lazy history loading fetches older contracts on demand.
  async peekText(scope){const bytes=await this.peek(scope);return bytes?dec(bytes):null}
  async read(scope){
    let doc
    try{doc=dec(await this.fetch(scope))}
    catch(e){
      if(!NOT_FOUND.test(e?.message)||!await this.migrate(scope))throw e
      doc=dec(await this.fetch(scope))
    }
    this.kickReconcile(scope)
    return doc
  }
  // Probing a legacy generation that does not exist costs ~5–30s on a real peer,
  // so reconcile runs in the background one scope at a time and never blocks a
  // read; an applied legacy row invalidates caches via notify.
  kickReconcile(scope){
    if(!this.legacy.length)return
    const {id}=this.describe(scope)
    this.reconcilePending++
    const run=async()=>{
      try{if((await this.reconcile(scope)).applied)this.notify(id)}catch{}
      finally{this.reconcilePending--}
    }
    this.reconcileQueue=this.reconcileQueue.then(run,run)
  }
  async flush(){while(this.reconcilePending||this.reconciling.size){await this.reconcileQueue;await Promise.all([...this.reconciling.values()])}}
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
    // Probe all generations at once: a missing legacy key costs seconds on a real
    // peer, and order is still newest-first (a non-not-found error still aborts).
    const results=await Promise.allSettled(this.legacy.map(hash=>this.fetch(scope,hash)))
    for(const r of results){
      if(r.status==='rejected'){if(NOT_FOUND.test(r.reason?.message))continue;throw r.reason}
      await this.put(scope,r.value)
      this.migrated?.(id)
      return true
    }
    this.absent.set(id,Date.now())
    return false
  }
  // Reconcile legacy generations into the current key. Runs at most once per
  // scope per `reconcileInterval` (the first read/update of a scope is always
  // allowed). Rejected rows are skipped and counted; timeouts/disconnects throw
  // and leave the per-generation checkpoint undone so the next pass retries.
  reconcile(scope){
    if(!this.legacy.length)return Promise.resolve({applied:0,skipped:0})
    const {id}=this.describe(scope)
    const lid=logicalId(scope)
    const cp=this.checkpoints[lid]
    if(cp&&Date.now()-(cp.last||0)<this.reconcileInterval)return Promise.resolve({applied:0,skipped:0})
    if(this.reconciling.has(id))return this.reconciling.get(id)
    const p=this.doReconcile(scope,id,lid).finally(()=>this.reconciling.delete(id))
    this.reconciling.set(id,p)
    return p
  }
  async doReconcile(scope,id,lid){
    const cp=this.checkpoints[lid]||(this.checkpoints[lid]={last:0,gens:{}})
    cp.last=Date.now();this.cpSave()
    let current
    try{current=dec(await this.fetch(scope))}
    catch(e){if(NOT_FOUND.test(e?.message))return {applied:0,skipped:0};throw e}
    const rows=Array.isArray(current.rows)?current.rows:[]
    const pending=[]
    const fetched=await Promise.all(this.legacy.map(async hash=>{
      const hs=hexStr(hash)
      const g=cp.gens[hs]||(cp.gens[hs]={done:false,lastRowCount:0})
      if(g.done)return null
      try{return {hash:hs,g,state:dec(await this.fetch(scope,hash))}}
      catch(e){if(NOT_FOUND.test(e?.message)){g.done=true;this.cpSave();return null}throw e}
    }))
    for(const f of fetched)if(f)pending.push({hash:f.hash,g:f.g,rows:Array.isArray(f.state.rows)?f.state.rows:[],p:f.state.p})
    const plan=reconcilePlan(rows,pending.map(p=>({hash:p.hash,rows:p.rows})))
    let applied=0,skipped=plan.skipped
    const byHash=new Map(pending.map(p=>[p.hash,p]))
    for(const {hash,row} of plan.push){
      const gen=byHash.get(hash)
      try{
        await this.push(scope,{p:gen.p,rows:[row]})
        rows.push(row);applied++
      }catch(e){
        if(TRANSIENT.test(e?.message||''))throw e
        skipped++ // rejected by the contract (invalid/ACL/policy) — skip, not fatal
      }
    }
    for(const {hash,g,rows:lr} of pending){g.done=true;g.lastRowCount=lr.length}
    this.cpSave()
    if(applied||skipped)this.reconciled?.(id,{applied,skipped})
    return {applied,skipped}
  }
  async update(scope,delta){
    try{await this.push(scope,delta)}
    catch(e){
      if(!NOT_FOUND.test(e?.message)||!await this.migrate(scope))throw e
      await this.push(scope,delta)
    }
    this.kickReconcile(scope)
  }
  async push(scope,delta){
    try{
      const c=await this.open(),{key}=this.describe(scope)
      await c.update(new F.UpdateRequest(key,new F.UpdateData(F.UpdateDataType.DeltaUpdate,new F.DeltaUpdate(Array.from(enc(delta))))))
    }catch(e){throw withScope('write',scope,e)}
  }
  close(){
    this.closed=true
    this.client?.ws?.close()
    this.ready=null
  }
}

// Pure merge plan: given current rows and legacy generations (newest first),
// decide which legacy rows must be pushed to make current a superset. Dedup by
// (who,id); a row already present with equal-or-higher (rev,sig) is skipped so a
// tombstone/edit in current is never resurrected by an older live row; malformed
// rows are skipped. Mirrors the contract merge's (rev,sig) ordering.
const rowKey=r=>r.who+'\u0000'+r.id
const validRow=r=>r&&typeof r==='object'&&typeof r.who==='string'&&r.who.length===43
  &&typeof r.id==='string'&&typeof r.rev==='number'&&typeof r.sig==='string'&&typeof r.policy==='string'
const better=(a,b)=>!a||b.rev>a.rev||(b.rev===a.rev&&(b.sig||'')>(a.sig||''))
export function reconcilePlan(currentRows,generations){
  const have=new Map()
  for(const r of currentRows)if(validRow(r)){const k=rowKey(r);if(better(have.get(k),r))have.set(k,r)}
  const push=[];let skipped=0
  for(const g of generations)for(const r of g.rows){
    if(!validRow(r)){skipped++;continue}
    const k=rowKey(r),cur=have.get(k)
    if(cur&&!better(cur,r)){skipped++;continue}
    have.set(k,r)
    push.push({hash:g.hash,row:r})
  }
  return {push,skipped}
}
