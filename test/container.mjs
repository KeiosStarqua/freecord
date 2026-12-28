import {readFile} from "node:fs/promises"
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const url=process.argv[2]||process.env.WEBSITE
if(!url)throw Error('Pass Freenet website URL as first argument')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined})
const pages=[],frames=[],errors=[]
const click=(f,id,scope='')=>f.locator(scope+' [data-act="'+id+'"]').first().click()
const submit=f=>f.locator('dialog [type=submit]').click()
try{
 for(let i=0;i<2;i++){
  const page=await browser.newPage({viewport:{width:1340,height:850}})
  pages.push(page)
  page.setDefaultTimeout(22000)
  page.on('pageerror',e=>{console.error('Browser error',e.message.slice(0,320));errors.push(e.message)})
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,300))})
  await page.goto(url)
  const f=page.frameLocator('#app')
  frames.push(f)
  await f.locator('[data-act=new]').first().waitFor()
 }
 const [a,b]=frames
 await click(a,'new')
 await a.locator('[name=nick]').fill('Sky')
 await a.locator('[name=name]').fill('Native')
 await submit(a)
 await click(a,'invite','#side')
 const code=await a.locator('dialog textarea').inputValue()
 assert.ok(code.startsWith('FC2.'))
 const link=await a.locator('dialog [name=link]').inputValue()
 const contract=new URL(url).pathname.match(/^\/v1\/contract\/web\/([^/]+)\//)?.[1]
 assert.ok(contract)
 assert.equal(link,'https://freenet.org/open#'+contract+'/?invitation='+encodeURIComponent(code))
 await click(a,'close','dialog')
 await pages[1].goto(url.replace(/\/?$/,'/')+'?invitation='+encodeURIComponent(code))
 await b.locator('dialog textarea').waitFor()
 assert.equal(await b.locator('dialog textarea').inputValue(),code)
 await b.locator('[name=nick]').fill('Kai')
 await submit(b)
 await b.locator('#draft').fill('Across the web container')
 await b.locator('#draft').press('Enter')
 await a.getByText('Across the web container',{exact:true}).first().waitFor()
 await pages[0].reload()
 await a.getByText('Across the web container',{exact:true}).first().waitFor()
 console.log('✓ Identity survives page reload in the opaque iframe')
 await click(a,'invite','#side')
 assert.ok((await a.locator('dialog textarea').inputValue()).startsWith('FC2.'))
 await click(a,'close','dialog')
 await click(a,'backup','#side')
 const pass='test-only-long-passphrase'
 await a.locator('dialog input[name=pass]').fill(pass)
 const wait=pages[0].waitForEvent('download')
 await submit(a)
 const file=await wait
 const path=await file.path()
 const raw=await readFile(path,'utf8')
 assert.equal(JSON.parse(raw).v,2)
 assert.ok(!raw.includes('Sky'))
 const fresh=await browser.newPage({viewport:{width:1340,height:850}})
 await fresh.goto(url)
 const g=fresh.frameLocator('#app')
 await g.locator('[data-act=restore]').waitFor()
 await click(g,'restore')
 await g.locator('dialog input[type=file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(raw)})
 await g.locator('dialog input[name=pass]').fill(pass)
 await submit(g)
 await g.getByText('Across the web container',{exact:true}).first().waitFor()
 await click(g,'invite','#side')
 assert.ok((await g.locator('dialog textarea').inputValue()).startsWith('FC2.'))
 console.log('✓ Encrypted vault downloaded and restored in a fresh page with owner access')
 assert.deepEqual(errors,[])
 console.log('✓ Native Freenet website, two isolated browser contexts, signed invite, encrypted message and live update')
}catch(e){
 for(const f of frames) console.error((await f.locator('body').innerText({timeout:500}).catch(()=>'' )).slice(-300))
 console.error(e.message.slice(0,400))
 process.exitCode=1
}finally{await browser.close()}
