import { spec, assert } from './harness.ts';

await spec('loading state while switching communities', async (lab) => {
  const { page } = await lab.open(0);
  await page.locator('#side').getByText('Orbit Studio').first().waitFor();
  const target = (await lab.profiles[0].rooms()).find((r) => r.name === 'Dev Garden').owner_key;

  let delayed = true;
  await page.route('**/api', async (route) => {
    const body = route.request().postDataJSON();
    if (delayed && body?.op === 'snapshot' && body?.room === target) {
      delayed = false;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await route.continue();
  });

  await page.locator(`#rail [data-act="room"][data-id="${target}"]`).click();
  await page.locator('#chat').getByText('Syncing messages and members…').waitFor();
  assert.equal(await page.locator('#draft').isDisabled(), true);
  assert.equal(await page.locator('#draft').getAttribute('placeholder'), 'Loading messages…');
  await page.locator('#side').getByText('Dev Garden').first().waitFor();
  assert.ok((await page.locator('#side span.animate-pulse').count()) > 0, 'sidebar skeleton renders');
  assert.ok((await page.locator('#top span.animate-pulse').count()) > 0, 'top bar skeleton renders');
  assert.ok((await page.locator('#people span.animate-pulse').count()) > 0, 'people skeleton renders');
  if (process.env.LOADING_SHOT) await page.screenshot({ path: process.env.LOADING_SHOT });

  await page.locator('#side [data-act=channel]').first().waitFor({ timeout: 15000 });
  assert.equal(await page.locator('#draft').isDisabled(), false);
  assert.match(await page.locator('#draft').getAttribute('placeholder'), /^Message /);
  lab.step('switching community shows skeletons, locks composer, then restores the chat');
});
