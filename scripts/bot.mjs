import { join } from 'node:path';
import { homedir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '../lib/client.mjs';
import { Bot, webhook } from '../lib/integrations.mjs';
process.umask(0o077);
const e = process.env;
const client = new Client(
  e.FREECORD_BOT_HOME || join(homedir(), '.freecord', 'bot'),
  Number(e.FREENET_PORT || 7509),
);
if (e.FREECORD_BOT_INVITE) {
  const r = await client.call('accept', {
    code: e.FREECORD_BOT_INVITE,
    nick: e.FREECORD_BOT_NAME || 'Orbit Bot',
  });
  console.log('Joined room', r.room);
} else {
  const [room, channel = 'general'] = process.argv.slice(2);
  if (!room) throw Error('Provide the full room key and optional channel ID.');
  const bot = new Bot(client, room);
  if (e.FREECORD_HOOK_TOKEN) {
    const hook = await webhook({
      bot,
      channel,
      token: e.FREECORD_HOOK_TOKEN,
      port: Number(e.HOOK_PORT || 8798),
    });
    console.log('Local webhook listening on port', hook.address().port);
  } else {
    bot
      .on('ping', () => 'Pong!')
      .on('rules', ({ state }) => state.space.rules || 'No community rules set.')
      .on('roster', ({ state }) => state.members.length + ' members in this community.');
    await bot.poll();
    console.log('Listening for /ping, /rules and /roster');
    for (;;) {
      await sleep(3000);
      try {
        await bot.poll();
      } catch (e) {
        console.error(e.message);
      }
    }
  }
}
