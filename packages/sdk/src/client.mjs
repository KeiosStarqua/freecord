import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Native} from '@freecord/transport'
export {check} from '@freecord/transport'
export function tool(name){
 const here=fileURLToPath(new URL('../../../.bin/'+name,import.meta.url))
 return process.env[name.toUpperCase()]||(existsSync(here)?here:name)
}
export class Client extends Native{
 constructor(dir,port=7509){
   dir=resolve(dir);mkdirSync(dir,{recursive:true,mode:0o700})
   const path=join(dir,'identity-v2.json')
   const store={
     load(){return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{}},
     save(v){writeFileSync(path+'.new',JSON.stringify(v),{mode:0o600});renameSync(path+'.new',path)}
   }
   const registry=JSON.parse(readFileSync(new URL('../../contract-artifacts/contracts.json',import.meta.url),'utf8'))
   super({registry,mediaWasm:new Uint8Array(readFileSync(new URL('../../contract-artifacts/dist/freecord-media-object.wasm',import.meta.url))),releaseWasm:new Uint8Array(readFileSync(new URL('../../contract-artifacts/dist/freecord-registry.wasm',import.meta.url))),discoverWasm:new Uint8Array(readFileSync(new URL('../../contract-artifacts/dist/freecord-discover.wasm',import.meta.url))),wasm:new Uint8Array(readFileSync(new URL('../../contract-artifacts/dist/freecord.wasm',import.meta.url))),url:'ws://127.0.0.1:'+port+'/v1/contract/command',store})
   this.dir=dir
 }
}
