import { spec, assert, channel } from './harness.ts';

await spec('at-sign suggests members and inserts a mention', async (lab) => {
  const { page } = await lab.open(0);
  await channel(page, 'general');

  await page.locator('#draft').fill('hello @Mi');
  const option = page.getByRole('option').filter({ hasText: 'Mira' });
  await option.waitFor();
  assert.match(await option.innerText(), /Designers/);

  await page.locator('#draft').press('Enter');
  assert.equal(await page.locator('#draft').inputValue(), 'hello @Mira ');
  await page.locator('#draft').press('Enter');

  const mention = page.locator('#chat .content .mention').filter({ hasText: '@Mira' }).last();
  await mention.waitFor();
  assert.equal((await mention.innerText()).trim(), '@Mira');
  lab.step('@ lists matching members with roles, Enter picks and sends a highlighted mention');
});
