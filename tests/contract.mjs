import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {peer} from '../tools/lab/peer.mjs'
import {Client} from '@freecord/sdk'
import {row,pub,scope,secret} from '@freecord/crypto'
import {build,pack} from '@freecord/web/model'
import {allScopes} from '@freecord/transport'
const home=mkdtempSync(join(tmpdir(),'freecord-acl-'))
const port=Number(process.env.TEST_PEER_PORT||18606)
const proc=await peer(home,port)
const clients=['owner','staff','guest','applicant'].map(k=>new Client(join(home,k),port))
const [a,b,c,d]=clients
try{
 const {room}=await a.call('create',{name:'Private',nick:'Owner'})
 const act=(x,op,args={})=>x.call(op,{room,...args})
 const snap=async x=>{x.cache.clear();return build(await act(x,'snapshot'))}
 const invite=async(x,nick)=>act(x,'accept',{...await act(a,'invite'),nick})
 const layout=async fn=>{
 const state=(await snap(a)).space
 fn(state)
 await act(a,'send',{text:pack(state)})
 }
 const post=(client,c,text)=>act(client,'send',{text:pack({k:'post',c,text})})
 await invite(b,'Moderator')
 await invite(c,'Guest')
 const B=pub(b.users[room].seed),C=pub(c.users[room].seed)
 await layout(s=>{
 s.roles.push({id:'staff',name:'Staff',color:'#abcdef'})
 s.channels.push({id:'staff',name:'staff',group:'Private',topic:'',type:'text',write:'staff',read:'staff'})
 s.listed=true;s.openRequests=true;s.description='Welcome'
 })
 const scopes=allScopes(room,(await snap(a)).space)
 assert.equal(new Set(scopes.map(s=>a.net.describe(s).id)).size,scopes.length)
 assert.equal(new Set(scopes.map(s=>s[2])).size,18)
 console.log('✓ 18 distinct contract families and '+scopes.length+' unique contract IDs for three channels')
 assert.equal((await d.call('lookup',{owner:room})).description,'Welcome')
 const {receipt}=await d.call('apply',{owner:room,nick:'Sam',note:'Public application'})
 const application=(await snap(a)).requests[0]
 assert.equal(application.name,'Sam')
 assert.ok(!JSON.stringify(await a.read(scope(room,'requests'),true)).includes('Public application'))
 await assert.rejects(d.call('claim',{receipt}),/No decision/)
 await act(a,'decide',{target:application.who,allow:true})
 assert.equal((await d.call('claim',{receipt})).room,room)
 await post(d,'general','Joined by application')
 assert.ok((await snap(a)).posts.some(x=>x.text==='Joined by application'))
 console.log('✓ Encrypted application, pending receipt, owner approval and signed admission')
 assert.equal((await snap(c)).space.channels.some(c=>c.id==='staff'),false)
 const s=scope(room,'chat','staff')
 const before=await a.read(s,true)
 const forge=async(target,entry)=>{
 const doc=await a.read(target,true)
 let rejected=false
 try{await b.net.update(target,{p:doc.p,rows:[entry]})}catch(err){
 if(/timeout|disconnect|open socket/i.test(err.message))throw err
 rejected=true
 }
 const after=await a.read(target,true)
 assert.deepEqual(after,doc,'unauthorized raw delta changed the peer state')
 assert.equal(rejected,true,'expected explicit rejection by Freenet')
 }
 await forge(s,row(b.users[room],s,before.p,'post','denied','forged'))
 const general=scope(room,'chat','general'),g=await a.read(general,true)
 const signed=row(b.users[room],general,g.p,'post','test','body')
 await forge(general,{...signed,data:'tamper'})
 await forge(general,row({seed:secret()},general,g.p,'post','nocert','body'))
 await forge(general,row(b.users[room],s,g.p,'post','wrongscope','body'))
 const guild=scope(room,'guild'),cfg=await a.read(guild,true)
 await forge(guild,row(b.users[room],guild,cfg.p,'space','space','other'))
 const mod=scope(room,'moderation'),acl=await a.read(mod,true)
 await forge(mod,row(b.users[room],mod,acl.p,'hide','hide','evil'))
 console.log('✓ WASM refused unsigned membership, tampering, cross-channel replay, forbidden write, layout overwrite and fake moderator')
 await layout(s=>{s.assign[B]='staff'})
 await snap(b)
 await post(b,'staff','classified-note')
 const raw=await c.read(s,true)
 assert.equal(raw.p.boxes[C],undefined)
 assert.ok(!JSON.stringify(raw).includes('classified-note'))
 assert.ok((await snap(a)).posts.some(x=>x.text==='classified-note'))
 assert.ok(!(await snap(c)).posts.some(x=>x.text==='classified-note'))
 console.log('✓ Role grant unlocks separate channel key, remaining guest cannot decrypt content')
 const {message_id:id}=await post(c,'general','review this')
 await act(b,'report',{id,note:'private report'})
 assert.equal((await snap(a)).reports[0].note,'private report')
 assert.equal((await snap(c)).reports.length,0)
 assert.equal(JSON.stringify(await a.read(scope(room,'reports'),true)).includes('private report'),false)
 await act(a,'deputize',{target:B});await snap(b)
 await act(b,'moderate',{id,hidden:true})
 assert.ok(!(await snap(c)).byMessage.has(id))
 await act(b,'moderate',{id,hidden:false})
 assert.ok((await snap(c)).byMessage.has(id))
 await act(a,'revoke-deputy',{target:B})
 await snap(b);await assert.rejects(act(b,'moderate',{id,hidden:true}))
 await act(c,'move',{c:'general',move:'paper'})
 await act(c,'presence',{status:'Online'})
 const active=await snap(a)
 assert.equal(active.activity[0].move,'paper')
 assert.equal(active.presence[0].who,C)
 console.log('✓ Key lookup, application, owner-only report, deputy action and revocation, activity and presence')
 await act(a,'page',{c:'general'})
 await snap(c)
 await post(c,'general','Next page')
 await act(c,'edit',{id,text:'Edited on first page'})
 const history=await snap(a)
 assert.equal(history.byMessage.get(id).text,'Edited on first page')
 assert.ok(history.posts.some(x=>x.text==='Next page'&&x.channel==='general'&&x.physical!=='general'))
 assert.equal(history.topics.filter(t=>t.kind==='chat').length,4)
 console.log('✓ New storage page, old messages editable, both pages visible under the same channel')
 await act(a,'ban',{target:B})
 await assert.rejects(snap(b),/revoked/)
 const p=(await a.read(general,true)).p
 await forge(general,row(b.users[room],general,p,'post','blocked','fake'))
 await post(a,'general','new epoch')
 assert.ok((await snap(c)).posts.some(x=>x.text==='new epoch'))
 assert.equal(b.users[room].keys[p.epoch],undefined)
 assert.equal(JSON.stringify(await a.read(general,true)).includes('new epoch'),false)
 assert.equal((await snap(c)).space.name,'Private')
 console.log('✓ Revoked signer blocked by WASM. Remaining member reads the rotated epoch.')
 await act(a,'unban',{target:B})
 await snap(b)
 await post(b,'general','Reinstated')
 assert.ok((await snap(a)).posts.some(x=>x.text==='Reinstated'))
 console.log('✓ Explicit unban restores posting access')
}finally{
 for(const c of clients)c.close()
 proc.kill()
 if(proc.exitCode===null&&proc.signalCode===null)await once(proc,'exit')
 rmSync(home,{recursive:true,force:true})
}
