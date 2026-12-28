import { loopback } from './loopback.mjs';
const stun = await loopback();
import { homedir } from 'node:os';
import { join } from 'node:path';
import { peer } from './peer.mjs';
import { seed } from './seed.mjs';
import { serve } from '@freecord/dev-server';
process.umask(0o077);
const base = process.env.LAB_HOME || join(homedir(), '.freecord', 'lab-v2');
const port = Number(process.env.LAB_PEER_PORT || 17509);
const node = await peer(base, port);
const servers = [];
function close() {
  for (const s of servers) s.close();
  node.kill();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
node.once('exit', () => {
  for (const s of servers) s.close();
});
try {
  const profiles = await seed(base, port);
  for (const i of [0, 1])
    servers.push(
      await serve({
        client: profiles[i],
        ice: stun.ice,
        mode: 'Local lab',
        port: Number(process.env.LAB_PORT || 8790) + i,
        label: ['Kai', 'Mira'][i],
      }),
    );
  console.log('These profiles share a local Freenet peer. Press Ctrl+C to stop.');
} catch (e) {
  close();
  throw e;
}
