import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'

const port = Number(process.env.PORT || 8789)
const html = await readFile(new URL('../dist-website/index.html', import.meta.url))
createServer((req, res) => {
  if (req.method !== 'GET') return res.writeHead(405).end()
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}).end(html)
}).listen(port, '127.0.0.1', () => console.log(`Website preview · http://127.0.0.1:${port}`))
