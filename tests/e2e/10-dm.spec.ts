import { spec, assert, click } from './harness.ts';

async function openHome(page) {
  await click(page, 'home', '#rail');
  await page.locator('#dm-search').waitFor();
  assert.equal(new URL(page.url()).pathname, '/dm');
}

async function addFriendTab(page) {
  await page.locator('#top [data-act=friend-tab][data-id=add]').click();
  await page.locator('#g-your-id').waitFor();
  const id = (await page.locator('#g-your-id').innerText()).trim();
  assert.match(id, /^[A-Za-z0-9_-]{16,128}$/);
  return id;
}

await spec('global home friends and dm', async (lab) => {
  const { page: kai } = await lab.open(0);
  const { page: mira } = await lab.open(1);
  const { page: atlas } = await lab.open(2);
  await click(atlas, 'home', '#rail');
  await atlas.locator('#dm-search').waitFor();

  // Room sidebars no longer carry the per-room DM hub.
  assert.equal(await kai.locator('#side [data-act=dm-list]').count(), 0);
  assert.equal(await mira.locator('#side [data-act=dm-list]').count(), 0);

  // Home opens from the rail logo with no room composer and global tabs.
  await openHome(kai);
  assert.equal(await kai.locator('#composer').count(), 0);
  await kai.locator('#top [data-act=friend-tab][data-id=online]').waitFor();
  await kai.locator('#chat').getByText('No one is online').waitFor();
  await kai.locator('#top [data-act=friend-tab][data-id=pending]').click();
  await kai.locator('#chat').getByText('No pending requests').waitFor();
  await kai.locator('#top [data-act=friend-tab][data-id=all]').click();
  await kai.locator('#chat').getByText('No friends yet').waitFor();
  await kai.locator('#chat [data-act=g-add]').click();
  const kaiId = await addFriendTab(kai);
  await kai.locator('[data-act=g-copy-id]').waitFor();

  await openHome(mira);
  const miraId = await addFriendTab(mira);
  assert.notEqual(kaiId, miraId);
  lab.step('Home from logo, tabs, empty states, Add Friend shows User IDs');

  // A signature-verified room member exposes Message + Add friend, and
  // Message opens the global Home conversation. Add friend from the member
  // popup sends the request and reflects the pending state on reopen.
  await click(mira, 'room', '#rail');
  await mira.locator('#chat .picture img').first().waitFor();
  await mira.locator('#people [data-act=person]').filter({ hasText: 'Atlas' }).first().click();
  await mira.locator('[role="dialog"] [data-act=g-add-friend]').waitFor();
  await mira.locator('[role="dialog"] [data-act=g-add-friend]').click();
  await mira.locator('#notice.show').waitFor();
  assert.match(await mira.locator('#notice').innerText(), /Friend request sent/);
  await mira.locator('#people [data-act=person]').filter({ hasText: 'Atlas' }).first().click();
  await mira.locator('[role="dialog"] [data-act=g-cancel]').waitFor();
  await mira.locator('[role="dialog"] button[aria-label="Close dialog"]').click();
  await mira.locator('#people [data-act=person]').filter({ hasText: 'Kai' }).first().click();
  await mira.locator('[role="dialog"] [data-act=g-open]').waitFor();
  await mira.locator('[role="dialog"] [data-act=g-add-friend]').waitFor();
  await mira.locator('[role="dialog"] [data-act=g-open]').click();
  await mira.locator('#g-draft').waitFor();
  await mira.locator('#g-conversation').getByText('No messages yet').waitFor();
  await mira.locator('#top [data-act=g-friends]').click();
  await mira.locator('#top [data-act=friend-tab][data-id=all]').waitFor();
  lab.step('room member popup has Message and Add friend only via verified uid');

  // Kai looks up Mira by User ID and sends a friend request.
  await kai.locator('#top [data-act=friend-tab][data-id=add]').click();
  await kai.locator('#g-friend-id').fill(miraId);
  await kai.locator('[data-act=g-lookup]').click();
  await kai.locator(`#chat [data-act=g-add-friend][data-id="${miraId}"]`).waitFor();
  await kai.locator(`#chat [data-act=g-add-friend][data-id="${miraId}"]`).click();
  await kai.locator('#chat').getByText('Request sent').waitFor();
  lab.step('lookup by User ID sends friend request');

  // Mira sees the pending badge, accepts, and both appear under All.
  await mira.locator('#side [data-act=g-friends] b').waitFor();
  await mira.locator('#top [data-act=friend-tab][data-id=pending]').click();
  await mira.locator(`#chat [data-act=g-accept][data-id="${kaiId}"]`).waitFor();
  await mira.locator(`#chat [data-act=g-accept][data-id="${kaiId}"]`).click();
  await mira.locator('#top [data-act=friend-tab][data-id=all]').click();
  await mira.locator(`#chat [data-act=g-open][data-id="${kaiId}"]`).waitFor();
  assert.match(await mira.locator(`#chat [data-id="${kaiId}"]`).first().locator('xpath=ancestor::div[contains(@class,"rounded-4xl")]').innerText(), /Kai/);

  await kai.locator('#top [data-act=friend-tab][data-id=all]').click();
  await kai.locator(`#chat [data-act=g-open][data-id="${miraId}"]`).waitFor({ timeout: 15000 });
  lab.step('friend request pending badge, accept, friends list');

  // Mira messages Kai from the friend row; Kai finds the conversation in Home
  // (search + unread badge) and replies.
  await mira.locator(`#chat [data-act=g-open][data-id="${kaiId}"]`).click();
  await mira.locator('#g-draft').waitFor();
  assert.match(await mira.locator('#chat').innerText(), /attachments are not supported/);
  await mira.locator('#g-draft').fill('Private from Friends');
  await mira.locator('#g-draft').press('Enter');
  await mira.locator('#g-conversation').getByText('Private from Friends').waitFor();

  const miraRow = kai.locator(`#dm-list-items [data-act=g-open][data-id="${miraId}"]`);
  await miraRow.waitFor({ timeout: 15000 });
  await kai.locator('#dm-search').fill('no-such-conversation');
  await kai.locator('#dm-list-items').getByText('No conversations match.').waitFor();
  await kai.locator('#dm-search').fill(miraId.slice(0, 10));
  await miraRow.waitFor();
  await kai.locator('#dm-search').fill('');
  assert.match(await miraRow.innerText(), /Mira/);
  await miraRow.click();
  await kai.locator('#g-conversation').getByText('Private from Friends').waitFor();
  assert.match(await kai.locator('#top h2').innerText(), /Mira/);
  assert.equal(new URL(kai.url()).pathname, '/dm/' + miraId);
  await kai.reload();
  await kai.locator('#g-conversation').getByText('Private from Friends').waitFor({ timeout: 15000 });
  assert.equal(new URL(kai.url()).pathname, '/dm/' + miraId);
  await kai.locator('#g-draft').fill('Reply from Home');
  await kai.locator('#g-draft').press('Enter');
  await mira.locator('#g-conversation').getByText('Reply from Home').waitFor({ timeout: 15000 });
  lab.step('DM list search, unread conversation, send and reply round-trip');

  // A DM arriving while a community is open still surfaces on the Home rail badge.
  await click(kai, 'room', '#rail');
  await kai.locator('#chat .picture img').first().waitFor();
  await mira.locator('#g-draft').fill('While in community');
  await mira.locator('#g-draft').press('Enter');
  await kai.locator('#rail [data-act=home]').getByText('1').waitFor({ timeout: 15000 });
  await kai.locator('#rail [data-act=home]').click();
  await kai.locator(`#dm-list-items [data-act=g-open][data-id="${miraId}"] b`).getByText('1').waitFor();
  await kai.locator(`#dm-list-items [data-act=g-open][data-id="${miraId}"]`).click();
  await kai.locator('#g-conversation').getByText('While in community').waitFor();
  lab.step('DM received inside a community appears on Home rail badge');

  // Opening the conversation persists the read marker in the read_state
  // contract, so it survives reload even when browser storage is empty.
  await kai.locator('#top [data-act=g-friends]').click();
  const miraRowAfterRead = kai.locator(`#dm-list-items [data-act=g-open][data-id="${miraId}"]`);
  await miraRowAfterRead.waitFor();
  assert.equal(await miraRowAfterRead.locator('b').count(), 0);
  await kai.evaluate(() => localStorage.clear());
  await kai.reload();
  await kai.waitForFunction(
    (id) => {
      const row = document.querySelector(`#dm-list-items [data-act=g-open][data-id="${id}"]`);
      return !!row && !row.querySelector('b');
    },
    miraId,
    { timeout: 15000 },
  );
  lab.step('DM read marker survives reload with empty localStorage');

  // Home also works with zero communities.
  const { page: fresh } = await lab.fresh('home');
  await fresh.locator('#dm-search').waitFor();
  await fresh.locator('#side [data-act=new]').waitFor();
  assert.equal(await fresh.locator('#composer').count(), 0);
  await fresh.locator('#top [data-act=friend-tab][data-id=add]').click();
  await fresh.locator('#g-your-id').waitFor();
  lab.step('Home works with no communities selected');
});
