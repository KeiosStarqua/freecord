import { spec, assert, click } from './harness.ts';

async function openSettings(page) {
  if (!(await page.locator('#settings-page').count())) {
    await page.locator('#side [data-act="settings"]').click();
    await page.locator('#settings-page').waitFor();
  }
  await page.locator('#side [data-act="settings-section"][data-id="discover"]').click();
  await page.locator('#settings-page [name=openJoin]').waitFor();
  assert.equal(new URL(page.url()).pathname, '/settings/discover');
}

async function saveSettings(page) {
  await page.locator('#settings-page button[type=submit]').click();
  await page.waitForFunction(
    () => {
      const b = document.querySelector('#settings-page button[type=submit]');
      return !!b && !b.hasAttribute('data-loading') && b.disabled;
    },
    null,
    { timeout: 30000 },
  );
  await page.locator('#settings-save-state').getByText('All changes saved').waitFor();
}

await spec('Discover page and Public community toggle', async (lab) => {
  const { page: kai } = await lab.open(0);
  const room = (await lab.profiles[0].rooms()).find((r) => r.name === 'Orbit Studio').owner_key;

  // Owner turns the community Public with Discover metadata.
  await openSettings(kai);
  await kai.reload();
  await kai.locator('#settings-page [name=openJoin]').waitFor();
  assert.equal(new URL(kai.url()).pathname, '/settings/discover');
  await kai.locator('#settings-page [name=openJoin]').check();
  await kai.locator('#settings-page [name=category]').selectOption('tech');
  await kai.locator('#settings-page [name=description]').fill('A friendly public community for builders.');
  await kai.locator('#settings-page [name=tags]').fill('freenet, builders');
  await kai.locator('#settings-page [name=language]').fill('en');
  await saveSettings(kai);
  lab.step('owner turns community Public from Community settings');

  // A brand-new identity discovers it from the Discover page.
  const { page: fresh } = await lab.fresh('discover');
  await fresh.locator('#rail [data-act=discover]').click();
  await fresh.locator('#discover-page').waitFor();
  assert.equal(new URL(fresh.url()).pathname, '/discover');
  const card = fresh.locator('#discover-page article').filter({ hasText: 'Orbit Studio' }).first();
  await card.waitFor({ timeout: 15000 });
  assert.match(await card.innerText(), /A friendly public community for builders\./);
  assert.match(await card.innerText(), /freenet/);
  assert.match(await card.innerText(), /members/i);
  lab.step('Discover page lists the Public community with metadata');

  // Search, empty match state, category filter, clear.
  await fresh.locator('#discover-search').fill('no-such-community-xyz');
  await fresh.locator('#discover-page').getByText('No communities match your search.').waitFor();
  await fresh.locator('#discover-page [data-act=discover-clear]').click();
  await card.waitFor();
  await fresh.locator('#discover-page [data-act=discover-category][data-id=music]').click();
  await fresh.locator('#discover-page').getByText('No communities match your search.').waitFor();
  await fresh.locator('#discover-page [data-act=discover-clear]').click();
  await fresh.locator('#discover-page [data-act=discover-category][data-id=tech]').click();
  await card.waitFor();
  lab.step('Discover search and category tabs filter public communities');

  // Join instantly (no approval/receipt) and post in the community.
  await card.locator('[data-act=discover-join]').click();
  await fresh.locator('#composer').waitFor({ timeout: 30000 });
  assert.equal(new URL(fresh.url()).pathname, '/');
  await fresh.locator('#draft').fill('Hello from Discover');
  await fresh.locator('#draft').press('Enter');
  await fresh.locator('#chat').getByText('Hello from Discover').waitFor({ timeout: 15000 });
  assert.match(await fresh.locator('#people').innerText(), /Member/);
  lab.step('new identity joins Public community instantly and posts');

  // Owner turns Public off; a later visitor no longer sees it.
  await openSettings(kai);
  await kai.locator('#settings-page [name=openJoin]').uncheck();
  await saveSettings(kai);

  const { page: late } = await lab.fresh('late');
  await late.locator('#rail [data-act=discover]').click();
  await late.locator('#discover-page').waitFor();
  await late.locator('#discover-page').getByText('No public communities yet').waitFor({ timeout: 15000 });
  assert.equal(await late.locator('#discover-page article').count(), 0);
  lab.step('turning Public off hides the community from Discover');

  // Owner publishes directly from Discover's "Your communities" panel.
  await kai.locator('#rail [data-act=discover]').click();
  await kai.locator('#discover-page').waitFor();
  const panel = kai.locator('#side [aria-label="Your communities"]');
  const orbit = panel.locator(`[data-owner="${room}"]`);
  await orbit.getByText('Orbit Studio').waitFor({ timeout: 15000 });
  assert.match(await orbit.innerText(), /Private/);
  await orbit.locator('[data-act=discover-publish]').click();
  await kai.locator('[role="dialog"] [name=description]').fill('Published from the Discover page.');
  await kai.locator('[role="dialog"] [name=category]').selectOption('music');
  await kai.locator('[role="dialog"] [name=tags]').fill('freenet, music');
  await kai.locator('[role="dialog"] [name=language]').fill('en');
  await kai.locator('[role="dialog"] [type=submit]').click();
  await kai.locator('[role="dialog"]').waitFor({ state: 'hidden', timeout: 30000 });
  await orbit.getByText('Public', { exact: true }).waitFor({ timeout: 15000 });
  assert.match(await orbit.innerText(), /Edit listing/);
  lab.step('owner makes community public from the Discover panel');

  await late.locator('#top [data-act=discover-refresh]').click();
  const published = late.locator('#discover-page article').filter({ hasText: 'Orbit Studio' }).first();
  await published.waitFor({ timeout: 15000 });
  assert.match(await published.innerText(), /Published from the Discover page\./);
  lab.step('community published from Discover appears to other visitors');

  // Owner hides it again through the listing dialog, after the edit form's secondary action.
  await orbit.locator('[data-act=discover-publish]').click();
  await kai.locator('[role="dialog"] [name=description]').waitFor();
  await kai.locator('[role="dialog"] [data-act=discover-hide]').click();
  await kai.locator('[role="dialog"]').getByText('will no longer be listed in Discover').waitFor();
  await kai.locator('[role="dialog"] [type=submit]').click();
  await kai.locator('[role="dialog"]').waitFor({ state: 'hidden', timeout: 30000 });
  await orbit.getByText('Private', { exact: true }).waitFor({ timeout: 15000 });
  await late.locator('#top [data-act=discover-refresh]').click();
  await late.locator('#discover-page').getByText('No public communities yet').waitFor({ timeout: 15000 });
  lab.step('owner hides the community again from its Discover listing');
});
