import {build} from 'esbuild'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
const load=n=>readFile('app/'+n,'utf8')
const svg=async n=>'data:image/svg+xml;base64,'+Buffer.from(await load(n+'.svg')).toString('base64')
const art=await svg('field'),logo=await svg('logo')
const css=(await load('ui.css')).replaceAll('/field.svg',art)
const script=(await build({stdin:{contents:"import './src/browser.mjs';import './app/main.mjs';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',loader:{'.wasm':'binary'},external:['ws'],minify:true,write:false,legalComments:'inline'})).outputFiles[0].text
const html=(await load('index.html')).replace(/<link rel="manifest".+?>/,'').replace(/<link rel="stylesheet".+?>/,()=>'<style>'+css+'</style>').replaceAll('/logo.svg',logo).replace(/<script type="module".+?><\/script>/,()=>'<script type="module">'+script.replaceAll('/field.svg',art).replaceAll('/logo.svg',logo).replace(/<\/script/gi,'<\\/script')+'</script>')
await mkdir('website',{recursive:true})
await writeFile('website/index.html',html)
console.log('Static container ready',html.length,'characters')
