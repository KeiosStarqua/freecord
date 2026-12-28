// Release-registry contract against a real local peer: JS-signed records are
// accepted by the WASM, newer wins, an older signed record cannot roll back, a
// forged record is refused, and an "old" client with a stale bundled pointer
// learns about the new release through the contract.
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {peer} from '../tools/lab/peer.mjs'
import {Transport,enc,dec} from '@freecord/transport/transport'
import {Registry,compat} from '@freecord/transport/resolver'
import {refreshRegistry} from '@freecord/transport/release'
import {secret,pub,sign} from '@freecord/crypto'
import {blake3} from '@noble/hashes/blake3.js'
import {bytesToHex} from '@noble/hashes/utils.js'
const art=f=>new URL('../packages/contract-artifacts/'+f,import.meta.url)
const wasm=new Uint8Array(readFileSync(art('dist/freecord-registry.wasm')))
const H1='1'.repeat(64),H2='2'.repeat(64)
const home=mkdtempSync(join(tmpdir(),'freecord-release-'))
const port=Number(process.env.TEST_PEER_PORT||18616)
const proc=await peer(home,port)
const url='ws://127.0.0.1:'+port+'/v1/contract/command'
const seed=secret(),publisher=pub(seed)
const rec=(current,issued,protocol=2,minProtocol=1,key=seed)=>{const body={current,protocol,minProtocol,issued};return {body,sig:sign(key,body)}}
const t=new Transport(url,wasm)
try{
 // first publish creates the contract at a publisher-derived address
 await t.put(publisher,enc(rec(H1,100)))
 assert.equal(dec(await t.fetch(publisher,t.hash)).body.issued,100)
 console.log('✓ JS-signed record accepted by the registry WASM')
 // newer replaces older
 await t.push(publisher,rec(H2,200))
 assert.equal(dec(await t.fetch(publisher,t.hash)).body.current,H2)
 // an older signed record cannot roll the registry back
 await t.push(publisher,rec(H1,150)).catch(()=>{})
 assert.equal(dec(await t.fetch(publisher,t.hash)).body.issued,200)
 console.log('✓ newest issued wins; older signed record cannot roll back')
 // a record signed by someone else is refused
 await assert.rejects(t.push(publisher,rec(H1,999,2,1,secret())))
 assert.equal(dec(await t.fetch(publisher,t.hash)).body.issued,200)
 console.log('✓ forged record refused')
 // an old client bundling a stale pointer discovers the new release
 const stale=Registry({current:H1,protocol:2,minProtocol:1,publisher,pointer:rec(H1,100),release:{hash:bytesToHex(blake3(wasm))}})
 assert.equal(compat(stale).status,'ok')
 const fresh=await refreshRegistry({url,wasm,registry:stale})
 assert.equal(compat(fresh).status,'upgrade-available')
 // wrong registry wasm hash pinned -> never read, registry unchanged
 const pinned=Registry({...stale,release:{hash:'0'.repeat(64)}})
 assert.equal((await refreshRegistry({url,wasm,registry:pinned})).pointer.body.issued,100)
 console.log('✓ stale client discovers the newer signed pointer via the contract')
}finally{
 try{t.close()}catch{}
 proc.kill()
 rmSync(home,{recursive:true,force:true})
}
