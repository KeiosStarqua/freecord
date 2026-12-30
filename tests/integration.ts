import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { peer } from '../tools/lab/peer.mjs';
import { Client } from '@freecord/sdk';
import { Bot, webhook } from '@freecord/sdk/integrations';
import { serve } from '../tools/dev-server/server.mjs';
import { build, defaults, pack } from '@freecord/web/model';
import { pub, secret } from '@freecord/crypto';
// Delivery is asynchronous even when both clients share a loopback peer.
async function waitForPost(read, text) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const state = await read();
    if (state.posts.some(post => post.text === text)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail('Missing post after six seconds: ' + text);
}
const path = mkdtempSync(join(tmpdir(), 'freecord-')),
  port = Number(process.env.TEST_PEER_PORT || 18509);
const node = await peer(path, port),
  servers = [];
async function client(n) {
  const s = await serve({ client: new Client(join(path, n), port), port: 0 });
  servers.push(s);
  const url = 'http://127.0.0.1:' + s.address().port;
  const { token } = await (await fetch(url + '/session')).json();
  assert.equal(
    (await fetch(url + '/session', { headers: { Origin: 'https://unrelated.example' } })).status,
    403,
  );
  assert.equal((await fetch(url + '/api', { method: 'POST' })).status, 403);
  const call = async (op, p = {}) => {
    const r = await fetch(url + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-freecord': token },
      body: JSON.stringify({ op, ...p }),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    return result;
  };
  call.url = url;
  return call;
}
const root = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);
async function cli(...args) {
  const { stdout } = await run(process.execPath, ['apps/cli/src/index.mjs', ...args], {
    cwd: root,
    env: { ...process.env, FREENET_PORT: String(port), FREECORD_HOME: join(path, 'cli-native') },
  });
  return JSON.parse(stdout);
}
try {
  const a = await client('a'),
    b = await client('b');
  const { room, warning } = await a('create', { nick: 'An', name: 'Hội bạn' });
  assert.ok(!warning, warning);
  const act = (client, op, p) => client(op, { room, ...p });
  const snap = async (c) => build(await act(c, 'snapshot'));
  const grant = await act(a, 'invite');
  assert.equal((await b('accept', { ...grant, nick: 'Bình' })).room, room);
  const m = await snap(b);
  assert.equal(m.config.privacy_mode, 'Private');
  assert.equal(m.members.length, 2);
  assert.equal(m.owner, room);
  assert.ok(m.self !== room);
  console.log('✓ HTTP origin, token, private room, signed invitation and two profiles');
  assert.equal((await cli('--server', a.url, 'rooms'))[0].owner_key, room);
  await cli('--server', a.url, 'send', room, 'CLI hello');
  assert.ok(
    (await cli('--server', a.url, 'snapshot', room)).messages.some((x) =>
      x.content.includes('CLI hello'),
    ),
  );
  assert.deepEqual(await cli('--native', 'rooms'), []);
  console.log('✓ CLI over loopback server API and direct native Client');
  const target = m.self;
  const space = { ...defaults(), v: 1, name: 'News' };
  await act(a, 'send', { text: pack(space) });
  const { message_id: id } = await act(a, 'send', { text: '--help ✨' });
  await act(b, 'reply', { id, text: 'Xin chào!' });
  await act(b, 'react', { id, emoji: '🔥' });
  await act(a, 'edit', { id, text: 'Hi' });
  const state = await snap(b);
  assert.equal(state.space.name, 'News');
  assert.equal(state.byMessage.get(id).text, 'Hi');
  assert.equal(state.byMessage.get(id).reactions['🔥'], 1);
  assert.deepEqual(state.byMessage.get(id).reactors['🔥'], [state.self]);
  assert.equal(state.posts.at(-1).reply_to.message_id, id);
  await act(b, 'unreact', { id, emoji: '🔥' });
  await act(a, 'delete', { id });
  assert.equal((await snap(b)).byMessage.has(id), false);
  console.log(
    '✓ Shared layout, send with CLI-like content, edit, reply, react, remove reaction, delete',
  );
  await act(a, 'dm', { target, text: 'Private' });
  let received = (await snap(b)).dms.at(-1);
  assert.equal(received.text, 'Private');
  await act(b, 'purge', { id: received.id });
  assert.equal((await snap(b)).dms.length, 0);
  const group = await a('create', { name: 'Side group', nick: 'An' });
  await act(a, 'dm-invite', { target, other: group.room });
  const invite = (await snap(b)).dms.find((x) => x.invite);
  assert.ok(invite);
  const joined = await act(b, 'dm-accept', {
    target: room,
    other: group.room.slice(0, 8),
    nick: 'Bình',
  });
  assert.equal(joined.room_owner_key, group.room);
  assert.equal((await b('snapshot', { room: group.room })).config.privacy_mode, 'Private');
  console.log('✓ Private group invitation carried in a DM and accepted by recipient');
  await act(b, 'nick', { nick: 'Bee' });
  assert.equal((await snap(a)).byKey.get(target).nickname, 'Bee');
  await act(a, 'deputize', { target });
  assert.ok((await snap(b)).byKey.get(target).deputized_by.length);
  await act(a, 'revoke-deputy', { target });
  assert.equal((await snap(b)).byKey.get(target).deputized_by.length, 0);
  console.log('✓ DM, purge, nickname, delegated moderation and revocation');
  const botClient = new Client(join(path, 'bot'), port);
  const sharedGrant = await act(a, 'invite');
  await botClient.call('accept', { ...sharedGrant, nick: 'Helper' });
  const twinClient = new Client(join(path, 'twin'), port);
  await twinClient.call('accept', { ...sharedGrant, nick: 'Helper' });
  assert.notEqual(pub(botClient.users[room].seed), pub(twinClient.users[room].seed));
  await twinClient.call('send', { room, text: 'Second identity' });
  const sharedSnap = await snap(a);
  assert.equal(sharedSnap.members.filter((x) => x.nickname === 'Helper').length, 2);
  assert.ok(sharedSnap.posts.some((x) => x.text === 'Second identity'));
  console.log('✓ Reusing one invite creates a distinct member identity per acceptance');
  const bot = new Bot(botClient, room).on('ping', () => 'Pong!');
  await bot.poll();
  await act(a, 'send', { text: '/ping' });
  await waitForPost(() => bot.read(), '/ping');
  await bot.poll();
  await waitForPost(() => snap(a), 'Pong!');
  const token = 'local-integration-test-only-token';
  const hook = await webhook({ bot, channel: 'general', token, port: 0 });
  servers.push(hook);
  const post = (auth) =>
    fetch('http://127.0.0.1:' + hook.address().port + '/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth },
      body: JSON.stringify({ content: 'Build complete' }),
    });
  assert.equal((await post('wrong')).status, 403);
  assert.equal((await post(token)).status, 200);
  await waitForPost(() => snap(b), 'Build complete');
  console.log('✓ Bot slash reply and local webhook with token validation');
  const g1 = await client('g1'),
    g2 = await client('g2');
  await g1('create', { nick: 'Gia', name: 'Left' });
  await g2('create', { nick: 'Huy', name: 'Right' });
  const g1Self = (await g1('g-init', { nick: 'Gia' })).self.key,
    g2Self = (await g2('g-init', { nick: 'Huy' })).self.key;
  assert.notEqual(g1Self, g2Self);
  await g2('g-presence', { status: 'Online' });
  assert.equal((await g1('g-lookup', { key: g2Self })).profile.display_name, 'Huy');
  await g1('g-profile', { bio: 'hello' });
  await g1('g-contact', { peer: g2Self, state: 'requested', label: 'Huy' });
  const waitGlobal = async (call, check, what) => {
    for (let i = 0; i < 80; i++) {
      const s = await call('g-snapshot');
      if (check(s)) return s;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail('Missing global state: ' + what);
  };
  await waitGlobal(g2, (s) => s.requests.incoming.includes(g1Self), 'request');
  await g2('g-contact', { peer: g1Self, state: 'friend' });
  const friends = await waitGlobal(
    g1,
    (s) => s.contacts.some((x) => x.peer === g2Self && x.state === 'friend'),
    'friendship',
  );
  assert.equal(friends.profile.display_name, 'Gia');
  assert.equal(friends.profile.bio, 'hello');
  assert.equal(friends.contacts.find((x) => x.peer === g2Self)?.online, true);
  assert.equal(friends.contacts.find((x) => x.peer === g1Self), undefined);
  assert.deepEqual(friends.requests, { incoming: [], outgoing: [] });
  await g1('g-send', { to: g2Self, text: 'Cross-community hi' });
  await g2('g-send', { to: g1Self, text: 'Reply from right' });
  const right = await waitGlobal(
    g2,
    (s) => s.conversations.find((x) => x.peer === g1Self)?.messages.length === 2,
    'incoming DM and sent copy',
  );
  const rconv = right.conversations.find((x) => x.peer === g1Self);
  assert.equal(rconv.messages[0].text, 'Cross-community hi');
  assert.equal(rconv.messages[0].dir, 'in');
  assert.equal(rconv.messages[1].text, 'Reply from right');
  assert.equal(rconv.messages[1].dir, 'out');
  assert.equal(rconv.last, 'Reply from right');
  const left = await waitGlobal(
    g1,
    (s) => s.conversations.find((x) => x.peer === g2Self)?.messages.length === 2,
    'outgoing copy and reply',
  );
  const lmsgs = left.conversations.find((x) => x.peer === g2Self).messages;
  assert.equal(lmsgs[0].dir, 'out');
  assert.equal(lmsgs[0].text, 'Cross-community hi');
  assert.equal(lmsgs[1].dir, 'in');
  assert.equal(lmsgs[1].text, 'Reply from right');
  const readAt = Date.parse(rconv.messages[0].t) + 1;
  await assert.rejects(() => g2('g-mark-read', { peer: 'bad', at: readAt }));
  assert.equal((await g2('g-mark-read', { peer: g1Self, at: readAt })).at, readAt);
  const readHome = await g2('g-snapshot');
  assert.equal(readHome.read[g1Self], readAt);
  await g1('g-contact', { peer: g2Self, state: 'blocked' });
  await assert.rejects(() => g1('g-send', { to: g2Self, text: 'Nope' }));
  console.log('✓ Global identity, friend request/accept, cross-community DM and block');
  const bGlobal = await b('g-init', { nick: 'Bình' });
  assert.equal((await snap(a)).members.find((m) => m.verifying_key === target).uid, bGlobal.self.key);
  console.log('✓ Verified room member link exposes the global identity key');
  // A container join writes the member link before the vault exists; once the
  // vault takes over the session global key, snapshot re-signs the member link.
  const c = new Client(join(path, 'c'), port);
  await c.call('accept', { ...(await act(a, 'invite')), nick: 'Cúc' });
  await c.createAutoVault(secret());
  await c.call('g-init', {});
  const newUid = pub(c.vaultCtx.seed);
  const fixedMember = (await c.call('snapshot', { room })).members.find(
    (m) => m.verifying_key === pub(c.users[room].seed),
  );
  assert.equal(fixedMember.uid, newUid);
  assert.equal(
    (await snap(a)).members.find((m) => m.verifying_key === fixedMember.verifying_key).uid,
    newUid,
  );
  console.log('✓ Stale room member link is re-signed after the identity vault takes over');
  // Sending to a community member who has not opened global Home yet uses the
  // shared room's dm scope (like River), so it works before their mailbox exists.
  const sClient = new Client(join(path, 's'), port);
  const tClient = new Client(join(path, 't'), port);
  const sId = (await sClient.call('g-init', { nick: 'Sender' })).self.key;
  const { room: fallbackRoom } = await sClient.call('create', { nick: 'Sender', name: 'Fallback DM' });
  const fallbackInvite = await sClient.call('invite', { room: fallbackRoom });
  await tClient.call('accept', { code: fallbackInvite.code, nick: 'Target' });
  const targetMember = (await sClient.call('snapshot', { room: fallbackRoom })).members.find(
    (m) => m.nickname === 'Target',
  );
  assert.ok(targetMember.uid);
  const fallbackId = await sClient.call('g-send', { to: targetMember.uid, text: 'Before you open' });
  assert.equal(fallbackId.ok, true);
  const sHome = await sClient.call('g-snapshot');
  const sConv = sHome.conversations.find((x) => x.peer === targetMember.uid);
  assert.equal(sConv?.messages.at(-1)?.text, 'Before you open');
  assert.equal(sConv?.messages.at(-1)?.dir, 'out');
  const tHome = await tClient.call('g-snapshot');
  const tConv = tHome.conversations.find((x) => x.peer === sId);
  assert.equal(tConv?.messages.at(-1)?.text, 'Before you open');
  assert.equal(tConv?.messages.at(-1)?.dir, 'in');
  console.log('✓ Global DM reaches a community member before their mailbox exists');
  await assert.rejects(() => act(b, 'name', { name: 'Unauthorized' }));
  await assert.rejects(() => act(b, 'ban', { target: 'short' }));
  await assert.rejects(() => act(a, 'exec', {}));
  await act(a, 'ban', { target });
  assert.ok((await act(a, 'bans')).length);
  console.log('✓ Owner checks, invalid requests and contract-backed ban');
} finally {
  for (const s of servers) s.close();
  node.kill();
  if (node.exitCode === null && node.signalCode === null) await once(node, 'exit');
  rmSync(path, { recursive: true, force: true });
}
