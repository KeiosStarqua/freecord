import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { tool, Client } from '../lib/client.mjs';
export async function peer(home, port) {
  const args = [
    'local',
    '--ws-api-address',
    '127.0.0.1',
    '--ws-api-port',
    String(port),
    '--disable-auto-update',
  ];
  for (const folder of ['config', 'data', 'log']) {
    const path = join(home, folder);
    mkdirSync(path, { recursive: true, mode: 0o700 });
    args.push('--' + folder + '-dir', path);
  }
  const node = spawn(tool('freenet'), args, { stdio: ['ignore', 'ignore', 'inherit'] });
  let failure;
  node.on('error', (e) => (failure = e));
  const check = new Client(join(home, 'ready'), port);
  try {
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      if (failure) throw failure;
      if (node.exitCode !== null) throw Error('Freenet exited. Is the lab port occupied?');
      try {
        await check.net.open();check.close();
        return node;
      } catch (e) {
        if (!e.message.includes('Cannot reach')) throw e;
      }
    }
    throw Error('Freenet did not start');
  } catch (e) {
    node.kill();
    throw e;
  }
}
