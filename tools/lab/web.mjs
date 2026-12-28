import {build} from 'esbuild'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const root=fileURLToPath(new URL('../..',import.meta.url))
const web=join(root,'apps','web')
const load=n=>readFile(join(web,n),'utf8')
const svg=async n=>'data:image/svg+xml;base64,'+Buffer.from(await load('public/'+n+'.svg')).toString('base64')
const art=await svg('field'),logo=await svg('logo')
const css=((await load('src/tokens.css'))+'\n'+(await load('src/tailwind.css'))+'\n'+(await load('src/ui.css'))).replaceAll('/field.svg',art)
const script=(await build({stdin:{contents:"import './packages/transport/src/browser.mjs';import './apps/web/src/main.mjs';",resolveDir:root},bundle:true,format:'esm',platform:'browser',target:'es2022',loader:{'.wasm':'binary'},external:['ws'],minify:true,write:false,legalComments:'inline'})).outputFiles[0].text
const html=(await load('index.html')).replace(/<link rel="manifest".+?>/,'').replace(/(?:<link rel="stylesheet".+?>\s*)+/,()=>'<style>'+css+'</style>').replaceAll('/logo.svg',logo).replace(/<script type="module".+?><\/script>/,()=>'<script type="module">'+script.replaceAll('/field.svg',art).replaceAll('/logo.svg',logo).replace(/<\/script/gi,'<\\/script')+'</script>')
await mkdir(join(root,'apps','website'),{recursive:true})
await writeFile(join(root,'apps','website','index.html'),html)
console.log('Static container ready',html.length,'characters')
