import test from 'node:test';
import assert from 'node:assert/strict';
import { build, defaults, pack, unpack, attachment, canPost, memberUid, mediaRef } from '@freecord/web/model';
import { secret, pub, sign, verify } from '@freecord/crypto';
const row = (key, o, id = '1') => ({
  author_verifying_key: key,
  content: pack(o),
  timestamp: new Date().toISOString(),
  message_id: id,
});
function view(messages, fields = {}) {
  return build({
    me: { room: 'owner', verifying_key: 'member' },
    members: [],
    messages,
    inbox: [],
    ...fields,
  });
}
test('Only full owner keys can change the layout', () => {
  const o = { ...defaults(), v: 1, name: 'A' };
  for (const key of ['member', null, 'owner-short']) assert.equal(view([row(key, o)]).space.v, 0);
  assert.equal(
    view([row('owner', o), row('owner', { ...o, v: 0 }), row('member', { ...o, v: 8 })]).space.v,
    1,
  );
});
test('Poll votes are deduplicated per verified author', () => {
  const p = { k: 'post', c: 'general', text: 'Q', options: ['a', 'b'] },
    v = { k: 'vote', id: '1', option: 0 };
  const m = view([row('owner', p), row('b', v), row('b', { ...v, option: 1 }), row(null, v)]);
  assert.deepEqual([...m.posts[0].votes], [['b', 1]]);
});
test('No active content in user attachments', () => {
  for (const url of ['javascript:bad', 'data:image/svg+xml;base64,AA==', 'https://example.org'])
    assert.equal(attachment({ url, name: 'f' }), null);
  assert.ok(attachment({ url: 'data:image/webp;base64,AA==', name: 'x' }));
});
test('Wire preserves special text and keeps mention syntax', () => {
  const o = { k: 'post', text: 'Hi @a 😶 <tag>\n "hello"', c: 'general' };
  assert.ok(pack(o).includes('@'));
  assert.deepEqual(unpack(pack(o)), o);
  assert.equal(unpack('invalid').text, 'invalid');
});
test('Conflicting short IDs suppress DM routing', () => {
  const data = view([], {
    members: ['a', 'b'].map((verifying_key) => ({ member_id: 'short', verifying_key })),
    inbox: [{ counterparty: 'short', messages: [{ body: 'x' }] }],
  });
  assert.equal(data.dms.length, 0);
});
test('Announcement and timed role posting rules', () => {
  const s = defaults(),
    c = { type: 'announcement' };
  assert.equal(canPost(s, c, 'mod', 'owner'), false);
  s.roles = [{ id: 'news', announce: true }];
  s.assign.mod = 'news';
  assert.equal(canPost(s, c, 'mod', 'owner'), true);
  s.timeouts.mod = { start: Date.now() - 50, end: Date.now() + 10000 };
  assert.equal(canPost(s, c, 'mod', 'owner'), false);
});
test('File parts require the same full author key and complete membership', () => {
  const part = { k: 'part', data: 'data:application/octet-stream;base64,AA==' };
  const file = { k: 'post', c: 'general', text: 'file', file: { name: 'doc', parts: ['1'] } };
  assert.equal(view([row('a', part), row('b', file, '2')]).posts[0].file, null);
  assert.equal(view([row('a', file, '2')]).posts[0].file, null);
  assert.equal(view([row('a', part), row('a', file, '2')]).posts[0].file.url, part.data);
});
test('Public posts cannot masquerade as direct messages', () => {
  const forged = { k: 'post', c: '@member', text: 'pretend DM' };
  const s = view([row('member', forged)]);
  assert.equal(s.posts.length, 0);
  assert.equal(s.dms.length, 0);
});
test('Member global uid requires a valid room link signature', () => {
  const gs = secret(),
    uid = pub(gs),
    room = 'room',
    member = 'member';
  const link = sign(gs, ['link', room, member]);
  assert.equal(memberUid(room, member, uid, link, verify), uid);
  assert.equal(memberUid(room, 'other', uid, link, verify), undefined);
  assert.equal(memberUid('other-room', member, uid, link, verify), undefined);
  assert.equal(memberUid(room, member, pub(secret()), link, verify), undefined);
  assert.equal(memberUid(room, member, uid, link.slice(0, -4) + 'AAAA', verify), undefined);
  assert.equal(memberUid(room, member, uid, link, () => { throw Error('bad'); }), undefined);
  assert.equal(memberUid(room, member, 'not-a-key', link, verify), undefined);
});

test('FreeMedia media references are projected and validated structurally', () => {
  const media = { kind: 'media', v: 1, binding: 'A'.repeat(43), descriptor: 'B'.repeat(100) };
  assert.deepEqual(mediaRef(media), media);
  assert.equal(view([row('a', { k: 'post', c: 'general', text: 'x', media })]).posts[0].media.kind, 'media');
  for (const bad of [
    null,
    { ...media, v: 2 },
    { ...media, kind: 'other' },
    { ...media, binding: 'short' },
    { ...media, descriptor: 'not valid!' },
    { ...media, extra: 1 },
    { kind: 'media', v: 1, binding: 'A'.repeat(43) },
  ])
    assert.equal(mediaRef(bad), null);
  assert.equal(view([row('a', { k: 'post', c: 'general', text: 'x', media: { ...media, binding: '<x>' } })]).posts[0].media, null);
  const dm = view([], {
    members: [{ member_id: 'short', verifying_key: 'peer' }],
    inbox: [
      {
        counterparty: 'short',
        messages: [
          {
            body: pack({ k: 'post', text: 'x', media }),
            direction: 'incoming',
            purge_token: 'p',
            timestamp: new Date().toISOString(),
          },
        ],
      },
    ],
  });
  assert.deepEqual(dm.dms[0].media, media);
});
