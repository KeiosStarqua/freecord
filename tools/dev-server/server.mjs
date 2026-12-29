import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@freecord/sdk';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));
const webDir = join(root, 'apps', 'web');
const distClient = join(webDir, 'dist', 'client');

const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  webmanifest: 'application/manifest+json',
  wasm: 'application/wasm',
};

let built = null;
let serverEntry = null;
let serverMtime = 0;

async function newestMtime(path) {
  let newest = 0;
  let info;
  try {
    info = await stat(path);
  } catch {
    return 0;
  }
  if (info.isFile()) return info.mtimeMs;
  if (!info.isDirectory()) return 0;
  for (const name of await readdir(path)) {
    if (name === 'node_modules' || name === 'dist' || name === 'dist-container' || name === 'public') continue;
    newest = Math.max(newest, await newestMtime(join(path, name)));
  }
  return newest;
}

async function ensureBuild() {
  if (built) return built;
  built = (async () => {
    const artifacts = [
      join(root, 'apps', 'web', 'dist', 'server', 'server.js'),
      join(root, 'apps', 'web', 'dist', 'client', '_shell.html'),
    ];
    const inputs = [
      join(webDir, 'src'),
      join(webDir, 'styles'),
      join(webDir, 'package.json'),
      join(webDir, 'vite.config.ts'),
      join(root, 'packages', 'transport', 'src'),
      join(root, 'packages', 'contract-artifacts', 'dist', 'freecord.wasm'),
      join(root, 'packages', 'contract-artifacts', 'dist', 'freecord-discover.wasm'),
    ];
    let outputTime = 0;
    for (const path of artifacts) {
      try {
        outputTime = Math.min(
          outputTime || Infinity,
          (await stat(path)).mtimeMs,
        );
      } catch {
        outputTime = 0;
        break;
      }
    }
    let inputTime = 0;
    for (const path of inputs) inputTime = Math.max(inputTime, await newestMtime(path));
    if (!outputTime || inputTime > outputTime) {
      await run('pnpm', ['--filter', '@freecord/web', 'run', 'build'], { cwd: root });
    }
    const serverPath = join(webDir, 'dist', 'server', 'server.js');
    const info = await stat(serverPath);
    if (!serverEntry || serverMtime !== info.mtimeMs) {
      const mod = await import(pathToFileURL(serverPath).href + '?v=' + info.mtimeMs);
      serverEntry = mod.default;
      serverMtime = info.mtimeMs;
    }
    const shell = await readFile(join(distClient, '_shell.html'), 'utf8');
    const hashes = [];
    for (const match of shell.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      hashes.push("'sha256-" + createHash('sha256').update(match[1]).digest('base64') + "'");
    }
    return {
      entry: serverEntry,
      shell: await readFile(join(distClient, '_shell.html')),
      csp:
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; " +
        "script-src 'self' " +
        hashes.join(' ') +
        "; img-src 'self' data: blob:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self'",
    };
  })();
  try {
    return await built;
  } catch (error) {
    built = null;
    throw error;
  }
}

function sendHeaders(res, csp) {
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
}

async function staticFile(dist, pathname) {
  const clean = decodeURIComponent(pathname);
  if (!clean.startsWith('/') || clean.includes('..') || clean.includes('\\')) return null;
  const file = resolve(dist, '.' + clean);
  if (!file.startsWith(resolve(dist) + '/')) return null;
  try {
    const info = await stat(file);
    if (!info.isFile()) return null;
    const ext = file.split('.').pop();
    return { bytes: await readFile(file), type: types[ext] || 'application/octet-stream' };
  } catch {
    return null;
  }
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function forward(req, res, ctx, entry, pathname) {
  const url = 'http://' + req.headers.host + req.url;
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else headers.set(name, value);
  }
  const body = await readBody(req);
  const request = new Request(url, { method: req.method, headers, body });
  const response = await entry.fetch(request, { context: { freecord: ctx } });
  const out = {};
  for (const [name, value] of response.headers) out[name] = value;
  res.writeHead(response.status, out);
  if (!response.body) {
    res.end();
    return;
  }
  const reader = response.body.getReader();
  let closed = false;
  res.on('close', () => {
    if (!closed) reader.cancel().catch(() => {});
  });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
  } catch {
    // Client disconnected while streaming.
  } finally {
    closed = true;
    res.end();
  }
}

export async function serve({ client, port = 8788, mode = 'Peer', ice = [], label = 'Freecord', websiteKey }) {
  const build = await ensureBuild();
  const token = randomBytes(32).toString('hex');
  const profile = createHash('sha256').update(client.dir).digest('hex').slice(0, 16);
  const ctx = { client, token, profile, mode, ice, label, ...(websiteKey ? { websiteKey } : {}) };
  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    sendHeaders(res, build.csp);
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
      const pathname = (req.url || '/').split('?')[0];
      if (pathname === '/api' || pathname === '/session' || pathname === '/changes' || pathname.startsWith('/_serverFn')) {
        return await forward(req, res, ctx, build.entry, pathname);
      }
      if (pathname === '/media/put' || pathname === '/media/get') {
        if (req.method !== 'POST') return json({ error: 'Method not allowed', code: 'INVALID' }, 405);
        const given = req.headers['x-freecord'];
        const okToken =
          typeof given === 'string' &&
          given.length === token.length &&
          timingSafeEqual(Buffer.from(given), Buffer.from(token));
        if (!okToken) return json({ error: 'Reload Freecord to reconnect.', code: 'UNAUTHENTICATED' }, 403);
        if (req.headers['content-type'] !== 'application/json')
          return json({ error: 'JSON required', code: 'INVALID' }, 415);
        const body = await readBody(req);
        if (body.length > 2_000_000) return json({ error: 'Request too large', code: 'TOO_LARGE' }, 413);
        try {
          const payload = JSON.parse(body.toString('utf8'));
          const out =
            pathname === '/media/put' ? await ctx.client.mediaPut(payload) : await ctx.client.mediaGet(payload);
          return json(out);
        } catch (e) {
          return json({ error: e?.message || 'Media request failed', code: e?.code || 'INVALID' }, 400);
        }
      }
      if (req.method !== 'GET') return json({ error: 'Unknown path' }, 404);
      if (pathname === '/' || !/\.[A-Za-z0-9]+$/.test(pathname)) {
        res.writeHead(200, { 'Content-Type': types.html });
        res.end(build.shell);
        return;
      }
      if (req.url.split('?')[0] === '/logo.svg' || req.url.split('?')[0] === '/field.svg') {
        // fall through to static
      }
      if (!/^\/[A-Za-z0-9_./-]+$/.test(pathname) || pathname.includes('..'))
        return json({ error: 'Unknown path' }, 404);
      const file = await staticFile(distClient, pathname);
      if (!file) return json({ error: 'Unknown path' }, 404);
      res.writeHead(200, { 'Content-Type': file.type });
      res.end(file.bytes);
    } catch (e) {
      json({ error: e.code === 'ENOENT' ? 'File not found' : e.message }, 400);
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  console.log(label + ' · ' + mode + ' · http://127.0.0.1:' + server.address().port);
  server.on('close', () => client.close());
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
