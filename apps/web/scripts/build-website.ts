import {spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {mkdir, readFile, rm, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join, resolve, sep} from 'node:path'

// Builds the Freenet website container: Vite (FREECORD_CONTAINER=1) -> one self-contained
// apps/web/dist-website/index.html, the directory `fdev website publish|update` consumes.
const web = fileURLToPath(new URL('..', import.meta.url))
const client = join(web, 'dist-container', 'client')
const website = join(web, 'dist-website')

const run = (cmd: string, args: string[], opts: import('node:child_process').SpawnOptions): Promise<void> => new Promise((done, fail) => {
  const child = spawn(cmd, args, {stdio: 'inherit', ...opts})
  child.on('error', fail)
  child.on('exit', code => code === 0 ? done() : fail(new Error(`${cmd} ${args.join(' ')} exited with ${code}`)))
})

// FREECORD_CONTAINER=1 makes vite emit the SPA shell to dist-container/client
await run('pnpm', ['run', 'build:css'], {cwd: web})
await run('pnpm', ['exec', 'vite', 'build'], {cwd: web, env: {...process.env, FREECORD_CONTAINER: '1'}})

let html: string
try {
  html = await readFile(join(client, '_shell.html'), 'utf8')
} catch {
  throw new Error(`Missing ${join(client, '_shell.html')}; the container build did not emit the SPA shell`)
}

const asset = (href: string): string => {
  const path = resolve(client, href.replace(/^\/+/, '').split(/[?#]/)[0])
  if (!path.startsWith(client + sep)) throw new Error(`Asset escapes build output: ${href}`)
  return readFileSync(path, 'utf8')
}

const attr = (tag: string, name: string): string | null => {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null
}
const rels = (tag: string): string[] => (attr(tag, 'rel') ?? '').toLowerCase().split(/\s+/)

html = html.replace(/<link\b[^>]*>/gi, tag => {
  const rel = rels(tag)
  if (rel.includes('manifest') || rel.includes('modulepreload')) return ''
  if (!rel.includes('stylesheet')) return tag
  const href = attr(tag, 'href')
  if (!href || !href.startsWith('/assets/')) throw new Error(`Unexpected stylesheet link: ${tag}`)
  return `<style>${asset(href).replace(/<\/style/gi, '<\\/style')}</style>`
})
// The container root omits stylesheet links, so always inline the base CSS
// alongside any component CSS modules Start injects.
const css = (
  await Promise.all(
    [
      new URL('../../../packages/design-tokens/tokens.css', import.meta.url),
      join(web, 'src', 'tailwind.css'),
      join(web, 'src', 'ui.css'),
    ].map(file => readFile(file, 'utf8')),
  )
).join('\n')
html = html.replace(/<\/head>/i, `<style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>`)

html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs, body) => {
  const src = attr(attrs, 'src')
  if (!src) {
    if (/data-tsr-stream-part/.test(attrs)) {
      return `<script${attrs}>${body
        .replace(/preloads:(\$R\[\d+\])=\["[^"]*"\]/g, 'preloads:$1=[]')
        .replace(/scripts:(\$R\[\d+\])=\[\$R\[\d+\]=\{attrs:\$R\[\d+\]=\{[^}]*\}\}\]/g, 'scripts:$1=[]')
        .replace(/css:(\$R\[\d+\])=\["[^"]*"\]/g, 'css:$1=[]')
        .replaceAll('</script', '<\\/script')}</script>`
    }
    return tag
  }
  if (!src.startsWith('/assets/')) throw new Error(`Unexpected external script: ${tag}`)
  return `<script type="module">${asset(src).replace(/<\/script/gi, '<\\/script')}</script>`
})

const svg = async (name: string): Promise<string> => 'data:image/svg+xml;base64,' + (await readFile(join(client, `${name}.svg`))).toString('base64')
const field = await svg('field')
const logo = await svg('logo')
html = html.replaceAll('/field.svg', field).replaceAll('/logo.svg', logo)

if (/<link\b[^>]*\brel\s*=\s*["']?stylesheet/i.test(html)
  || /<script\b[^>]*\bsrc\s*=/i.test(html)
  || /\/assets\/[A-Za-z0-9_.-]+\.(?:js|css|wasm)/.test(html)
  || /\b(?:src|href)\s*=\s*["']?\/(?:assets\/|[^"'>\s]*\.(?:js|css|wasm))/i.test(html)) {
  throw new Error('External asset reference remains in container HTML')
}

await rm(website, {recursive: true, force: true})
await mkdir(website, {recursive: true})
await writeFile(join(website, 'index.html'), html)
console.log('Static container ready', html.length, 'characters')
