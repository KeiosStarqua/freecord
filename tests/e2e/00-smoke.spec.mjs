import { spec, assert, channel, send, click } from './harness.mjs';

await spec('smoke', async (lab) => {
  const { page } = await lab.open(0);
  await page.locator('#side').getByText('Orbit Studio').first().waitFor();
  await channel(page, 'general');
  await send(page, 'e2e smoke ping');
  assert.ok(await page.locator('#draft').isVisible());
  lab.step('seeded lab boots, channel opens, message round-trips');
});
