import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const container = process.env.FREECORD_CONTAINER === '1'
const commit = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
})()
const version = `${commit} ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT || 8788),
  },
  define: {
    __FREECORD_CONTAINER__: JSON.stringify(container),
    __FREECORD_VERSION__: JSON.stringify(version),
  },
  build: container
    ? {
        outDir: 'dist-container',
        rollupOptions: { output: { inlineDynamicImports: true } },
      }
    : {
        rollupOptions: { output: { inlineDynamicImports: true } },
      },
  plugins: [
    {
      name: 'freecord-native-boot',
      enforce: 'pre',
      resolveId(source, _importer, options) {
        if (source !== '#native-boot') return null
        if (options?.ssr) return '\0freecord-native-boot-ssr'
        return fileURLToPath(
          new URL(container ? './src/native-boot-container.ts' : './src/native-boot.ts', import.meta.url),
        )
      },
      load(id) {
        if (id === '\0freecord-native-boot-ssr') return 'export {}'
      },
    },
    {
      name: 'freecord-raw-wasm',
      enforce: 'pre',
      load(id) {
        const file = id.split('?')[0]
        if (file.endsWith('.wasm')) {
          const b64 = readFileSync(file).toString('base64')
          // Base64 keeps the bundle ~3x smaller than a JSON array of numbers.
          return `const s=atob(${JSON.stringify(b64)});export default Uint8Array.from(s,(c)=>c.charCodeAt(0))`
        }
      },
    },
    tanstackStart({
      spa: { enabled: true },
    }),
    viteReact(),
  ],
})
