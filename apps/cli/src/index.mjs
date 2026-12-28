#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@freecord/sdk';
import { pack } from '@freecord/web/model';

const HELP = `Usage: node apps/cli/src/index.mjs [--server URL | --native] <command> [args]

Connect to a running Freecord server over its loopback API, or use the local
Freenet peer directly when no server is listening. Output is JSON.

Global options (before the command):
  --server URL   Freecord server base (default http://127.0.0.1:$PORT or 8788)
  --native       Always use Client directly; requires FREECORD_HOME/FREENET_PORT

Commands:
  rooms
  create <name> --nick <nick> [--public]
  invite <room>
  accept <code> --nick <nick>
  lookup <owner-key>
  apply <owner-key> --nick <nick> --note <text>
  claim <receipt>
  snapshot <room>
  send <room> <text...> [--channel <id>] [--reply <id>] [--art]
       [--options a,b,c] [--event <time>] [--deadline <time>]
  edit <room> <id> <text...>
  delete <room> <id>
  react <room> <id> <emoji>
  unreact <room> <id> <emoji>
  vote <room> <id> <option-index>
  dm <room> <target-key> <text...>
  nick <room> <nick...>
  leave <room>
  call <op> [json-params]

Use -- before positional text that begins with a known flag name.`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseFlags(args, valueFlags = [], boolFlags = []) {
  const opts = {},
    pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      pos.push(...args.slice(i + 1));
      break;
    }
    const eq = a.indexOf('=');
    const name = eq < 0 ? a : a.slice(0, eq);
    if (boolFlags.includes(name)) {
      if (eq >= 0) throw Error('Flag takes no value: ' + name);
      opts[name.slice(2)] = true;
    } else if (valueFlags.includes(name)) {
      const value = eq >= 0 ? a.slice(eq + 1) : args[++i];
      if (value === undefined) throw Error('Missing value for ' + name);
      opts[name.slice(2)] = value;
    } else pos.push(a);
  }
  return { opts, pos };
}

function need(pos, count, usage) {
  if (pos.length < count) throw Error('Usage: ' + usage);
}

function time(value, flag) {
  const ms = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
  if (!Number.isFinite(ms)) throw Error('Invalid ' + flag + ' time: ' + value);
  return ms;
}

function loopback(base) {
  const url = new URL(base);
  if (
    !/^https?:$/.test(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  )
    throw Error('Freecord server URL must be loopback');
  return url;
}

async function connect(server, native) {
  if (!native) {
    const base = server || `http://127.0.0.1:${process.env.PORT || 8788}`;
    try {
      const url = loopback(base);
      const res = await fetch(new URL('/session', url), { signal: AbortSignal.timeout(1500) });
      if (!res.ok) throw Error(`Freecord server ${base} responded ${res.status}`);
      const { token } = await res.json();
      return {
        async call(op, p = {}) {
          const r = await fetch(new URL('/api', url), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-freecord': token },
            body: JSON.stringify({ op, ...p }),
          });
          const out = await r.json();
          if (!r.ok) throw Error(out.error);
          return out;
        },
        close() {},
      };
    } catch (e) {
      if (server || e.cause?.code !== 'ECONNREFUSED') throw e;
    }
  }
  process.umask(0o077);
  const client = new Client(
    process.env.FREECORD_HOME || join(homedir(), '.freecord', 'v2'),
    Number(process.env.FREENET_PORT || 7509),
  );
  return { call: (op, p = {}) => client.call(op, p), close: () => client.close() };
}

