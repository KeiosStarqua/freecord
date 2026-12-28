import { spec, assert } from './harness.mjs';
import { build, pack } from '@freecord/web/model';
import * as H from './40-helpers.mjs';

async function ensureDmMode(p) {
  if (!(await p.locator('#side [data-act="friends"]').count())) {
    await p.locator('.shorts [data-act="dm-list"]').click();
  }
  await p.locator('#side [data-act="friends"]').waitFor();
}

async function openDm(p, key) {
  await ensureDmMode(p);
  await p.locator('#side [data-act="dm"][data-id="' + key + '"]').click();
  await H.poll(async () => (await p.locator('#top h2').innerText()).trim() !== '', 'dm open');
}

async function ensureChannels(p, channelId = 'general') {
  if (await p.locator('#side [data-act="friends"]').count()) {
    await p.locator('.shorts [data-act="dm-list"]').click();
  }
  await H.selectChannel(p, channelId);
}

async function friendLabel(p, key) {
  await H.openPerson(p, key);
  const text = (await H.modal(p).locator('[data-act="friend"]').innerText()).trim();
  await H.closeModal(p);
  return text;
}

async function waitFriendLabel(p, key, expected) {
  await H.poll(async () => (await friendLabel(p, key)) === expected, 'friend label ' + expected, {
    interval: 300,
  });
}

async function friendsLabels(p) {
  await ensureDmMode(p);
  await p.locator('#side [data-act="friends"]').click();
  await H.waitModalOpen(p);
  await H.poll(async () => (await p.locator('#modal h2').innerText()) === 'Friends & requests', 'friends dialog');
  const labels = await p.locator('#modal .form > div').evaluate((root) => {
    const out = {};
    for (const el of root.children) {
      if (!el.classList.contains('person')) continue;
      const button = el.querySelector('button.name[data-id]');
      const next = el.nextElementSibling;
      out[button.dataset.id] = next && next.tagName === 'SMALL' ? next.textContent.trim() : '';
    }
    return out;
  });
  await H.closeModal(p);
  return labels;
}

