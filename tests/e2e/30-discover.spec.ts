import { spec, assert, click } from './harness.ts';

async function openSettings(page) {
  await click(page, 'manage', '#top');
  await page.locator('[role="dialog"] [data-act=settings]').click();
  await page.locator('[role="dialog"] [name=openJoin]').waitFor();
}

await spec('Discover page and Public community toggle', async (lab) => {
  const { page: kai } = await lab.open(0);
  const room = (await lab.profiles[0].rooms()).find((r) => r.name === 'Orbit Studio').owner_key;

  // Owner turns the community Public with Discover metadata.
  await openSettings(kai);
  await kai.locator('[role="dialog"] [name=openJoin]').check();
  await kai.locator('[role="dialog"] [name=category]').selectOption('tech');
  await kai.locator('[role="dialog"] [name=description]').fill('A friendly public community for builders.');
  await kai.locator('[role="dialog"] [name=tags]').fill('freenet, builders');
  await kai.locator('[role="dialog"] [name=language]').fill('en');
  await kai.locator('[role="dialog"] [type=submit]').click();
  await kai.locator('[role="dialog"]').waitFor({ state: 'hidden', timeout: 30000 });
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
  await kai.locator('[role="dialog"] [name=openJoin]').uncheck();
  await kai.locator('[role="dialog"] [type=submit]').click();
  await kai.locator('[role="dialog"]').waitFor({ state: 'hidden', timeout: 30000 });

  const { page: late } = await lab.fresh('late');
  await late.locator('#rail [data-act=discover]').click();
  await late.locator('#discover-page').waitFor();
  await late.locator('#discover-page').getByText('No public communities yet').waitFor({ timeout: 15000 });
  assert.equal(await late.locator('#discover-page article').count(), 0);
  lab.step('turning Public off hides the community from Discover');
});
