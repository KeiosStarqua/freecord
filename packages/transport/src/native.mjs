import {Transport,enc,dec} from './transport.mjs'
import {Registry,compat} from './resolver.mjs'
import {refreshRegistry} from './release.mjs'
import {VaultDelegate} from './delegate.mjs'
import {b64,raw,secret,pub,sign,verify,ident,encrypt,decrypt,pair,scope,policy,row} from '@freecord/crypto'
import {defaults,pack,unpack,validId,canPost,memberUid} from '@freecord/web/model'
import {FreenetMediaTransport,openFreenetWs,WASM_CODE_HASH,b64uEncode,b64uDecode,validateRefShape} from '@freecord/media'
import {DISCOVER_SCOPE,DISCOVER_CATEGORIES,makeDiscoverEntry,validDiscoverEntry,openDiscoverEntries} from './discover.mjs'
import {PAGE_SOFT_ENTRIES,PAGE_HARD_ENTRIES,PAGE_CONTRACT_ROWS,PAGE_SOFT_BYTES,PAGE_HARD_BYTES,HEAD_ID,pageSlot,parsePageSlot,parsePage,formatPage,nextPage,headRecord,parseHeadRecord,mergeHeadHints} from './pagination.mjs'
export const check=(ok,why='Invalid request')=>{if(!ok)throw Error(why)}
const str=(s,max=96)=>{check(typeof s==='string'&&s.trim()&&s.length<=max,'Invalid or missing text');return s.trim()}
const isKey=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)
const mid=e=>e.who+'.'+e.id
const now=Date.now
const stamp=t=>new Date(t).toISOString()
const mainKinds=['guild','members','audit','dm','social','signals','presence','requests','listing','reports','moderation','admissions']
const channelKinds=c=>['chat','files','events','votes','activity',...(['voice','stage'].includes(c.type)?['calls']:[])]
const direct=new Set(['signals','social','dm','reports','requests','admissions'])
// A page adds storage while preserving stable logical channel and post IDs.
// Legacy layout pages are random ids listed in `c.pages`; v3 pages use
// deterministic slots (`v3p-<page>-<channelId>`) resolved by `parsePageSlot`.
const paged=['chat','files','events','votes']
const pageChannel=(space,slot)=>{
 const c=space.channels.find(c=>c.id===slot||c.pages?.includes(slot))
 if(c)return c
 const parsed=parsePageSlot(slot)
 return parsed?space.channels.find(c=>c.id===parsed.channelId):undefined
}
export const allScopes=(room,space)=>[...mainKinds.map(k=>scope(room,k)),...space.channels.flatMap(c=>[...channelKinds(c).map(k=>scope(room,k,c.id)),...(c.pages||[]).flatMap(page=>paged.map(k=>scope(room,k,page)))])]
const CREATE_CONCURRENCY=4,CREATE_ATTEMPTS=3
// Key in the identity store holding the reconcile checkpoint record. Room keys
// are 43-char base64url so this literal can never collide with one.
const RECONCILE_KEY='reconcile'
// Global identity seed for profiles without a vault (loopback Client).
const GLOBAL_KEY='global'
const NOT_FOUND=/not found|missing contract/i
const bytes=s=>new TextEncoder().encode(s).length
const VAULT_SALT=b64(new TextEncoder().encode('freecord-vault-1'))
const newId=()=>b64(crypto.getRandomValues(new Uint8Array(15)))
const sorted=a=>[...new Set(a)].sort()
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const validNick=n=>str(n,48)
function cleanSpace(x){
 check(x?.k==='space'&&Number.isSafeInteger(x.v)&&x.v>=1,'Invalid layout version')
 check(Array.isArray(x.channels)&&x.channels.length<=48&&x.channels.some(c=>c.id==='general'&&!c.read),'A community requires #general and up to 48 channels')
 const keys=new Set()
 for(const c of x.channels){
  check(validId(c.id)&&c.id!=='main'&&!keys.has(c.id)&&['text','announcement','voice','stage','forum'].includes(c.type))
  keys.add(c.id)
  if(c.paged!==undefined)check(c.paged===true,'Invalid channel pagination flag')
  if(c.pages){
   check(Array.isArray(c.pages)&&c.pages.length<=16,'Channel storage page limit reached')
   for(const page of c.pages){check(validId(page)&&page!=='main'&&!keys.has(page));keys.add(page)}
  }
 }
 return x
}
export class Native {
 constructor({wasm,url,store,legacy=[],registry=null,releaseWasm=null,delegateWasm=null,mediaWasm=null,discoverWasm=null,opts=null}){
   this.url=url;this.releaseWasm=releaseWasm;this.delegateWasm=delegateWasm;this.mediaWasm=mediaWasm;this.discoverWasm=discoverWasm;this.mediaTransport=null;this.discoverNet=null
   this.registry=registry?Registry(registry):null
   const hashes=this.registry?this.registry.legacy.map(x=>x.hash):legacy
   const loaded=store?.load?.()
   const doc=(loaded&&typeof loaded==='object'&&!Array.isArray(loaded))?loaded:{}
   const users={}
   for(const k of Object.keys(doc))if(k!==RECONCILE_KEY&&k!==GLOBAL_KEY)users[k]=doc[k]
   this.storage=store;this.users=users;this.reconcile=doc[RECONCILE_KEY];this.global=doc[GLOBAL_KEY]&&isKey(doc[GLOBAL_KEY].seed)?{seed:doc[GLOBAL_KEY].seed}:null;this.listeners=new Set();this.cache=new Map();this.changes=new Map();this.tail=Promise.resolve()
   this.pageSoft=PAGE_SOFT_ENTRIES;this.pageHard=PAGE_HARD_ENTRIES;this.maxLoadPages=8;this.tails=new Map();this.rollovers=new Map()
   this.net=new Transport(url,wasm,id=>{
     if(id)this.cache.delete(id);else this.cache.clear()
     this.changes.set(id,(this.changes.get(id)||0)+1)
     for(const cb of this.listeners)cb(id)
   },hashes,{...opts,store:{
     load:()=>this.reconcile,
     save:(cp)=>{this.reconcile=cp;this.saveStore()}
   }})
 }
 // Remember/recall the vault token in the node's delegate so a bare URL reopens
 // the identity. Best-effort: a missing delegate or refusal never blocks the app.
 delegate(){return this.delegateWasm?(this.vaultDelegate||=new VaultDelegate(this.net,this.delegateWasm)):null}
 async recallVaultToken(){
   const d=this.delegate();if(!d)return ''
   try{return await d.recall()}catch{return ''}
 }
 async rememberVaultToken(token){
   const d=this.delegate();if(!d)return false
   try{await d.remember(token);return true}catch(e){console.error("vault-delegate remember failed: "+e.message);return false}
 }
 async forgetVaultToken(){
   const d=this.delegate();if(!d)return false
   try{await d.forget();return true}catch{return false}
 }
 compat(){return this.registry?compat(this.registry):{status:'ok'}}
 // Ask the release-registry contract for a newer signed pointer than the one
 // bundled with this build. Best-effort: offline/unpublished keeps the bundled
 // pointer. Returns the (possibly updated) compat() result.
 async refreshRelease(){
   if(this.registry&&this.releaseWasm){
     this.registry=await refreshRegistry({url:this.url,wasm:this.releaseWasm,registry:this.registry})
   }
   return this.compat()
 }
 changed(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn)}
 close(){this.net.close();this.discoverNet?.close()}
 call(op,p={}){
   const task=this.tail.then(()=>this.dispatch(op,p));this.tail=task.catch(()=>{});return task
 }
 saveStore(){this.storage?.save?.({...this.users,[RECONCILE_KEY]:this.reconcile,...(this.global?{[GLOBAL_KEY]:this.global}:{})})}
 persist(){this.saveStore();if(this.vaultCtx)this.vaultSave()}
 vaultSalt=''
 vaultToken=''
 async vaultKeys(pass,salt){
   check(typeof pass==='string'&&pass.length>=12,'Use at least 12 characters for the identity passphrase.')
   const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveBits'])
   const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:raw(salt),iterations:600000,hash:'SHA-256'},base,512))
   return {seed:b64(bits.subarray(0,32)),key:b64(bits.subarray(32))}
 }
 async vaultContext(pass,salt){
   const {seed,key}=await this.vaultKeys(pass,salt)
   const owner=pub(seed),s=scope(owner,'audit'),p=policy(seed,s,{write:[]})
   return {pass,salt,seed,key,owner,s,p,rev:0}
 }
 async vaultRow(ctx){
   const box=encrypt(ctx.key,this.users,[ctx.owner,ctx.salt,'vault'])
   check(box.length<=100000,'Identity vault is too large for this contract')
   ctx.rev=Math.max(now(),ctx.rev+1)
   return row({seed:ctx.seed},ctx.s,ctx.p,'audit','vault',box,ctx.rev,ctx.rev)
 }
 async loadVault(ctx){
   let doc
   try{doc=await this.read(ctx.s,true)}catch{throw Error('No identity vault found for this identity.')}
   const entry=doc.rows.filter(r=>r.who===ctx.owner&&r.id==='vault'&&r.op==='audit').sort((a,b)=>b.rev-a.rev)[0]
   check(entry&&doc.p.sig===ctx.p.sig&&entry.policy===doc.p.sig,'No identity vault found for this identity.')
   let users
   try{users=decrypt(ctx.key,entry.data,[ctx.owner,ctx.salt,'vault'])}catch{throw Error('Wrong identity vault key or corrupted vault.')}
   check(users&&typeof users==='object'&&!Array.isArray(users),'Invalid identity vault')
   ctx.rev=entry.rev;this.vaultCtx=ctx;this.users=users
   return users
 }
 async openVault(pass,salt){
   const ctx=await this.vaultContext(pass,salt)
   const users=await this.loadVault(ctx)
   this.vaultSalt=salt;this.vaultToken=''
   return users
 }
 async createVault(pass,salt=b64(crypto.getRandomValues(new Uint8Array(16)))){
   const ctx=await this.vaultContext(pass,salt)
   await this.createVaultContext(ctx)
   this.vaultSalt=salt;this.vaultToken='';this.onVaultSalt?.(salt)
   return salt
 }
 // Random capability kept in the URL fragment; no passphrase prompt on create or reload.
 async openAutoVault(token){
   check(/^[A-Za-z0-9_-]{43}$/.test(token),'Invalid identity vault key.')
   const ctx=await this.vaultContext(token,VAULT_SALT)
   const users=await this.loadVault(ctx)
   this.vaultToken=token;this.vaultSalt='';this.onVaultToken?.(token)
   return users
 }
 async createAutoVault(token=secret()){
   check(/^[A-Za-z0-9_-]{43}$/.test(token),'Invalid identity vault key.')
   const ctx=await this.vaultContext(token,VAULT_SALT)
   await this.createVaultContext(ctx)
   this.vaultToken=token;this.vaultSalt='';this.onVaultToken?.(token)
   return token
 }
 async createVaultContext(ctx){
   const r=await this.vaultRow(ctx)
   await this.net.create(ctx.s,{p:ctx.p,rows:[r]})
   this.vaultCtx=ctx
 }
 vaultSave(){
   const ctx=this.vaultCtx
   this.vaultTail=(this.vaultTail||Promise.resolve()).then(async()=>{
     if(this.vaultCtx!==ctx)return
     const r=await this.vaultRow(ctx)
     await this.update(ctx.s,{p:ctx.p,rows:[r]})
   }).catch(e=>{this.vaultError=e})
   return this.vaultTail
 }
 rooms(){return Object.entries(this.users).map(([owner_key,u])=>({owner_key,name:u.name,contract_key:this.net.describe(scope(owner_key,'guild')).id,self_member_id:pub(u.seed)}))}
 async read(s,force=false){
   const {id}=this.net.describe(s),cached=this.cache.get(id)
   if(cached&&!force&&now()-cached.time<45000)return cached.doc
   const n=this.changes.get(id),doc=await this.net.read(s)
   if(this.changes.get(id)===n)this.cache.set(id,{doc,time:now()})
   return doc
 }
 async update(s,d){
   const {id}=this.net.describe(s)
   try{await this.net.update(s,d)}finally{this.cache.delete(id)}
   const after=await this.read(s,true)
   check(after.p.sig===d.p.sig&&d.rows.every(r=>after.rows.some(x=>x.sig===r.sig)),'Rejected or superseded update. Refresh the community.')
   return after
 }
 key(u,s,p){
   const who=pub(u.seed)
   if(!Object.keys(p.boxes).length)return u.keys[p.epoch]
   const box=p.boxes[who]
   return box?decrypt(pair(u.seed,s[1],s[1]),box,[s,p.v,who]):null
 }
 decode(u,s,p,r){
   if(s[2]==='listing')return JSON.parse(r.data)
   const [version,k,box]=JSON.parse(r.data),aad=[s,r.who,r.id,r.op,r.t,r.rev]
   if(direct.has(s[2])){
     if(version!=='pair'||!isKey(k))return
     const self=pub(u.seed)
     if(k!==self&&r.who!==self)return
     const other=k===self?r.who:k
     return {...decrypt(pair(u.seed,other,s[1]),box,[...aad,k]),to:k}
   }
   if(version==='plain')return u.public&&!Object.keys(p.boxes).length?box:undefined
   const key=k===p.sig?this.key(u,s,p):u.past[k]||u.keys[version]
   if(key)return decrypt(key,box,aad)
 }
 encode(u,s,p,op,id,obj,{to,t=now(),rev=t}={}){
   const self=pub(u.seed),aad=[s,self,id,op,t,rev]
   let data
   if(s[2]==='listing')data=JSON.stringify(obj)
   else if(to)data=JSON.stringify(['pair',to,encrypt(pair(u.seed,to,s[1]),obj,[...aad,to])])
   else if(u.public&&!Object.keys(p.boxes).length)data=JSON.stringify(['plain',p.sig,obj])
   else{
     const key=this.key(u,s,p);check(key,'This profile has no decryption key for the channel.')
     data=JSON.stringify([p.epoch,p.sig,encrypt(key,obj,aad)])
   }
   return row(u,s,p,op,id,data,t,rev)
 }
 async putEntry(u,s,op,obj,id=newId(),opts={}){
   const d=await this.read(s),who=pub(u.seed)
   const prior=d.rows.find(x=>x.who===who&&x.id===id)
   if(prior)opts.rev=Math.max(now(),prior.rev+1)
   const entry=this.encode(u,s,d.p,op,id,obj,opts)
   await this.update(s,{p:d.p,rows:[entry]})
   return {message_id:mid(entry),purge_token:mid(entry)}
 }
 // ---- dynamic pagination (v3) ------------------------------------------
 // Head hints live in the channel's existing `activity` scope as signed rows
 // with id `pagination`; pages are `chat` scopes at deterministic slots.
 headScope(room,channel){return scope(room,'activity',channel)}
 pageScope(room,channel,page){return scope(room,'chat',pageSlot(channel,page))}
 atSoft(doc){return doc.rows.length>=this.pageSoft||enc(doc).length>=PAGE_SOFT_BYTES}
 atHard(doc){return doc.rows.length>=this.pageHard||enc(doc).length>=PAGE_HARD_BYTES}
 // Current-generation peek: never probes legacy generations, so probing a
 // deterministic page that may not exist yet stays cheap.
 async peekDoc(s){
  if(!this.net.peek)return null
  const bytes=await this.net.peek(s)
  return bytes?dec(bytes):null
 }
 headFromDoc(u,s,d,channel){
  if(!d)return null
  if(Object.keys(d.p.boxes).length){
   const key=this.key(u,s,d.p)
   if(key&&!u.past[d.p.sig]){u.past[d.p.sig]=key;this.persist()}
  }
  const hints=[]
  for(const r of d.rows){
   let x
   try{x=this.decode(u,s,d.p,r)}catch{continue}
   const rec=parseHeadRecord(x,channel)
   if(rec)hints.push({who:r.who,sig:r.sig,tailHint:rec.tailHint})
  }
  return mergeHeadHints(hints)
 }
 async readHead(room,u,channel,d){
  const s=this.headScope(room,channel)
  if(!d){
   try{d=await this.readAbsent(s)}catch{return null}
  }
  if(!d)return null
  return this.headFromDoc(u,s,d,channel)
 }
 async putHead(room,u,channel,tail){
  const rec=headRecord(channel,tail)
  return this.putEntry(u,this.headScope(room,channel),'score',rec,HEAD_ID)
 }
 async rosterKeys(room,space){
  const roster=await this.read(scope(room,'members'),true)
  return roster.rows.filter(x=>!space.blockedKeys?.includes(x.who)&&!space.blockedKeys?.includes(x.auth?.[0])).map(r=>r.who)
 }
 // Provision a deterministic page contract. Only the scope owner key can sign
 // a new contract's policy under the current WASM, so this is owner-only.
 async ensureV3Page(room,u,space,channel,page){
  const c=space.channels.find(x=>x.id===channel)
  const who=pub(u.seed)
  check(c&&canPost(space,c,who,room),'You cannot post in this channel')
  const s=this.pageScope(room,channel,page)
  if(await this.peekDoc(s))return s
  check(who===room,'This channel history page is full. The community owner must open Freecord to add the next page.')
  const members=await this.rosterKeys(room,space)
  try{await this.init(u,s,space,members)}
  catch(e){if(await this.peekDoc(s))return s;throw e}
  return s
 }
 async enablePaged(room,u,space,channel){
  const c=space.channels.find(x=>x.id===channel)
  if(!c||c.paged)return space
  check(pub(u.seed)===room,'Only the community owner can enable history pages')
  const channels=space.channels.map(x=>x.id===channel?{...x,paged:true}:x)
  await this.saveLayout(room,u,{...space,channels,v:space.v+1,log:'Enabled automatic history pages for '+c.name})
  return this.layout(room,u)
 }
 // Choose (or provision) the chat scope a new post/reaction should go to.
 async chatWriteTarget(u,room,space,channel){
  const who=pub(u.seed),c=space.channels.find(x=>x.id===channel)
  check(c&&canPost(space,c,who,room),'You cannot post in this channel')
  if(c.paged)return this.pagedWriteTarget(u,room,space,channel)
  const legacySlot=c.pages?.at(-1)||c.id
  const legacyScope=scope(room,'chat',legacySlot)
  const d=await this.read(legacyScope)
  if(!this.atSoft(d))return {scope:legacyScope,space,doc:d,page:null}
  if(who!==room){
   if(d.rows.length<PAGE_CONTRACT_ROWS&&enc(d).length<5_600_000)return {scope:legacyScope,space,doc:d,page:null}
   throw Error('This channel history is full. The community owner must open Freecord to add the next page.')
  }
  await this.ensureV3Page(room,u,space,channel,'0')
  await this.putHead(room,u,channel,'0')
  space=await this.enablePaged(room,u,space,channel)
  return this.pagedWriteTarget(u,room,space,channel)
 }
 async pagedWriteTarget(u,room,space,channel){
  const who=pub(u.seed)
  let head=await this.readHead(room,u,channel)
  let tail=head?.tailHint??null
  let doc=null
  // Locate a verifiable tail page; hints are advisory and may be stale or bad.
  const verify=async p=>{
   if(parsePage(p)===null)return null
   const s=this.pageScope(room,channel,p)
   let exists
   try{exists=await this.peekDoc(s)}catch{exists=null}
   if(!exists)return null
   try{return {page:p,doc:await this.read(s)}}catch{return null}
  }
  if(tail!==null){const v=await verify(tail);if(v)doc=v.doc;else tail=null}
  if(doc===null){
   const key=room+':'+channel
   const cached=this.tails.get(key)
   if(cached){const v=await verify(cached);if(v){tail=v.page;doc=v.doc}}
  }
  if(doc===null){
   for(const p of ['0','1','2','3']){
    const v=await verify(p)
    if(v){tail=v.page;doc=v.doc}
   }
  }
  if(doc===null){
   if(head)throw Error('History page unavailable. Retry when the community is back online.')
   if(who!==room)throw Error('This channel has no history page yet. The community owner must open Freecord to create it.')
   await this.ensureV3Page(room,u,space,channel,'0')
   await this.putHead(room,u,channel,'0')
   tail='0';doc=await this.read(this.pageScope(room,channel,'0'))
  }
  if(head===null){
   // A page exists without an advertised hint (e.g. crash before head update).
   try{await this.putHead(room,u,channel,tail)}catch{}
  }
  // Advance over full pages (bounded loop; each iteration is a distinct page).
  for(let guard=0;guard<32;guard++){
   if(!this.atSoft(doc))break
   const next=nextPage(tail)
   if(who===room){
    await this.ensureV3Page(room,u,space,channel,next)
    await this.putHead(room,u,channel,next)
   }else{
    let exists
    try{exists=await this.peekDoc(this.pageScope(room,channel,next))}catch{exists=null}
    if(!exists){
     if(this.atHard(doc))throw Error('This channel history page is full. The community owner must open Freecord to add the next page.')
     break
    }
    try{await this.putHead(room,u,channel,next)}catch{}
   }
   const v=await verify(next)
   if(!v)throw Error('History page unavailable. Retry when the community is back online.')
   tail=next;doc=v.doc
  }
  this.tails.set(room+':'+channel,tail)
  return {scope:this.pageScope(room,channel,tail),space,doc,page:tail}
 }
 // Owner-side background provisioning: while the owner's client watches the
 // community, full tail pages roll over automatically (no manual page UI).
 async autoProvision(room,u,space,soft){
  if(pub(u.seed)!==room||!soft?.length)return
  for(const item of soft){
   const key=room+':'+item.channel
   if(this.rollovers.has(key))continue
   const job=(async()=>{
    const cur=await this.layout(room,u)
    const c=cur.channels.find(x=>x.id===item.channel)
    if(!c)return
    if(c.paged){
     const head=await this.readHead(room,u,item.channel)
     if(!head){
      let exists
      try{exists=await this.peekDoc(this.pageScope(room,item.channel,'0'))}catch{exists=null}
      if(!exists)await this.ensureV3Page(room,u,cur,item.channel,'0')
      await this.putHead(room,u,item.channel,'0')
      return
     }
     const s=this.pageScope(room,item.channel,head.tailHint)
     let d
     try{d=await this.peekDoc(s)}catch{return}
     if(!d)return
     let tail=head.tailHint
     for(let guard=0;guard<32&&this.atSoft(d);guard++){
      const next=nextPage(tail)
      await this.ensureV3Page(room,u,cur,item.channel,next)
      await this.putHead(room,u,item.channel,next)
      tail=next
      try{d=await this.peekDoc(this.pageScope(room,item.channel,tail))}catch{break}
      if(!d)break
     }
    }else{
     const slot=c.pages?.at(-1)||c.id
     const d=await this.read(scope(room,'chat',slot))
     if(!this.atSoft(d))return
     await this.ensureV3Page(room,u,cur,c.id,'0')
     await this.putHead(room,u,c.id,'0')
     await this.enablePaged(room,u,cur,c.id)
    }
   })().finally(()=>this.rollovers.delete(key))
   this.rollovers.set(key,job)
   try{await job}catch{}
  }
 }
 makePolicy(u,s,space,members,d){
   const c=pageChannel(space,s[3])
   const read=c?.read?sorted([s[1],...members.filter(x=>space.assign[x]===c.read)]):null
   let write=['*']
   if(c&&(read||c.write||c.type==='announcement'))write=sorted(members.filter(k=>(!read||read.includes(k))&&canPost(space,c,k,s[1],0)))
   if(['listing','guild','audit','admissions'].includes(s[2]))write=[]
   if(s[2]==='moderation')write=sorted((space.deputies||[]).filter(k=>members.includes(k)))
   if(s[2]==='requests')write=space.openRequests?['*']:[]
   const epoch=u.epoch,p=d?.p,deny=sorted(space.blockedKeys||[])
   if(p&&eq(write,p.write)&&eq(deny,p.deny)&&p.epoch===epoch&&eq(read||[],Object.keys(p.boxes).sort()))return p
   const v=(p?.v||0)+1,boxes={}
   if(read){
     const key=secret()
     for(const who of read)boxes[who]=encrypt(pair(u.seed,who,s[1]),key,[s,v,who])
   }
   return policy(u.seed,s,{v,epoch,write,deny,boxes,carry:d?.rows.map(x=>x.sig).sort()||[]})
 }
 async init(u,s,space,members){
   const p=this.makePolicy(u,s,space,members),rows=[]
   if(s[2]==='guild')rows.push(this.encode(u,s,p,'space','space',space))
   if(s[2]==='members')rows.push(this.encode(u,s,p,'profile','profile',{k:'profile',nickname:u.nick,bio:'',status:'Available',...this.linkFor(s[1],pub(u.seed))}))
   if(s[2]==='listing')rows.push(this.encode(u,s,p,'listing','listing',{name:space.listed?space.name:'',listed:!!space.listed}))
   const d={p,rows}
   const id=await this.net.create(s,d);this.cache.set(id,{doc:d,time:now()})
 }
 // A community is ~24 contracts; flooding the peer with all PUTs at once makes the
 // last ones exceed the stdlib's 30s request timeout. Send a few at a time, retry
 // transient failures, and keep finished scopes so a manual Retry only does the rest.
 retryDelay=1000
 async retrying(fn){
   for(let attempt=1;;attempt++){
     try{return await fn()}
     catch(e){
       if(attempt>=CREATE_ATTEMPTS||!/timeout|disconnect/i.test(e?.message||''))throw e
       await new Promise(r=>setTimeout(r,this.retryDelay*attempt))
     }
   }
 }
 async create(p){
   const name=str(p.name,72),nick=validNick(p.nick),key=JSON.stringify([name,nick,!!p.public])
   let d=this.draft
   if(d?.key!==key){
     const seed=secret(),room=pub(seed)
     const u={seed,nick,name,public:!!p.public,keys:{1:secret()},past:{},epoch:1}
     const layout={...defaults(),name,v:1,public:u.public,blockedKeys:[],deputies:[],history:500,size:64000}
     d=this.draft={key,room,u,layout,scopes:allScopes(room,layout),done:new Set()}
   }
   const total=d.scopes.length,report=()=>{if(typeof p.progress==='function')p.progress(d.done.size,total)}
   const queue=d.scopes.filter(s=>!d.done.has(s.join('/')));let failure
   report()
   await Promise.all(Array.from({length:Math.min(CREATE_CONCURRENCY,queue.length)},async()=>{
     while(!failure&&queue.length){
       const s=queue.shift()
       try{await this.retrying(()=>this.init(d.u,s,d.layout,[d.room]));d.done.add(s.join('/'));report()}
       catch(e){failure??=e}
     }
   }))
   if(failure){
     const slow=/timeout|disconnect/i.test(failure.message||'')
     const err=Error(`${slow?'Freenet is slow to answer':failure.message||'Could not create the community'}. ${d.done.size} of ${total} parts are saved, so nothing is lost. Press Retry to continue.`)
     err.done=d.done.size;err.total=total;err.cause=failure
     throw err
   }
   this.draft=null
   this.users[d.room]=d.u;this.persist()
   return {room:d.room}
 }
 async layout(room,u){
   const s=scope(room,'guild'),d=await this.read(s),me=pub(u.seed)
   check(!d.p.deny.includes(me)&&!d.p.deny.includes(u.auth?.[0]),'Your membership has been revoked.')
   if(d.p.epoch>u.epoch){
     const keys=JSON.parse(d.rows[0].data)[3]?.[me]
     check(keys,'Your keys are out of date. Ask the owner for a new invite.')
     u.keys[d.p.epoch]=decrypt(pair(u.seed,room,room),keys,[room,d.p.epoch,me])
     u.epoch=d.p.epoch;this.persist()
   }
   const layout=cleanSpace(this.decode(u,s,d.p,d.rows[0]))
   if(u.name!==layout.name){u.name=layout.name;this.persist()}
   return layout
 }
 async saveLayout(room,u,space,rotate=false){
   check(pub(u.seed)===room,'Only the community owner can change access')
   const prior=await this.layout(room,u)
   check(space.v>prior.v,'Outdated layout. Refresh first.')
   cleanSpace(space)
   // Only communities that are (or were) Public ever touch the shared directory;
   // a never-public private community must not pay a directory read per save.
   const shouldSync=!!(prior.openJoin||space.openJoin||prior.discoverPublished||space.discoverPublished)
   if(space.openJoin)space.discoverPublished=true
   const roster=await this.read(scope(room,'members'),true)
   const keys=roster.rows.filter(x=>!space.blockedKeys?.includes(x.who)&&!space.blockedKeys?.includes(x.auth[0])).map(r=>r.who)
   if(prior.openJoin&&!space.openJoin)rotate=true
   if(rotate){u.epoch++;u.keys[u.epoch]=secret();this.persist()}
   // Deterministic v3 pages are not listed in the layout; enumerate them from
   // each paged channel's head hint so policy rotation/revocation still reaches
   // every existing page.
   const v3Scopes=[]
   for(const c of space.channels){
    if(!c.paged)continue
    const hs=this.headScope(room,c.id)
    let hd
    try{hd=await this.readAbsent(hs)}catch{hd=null}
    const head=hd?this.headFromDoc(u,hs,hd,c.id):null
    if(!head)continue
    const tail=BigInt(head.tailHint)
    if(tail>100000n)continue
    for(let p=0n;p<=tail;p++){
     const s=this.pageScope(room,c.id,p.toString())
     let exists
     try{exists=await this.peekDoc(s)}catch{exists=null}
     if(!exists)break
     v3Scopes.push(s)
    }
   }
   const old=new Map([...allScopes(room,prior),...v3Scopes].map(s=>[s.join('/'),s]))
   const active=[...allScopes(room,space),...v3Scopes],seen=new Set(active.map(s=>s.join('/')))
   for(const s of [...active,...[...old.values()].filter(s=>!seen.has(s.join('/')))]){
     if(s[2]==='guild')continue
     if(!old.has(s.join('/'))){await this.init(u,s,space,keys);continue}
     const d=await this.read(s)
     let p=this.makePolicy(u,s,space,keys,d)
     if(!seen.has(s.join('/')))p=policy(u.seed,s,{v:d.p.v+1,epoch:u.epoch,write:[],carry:d.rows.map(r=>r.sig)})
     if(p.sig!==d.p.sig)await this.update(s,{p,rows:d.rows})
   }
   const s=scope(room,'guild'),d=await this.read(s)
   const gp=this.makePolicy(u,s,space,keys,d)
   const r=this.encode(u,s,gp,'space','space',space,{rev:d.rows[0].rev+1})
   if(u.epoch>1){
     const boxes={}
     for(const k of keys)boxes[k]=encrypt(pair(u.seed,k,room),u.keys[u.epoch],[room,u.epoch,k])
     const body=JSON.parse(r.data);body.push(boxes)
     Object.assign(r,row(u,s,gp,'space','space',JSON.stringify(body),r.t,r.rev))
   }
   await this.update(s,{p:gp,rows:[r]})
   await this.putEntry(u,scope(room,'audit'),'audit',{log:space.log||'Updated community',v:space.v})
   if(space.listed!==prior.listed||space.listed&&(space.name!==prior.name||space.description!==prior.description||space.openRequests!==prior.openRequests))await this.putEntry(u,scope(room,'listing'),'listing',{listed:!!space.listed,open:!!space.openRequests,name:space.listed?space.name:'',description:space.listed?space.description||'':''},'listing')
   if(shouldSync)await this.syncDiscover(room,u,space)
   return {version:space.v}
 }
 invite(room,u){
   check(pub(u.seed)===room,'Only the owner can issue invitations')
   const voucher=secret()
   const info={room,epoch:u.epoch,key:u.keys[u.epoch],public:u.public,voucher,grant:sign(u.seed,['invite',room,pub(voucher)])}
   return {code:'FC2.'+b64(enc(info))}
 }
 async accept(p){
   const code=str(p.code,10240)
   check(code.startsWith('FC2.'),'Expected a Freecord v2 invitation')
   const {room,epoch,key,public:open,voucher,grant}=dec(raw(code.slice(4)))
   check(isKey(room)&&Number.isSafeInteger(epoch)&&isKey(key)&&isKey(voucher)&&verify(room,['invite',room,pub(voucher)],grant),'Invalid invite signature')
   check(!Object.hasOwn(this.users,room),'You already joined this community')
   const seed=secret(),who=pub(seed),nick=validNick(p.nick)
   const u={seed,nick,auth:[pub(voucher),grant,sign(voucher,['join',room,who])],epoch,keys:{[epoch]:key},past:{},public:!!open}
   const layout=await this.layout(room,u)
   check(u.public===!!layout.public,'Invalid invite mode')
   await this.putEntry(u,scope(room,'members'),'profile',{k:'profile',nickname:nick,status:'Available',bio:'',...this.linkFor(room,who)},'profile')
   this.users[room]=u;this.persist()
   return {room,room_owner_key:room}
 }

 async snapshot(room,u){
   const layout=await this.layout(room,u),me=pub(u.seed)
   const members=[],inbox=new Map(),topics=[],logs=[],requests=[],activity=[],presence=[],reports=[],moderation=[]
   let messages=[]
   const decisions=new Map(),indexes=new Map(),reactions=[],purged=new Set(),docs=new Map(),profileFixes=[],soft=[]
   let save=false
   const scopes=allScopes(room,layout).filter(s=>(!['requests','admissions'].includes(s[2])||me===room))
   for(let i=0;i<scopes.length;i+=5){
     await Promise.all(scopes.slice(i,i+5).map(async s=>docs.set(s.join('/'),await this.read(s))))
   }
   // ---- v3 dynamic page discovery (legacy layout pages were already loaded) --
   const historyTarget=Number(layout.history)||500
   const pageMemo=new Map()
   const verifyPage=async(channel,page)=>{
     const key=channel+'|'+page
     if(pageMemo.has(key))return pageMemo.get(key)
     const s=this.pageScope(room,channel,page)
     const docKey=s.join('/')
     if(docs.has(docKey)){const v={s,doc:docs.get(docKey)};pageMemo.set(key,v);return v}
     let exists
     try{exists=await this.peekDoc(s)}catch{exists=null}
     if(!exists){pageMemo.set(key,null);return null}
     let doc
     try{doc=await this.read(s)}catch{pageMemo.set(key,null);return null}
     const v={s,doc};pageMemo.set(key,v);return v
   }
   for(const c of layout.channels){
     const chHeadScope=this.headScope(room,c.id)
     const headDoc=docs.get(chHeadScope.join('/'))
     if(!c.paged){
       const lastSlot=c.pages?.at(-1)||c.id
       const lastScope=scope(room,'chat',lastSlot)
       const d=docs.get(lastScope.join('/'))
       if(d&&this.atSoft(d))soft.push({channel:c.id})
       continue
     }
     const head=this.headFromDoc(u,chHeadScope,headDoc,c.id)
     let tail=head?.tailHint??null
     let tailDoc=null
     if(tail!==null){
       const v=await verifyPage(c.id,tail)
       if(v)tailDoc=v.doc
       else tail=null
     }
     if(tail===null){
       const cached=this.tails.get(room+':'+c.id)
       if(cached){
         const v=await verifyPage(c.id,cached)
         if(v){tail=cached;tailDoc=v.doc}
       }
     }
     if(tail===null){
       for(const p of ['0','1','2','3']){
         const v=await verifyPage(c.id,p)
         if(v){tail=p;tailDoc=v.doc}
       }
     }
     if(tail===null||!tailDoc){soft.push({channel:c.id});continue}
     this.tails.set(room+':'+c.id,tail)
     if(this.atSoft(tailDoc))soft.push({channel:c.id})
     // Only v3 rows count toward the history budget: a large legacy archive
     // must never hide the newest deterministic pages.
     let loaded=0,p=tail
     for(let attempts=0;attempts<this.maxLoadPages&&p!==null&&loaded<historyTarget;attempts++){
       const v=await verifyPage(c.id,p)
       if(v){
         const key=v.s.join('/')
         if(!docs.has(key)){docs.set(key,v.doc);scopes.push(v.s)}
         loaded+=v.doc.rows.length
       }
       if(p==='0')break
       p=(BigInt(p)-1n).toString()
     }
   }
   for(const s of scopes){
     const d=docs.get(s.join('/')),kind=s[2],slot=pageChannel(layout,s[3])?.id||s[3]
     topics.push({kind,slot:s[3],key:this.net.describe(s).id,rows:d.rows.length,version:d.p.v})
     if(kind==='guild')continue
     if(Object.keys(d.p.boxes).length){
       const key=this.key(u,s,d.p)
       if(!key)continue
       if(!u.past[d.p.sig]){u.past[d.p.sig]=key;save=true}
     }
     for(const r of d.rows){
       let x
       try{x=this.decode(u,s,d.p,r)}catch{continue}
       if(!x&&kind==='members')x={nickname:r.who.slice(0,8),bio:'',status:'Earlier member'}
       if(!x||typeof x!=='object'||Array.isArray(x))continue
       const who=r.who,id=mid(r),at=stamp(r.t)
       if(kind==='admissions'){if(who===room)decisions.set(x.to,x.allow?'approved':'declined');continue}
       if(kind==='reports'){
         if(me===room&&x.to===room&&typeof x.message==='string')reports.push({id,who,at,message:x.message,note:String(x.note||'')})
         continue
       }
       if(kind==='moderation'){
         if((who===room||layout.deputies?.includes(who))&&typeof x.message==='string'&&x.hidden===true)moderation.push({who,at,message:x.message})
         continue
       }
       if(kind==='listing')continue
       if(kind==='audit'){logs.push({who,what:String(x.log),at});continue}
       if(kind==='requests'){requests.push({who,name:String(x.name||''),note:String(x.note||'')});continue}
       if(kind==='presence'){presence.push({who,at,status:String(x.status||'')});continue}
       if(kind==='activity'){if(x.k==='pagination')continue;activity.push({who,at,c:slot,id,move:x.move,game:x.game});continue}
       if(kind==='members'){
         if(layout.blockedKeys?.includes(who)||layout.blockedKeys?.includes(r.auth[0]))continue
         if(who===me){
           const link=this.linkFor(room,me)
           if(x.uid!==link.uid||x.link!==link.link){
             x.uid=link.uid;x.link=link.link
             profileFixes.push({...x,k:'profile',uid:link.uid,link:link.link})
           }
         }
         const uid=memberUid(room,who,x.uid,x.link,verify)
         const member={member_id:who,verifying_key:who,nickname:String(x.nickname||who.slice(0,8)).slice(0,48),deputized_by:layout.deputies?.includes(who)?[room]:[],ticket:r.auth[0]}
         if(uid)member.uid=uid
         members.push(member)
         x.k='profile'
       }
       if(direct.has(kind)){
         if(r.op==='purge'){if(who===me)purged.add(x.id);continue}
         const other=who===me?x.to:who
         if(!inbox.has(other))inbox.set(other,{counterparty:other,messages:[]})
         const body=kind==='signals'?pack({...x.payload,k:'rtc'}):kind==='social'?pack({k:'friend',add:x.add}):r.op==='invite'?'[Invitation to community '+String(x.room).slice(0,8)+'…]':pack({k:'post',text:String(x.text||''),file:x.file,...(x.media?{media:x.media}:{})})
         inbox.get(other).messages.push({direction:who===me?'outgoing':'incoming',body,timestamp:at,purge_token:id,is_invitation:r.op==='invite',code:r.op==='invite'?x.code:undefined})
         continue
       }
       if(r.op==='delete')continue
       if(r.op==='reaction'){if(r.id!==ident(['reaction',x.post,x.emoji]))continue;reactions.push({who,post:x.post,emoji:x.emoji,enabled:x.enabled,slot});continue}
       if(kind==='chat'||kind==='events'){
         x.k='post';x.c=slot
         if(kind==='chat'){delete x.options;delete x.event}
       }
       if(kind==='files'){x.k='part';x.c=slot}
       if(kind==='calls'){x.k='call';x.c=slot}
       if(kind==='votes'){if(r.id!==ident(x.id??null))continue;x.k='vote';x.c=slot}
       const item={physical:s[3],message_id:id,author:who,author_verifying_key:who,content:pack(x),timestamp:at,edited:!!x.edited,reply_to:x.parent?{message_id:x.parent}:null,reactions:{},reactors:{},source:kind,slot}
       messages.push(item);indexes.set(id,item)
     }
   }
   // Repair own member profile signed by an older ephemeral global key (e.g. a
   // join that created the vault after the membership link was written).
   for(const profile of profileFixes)await this.putEntry(u,scope(room,'members'),'profile',profile,'profile')
   for(const r of requests)r.decision=decisions.get(r.who)||'pending'
   if(save)this.persist()
   for(const t of inbox.values())t.messages=t.messages.filter(v=>!purged.has(v.purge_token)).sort((a,b)=>a.timestamp.localeCompare(b.timestamp))
   for(const r of reactions){
     const item=indexes.get(r.post)
     if(!item||item.slot!==r.slot||typeof r.emoji!=='string'||r.emoji.length>40||Object.hasOwn(Object.prototype,r.emoji))continue
     const list=item.reactors[r.emoji]??=[]
     if(!r.enabled&&list.includes(r.who))list.splice(list.indexOf(r.who),1)
     if(r.enabled&&!list.includes(r.who))list.push(r.who)
     if(list.length)item.reactions[r.emoji]=list.length
     else delete item.reactions[r.emoji]
   }
   const seenMsg=new Set()
   messages=messages.filter(m=>{if(seenMsg.has(m.message_id))return false;seenMsg.add(m.message_id);return true})
   messages.sort((a,b)=>a.timestamp.localeCompare(b.timestamp)||a.message_id.localeCompare(b.message_id))
   // Owner client provisions the next deterministic page automatically when a
   // tail is (nearly) full; other clients discover it on their next snapshot.
   if(me===room&&soft.length){
     const unique=[...new Map(soft.map(x=>[x.channel,x])).values()]
     await this.autoProvision(room,u,layout,unique)
   }
   const effective={...layout,channels:layout.channels.filter(c=>!c.read||me===room||layout.assign[me]===c.read)}
   const meInfo={verifying_key:me,member_id:me,nickname:u.nick,room,is_owner:me===room}
   return {space:effective,logs,reports,moderation,requests,activity,presence,topics,me:meInfo,members,messages,inbox:[...inbox.values()],config:{max_message_size:layout.size||64000,max_recent_messages:layout.history||500,privacy_mode:u.public?'Public':'Private',epoch:u.epoch}}
 }

 // Global (room-independent) identity, contacts and mailbox.
 globalKey(){
   if(this.vaultCtx)return this.vaultCtx.seed
   if(!this.global?.seed){this.global={seed:secret()};this.persist()}
   return this.global.seed
 }
 linkFor(room,memberKey){
   const gs=this.globalKey()
   return {uid:pub(gs),link:sign(gs,['link',room,memberKey])}
 }
 async readAbsent(s,force=false){
   try{return await this.read(s,force)}catch(e){if(NOT_FOUND.test(e?.message||''))return null;throw e}
 }
 // Current-generation only: avoids legacy probe migrations when a missing
 // mailbox should fall back to a shared community instead of waiting.
 async mailboxPeek(s){
   const {id}=this.net.describe(s),cached=this.cache.get(id)
   if(cached&&now()-cached.time<45000)return cached.doc
   const bytes=await this.net.peek(s)
   if(!bytes)return null
   const doc=dec(bytes)
   this.cache.set(id,{doc,time:now()})
   return doc
 }
 async roomMemberMap(room,u,doc){
   const s=scope(room,'members'),map=new Map()
   for(const r of doc?.rows||[]){
     let x;try{x=this.decode(u,s,doc.p,r)}catch{continue}
     if(!x||typeof x!=='object')x={}
     const uid=memberUid(room,r.who,x.uid,x.link,verify)
     if(uid)map.set(r.who,{uid,nickname:String(x.nickname||r.who.slice(0,8)).slice(0,48)})
   }
   return map
 }
 async findSharedRoom(to){
   for(const [room,u] of Object.entries(this.users)){
     try{
       const s=scope(room,'members'),d=await this.read(s)
       for(const r of d.rows){
         let x;try{x=this.decode(u,s,d.p,r)}catch{continue}
         if(x&&memberUid(room,r.who,x.uid,x.link,verify)===to)return {room,u,member:r.who,profile:x}
       }
     }catch{}
   }
   return null
 }
 async ensureRoomLink(room,u){
   const s=scope(room,'members'),me=pub(u.seed),d=await this.read(s)
   const prior=d.rows.find(r=>r.who===me&&r.id==='profile')
   let x={};try{x=this.decode(u,s,d.p,prior)||{}}catch{}
   const link=this.linkFor(room,me)
   if(x.uid===link.uid&&x.link===link.link)return
   await this.putEntry(u,s,'profile',{k:'profile',nickname:String(x.nickname||u.nick||'Member').slice(0,48),bio:typeof x.bio==='string'?x.bio:'',status:typeof x.status==='string'?x.status:'Available',...link},'profile')
 }
 async gEnsure(nick){
   const seed=this.globalKey(),owner=pub(seed),u={seed}
   const ids=scope(owner,'identity')
   let idDoc=await this.readAbsent(ids)
   if(!idDoc){
     const named=nick!==undefined?validNick(nick):(Object.values(this.users).find(x=>x.nick)?.nick||'Member')
     const pol=policy(seed,ids,{write:[]})
     const t=now(),data=JSON.stringify({display_name:named,avatar:'',banner:'',bio:'',pronouns:'',created:t})
     const doc={p:pol,rows:[row(u,ids,pol,'set','identity',data,t,t)]}
     await this.net.create(ids,doc)
     this.cache.set(this.net.describe(ids).id,{doc,time:now()})
     idDoc=doc
   }else if(nick!==undefined){
     const cur=idDoc.rows.find(r=>r.who===owner&&r.id==='identity')
     let old={};try{old=JSON.parse(cur?.data||'{}')}catch{}
     if(old.display_name!==validNick(nick))await this.gProfile({display_name:validNick(nick)})
   }
   for(const kind of ['mailbox','contacts']){
     const s=scope(owner,kind)
     if(await this.readAbsent(s))continue
     const pol=policy(seed,s,{write:kind==='mailbox'?['*']:[]})
     const doc={p:pol,rows:[]}
     await this.net.create(s,doc)
     this.cache.set(this.net.describe(s).id,{doc,time:now()})
   }
   return {seed,owner}
 }
 async gMail(seed,targetOwner,s,doc,id,obj,t=now()){
   const who=pub(seed)
   const ct=encrypt(pair(seed,targetOwner,targetOwner),obj,['mail',targetOwner,who,id])
   check(ct.length<=3600,'Message is too long (max 2000 bytes of text)')
   const data=JSON.stringify({sender:who,sealed:'',ct,expiry:0})
   check(bytes(data)<=4096,'Message is too large')
   const r=row({seed},s,doc.p,'msg',id,data,t,t)
   await this.update(s,{p:doc.p,rows:[r]})
   return r
 }
 gDecodeMailbox(seed,owner,doc){
   const out=[]
   for(const r of doc?.rows||[]){
     if(r.op!=='msg')continue
     let msg
     try{msg=JSON.parse(r.data)}catch{continue}
     if(!msg||typeof msg.ct!=='string'||msg.sender!==r.who)continue
     let obj
     try{
       const key=r.who===owner?pair(seed,owner,owner):pair(seed,r.who,owner)
       obj=decrypt(key,msg.ct,['mail',owner,r.who,r.id])
     }catch{continue}
     if(!obj||typeof obj!=='object'||Array.isArray(obj))continue
     out.push({row:r,obj,dir:r.who===owner?'out':'in'})
   }
   return out.sort((a,b)=>a.row.t-b.row.t||a.row.id.localeCompare(b.row.id))
 }
 async gInit(p={}){
   const g=await this.gEnsure(typeof p.nick==='string'?p.nick:undefined)
   return {self:{key:g.owner,short:g.owner.slice(0,8)}}
 }
 async gProfile(p={}){
   const seed=this.globalKey(),owner=pub(seed),g=await this.gEnsure()
   const s=scope(owner,'identity'),d=await this.readAbsent(s,true)
   check(d,'Global identity is not initialized')
   const prior=d.rows.find(r=>r.who===owner&&r.id==='identity')
   let old={};try{old=JSON.parse(prior?.data||'{}')}catch{}
   const displayName=p.display_name===undefined?String(old.display_name||'Member'):String(p.display_name).trim()
   check(displayName&&bytes(displayName)<=64,'Invalid display name')
   const bio=p.bio===undefined?(typeof old.bio==='string'?old.bio:''):String(p.bio)
   check(bytes(bio)<=512,'Bio is too long (512 bytes)')
   const t=now(),obj={display_name:displayName,avatar:typeof old.avatar==='string'?old.avatar:'',banner:typeof old.banner==='string'?old.banner:'',bio,pronouns:typeof old.pronouns==='string'?old.pronouns:'',created:Number.isSafeInteger(old.created)?old.created:t}
   const rev=prior?Math.max(t,prior.rev+1):t
   const r=row({seed},s,d.p,'set','identity',JSON.stringify(obj),t,rev)
   await this.update(s,{p:d.p,rows:[r]})
   return {display_name:obj.display_name,bio:obj.bio}
 }
 async gLookup(p={}){
   check(isKey(p.key),'Invalid key')
   const s=scope(p.key,'identity'),d=await this.readAbsent(s)
   if(!d)return {key:p.key,profile:null}
   const r=d.rows.filter(x=>x.who===p.key&&x.id==='identity').sort((a,b)=>b.rev-a.rev||b.sig.localeCompare(a.sig))[0]
   if(!r)return {key:p.key,profile:null}
   let x;try{x=JSON.parse(r.data)}catch{return {key:p.key,profile:null}}
   if(!x||typeof x.display_name!=='string')return {key:p.key,profile:null}
   return {key:p.key,profile:{display_name:x.display_name.slice(0,64),bio:typeof x.bio==='string'?x.bio.slice(0,512):''}}
 }
 async gContact(p={}){
   const seed=this.globalKey(),self=pub(seed)
   await this.gEnsure()
   const peer=p.peer
   check(isKey(peer)&&peer!==self,'Invalid contact')
   const state=p.state
   check(['requested','friend','blocked','none'].includes(state),'Invalid contact state')
   const label=typeof p.label==='string'?p.label:''
   check(bytes(label)<=32,'Label is too long (32 bytes)')
   const cs=scope(self,'contacts'),cd=await this.readAbsent(cs)
   check(cd,'Global contacts are not initialized')
   if(state==='requested'||state==='friend')check(await this.readAbsent(scope(peer,'mailbox')),'This person has not opened Freecord yet.')
   const prior=cd.rows.find(r=>r.who===self&&r.id===peer)
   const t=now(),rev=prior?Math.max(t,prior.rev+1):t
   const r=row({seed},cs,cd.p,'set',peer,JSON.stringify({peer,state,label}),t,rev)
   await this.update(cs,{p:cd.p,rows:[r]})
   const rs=scope(peer,'mailbox'),rd=await this.readAbsent(rs)
   if(rd)await this.gMail(seed,peer,rs,rd,newId(),{k:'friend',state,to:peer,t},t)
   else check(state==='blocked'||state==='none','This person has not opened Freecord yet.')
   return {peer,state,label}
 }
 async gSend(p={}){
   const seed=this.globalKey(),self=pub(seed)
   await this.gEnsure()
   const to=p.to
   check(isKey(to)&&to!==self,'Invalid recipient')
   check(typeof p.text==='string'&&p.text.length>0,'Invalid or missing text')
   check(bytes(p.text)<=2000,'Direct messages are limited to 2000 bytes')
   const text=p.text
   const cs=scope(self,'contacts'),cd=await this.readAbsent(cs)
   const cRow=cd?.rows.filter(r=>r.who===self&&r.id===to).sort((a,b)=>b.rev-a.rev||b.sig.localeCompare(a.sig))[0]
   let cstate='none';try{cstate=JSON.parse(cRow?.data||'{}').state||'none'}catch{}
   check(cstate!=='blocked','Recipient is blocked')
   const ms=scope(self,'mailbox'),md=await this.readAbsent(ms)
   check(md,'Global mailbox is not initialized')
   const latest=peer=>{
     let f
     for(const m of this.gDecodeMailbox(seed,self,md)){
       if(m.dir!=='in'||m.row.who!==peer||m.obj.k!=='friend')continue
       if(!f||m.row.t>f.t||(m.row.t===f.t&&m.row.id>f.id))f={t:m.row.t,id:m.row.id,state:m.obj.state}
     }
     return f?.state
   }
   check(latest(to)!=='blocked','You cannot message this person')
   const t=now(),obj={k:'msg',to,text,t}
   const rs=scope(to,'mailbox')
   let rd=await this.mailboxPeek(rs)
   if(!rd){
     // The recipient may not have opened a global identity yet. Deliver in a
     // shared community's existing dm scope (like River) instead of waiting
     // for their mailbox contract to be created.
     const shared=await this.findSharedRoom(to)
     if(shared){
       await this.ensureRoomLink(shared.room,shared.u)
       const id=newId()
       await this.putEntry(shared.u,scope(shared.room,'dm'),'dm',{text,global:true},id,{to:shared.member})
       return {ok:true,id:shared.member+'.'+id}
     }
     rd=await this.readAbsent(rs)
   }
   check(rd,'This person has not opened Freecord yet.')
   await this.gMail(seed,to,rs,rd,newId(),obj,t)
   const copy=await this.gMail(seed,self,ms,md,newId(),{...obj},t)
   return {ok:true,id:mid(copy)}
 }
 async gSnapshot(){
   const seed=this.globalKey(),self=pub(seed)
   await this.gEnsure()
   const cs=scope(self,'contacts'),ms=scope(self,'mailbox'),ids=scope(self,'identity')
   const [cd,md,idDoc]=await Promise.all([this.readAbsent(cs),this.readAbsent(ms),this.readAbsent(ids)])
   let profile={display_name:'Member',bio:'',created:0}
   const ir=idDoc?.rows.filter(r=>r.who===self&&r.id==='identity').sort((a,b)=>b.rev-a.rev||b.sig.localeCompare(a.sig))[0]
   if(ir){try{const x=JSON.parse(ir.data);if(x&&typeof x.display_name==='string')profile={display_name:x.display_name.slice(0,64),bio:typeof x.bio==='string'?x.bio.slice(0,512):'',created:Number.isSafeInteger(x.created)?x.created:0}}catch{}}
   const mine=new Map()
   for(const r of cd?.rows||[]){
     if(r.who!==self||typeof r.id!=='string'||r.id===self)continue
     let x;try{x=JSON.parse(r.data)}catch{continue}
     if(!x||x.peer!==r.id||!['requested','friend','blocked','none'].includes(x.state))continue
     const prev=mine.get(r.id)
     if(!prev||r.rev>prev.rev||(r.rev===prev.rev&&r.sig>prev.sig))mine.set(r.id,{peer:r.id,state:x.state,label:typeof x.label==='string'?x.label.slice(0,32):'',rev:r.rev,sig:r.sig})
   }
   const peerFriend=new Map(),convs=new Map()
   for(const m of this.gDecodeMailbox(seed,self,md)){
     const {row:r,obj,dir}=m
     if(obj.k==='friend'){
       const peer=dir==='in'?r.who:obj.to
       if(!isKey(peer)||peer===self||!['requested','friend','blocked','none'].includes(obj.state))continue
       if(dir==='in'){
         const prev=peerFriend.get(peer)
         if(!prev||r.t>prev.t||(r.t===prev.t&&r.id>prev.id))peerFriend.set(peer,{t:r.t,id:r.id,state:obj.state})
       }
       continue
     }
     if(obj.k!=='msg'||typeof obj.text!=='string')continue
     const peer=dir==='in'?r.who:obj.to
     if(!isKey(peer)||peer===self||(dir==='in'&&obj.to!==self))continue
     if(!convs.has(peer))convs.set(peer,{peer,messages:[]})
     convs.get(peer).messages.push({id:mid(r),dir:dir==='in'?'in':'out',text:obj.text,t:stamp(r.t),_t:r.t,_id:r.id})
   }
   const roomNames=new Map()
   if(Object.keys(this.users).length){
     const rooms=Object.entries(this.users)
     const roomDocs=await Promise.all(rooms.map(async([room,u])=>{
       const ds=scope(room,'dm'),dd=await this.readAbsent(ds)
       const rows=[]
       for(const r of dd?.rows||[]){
         if(r.op!=='dm')continue
         let x;try{x=this.decode(u,ds,dd.p,r)}catch{continue}
         if(x&&x.global===true&&typeof x.text==='string')rows.push({r,x})
       }
       return rows.length?{room,u,rows}:null
     }))
     for(const item of roomDocs){
       if(!item)continue
       const {room,u,rows}=item
       const md2=await this.readAbsent(scope(room,'members'))
       if(!md2)continue
       const mmap=await this.roomMemberMap(room,u,md2)
       const selfKey=pub(u.seed)
       for(const {r,x} of rows){
         const out=r.who===selfKey
         const otherKey=out?x.to:r.who
         const peer=mmap.get(otherKey)?.uid
         if(!isKey(peer)||peer===self)continue
         if(!convs.has(peer))convs.set(peer,{peer,messages:[]})
         const label=mmap.get(out?otherKey:r.who)?.nickname
         if(label)roomNames.set(peer,label)
         convs.get(peer).messages.push({id:mid(r),dir:out?'out':'in',text:x.text,t:stamp(r.t),_t:r.t,_id:r.id})
       }
     }
   }
   const positive=s=>s==='requested'||s==='friend'
   const contacts=[...mine.values()].map(({peer,state,label})=>{
     const ps=peerFriend.get(peer)?.state||'none'
     const effective=state==='blocked'?'blocked':positive(state)&&positive(ps)?'friend':state
     return {peer,state:effective,label}
   }).sort((a,b)=>a.peer.localeCompare(b.peer))
   const incoming=new Set(),outgoing=new Set()
   for(const [peer,pf] of peerFriend){
     const cs2=mine.get(peer)?.state||'none'
     if(pf.state==='blocked'||cs2==='blocked')continue
     if(positive(pf.state)&&cs2==='none')incoming.add(peer)
   }
   for(const [peer,c] of mine){
     const pf=peerFriend.get(peer)
     if(c.state==='blocked'||pf?.state==='blocked')continue
     if(c.state==='requested'&&!pf)outgoing.add(peer)
   }
   const conversations=[...convs.values()].map(c=>{
     c.messages.sort((a,b)=>a._t-b._t||a._id.localeCompare(b._id))
     const last=c.messages.at(-1)
     const label=mine.get(c.peer)?.label||roomNames.get(c.peer)
     return {peer:c.peer,...(label?{name:label}:{}),last:last.text,messages:c.messages.map(({_t,_id,...x})=>x),_t:last._t}
   }).sort((a,b)=>b._t-a._t||a.peer.localeCompare(b.peer)).map(({_t,...c})=>c)
   return {self:{key:self,short:self.slice(0,8)},profile,contacts,conversations,requests:{incoming:[...incoming].sort(),outgoing:[...outgoing].sort()}}
 }
 mediaClient(){
   if(!this.mediaTransport){
     if(!this.mediaWasm)throw Error('Media contract artifact is missing')
     this.mediaTransport=new FreenetMediaTransport({wasm:this.mediaWasm,wasmHash:WASM_CODE_HASH,connect:()=>openFreenetWs(this.url),timeoutMs:30000})
   }
   return this.mediaTransport
 }
 _wireRef(r){
   return validateRefShape({code:b64uDecode(r.code),key:b64uDecode(r.key),kind:r.kind,len:r.len,hash:b64uDecode(r.hash)})
 }
 async mediaPut(p={}){
   const ref=this._wireRef(p.ref),params=b64uDecode(p.params),state=b64uDecode(p.state)
   const out=await this.mediaClient().putImmutable(ref,params,state)
   return {key:out.key,idempotent:!!out.idempotent}
 }
 async mediaGet(p={}){
   const ref=this._wireRef(p.ref)
   const out=await this.mediaClient().get(ref)
   return {state:b64uEncode(out.state),params:b64uEncode(out.params)}
 }
 // Shared Discover directory: a separate frozen contract (`freecord-discover.wasm`)
 // holding owner-signed public community listings. Uses its own Transport so the
 // main community net's migration/reconcile never touches it.
 discoverTransport(){
   if(!this.discoverWasm)throw Error('Discover contract artifact is missing')
   return this.discoverNet||(this.discoverNet=new Transport(this.url,this.discoverWasm,()=>{},[],{}))
 }
 async discoverReadDoc(fresh=true){
   if(!this.discoverWasm)throw Error('Discover contract artifact is missing')
   try{return dec(await this.discoverTransport().fetch(DISCOVER_SCOPE))}
   catch(e){if(!NOT_FOUND.test(e?.message||''))throw e;return {entries:[]}}
 }
 async discoverWriteEntries(wrap){
   const net=this.discoverTransport()
   let exists=true
   try{await net.fetch(DISCOVER_SCOPE)}catch(e){if(!NOT_FOUND.test(e?.message||''))throw e;exists=false}
   if(exists){await net.update(DISCOVER_SCOPE,wrap);return}
   try{await net.put(DISCOVER_SCOPE,enc(wrap))}
   catch(e){if(!/exists|missing/i.test(e?.message||''))throw e;await net.update(DISCOVER_SCOPE,wrap)}
 }
 // Publish (or close) this community's directory entry after a layout save. Runs
 // last so a failure here never undoes the saved settings; the caller surfaces a
 // clear "settings saved, Discover failed" error and a retry is safe.
 async syncDiscover(room,u,space){
   const open=!!space.openJoin
   const roster=await this.read(scope(room,'members'),true)
   const members=Math.max(1,roster.rows.filter(x=>!space.blockedKeys?.includes(x.who)&&!space.blockedKeys?.includes(x.auth?.[0])).length)
   const doc=await this.discoverReadDoc(true)
   const existing=doc?.entries?.find(e=>e.owner===room)
   if(!open&&(!existing||existing.open===false))return
   const updated=Math.max(now(),(existing?.updated??0)+1)
   const entry=makeDiscoverEntry(u.seed,{owner:room,updated,name:space.name,description:space.description||'',category:DISCOVER_CATEGORIES.includes(space.discoverCategory)?space.discoverCategory:'other',tags:Array.isArray(space.discoverTags)?space.discoverTags:[],language:space.discoverLanguage||'',members,open,invite:open?this.invite(room,u).code:''})
   try{await this.discoverWriteEntries({entries:[entry]})}
   catch(e){throw Error('Community settings were saved, but Discover could not be updated: '+(e?.message||e))}
 }
 async discoverList(){
   if(!this.discoverWasm)return {entries:[]}
   return {entries:openDiscoverEntries(await this.discoverReadDoc(true))}
 }
 async joinPublic(p){
   check(this.discoverWasm,'Discover contract artifact is missing')
   check(isKey(p.owner),'Invalid community')
   check(!Object.hasOwn(this.users,p.owner),'You already joined this community')
   const doc=await this.discoverReadDoc(true)
   const entry=(doc?.entries||[]).find(e=>e.owner===p.owner&&validDiscoverEntry(e)&&e.open===true)
   check(entry,'This community is not public or is no longer listed.')
   const nick=(p.nick&&String(p.nick).trim())?validNick(p.nick):await this.joinNick()
   await this.accept({code:entry.invite,nick})
   return {room:p.owner,name:entry.name}
 }
 async joinNick(){
   try{
     const owner=pub(this.globalKey()),d=await this.readAbsent(scope(owner,'identity'))
     const r=d?.rows.filter(x=>x.who===owner&&x.id==='identity').sort((a,b)=>b.rev-a.rev||b.sig.localeCompare(a.sig))[0]
     if(r){const o=JSON.parse(r.data);if(typeof o.display_name==='string'&&o.display_name.trim())return validNick(o.display_name)}
   }catch{}
   return 'Member'
 }
 async dispatch(op,p){
   if(op==='discover-list')return this.discoverList()
   if(op==='join-public')return this.joinPublic(p)
   if(op==='rooms')return this.rooms()
   if(op==='g-init')return this.gInit(p)
   if(op==='g-snapshot')return this.gSnapshot()
   if(op==='g-send')return this.gSend(p)
   if(op==='g-contact')return this.gContact(p)
   if(op==='g-profile')return this.gProfile(p)
   if(op==='g-lookup')return this.gLookup(p)
   if(op==='create')return this.create(p)
   if(op==='accept')return this.accept(p)
   if(op==='lookup'){
     check(isKey(p.owner))
     const s=scope(p.owner,'listing'),d=await this.read(s,true)
     const info=JSON.parse(d.rows[0]?.data||'{}')
     check(info.listed,'This community is not listed.')
     return {name:String(info.name),open:!!info.open,description:String(info.description||'')}
   }
   if(op==='apply'){
     check(isKey(p.owner))
     const s=scope(p.owner,'requests'),d=await this.read(s)
     const user={seed:secret()}
     const nick=validNick(p.nick)
     const entry=this.encode(user,s,d.p,'apply','apply',{name:nick,note:str(p.note,320)},{to:p.owner})
     await this.update(s,{p:d.p,rows:[entry]})
     return {receipt:'FCA2.'+b64(enc([p.owner,user.seed,nick]))}
   }
   if(op==='claim'){
     const receipt=str(p.receipt,2048)
     check(receipt.startsWith('FCA2.'),'Expected your private application receipt')
     const [room,seed,name]=dec(raw(receipt.slice(5))),nick=validNick(name)
     check(isKey(room)&&isKey(seed)&&!Object.hasOwn(this.users,room),'Invalid or already joined community')
     const who=pub(seed),s=scope(room,'admissions'),d=await this.read(s,true)
     const r=d.rows.find(x=>x.id===who&&x.who===room)
     check(r,'No decision yet. Keep your receipt and check again later.')
     const decision=this.decode({seed},s,d.p,r)
     check(decision?.allow,'Application declined')
     const {epoch,key,grant}=decision
     check(verify(room,['admit',room,who],grant)&&isKey(key),'Invalid approval')
     const u={seed,nick,auth:[who,grant,sign(seed,['join',room,who])],epoch,keys:{[epoch]:key},past:{},public:!!decision.public}
     await this.layout(room,u)
     await this.putEntry(u,scope(room,'members'),'profile',{k:'profile',nickname:nick,status:'Available',bio:'',...this.linkFor(room,who)},'profile')
     this.users[room]=u;this.persist()
     return {room}
   }
   const {room}=p
   check(isKey(room)&&Object.hasOwn(this.users,room),'Unknown community')
   const u=this.users[room],self=pub(u.seed)
   if(op==='snapshot')return this.snapshot(room,u)
   if(op==='invite')return this.invite(room,u)
   if(op==='leave'){
     check(self!==room,'An owner must keep their identity.')
     delete this.users[room];this.persist();return {}
   }
   let space=await this.layout(room,u)
   const save=(fields,log,rotate=false)=>this.saveLayout(room,u,{...space,...fields,log,v:space.v+1},rotate)
   if(op==='decide'){
     check(self===room&&isKey(p.target)&&!space.blockedKeys?.includes(p.target),'Owner approval required')
     const requests=await this.read(scope(room,'requests'),true)
     check(requests.rows.some(r=>r.who===p.target),'Unknown application')
     const decision=p.allow?{allow:true,epoch:u.epoch,key:u.keys[u.epoch],public:u.public,grant:sign(u.seed,['admit',room,p.target])}:{allow:false}
     return this.putEntry(u,scope(room,'admissions'),'decision',decision,p.target,{to:p.target})
   }
   if(op==='page'){
     const c=space.channels.find(x=>x.id===p.c)
     check(c&&self===room,'Only the owner may allocate more storage')
     c.pages=[...(c.pages||[]),newId()]
     return save({channels:space.channels},'Added a history page to '+c.name)
   }
   if(op==='name')return save({name:str(p.name,72)},'Renamed community')
   if(op==='limits'){
     check(Number.isInteger(p.size)&&p.size>=1000&&p.size<=64000&&Number.isInteger(p.history)&&p.history>=50&&p.history<=1000)
     return save({size:p.size,history:p.history},'Changed interface preferences')
   }
   if(op==='bans')return space.bans||[]
   if(op==='unban'){
     check(self===room&&space.bans?.some(x=>x.key===p.target),'Select a banned member')
     const bans=space.bans.filter(x=>x.key!==p.target)
     const blockedKeys=sorted(bans.flatMap(x=>[x.key,x.ticket]).filter(Boolean))
     return save({blockedKeys,bans},'Unbanned '+p.target.slice(0,10))
   }
   if(['ban','deputize','revoke-deputy'].includes(op)){
     check(self===room&&isKey(p.target)&&p.target!==room,'Owner action required')
     const subject=(await this.read(scope(room,'members'),true)).rows.find(r=>r.who===p.target)
     check(subject,'Unknown member')
     if(op==='ban'){
       check(!space.blockedKeys?.includes(p.target),'Already banned')
       const blockedKeys=sorted([...(space.blockedKeys||[]),p.target,subject.auth[0]])
       return save({blockedKeys,bans:[...(space.bans||[]),{key:p.target,ticket:subject.auth[0],time:stamp(now())}],deputies:(space.deputies||[]).filter(k=>k!==p.target)},'Banned '+p.target.slice(0,10),true)
     }
     const deputies=new Set(space.deputies||[])
     if(op==='deputize')deputies.add(p.target);else deputies.delete(p.target)
     return save({deputies:[...deputies]},op+' '+p.target.slice(0,10))
   }
   if(op==='nick'||op==='send'&&unpack(p.text).k==='profile'){
      if(op==='nick')u.nick=validNick(p.nick)
      const s=scope(room,'members'),d=await this.read(s)
      const old=d.rows.find(r=>r.who===self)
      const obj=op==='nick'?this.decode(u,s,d.p,old):unpack(p.text)
      const result=await this.putEntry(u,s,'profile',{...obj,nickname:u.nick,...this.linkFor(room,self)},'profile')
      this.persist();return result
   }
   if(op==='report'||op==='moderate'){
     const state=await this.snapshot(room,u)
     const target=state.messages.find(msg=>msg.message_id===p.id&&['chat','events'].includes(msg.source))
     check(target,'This action needs a visible channel message')
     if(op==='report')return this.putEntry(u,scope(room,'reports'),'report',{message:p.id,note:str(p.note,800)},newId(),{to:room})
     check(self===room||space.deputies?.includes(self),'Moderator access required')
     check(target.author!==room||self===room,'A deputy cannot hide owner messages')
     return this.putEntry(u,scope(room,'moderation'),'hide',{message:p.id,hidden:!!p.hidden},ident(p.id))
   }
   if(op==='presence')return this.putEntry(u,scope(room,'presence'),'presence',{status:String(p.status||'Online').slice(0,30)},'presence')
   if(op==='move'){
     check(['rock','paper','scissors'].includes(p.move))
     check(space.channels.some(c=>c.id===p.c))
     return this.putEntry(u,scope(room,'activity',p.c),'move',{game:'rps',move:p.move},'rps')
   }
   if(op==='dm-accept'){
     const data=await this.snapshot(room,u)
     const invites=data.inbox.find(x=>x.counterparty===p.target)?.messages.filter(x=>x.direction==='incoming'&&x.is_invitation&&(!p.other||x.body.includes(p.other)))
     check(invites?.length===1,'Select an unambiguous invitation')
     return this.accept({nick:p.nick,code:invites[0].code})
   }
   if(op==='purge')return this.putEntry(u,scope(room,'dm'),'purge',{id:p.id},ident(p.id),{to:self})
   if(op==='dm'||op==='dm-invite'){
     check(isKey(p.target)&&p.target!==self&&!space.blockedKeys?.includes(p.target),'Invalid recipient')
     const target=(await this.read(scope(room,'members'))).rows.find(r=>r.who===p.target)
     check(target,'Recipient is not in the community')
     if(op==='dm-invite'){
       check(isKey(p.other)&&Object.hasOwn(this.users,p.other))
       return this.putEntry(u,scope(room,'dm'),'invite',{room:p.other,...this.invite(p.other,this.users[p.other])},newId(),{to:p.target})
     }
     const x=unpack(str(p.text,64000))
     if(x.k==='rtc')return this.putEntry(u,scope(room,'signals'),'rtc',{payload:x},ident([p.target,x.sid,x.peer,x.type]),{to:p.target})
     if(x.k==='friend')return this.putEntry(u,scope(room,'social'),'friend',{add:!!x.add},ident(p.target),{to:p.target})
     return this.putEntry(u,scope(room,'dm'),'dm',{text:x.text,file:x.file,...(x.media?{media:x.media}:{})},newId(),{to:p.target})
   }
   const x=unpack(p.text||'')
   if(op==='send'&&x.k==='space'){
     check(self===room,'Only the owner may update community settings')
     check(x.v>=space.v,'Reload before editing this layout')
     return this.saveLayout(room,u,{...space,...x,v:space.v+1,blockedKeys:space.blockedKeys||[],bans:space.bans||[],public:space.public})
   }
   if(['send','reply','edit','delete','react','unreact'].includes(op)){
     let prior,slot=x.c||'general'
     if(p.id||x.k==='vote'){
       const data=await this.snapshot(room,u)
       prior=data.messages.find(r=>r.message_id===(p.id||x.id))
       check(prior&&['chat','events'].includes(prior.source),'Unknown source message')
       slot=prior.slot
     }
     const c=space.channels.find(c=>c.id===slot)
     const page=c?.pages?.at(-1)||slot
     check(c&&canPost(space,c,self,room),'You cannot post in this channel')
     if(op==='react'||op==='unreact'){
       const emoji=str(p.emoji,40)
       const target=await this.chatWriteTarget(u,room,space,slot)
       space=target.space
       return this.putEntry(u,target.scope,'reaction',{post:p.id,emoji,enabled:op==='react'},ident(['reaction',p.id,emoji]))
     }
     if(x.k==='vote')return this.putEntry(u,scope(room,'votes',page),'vote',{id:x.id,option:x.option},ident(x.id))
     if(x.k==='call')return this.putEntry(u,scope(room,'calls',slot),'call',x,'call')
     if(x.k==='part')return this.putEntry(u,scope(room,'files',page),'part',x)
     if(['delete','edit'].includes(op)){
       check(prior.author===self,'You can only change your own messages')
       const obj={...unpack(prior.content),text:x.text,edited:true}
       return this.putEntry(u,scope(room,prior.source,prior.physical),op==='delete'?'delete':prior.source==='chat'?'post':obj.event?'event':'poll',op==='delete'?{}:obj,p.id.split('.')[1],{t:Date.parse(prior.timestamp)})
     }
     check(x.k==='post'&&typeof x.text==='string'&&enc(x).length<=Math.min(space.size||64000,64000))
     const event=x.event?'event':x.options?'poll':'post'
     const payload={...x,parent:op==='reply'?p.id:null}
     if(event==='post'){
      const deliver=async attempt=>{
       const target=await this.chatWriteTarget(u,room,space,slot)
       space=target.space
       try{return await this.putEntry(u,target.scope,'post',payload)}
       catch(e){
        // Concurrent writers can fill the page between our count and the update.
        // The owner rolls to the next deterministic page and retries once with a
        // fresh scope signature while keeping the same logical message id.
        if(attempt===0&&self===room&&target.page!==null){
         const next=nextPage(target.page)
         await this.ensureV3Page(room,u,space,slot,next)
         await this.putHead(room,u,slot,next)
         return this.putEntry(u,this.pageScope(room,slot,next),'post',payload)
        }
        throw e
       }
      }
      return deliver(0)
     }
     return this.putEntry(u,scope(room,'events',page),event,payload)
   }
   throw Error('Unknown action')
 }
}
