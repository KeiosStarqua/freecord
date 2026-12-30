import { spec, assert, channel, send, click } from './harness.ts';

await spec('smoke', async (lab) => {
  const { page } = await lab.open(0);
  await page.locator('#side').getByText('Orbit Studio').first().waitFor();
  const room = page.locator('#rail [data-act="room"]').first();
  const owner = await room.getAttribute('data-id');
  assert.ok(owner);
  await click(page, 'home', '#rail');
  await page.waitForURL(/\/dm$/);
  await room.click();
  await page.waitForFunction((p) => location.pathname === p, '/c/' + encodeURIComponent(owner));
  await page.locator('#side .hero').getByText('Orbit Studio').first().waitFor();
  lab.step('clicking a community routes to /c/<owner>');
  await channel(page, 'general');
  await send(page, 'e2e smoke ping');
  assert.ok(await page.locator('#draft').isVisible());
  lab.step('seeded lab boots, channel opens, message round-trips');

  // Async button actions show a loading state until the peer call settles.
  let delayApi = true;
  await page.route('**/api', async (route) => {
    if (delayApi) await new Promise((resolve) => setTimeout(resolve, 350));
    await route.continue();
  });
  await page.locator('#draft').fill('loading state check');
  const sendBtn = page.locator('#write [data-act=send]');
  await sendBtn.click();
  await page.locator('#write [data-act=send][data-loading]').waitFor();
  await page.getByText('loading state check', { exact: true }).first().waitFor();
  await page.waitForFunction(
    () => !document.querySelector('#write [data-act=send]')?.hasAttribute('data-loading'),
  );

  // Modal submit buttons show the same loading state while saving.
  await click(page, 'new-channel', '#side');
  await page.locator('[role="dialog"] input[name=name]').fill('loading-check');
  await page.locator('[role="dialog"] [type=submit]').click();
  await page.locator('[role="dialog"] [type=submit][data-loading]').waitFor();
  await page.locator('[role="dialog"]').waitFor({ state: 'hidden' });
  delayApi = false;
  lab.step('buttons and modal submits show loading while async actions are pending');
});