async function run(call, cmd, rest) {
  switch (cmd) {
    case 'rooms':
      return call('rooms');
    case 'create': {
      const { opts, pos } = parseFlags(rest, ['--nick'], ['--public']);
      need(pos, 1, 'create <name> --nick <nick> [--public]');
      return call('create', { name: pos.join(' '), nick: opts.nick, public: !!opts.public });
    }
    case 'invite': {
      const { pos } = parseFlags(rest);
      need(pos, 1, 'invite <room>');
      return call('invite', { room: pos[0] });
    }
    case 'accept': {
      const { opts, pos } = parseFlags(rest, ['--nick']);
      need(pos, 1, 'accept <code> --nick <nick>');
      return call('accept', { code: pos[0], nick: opts.nick });
    }
    case 'lookup': {
      const { pos } = parseFlags(rest);
      need(pos, 1, 'lookup <owner-key>');
      return call('lookup', { owner: pos[0] });
    }
    case 'apply': {
      const { opts, pos } = parseFlags(rest, ['--nick', '--note']);
      need(pos, 1, 'apply <owner-key> --nick <nick> --note <text>');
      return call('apply', { owner: pos[0], nick: opts.nick, note: opts.note || '' });
    }
    case 'claim': {
      const { pos } = parseFlags(rest);
      need(pos, 1, 'claim <receipt>');
      return call('claim', { receipt: pos[0] });
    }
    case 'snapshot': {
      const { pos } = parseFlags(rest);
      need(pos, 1, 'snapshot <room>');
      return call('snapshot', { room: pos[0] });
    }
    case 'send': {
      const { opts, pos } = parseFlags(
        rest,
        ['--channel', '--reply', '--options', '--event', '--deadline'],
        ['--art'],
      );
      need(pos, 2, 'send <room> <text...> [options]');
      const [room, ...words] = pos;
      const obj = { k: 'post', c: opts.channel || 'general', text: words.join(' ') };
      if (opts.art) obj.art = true;
      if (opts.options !== undefined) {
        const options = opts.options.split(',').map((x) => x.trim()).filter(Boolean);
        if (options.length < 2 || options.length > 10)
          throw Error('--options needs 2 to 10 comma-separated choices');
        obj.options = options;
      }
      if (opts.event !== undefined) obj.event = time(opts.event, '--event');
      if (opts.deadline !== undefined) obj.deadline = time(opts.deadline, '--deadline');
      const text = pack(obj);
      return call(opts.reply ? 'reply' : 'send', {
        room,
        ...(opts.reply ? { id: opts.reply } : {}),
        text,
      });
    }
    case 'edit': {
      const { pos } = parseFlags(rest);
      need(pos, 3, 'edit <room> <id> <text...>');
      const [room, id, ...words] = pos;
      return call('edit', { room, id, text: pack({ k: 'post', c: 'general', text: words.join(' ') }) });
    }
    case 'delete': {
      const { pos } = parseFlags(rest);
      need(pos, 2, 'delete <room> <id>');
      return call('delete', { room: pos[0], id: pos[1] });
    }
    case 'react':
    case 'unreact': {
      const { pos } = parseFlags(rest);
      need(pos, 3, cmd + ' <room> <id> <emoji>');
      return call(cmd, { room: pos[0], id: pos[1], emoji: pos[2] });
    }
    case 'vote': {
      const { pos } = parseFlags(rest);
      need(pos, 3, 'vote <room> <id> <option-index>');
      if (!/^\d+$/.test(pos[2])) throw Error('Invalid option index: ' + pos[2]);
      return call('send', {
        room: pos[0],
        text: pack({ k: 'vote', id: pos[1], option: Number(pos[2]) }),
      });
    }
    case 'dm': {
      const { pos } = parseFlags(rest);
      need(pos, 3, 'dm <room> <target-key> <text...>');
      return call('dm', { room: pos[0], target: pos[1], text: pos.slice(2).join(' ') });
    }
    case 'nick': {
      const { pos } = parseFlags(rest);
      need(pos, 2, 'nick <room> <nick...>');
      return call('nick', { room: pos[0], nick: pos.slice(1).join(' ') });
    }
    case 'leave': {
      const { pos } = parseFlags(rest);
      need(pos, 1, 'leave <room>');
      return call('leave', { room: pos[0] });
    }
    case 'call': {
      const { pos } = parseFlags(rest);
      need(pos, 1, 'call <op> [json-params]');
      const [op, ...json] = pos;
      const params = json.length ? JSON.parse(json.join(' ')) : {};
      if (!params || typeof params !== 'object' || Array.isArray(params))
        throw Error('call params must be a JSON object');
      return call(op, params);
    }
    default:
      throw Error('Unknown command: ' + cmd + ' (try --help)');
  }
}

const argv = process.argv.slice(2);
let server = process.env.FREECORD_URL,
  native = false,
  i = 0;
while (i < argv.length && argv[i].startsWith('-')) {
  const a = argv[i];
  if (a === '--native') {
    native = true;
    i++;
  } else if (a === '--server') {
    server = argv[++i];
    if (!server) fail('--server needs a URL');
    i++;
  } else if (a.startsWith('--server=')) {
    server = a.slice('--server='.length);
    i++;
  } else if (a === '--help' || a === '-h') {
    console.log(HELP);
    process.exit(0);
  } else fail('Unknown option: ' + a + ' (try --help)');
}
const cmd = argv[i++];
const rest = argv.slice(i);
if (!cmd || cmd === 'help') {
  console.log(HELP);
  process.exit(0);
}
let conn;
try {
  conn = await connect(server, native);
  const out = await run(conn.call, cmd, rest);
  console.log(JSON.stringify(out, null, 2));
} catch (e) {
  fail(e.message || String(e));
} finally {
  conn?.close();
}
