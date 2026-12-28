import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, createHash } from 'node:crypto';
import { build } from 'esbuild';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client, check } from '@freecord/sdk';

const types = {
  html: 'text/html',
  css: 'text/css',
  mjs: 'text/javascript',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  webmanifest: 'application/manifest+json',
};
export async function serve({ client, port = 8788, mode = 'Peer', ice = [], label = 'Freecord' }) {
  const token = randomBytes(32).toString('hex');
  const profile = createHash('sha256').update(client.dir).digest('hex').slice(0, 16);
  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const json = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])
    )
      return json({ error: 'Local origin required' }, 403);
    try {
      if(req.url==='/changes'&&req.method==='GET'){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'})
        res.write(': connected\n\n')
        const off=client.changed(()=>res.write('data: changed\n\n'))
        const tick=setInterval(()=>res.write(': ping\n\n'),15000)
        tick.unref()
        res.on('close',()=>{clearInterval(tick);off()})
        return
      }
      if (req.url === '/session' && req.method === 'GET')
        return json({ token, profile, mode, ice, label });
      if (req.url === '/api' && req.method === 'POST') {
        if (req.headers['x-freecord'] !== token || req.headers['content-type'] !== 'application/json')
          return json({ error: 'Reload Freecord to reconnect.' }, 403);
        let body = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body += chunk;
          check(body.length <= 160000, 'Request too large');
        }
        const { op, ...p } = JSON.parse(body);
        const out = await client.call(op, p);
        const encoded = JSON.stringify(out);
        const tag = '"' + createHash('sha256').update(encoded).digest('hex') + '"';
        if (op === 'snapshot' && req.headers['if-none-match'] === tag) {
          res.writeHead(304);
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json', ETag: tag });
        res.end(encoded);
        return;
      }
      const pathname = req.url.split('?')[0];
      const path = pathname === '/' ? '/index.html' : pathname;
      if (
        req.method !== 'GET' ||
        !/^\/[A-Za-z0-9_-]+\.(mjs|css|html|svg|webp|webmanifest)$/.test(path)
      )
        return json({ error: 'Unknown path' }, 404);
      const file =
        path === '/index.html'
          ? 'index.html'
          : /\.(mjs|css)$/.test(path)
            ? 'src' + path
            : 'public' + path;
      const url = new URL('../../apps/web/' + file, import.meta.url);
      if (file === 'src/vault.mjs') {
        const built = await build({
          entryPoints: [fileURLToPath(url)],
          bundle: true,
          format: 'esm',
          platform: 'browser',
          target: 'es2022',
          write: false,
        });
        res.writeHead(200, { 'Content-Type': types.mjs });
        res.end(built.outputFiles[0].text);
        return;
      }
      const bytes = await readFile(url);
      res.writeHead(200, { 'Content-Type': types[path.split('.').pop()] });
      res.end(bytes);
    } catch (e) {
      json({ error: e.code === 'ENOENT' ? 'File not found' : e.message }, 400);
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  console.log(label + ' · ' + mode + ' · http://127.0.0.1:' + server.address().port);
  server.on('close',()=>client.close())
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.umask(0o077);
  const env = process.env;
  await serve({
    client: new Client(
      env.FREECORD_HOME || join(homedir(), '.freecord', 'v2'),
      Number(env.FREENET_PORT || 7509),
    ),
    port: Number(env.PORT || 8788),
    ice: JSON.parse(env.FREECORD_ICE || '[]'),
  });
}
