import { spec, assert, channel } from './harness.ts';

await spec('composer add menu', async (lab) => {
  const { page } = await lab.open(0);
  await channel(page, 'general');
  const trigger = page.locator('#write [data-act=add]');
  await trigger.click();
  const menu = page.locator('[role=menu]');
  await menu.waitFor();
  for (const label of ['Upload a file', 'Create poll', 'Schedule event', 'Commands & formatting']) {
    assert.ok(await menu.getByText(label, { exact: true }).isVisible(), `menu shows ${label}`);
  }
  if (process.env.MENU_SHOT) await page.screenshot({ path: process.env.MENU_SHOT });

  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false');

  await trigger.focus();
  await page.keyboard.press('Enter');
  await menu.waitFor();
  await page.keyboard.press('ArrowDown');
  await menu.getByText('Upload a file', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });

  await trigger.click();
  await menu.getByText('Create poll', { exact: true }).click();
  await page.locator('[role=dialog] h2').getByText('Create a poll', { exact: true }).waitFor();
  await page.locator('[role=dialog] button[aria-label="Close dialog"]').click();
  await page.locator('[role=dialog]').waitFor({ state: 'hidden' });
  lab.step('composer + opens anchored menu; keyboard and dialog actions work');
});
