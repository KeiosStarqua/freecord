import { spec, assert } from './harness.mjs';
import * as H from './40-helpers.mjs';

await spec('people profile', async (lab) => {
  const { keys } = await H.context(lab);
  const { page: kai } = await lab.open(0);
  const { page: mira } = await lab.open(1);

  // Roster: sections, role colors, owner crown, profile lines.
  assert.equal(await H.memberCount(kai), '6');
  assert.deepEqual(await H.rosterCaps(kai), [
    'OWNER · 1',
    'DESIGNERS · 2',
    'DEVELOPERS · 2',
    'MEMBERS · 1',
  ]);
  assert.equal(await H.rosterColor(kai, keys[1]), 'rgb(194, 162, 255)'); // Designers #c2a2ff
  assert.equal(await H.rosterColor(kai, keys[2]), 'rgb(106, 214, 193)'); // Developers #6ad6c1
  const kaiRow = kai.locator('#people .person').filter({
    has: kai.locator('button.name[data-id="' + keys[0] + '"]'),
  });
  H.assertIncludes(await kaiRow.innerText(), 'Kai');
  H.assertIncludes(await kaiRow.innerText(), 'Building Freecord');
  assert.equal(await kaiRow.locator('strong svg').count(), 1); // owner crown
  const miraRow = kai.locator('#people .person').filter({
    has: kai.locator('button.name[data-id="' + keys[1] + '"]'),
  });
  H.assertIncludes(await miraRow.innerText(), 'Illustration & motion');
  lab.step('roster shows sections, role colors, owner crown and member bios');

  // Owner viewing Mira: profile info plus admin actions.
  await H.openPerson(kai, keys[1]);
  assert.equal(await H.modalTitle(kai), 'Mira');
  const miraInfo = await H.modal(kai).innerText();
  H.assertIncludes(miraInfo, 'Available');
  H.assertIncludes(miraInfo, 'Illustration & motion');
  H.assertIncludes(miraInfo, keys[1]);
  const label = async (act) =>
    (await H.modal(kai).locator('[data-act="' + act + '"]').innerText()).trim();
  assert.equal(await label('dm'), 'Direct message');
  assert.equal(await label('friend'), 'Accept friend request');
  assert.equal(await label('block'), 'Block locally');
  assert.equal(await label('share-room'), 'Send invitation via DM');
  assert.equal(await label('assign'), 'Assign role');
  assert.equal(await label('timeout'), 'Set or clear timeout');
  assert.equal(await label('deputize'), 'Grant deputy');
  assert.equal(await label('ban'), 'Ban from Freecord room');
  await H.closeModal(kai);

  // Non-admin viewing the owner: no admin actions, friend seed already sent.
  await H.openPerson(mira, keys[0]);
  assert.equal(await H.modalTitle(mira), 'Kai');
  assert.equal(
    (await H.modal(mira).locator('[data-act="friend"]').innerText()).trim(),
    'Withdraw friendship',
  );
  for (const act of ['assign', 'timeout', 'deputize', 'revoke-deputy', 'ban']) {
    assert.equal(
      await H.modal(mira).locator('[data-act="' + act + '"]').count(),
      0,
      'member must not see ' + act,
    );
  }
  await H.closeModal(mira);
  lab.step('person dialog shows bio/status/key; admin actions are owner-only');

  // Owner own profile: negative moderation actions, seeded values.
  await H.openSelfProfile(kai);
  assert.equal(await H.modalTitle(kai), 'My profile');
  for (const act of ['assign', 'timeout', 'deputize', 'ban']) {
    assert.equal(await H.modal(kai).locator('[data-act="' + act + '"]').count(), 0);
  }
  assert.equal(await kai.locator('#modal [name="nick"]').inputValue(), 'Kai');
  assert.equal(await kai.locator('#modal [name="bio"]').inputValue(), 'Building Freecord');
  assert.equal(await kai.locator('#modal [name="status"]').inputValue(), 'Available');

  // Edit profile: avatar, nickname, bio, status.
  await kai.locator('#modal .faces label').nth(3).click();
  await kai.locator('#modal [name="nick"]').fill('Kai Ren');
  await kai.locator('#modal [name="bio"]').fill('Ship it');
  await kai.locator('#modal [name="status"]').selectOption('Busy');
  await H.submitAndClose(kai);
  await H.poll(async () => (await kai.locator('#side .me strong').innerText()).trim() === 'Kai Ren', 'own nickname');
  await H.poll(async () => (await kai.locator('#side .me small').innerText()).trim() === 'Busy', 'own status');
  await H.poll(
    async () =>
      (await kai.locator('#people button.name[data-id="' + keys[0] + '"] strong').innerText()).trim() ===
      'Kai Ren',
    'roster nickname',
  );
  assert.equal(
    await kai.locator('#side .me .avatar svg > rect').first().getAttribute('fill'),
    '#ffbb74',
  );
  lab.step('profile edit updates side bar, avatar and roster');

  // Second member sees the updated profile; reload keeps it.
  await H.reload(mira);
  const updatedRow = mira.locator('#people .person').filter({
    has: mira.locator('button.name[data-id="' + keys[0] + '"]'),
  });
  await H.poll(async () => (await updatedRow.locator('strong').innerText()).trim() === 'Kai Ren', 'remote nickname');
  assert.equal((await updatedRow.locator('small').innerText()).trim(), 'Ship it');
  await H.openPerson(mira, keys[0]);
  assert.equal(await H.modalTitle(mira), 'Kai Ren');
  const seen = await H.modal(mira).innerText();
  H.assertIncludes(seen, 'Busy');
  H.assertIncludes(seen, 'Ship it');
  H.assertIncludes(seen, keys[0]);
  await H.closeModal(mira);

  await H.reload(kai);
  assert.equal((await kai.locator('#side .me strong').innerText()).trim(), 'Kai Ren');
  assert.equal((await kai.locator('#side .me small').innerText()).trim(), 'Busy');
  assert.equal(
    await kai.locator('#side .me .avatar svg > rect').first().getAttribute('fill'),
    '#ffbb74',
  );
  await H.openSelfProfile(kai);
  assert.equal(await kai.locator('#modal [name="nick"]').inputValue(), 'Kai Ren');
  assert.equal(await kai.locator('#modal [name="bio"]').inputValue(), 'Ship it');
  assert.equal(await kai.locator('#modal [name="status"]').inputValue(), 'Busy');
  assert.equal(await kai.locator('#modal input[name="avatar"][value="3"]').isChecked(), true);
  await H.closeModal(kai);
  lab.step('profile edits visible to another member and persist after reload');
});
