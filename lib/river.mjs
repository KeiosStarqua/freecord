import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const run = promisify(execFile);
export function tool(name) {
  const path = fileURLToPath(new URL('../.bin/' + name, import.meta.url));
  return process.env[name.toUpperCase()] || (existsSync(path) ? path : name);
}

export function check(value, reason = 'Invalid request') {
  if (!value) throw Error(reason);
}
function str(s, max = 80, allowEmpty = false) {
  check(
    typeof s === 'string' &&
      !s.includes('\0') &&
      (allowEmpty || s.trim()) &&
      Buffer.byteLength(s) <= max,
    'Missing, invalid or oversized value (limit ' + max + ' bytes)',
  );
  return s;
}
function key(v) {
  check(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(str(v)), 'Expected a full River verifying key');
  return v;
}
function mid(v) {
  check(/^-?[0-9]{1,20}$/.test(str(v)), 'Invalid message ID');
  return v;
}
function field(s, max = 60) {
  return str(s, max)
    .replace(/[\r\n]/g, ' ')
    .trim();
}
function safeEnv() {
  const env = { ...process.env, RIVERCTL_NO_VERSION_CHECK: '1' };
  for (const k of ['RIVER_SIGNING_KEY', 'RIVER_SIGNING_KEY_FILE', 'RIVERCTL_LOG_FILE', 'RUST_LOG'])
    delete env[k];
  return env;
}
// Arguments never pass through a shell. Only a typed allowlist is exposed to the browser.
export class River {
  constructor(dir, port = 7509) {
    this.dir = resolve(dir);
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    check(Number.isInteger(port) && port > 0 && port <= 65535);
    this.args = [
      '--config-dir',
      this.dir,
      '--node-url',
      'ws://127.0.0.1:' + port + '/v1/contract/command?encodingProtocol=native',
      '--format',
      'json',
      '--no-version-check',
    ];
    this.tail = Promise.resolve();
    this.pending = 0;
    this.known = new Set();
  }
  async cli(...args) {
    let raw;
    try {
      const { stdout, stderr } = await run(tool('riverctl'), [...this.args, ...args], {
        timeout: 35000,
        killSignal: 'SIGKILL',
        env: safeEnv(),
        maxBuffer: 48 * 1024 * 1024,
        windowsHide: true,
      });
      raw = stdout;
      if (stderr.includes('could not verify'))
        this.warning = 'River could not check the current contract generation.';
    } catch (e) {
      if (e.code === 'ENOENT')
        throw Error('riverctl missing. Run scripts/setup-linux.sh or set RIVERCTL.');
      if (e.killed) throw Error('River timed out. Refresh before retrying the operation.');
      const msg = e.stderr
        ?.split('\n')
        .filter((x) => x && !x.startsWith('warning:'))
        .join(' ')
        .slice(0, 400);
      if (/connection refused|connect to WebSocket/i.test(msg))
        throw Error('Cannot reach your Freenet peer. Start Freenet or run the local lab.');
      throw Error(msg || 'riverctl failed (' + e.code + ')');
    }
    let result;
    try {
      result = JSON.parse(raw);
    } catch {
      throw Error('Unexpected riverctl output. Check your CLI version.');
    }
    check(
      result?.success !== false && (!result?.status || result.status === 'success'),
      'River rejected the operation',
    );
    return result;
  }
  // riverctl can rewrite local identity storage even on reads. Serialize per profile.
  call(op, p = {}) {
    if (this.pending >= 20) return Promise.reject(Error('Too many pending operations.'));
    this.pending++;
    const task = this.tail.then(() => this.dispatch(op, p)).finally(() => this.pending--);
    this.tail = task.catch(() => {});
    return task;
  }
  async rooms() {
    const list = await this.cli('room', 'list');
    this.known = new Set(list.map((x) => x.owner_key));
    return list;
  }
  async dispatch(op, p) {
    const cli = this.cli.bind(this);
    if (op === 'rooms') return this.rooms();
    if (op === 'create') {
      const r = await cli(
        'room',
        'create',
        '--name=' + field(p.name, 90),
        '--nickname=' + field(p.nick),
        ...(p.public === true ? [] : ['--private']),
      );
      const room = key(r.owner_key);
      this.known.add(room);
      // A config failure must not cause a duplicate create on retry.
      try {
        await cli('room', 'config', room, '--max-messages', '500', '--max-message-size', '64000');
      } catch (e) {
        return { room, warning: 'Created with default limits. ' + e.message };
      }
      return { room };
    }
    if (op === 'accept') {
      const r = await cli(
        'invite',
        'accept',
        '--nickname=' + field(p.nick),
        '--',
        str(p.code, 20000).trim(),
      );
      const room = key(r.room_owner_key);
      this.known.add(room);
      return { room };
    }
    const r = key(p.room);
    if (!this.known.has(r)) await this.rooms();
    check(this.known.has(r), 'Unknown room for this profile.');
    const msg = () => str(p.text, 62000);
    switch (op) {
      case 'snapshot': {
        const me = await cli('identity', 'whoami', r);
        const members = await cli('member', 'list', r);
        const config = await cli('debug', 'config', r);
        const messages = await cli('message', 'list', r, '--limit', '1000');
        const inbox = await cli('dm', 'list', r);
        return { me, members, config, messages, inbox, warning: this.warning };
      }
      case 'invite':
        return { code: (await cli('invite', 'create', r)).invitation_code };
      case 'leave': {
        const out = await cli('room', 'leave', r);
        this.known.delete(r);
        return out;
      }
      case 'name':
        return cli('room', 'config', r, '--name=' + field(p.name, 90));
      case 'limits': {
        check(Number.isInteger(p.size) && p.size >= 1000 && p.size <= 64000);
        check(Number.isInteger(p.history) && p.history >= 50 && p.history <= 1000);
        return cli(
          'room',
          'config',
          r,
          '--max-messages',
          String(p.history),
          '--max-message-size',
          String(p.size),
        );
      }
      case 'nick':
        return cli('member', 'set-nickname', r, '--', field(p.nick));
      case 'send':
        return cli('message', 'send', r, '--', msg());
      case 'reply':
      case 'edit':
        return cli('message', op, r, '--', mid(p.id), msg());
      case 'delete':
        return cli('message', 'delete', r, '--', mid(p.id));
      case 'react':
      case 'unreact':
        return cli('message', op, r, '--', mid(p.id), str(p.emoji, 48));
      case 'deputize':
      case 'revoke-deputy':
      case 'ban':
      case 'sponsor':
        return cli('member', op, r, key(p.target));
      case 'bans':
        return cli('debug', 'bans', r);
      case 'dm':
        return cli('dm', 'send', r, key(p.target), '--', msg());
      case 'purge':
        check(/^[a-f0-9]{32}$/.test(str(p.id)));
        return cli('dm', 'purge', r, p.id);
      case 'dm-invite':
        check(this.known.has(key(p.other)));
        return cli('dm', 'invite', r, key(p.target), '--room', p.other);
      case 'dm-accept': {
        const list = await cli('member', 'list', r);
        const short = list.find((x) => x.verifying_key === key(p.target))?.member_id;
        check(short && list.filter((x) => x.member_id === short).length === 1);
        if (p.other) check(/^[a-zA-Z0-9]{8}$/.test(str(p.other)));
        return cli(
          'dm',
          'accept',
          r,
          '--from',
          short,
          '--nickname=' + field(p.nick),
          ...(p.other ? ['--room', p.other] : []),
        );
      }
      default:
        throw Error('Unknown action');
    }
  }
}
