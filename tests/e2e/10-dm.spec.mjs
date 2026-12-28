import { spec, assert, click } from './harness.mjs';

await spec('dm friends', async (lab) => {
  const { page: kai } = await lab.open(0);
  const { page: mira } = await lab.open(1);

  // Kai opens the DM hub: search, Friends, DM list and new-conversation dialog.
  await click(kai, 'dm-list', '#side');
  await kai.locator('#dm-search').waitFor();
  await kai.locator('#dm-list-items [data-act=dm]').first().waitFor();
  await kai.locator('#dm-search').fill('Mira');
  assert.equal(await kai.locator('#dm-list-items [data-act=dm]').count(), 1);
  assert.match(await kai.locator('#dm-list-items').innerText(), /Mira/);
  await kai.locator('#dm-search').fill('');
  await click(kai, 'new-dm', '#side');
  await kai.locator('dialog [data-act=dm]').first().waitFor();
  assert.match(await kai.locator('dialog').innerText(), /New private group/);
  await click(kai, 'close', 'dialog');

  // Friends view replaces the conversation and hides the composer.
  await click(kai, 'friends', '#side');
  await kai.locator('#top [data-act=friend-tab][data-id=pending]').waitFor().catch(() => {});
  await kai.locator('#top').getByText('Friends').waitFor();
  await kai.locator('#friend-search').waitFor();
  assert.equal(await kai.locator('#composer').count(), 0);
  await kai.locator('#chat').getByText('No one is online').waitFor();
  await kai.locator('#top [data-act=friend-tab][data-id=all]').click();
  await kai.locator('#chat').getByText('No friends yet').waitFor();
  lab.step('DM hub search, new conversation dialog, Friends tabs and empty state');

  // Mira sends a friend request to Kai from Add Friend.
  await click(mira, 'dm-list', '#side');
  await click(mira, 'friends', '#side');
  const addTab = mira.locator('#top [data-act=friend-tab][data-id=add]');
  await addTab.click();
  await mira.locator('#friends-body').getByText('Kai').waitFor();
  await mira.locator('#friends-body [data-act=friend]').first().click();
  await mira.locator('#friends-body').getByText('Request sent').waitFor();

  // Kai sees the pending badge, accepts, and both appear under All.
  await kai.locator('#side [data-act=friends] b').waitFor();
  await kai.locator('#top [data-act=friend-tab][data-id=pending]').click();
  await kai.locator('#friends-body').getByText('Mira').waitFor();
  await kai.locator('#friends-body [data-act=friend]').first().click();
  await kai.locator('#top [data-act=friend-tab][data-id=all]').click();
  await kai.locator('#friends-body').getByText('Mira').waitFor();

  await mira.locator('#top [data-act=friend-tab][data-id=all]').click();
  await mira.locator('#friends-body').getByText('Kai').waitFor();
  lab.step('friend request, pending badge, accept, friends list');

  // Message from a friend row opens the DM conversation and sends privately.
  await mira.locator('#friends-body [data-act=dm]').first().click();
  await mira.locator('#composer #draft').waitFor();
  await mira.locator('#draft').fill('Private from Friends');
  await mira.locator('#draft').press('Enter');
  await mira.getByText('Private from Friends').waitFor();

  await kai.locator('#dm-list-items [data-act=dm]').filter({ hasText: 'Mira' }).click();
  await kai.getByText('Private from Friends').waitFor();
  assert.ok((await kai.locator('#top h2').innerText()).includes('Mira'));
  lab.step('friend message opens DM and round-trips');
});
