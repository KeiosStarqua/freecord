import { spec, assert, channel } from './harness.ts';

await spec('attachment review shows size and removes cleanly', async (lab) => {
  const { page } = await lab.open(0);
  await channel(page, 'general');

  await page.locator('#upload').setInputFiles({
    name: 'Manta_Rigged.blend',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(1536 * 1024, 7),
  });
  const context = page.locator('#context');
  await context.getByText('Manta_Rigged.blend').waitFor();
  await context.getByText('1.5 MiB').waitFor();
  await context.locator('[data-act=cancel][aria-label="Remove attachment"]').click();
  await context.getByText('Manta_Rigged.blend').waitFor({ state: 'hidden' });
  lab.step('pending attachment shows name and size, remove clears the review row');

  await page.locator('#upload').setInputFiles({
    name: 'Manta_Rigged.blend',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(1536 * 1024, 7),
  });
  await context.getByText('Manta_Rigged.blend').waitFor();
  await page.locator('#draft').fill('Here is the rig');
  await page.locator('#draft').press('Enter');
  await context.getByText('Manta_Rigged.blend').waitFor({ state: 'hidden' });
  assert.match(await page.locator('#chat').innerText(), /Here is the rig/);
  lab.step('attached file still sends with its message');

  const card = page.locator('button.file').filter({ hasText: 'Manta_Rigged.blend' }).first();
  await card.waitFor({ timeout: 40000 });
  await card.getByText('1.5 MiB').waitFor();
  await card.getByText('BLEND file').waitFor();
  await card.click();
  const save = page.locator('[role="dialog"] a[download="Manta_Rigged.blend"]');
  await save.waitFor({ timeout: 40000 });
  await page.locator('[role="dialog"] button[aria-label="Close dialog"]').click();
  lab.step('uploaded file card shows size and type, opens the download preview');
});
