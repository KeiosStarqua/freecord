// Two isolated freenet-core network processes. All UDP and HTTP bindings stay on loopback.
import { generateKeyPairSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { Client, tool } from '../lib/client.mjs';
import { pack, build } from '../app/model.mjs';
process.umask(0o077);
const base = mkdtempSync(join(tmpdir(), 'freecord-net-'));
const nodes = [];
const { publicKey, privateKey } = generateKeyPairSync('x25519');
const pair = privateKey.export({ format: 'jwk' });
const pub = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');
const path = join(base, 'test-transport-key');
writeFileSync(path, Buffer.from(pair.d, 'base64url').toString('hex'), { mode: 0o600 });
async function start(i) {
  const home = join(base, 'n' + i),
    port = 19701 + i,
    udp = 35611 + i;
  const args = [
    'network',
    '--skip-load-from-network',
    '--disable-auto-update',
    '--network-address',
    '127.0.0.1',
    '--network-port',
    String(udp),
    '--ws-api-address',
    '127.0.0.1',
    '--ws-api-port',
    String(port),
    '--min-number-of-connections',
    '1',
    '--shutdown-drain-secs',
    '1',
  ];
  if (i === 0)
    args.push(
      '--is-gateway',
      '--public-network-address',
      '127.0.0.1',
      '--public-network-port',
      String(udp),
      '--transport-keypair',
      path,
    );
  else args.push('--gateway', '127.0.0.1:35611,' + pub);
  for (const dir of ['data', 'log', 'config']) {
    mkdirSync(join(home, dir), { recursive: true });
    args.push('--' + dir + '-dir', join(home, dir));
  }
  const node = spawn(tool('freenet'), args, { stdio: ['ignore', 'ignore', 'pipe'] });
  nodes.push(node);
  node.stderr.on('data', (buf) => {
    if (!buf.toString().includes('Graceful shutdown')) process.stderr.write(buf);
  });
  const client = new Client(join(home, 'profile'), port);
  for (let j = 0; j < 40; j++) {
    await sleep(250);
    if (node.exitCode !== null) throw Error('Node startup failed');
    try {
      await client.rooms();
      return client;
    } catch {}
  }
  throw Error('Timed out waiting for network peer');
}
async function until(read) {
  for (let i = 0; i < 15; i++) {
    const result = await read();
    if (result) return result;
    await sleep(1000);
  }
  throw Error('Message did not reach the other peer');
}
try {
  const a = await start(0),
    b = await start(1);
  await sleep(3800);
  console.log('Two network peers started');
  const { room } = await a.call('create', { name: 'Private test', nick: 'Kai' });
  console.log('Private room created on gateway');
  const { code } = await a.call('invite', { room });
  assert.equal((await b.call('accept', { code, nick: 'Mira' })).room, room);
  console.log('✓ A separate peer fetched the contract and accepted its invitation');
  const see = async (client, text) =>
    build(await client.call('snapshot', { room })).posts.find((p) => p.text === text);
  const { message_id } = await b.call('send', {
    room,
    text: pack({ k: 'post', c: 'general', text: 'From second node' }),
  });
  assert.equal((await until(() => see(a, 'From second node'))).id, message_id);
  await a.call('reply', {
    room,
    id: message_id,
    text: pack({ k: 'post', c: 'general', text: 'Gateway reply' }),
  });
  const reply = await until(() => see(b, 'Gateway reply'));
  assert.equal(reply.reply_to.message_id, message_id);
  console.log('✓ Verified a message and reply across distinct node data directories and UDP ports');
} finally {
  await Promise.all(
    nodes.map(async (n) => {
      if (n.exitCode === null && n.signalCode === null) {
        n.kill();
        await once(n, 'exit');
      }
    }),
  );
  rmSync(base, { recursive: true, force: true });
}
