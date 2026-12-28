import { defaults, pack } from '../app/model.mjs';
import { Client } from '../lib/client.mjs';
import { join } from 'node:path';
export async function seed(home, port) {
  const people = ['Kai', 'Mira', 'Atlas', 'Nova', 'Sora', 'Jules'];
  const profiles = people.map((_, i) => new Client(join(home, 'p' + i), port));
  const [owner, b] = profiles;
  if ((await owner.rooms()).length) return profiles;
  console.log('Creating local sample communities on the isolated peer…');
  const { room } = await owner.call('create', { name: 'Orbit Studio', nick: people[0] });
  const ids = [];
  for (const [i, r] of profiles.entries()) {
    if (i)
      await r.call('accept', { code: (await owner.call('invite', { room })).code, nick: people[i] });
    ids.push((await r.rooms()).find(x=>x.owner_key===room).self_member_id);
  }
  const send = (who, o) => profiles[who].call('send', { room, text: pack(o) });
  const post = (who, text, extra = {}) => send(who, { k: 'post', text, c: 'general', ...extra });
  const space = {
    ...defaults(),
    name: 'Orbit Studio',
    v: 1,
    log: 'Opened Orbit Studio',
    rules: 'Share your own work, credit collaborators and keep feedback constructive.',
    channels: [
      {
        id: 'news',
        type: 'announcement',
        group: 'Studio',
        name: 'announcements',
        topic: 'Updates and community news',
      },
      { id: 'events', type: 'text', group: 'Studio', name: 'events', topic: 'Upcoming sessions' },
      { ...defaults().channels[0], topic: 'Daily chat, ideas and everything in between' },
      {
        id: 'showcase',
        type: 'forum',
        group: 'Community',
        name: 'showcase',
        topic: 'Post your projects and collect feedback',
      },
      {
        id: 'design',
        type: 'text',
        group: 'Community',
        name: 'design-lab',
        topic: 'Design critiques and work in progress',
      },
      { id: 'music', type: 'text', group: 'Community', name: 'music', topic: 'Listening room' },
      defaults().channels[1],
      {
        id: 'stage',
        type: 'stage',
        group: 'Voice channels',
        name: 'Studio stage',
        topic: 'Talks and interviews',
      },
    ],
    roles: [
      { id: 'design', name: 'Designers', color: '#c2a2ff' },
      { id: 'dev', name: 'Developers', color: '#6ad6c1' },
    ],
    assign: { [ids[1]]: 'design', [ids[2]]: 'dev', [ids[3]]: 'design', [ids[4]]: 'dev' },
  };
  await send(0, space);
  for (const [i, bio] of [
    'Building Freecord',
    'Illustration & motion',
    'Rust enthusiast',
    'Making tiny worlds',
    'Creative coding',
    'Collecting sounds',
  ].entries())
    await send(i, { k: 'profile', bio, status: 'Available', avatar: i });
  const a = await post(
    0,
    'Welcome to **Orbit Studio**! Share a sketch in #showcase or join us in the Lounge.',
    { c: 'news' },
  );
  await send(0, { ...space, v: 2, pins: [a.message_id], log: 'Pinned the welcome message' });
  await post(3, 'What are you all working on today? 👀');
  const art = await post(
    1,
    'Just finished the sky for our next scene. What do you think of the colors?',
    { art: true },
  );
  for (const i of [0, 2, 3, 4, 5])
    await profiles[i].call('react', { room, id: art.message_id, emoji: i < 4 ? '🔥' : '💜' });
  await profiles[2].call('reply', {
    room,
    id: art.message_id,
    text: pack({
      k: 'post',
      c: 'general',
      text: 'The little silhouettes make it feel huge. Love that sunset!',
    }),
  });
  await post(0, 'Let’s try it as the backdrop for our next jam ✨');
  await post(3, 'When should we meet for the next critique?', {
    c: 'design',
    options: ['Friday', 'Saturday', 'Sunday'],
  });
  await post(1, 'Twilight study', { c: 'showcase', art: true });
  await post(0, 'Friday art jam', {
    c: 'events',
    event: Date.now() + 86400000,
    options: ['Going', 'Maybe', 'Can’t go'],
  });
  await post(5, 'Any recommendations for a late-night coding playlist?', { c: 'music' });
  await b.call('dm', { room, target: ids[0], text: 'Want to join the next sketch session?' });
  await b.call('dm', { room, target: ids[0], text: pack({ k: 'friend', add: true }) });
  for (const name of ['Dev Garden', 'Night Shift']) {
    const { room: r } = await owner.call('create', { nick: 'Kai', name });
    await owner.call('send', {
      room: r,
      text: 'Welcome to ' + name + '! Invite a friend to get started.',
    });
  }
  return profiles;
}