await spec('dm friends', async (lab) => {
  const { keys } = await H.context(lab);
  const { page: kai } = await lab.open(0);
  const { page: mira } = await lab.open(1);
  const [kaiK, miraK, atlasK, novaK, soraK, julesK] = keys;

  // DM directory lists every other member; seeded Mira DM plus friend signal hidden from DM list.
  await ensureDmMode(kai);
  const listed = await kai
    .locator('#side [data-act="dm"]')
    .evaluateAll((els) => els.map((e) => e.dataset.id));
  assert.deepEqual([...listed].sort(), [miraK, atlasK, novaK, soraK, julesK].sort());
  await openDm(kai, miraK);
  assert.equal((await kai.locator('#top h2').innerText()).trim(), 'Mira');
  assert.equal(await kai.locator('#draft').getAttribute('placeholder'), 'Message @Mira');
  await H.waitChat(kai, 'Want to join the next sketch session?');
  assert.ok(!(await H.chatText(kai)).includes('"k":"friend"'));
  lab.step('DM list shows members, opens seeded conversation with Mira');

  // Two-way DM delivers live to the other member.
  await H.sendChat(kai, 'comet secret 1');
  await openDm(mira, kaiK);
  await H.waitChat(mira, 'comet secret 1');
  await H.sendChat(mira, 'lunar reply 2');
  await H.poll(() => H.hasChat(kai, 'lunar reply 2'), 'live reply to Kai');
  lab.step('DM messages round-trip between both members');

  // Public post is not a DM and vice versa.
  await ensureChannels(kai);
  await H.sendChat(kai, 'public post 3');
  await ensureChannels(mira);
  await H.waitChat(mira, 'public post 3');
  await openDm(mira, kaiK);
  await H.waitChat(mira, 'comet secret 1');
  assert.ok(!(await H.chatText(mira)).includes('public post 3'));
  await openDm(kai, miraK);
  await H.poll(async () => (await kai.locator('#top h2').innerText()).trim() === 'Mira', 'back to DM');
  await H.waitChat(kai, 'lunar reply 2');
  assert.ok(!(await H.chatText(kai)).includes('public post 3'));
  lab.step('public channel posts never appear as DMs');

  // Person dialog "Direct message" action jumps into the DM.
  await ensureChannels(kai);
  await H.openPerson(kai, miraK);
  await H.modal(kai).locator('[data-act="dm"]').click();
  await H.poll(async () => (await kai.locator('#top h2').innerText()).trim() === 'Mira', 'person dm jump');
  await H.waitChat(kai, 'comet secret 1');

  // Reload keeps the open DM and history.
  await H.reload(kai);
  await H.poll(async () => (await kai.locator('#top h2').innerText()).trim() === 'Mira', 'restored DM after reload');
  await H.waitChat(kai, 'comet secret 1');
  await H.waitChat(kai, 'lunar reply 2');
  assert.equal(await kai.locator('#side [data-act="friends"]').count(), 1);
  lab.step('reload restores the open DM and its history');

  // Friends: seeded Mira -> Kai request.
  await ensureDmMode(kai);
  const before = await friendsLabels(kai);
  assert.equal(before[miraK], 'Received request');
  for (const k of [atlasK, novaK, soraK, julesK]) assert.equal(before[k], 'Community member');
  assert.equal((await friendsLabels(mira))[kaiK], 'Request sent');

  await waitFriendLabel(kai, miraK, 'Accept friend request');
  await H.openPerson(kai, miraK);
  await H.modal(kai).locator('[data-act="friend"]').click();
  await H.waitModalClosed(kai);
  await waitFriendLabel(kai, miraK, 'Withdraw friendship');
  await H.poll(async () => (await friendsLabels(kai))[miraK] === 'Friends', 'Kai sees Friends');
  await H.reload(mira);
  await H.poll(async () => (await friendsLabels(mira))[kaiK] === 'Friends', 'Mira sees Friends');
  await H.reload(kai);
  await H.poll(async () => (await friendsLabels(kai))[miraK] === 'Friends', 'Friends persist after reload');
  lab.step('friend request sent by Mira is accepted by Kai and persists');

  // New request Kai -> Jules, accepted by Jules.
  await waitFriendLabel(kai, julesK, 'Send friend request');
  await H.openPerson(kai, julesK);
  await H.modal(kai).locator('[data-act="friend"]').click();
  await H.waitModalClosed(kai);
  await waitFriendLabel(kai, julesK, 'Withdraw friendship');
  await H.poll(async () => (await friendsLabels(kai))[julesK] === 'Request sent', 'request sent label');
  const { page: jules } = await lab.open(5);
  await waitFriendLabel(jules, kaiK, 'Accept friend request');
  await H.openPerson(jules, kaiK);
  await H.modal(jules).locator('[data-act="friend"]').click();
  await H.waitModalClosed(jules);
  await waitFriendLabel(jules, kaiK, 'Withdraw friendship');
  await H.poll(async () => (await friendsLabels(kai))[julesK] === 'Friends', 'Kai sees Jules Friends');
  await H.poll(async () => (await friendsLabels(jules))[kaiK] === 'Friends', 'Jules sees Kai Friends');
  await H.reload(kai);
  await H.poll(async () => (await friendsLabels(kai))[julesK] === 'Friends', 'Jules friendship persists');
  lab.step('send/accept friend flow works for a new pair');

  // Withdraw an outgoing request: Sora never accepts it.
  await waitFriendLabel(kai, soraK, 'Send friend request');
  await H.openPerson(kai, soraK);
  await H.modal(kai).locator('[data-act="friend"]').click();
  await H.waitModalClosed(kai);
  await waitFriendLabel(kai, soraK, 'Withdraw friendship');
  const { page: sora } = await lab.open(4);
  await waitFriendLabel(sora, kaiK, 'Accept friend request');
  await H.openPerson(kai, soraK);
  await H.modal(kai).locator('[data-act="friend"]').click();
  await H.waitModalClosed(kai);
  await waitFriendLabel(kai, soraK, 'Send friend request');
  await H.reload(sora);
  await H.poll(async () => (await friendLabel(sora, kaiK)) === 'Send friend request', 'Sora request withdrawn');
  assert.equal((await friendsLabels(sora))[kaiK], 'Community member');
  lab.step('withdrawing an outgoing request clears it for both sides');

  // Block is local to the blocker, hides channel posts and DMs, blocks opening DM.
  await openDm(kai, miraK);
  await H.waitChat(kai, 'Want to join the next sketch session?');
  await H.openPerson(kai, miraK);
  assert.equal((await H.modal(kai).locator('[data-act="block"]').innerText()).trim(), 'Block locally');
  await H.modal(kai).locator('[data-act="block"]').click();
  await H.waitModalClosed(kai);
  await H.waitNoChat(kai, 'Want to join the next sketch session?');
  await ensureChannels(kai);
  await H.waitNoChat(kai, 'Just finished the sky for our next scene.');
  await H.waitChat(kai, 'public post 3');
  // Mira is unaffected and can post publicly while blocked.
  await ensureChannels(mira);
  assert.ok(await H.hasChat(mira, 'Just finished the sky for our next scene.'));
  await H.sendChat(mira, 'post while blocked 4');
  await ensureDmMode(kai);
  await kai.locator('#side [data-act="dm"][data-id="' + miraK + '"]').click();
  await H.waitNotice(kai, /Unblock the member to chat\./);
  await H.reload(kai);
  await H.poll(async () => !(await kai.locator('#side [data-act="friends"]').count()), 'general after reload');
  assert.ok(!(await H.hasChat(kai, 'Just finished the sky for our next scene.')));
  assert.ok(!(await H.hasChat(kai, 'post while blocked 4')));
  assert.ok(await H.hasChat(kai, 'public post 3'));
  await H.openPerson(kai, miraK);
  assert.equal((await H.modal(kai).locator('[data-act="block"]').innerText()).trim(), 'Unblock');
  await H.modal(kai).locator('[data-act="block"]').click();
  await H.waitModalClosed(kai);
  await H.waitChat(kai, 'Just finished the sky for our next scene.');
  await H.poll(() => H.hasChat(kai, 'post while blocked 4'), 'Mira posts return after unblock');
  await openDm(kai, miraK);
  await H.waitChat(kai, 'Want to join the next sketch session?');
  await H.reload(kai);
  await H.waitChat(kai, 'Want to join the next sketch session?');
  await H.openPerson(kai, miraK);
  assert.equal((await H.modal(kai).locator('[data-act="block"]').innerText()).trim(), 'Block locally');
  await H.closeModal(kai);
  await ensureChannels(kai);
  await H.waitChat(kai, 'Just finished the sky for our next scene.');
  lab.step('block hides only for blocker, survives reload, unblock restores');

  // Purge incoming DM hides only for the receiver; outgoing own DM has no purge action.
  await openDm(kai, miraK);
  await H.waitChat(kai, 'Want to join the next sketch session?');
  await H.openPostMenu(kai, 'comet secret 1');
  assert.equal(await H.modal(kai).locator('[data-act="purge"]').count(), 0);
  await H.closeModal(kai);
  await H.openPostMenu(kai, 'Want to join the next sketch session?');
  const purge = H.modal(kai).locator('[data-act="purge"]');
  assert.equal((await purge.innerText()).trim(), 'Purge incoming DM');
  await purge.click();
  await H.waitModalOpen(kai);
  await H.poll(async () => (await H.modalTitle(kai)) === 'Remove message', 'purge confirm');
  await H.submitAndClose(kai);
  await H.waitNoChat(kai, 'Want to join the next sketch session?');
  await H.waitChat(kai, 'comet secret 1');
  await H.reload(kai);
  await H.waitNoChat(kai, 'Want to join the next sketch session?');
  await H.waitChat(kai, 'comet secret 1');
  await H.reload(mira);
  await openDm(mira, kaiK);
  await H.waitChat(mira, 'Want to join the next sketch session?');
  lab.step('purge removes incoming DM only for the receiver, across reload');

  // Model projection: duplicate member_id hides DM routing; public posts stay out of DMs.
  const ts = new Date().toISOString();
  const snapshot = {
    space: null,
    logs: [],
    reports: [],
    moderation: [],
    requests: [],
    activity: [],
    presence: [],
    topics: [],
    me: { verifying_key: 'M', member_id: 'M', nickname: 'Me', room: 'R' },
    members: [
      { member_id: 'dup', verifying_key: 'K1', nickname: 'One' },
      { member_id: 'dup', verifying_key: 'K2', nickname: 'Two' },
      { member_id: 'uniq', verifying_key: 'K3', nickname: 'Three' },
    ],
    messages: [
      {
        message_id: 'pub1',
        author_verifying_key: 'K3',
        content: pack({ k: 'post', c: 'general', text: 'public body' }),
        timestamp: ts,
        reactions: {},
        reactors: {},
        reply_to: null,
      },
    ],
    inbox: [
      {
        counterparty: 'dup',
        messages: [
          {
            direction: 'incoming',
            body: pack({ k: 'post', text: 'ambiguous hello' }),
            timestamp: ts,
            purge_token: 't1',
          },
        ],
      },
      {
        counterparty: 'uniq',
        messages: [
          {
            direction: 'outgoing',
            body: pack({ k: 'post', text: 'unique hello' }),
            timestamp: ts,
            purge_token: 't2',
          },
        ],
      },
    ],
    config: { max_message_size: 64000, max_recent_messages: 500, privacy_mode: 'Private' },
  };
  const m = build(snapshot, null);
  assert.equal(m.byId.get('dup'), null);
  assert.equal(m.dms.length, 1);
  assert.equal(m.dms[0].text, 'unique hello');
  assert.equal(m.dms[0].channel, '@K3');
  assert.ok(!m.dms.some((d) => d.text.includes('ambiguous')));
  assert.ok(!m.dms.some((d) => d.text.includes('public body')));
  assert.equal(m.friends.has('dup'), false);
  assert.ok(m.posts.some((p) => p.text === 'public body'));
  lab.step('ambiguous member_id DMs hidden; public posts never projected as DMs');
});
