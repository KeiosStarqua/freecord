import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pack, build, canPost } from '@freecord/web/model';
import { check } from './client.mjs';

// A dedicated Client profile is strongly recommended. Call poll() serially.
export class Bot {
  constructor(client, room) {
    this.client = client;
    this.room = room;
    this.handlers = new Map();
  }
  on(name, fn) {
    check(/^[a-z0-9-]+$/.test(name) && typeof fn === 'function');
    this.handlers.set(name, fn);
    return this;
  }
  async read() {
    const raw = await this.client.call('snapshot', { room: this.room });
    this.state = build(raw, this.state?.space);
    return this.state;
  }
  async post(c, text, id) {
    const m = this.state || (await this.read());
    const channel = m.space.channels.find((x) => x.id === c);
    check(channel && canPost(m.space, channel, m.self, m.owner), 'Cannot post to this channel');
    check(
      typeof text === 'string' && text.trim() && text.length <= 2000,
      'Expected 1 to 2000 characters',
    );
    const body = pack({ k: 'post', c, text });
    return this.client.call(id ? 'reply' : 'send', { room: this.room, text: body, id });
  }
  async poll() {
    const state = await this.read();
    const seen = this.seen;
    this.seen = new Set(state.posts.map((p) => p.id));
    if (!seen) return;
    for (const post of state.posts) {
      if (
        seen.has(post.id) ||
        post.key === state.self ||
        !state.byKey.has(post.key) ||
        post.edited ||
        post.root
      )
        continue;
      const [name, ...args] = post.text.split(/\s+/);
      if (!name.startsWith('/')) continue;
      const fn = this.handlers.get(name.slice(1));
      if (!fn) continue;
      const result = await fn({ args, post, state });
      if (result) await this.post(post.channel, result, post.id);
    }
  }
}
// Only accepts local, non-browser POSTs into one operator-selected channel.
export async function webhook({ bot, channel, token, port = 8798 }) {
  check(
    typeof token === 'string' && token.length >= 32,
    'Set a strong FREECORD_HOOK_TOKEN of at least 32 characters',
  );
  const expected = Buffer.from('Bearer ' + token);
  let last = 0;
  const server = createServer(async (req, res) => {
    const respond = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };
    const supplied = Buffer.from(req.headers.authorization || '');
    if (
      req.headers.host !== '127.0.0.1:' + server.address().port ||
      req.url !== '/send' ||
      req.method !== 'POST' ||
      req.headers.origin ||
      req.headers['content-type'] !== 'application/json' ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      return respond(403, { error: 'Forbidden' });
    if (Date.now() - last < 1000) return respond(429, { error: 'One message per second' });
    last = Date.now();
    try {
      let text = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        text += chunk;
        check(text.length <= 10000);
      }
      const content = JSON.parse(text).content;
      await bot.read();
      const out = await bot.post(channel, content);
      respond(200, { id: out.message_id });
    } catch {
      respond(400, { error: 'Invalid message or Client unavailable' });
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  return server;
}
