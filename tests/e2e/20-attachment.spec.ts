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
    name: 'preview.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await context.locator('img').waitFor();
  await context.locator('[data-act=cancel][aria-label="Remove attachment"]').click();
  await context.locator('img').waitFor({ state: 'hidden' });
  lab.step('image attachment shows a thumbnail preview and removes cleanly');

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

  const png = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 512;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 1024, 512);
      g.addColorStop(0, '#1f6feb');
      g.addColorStop(1, '#f97316');
      x.fillStyle = g;
      x.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 64; i++) {
        x.fillStyle = i % 2 ? '#0f172a' : '#f8fafc';
        x.fillRect(i * 16, (i % 8) * 64, 16, 64);
      }
      return c.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
  await page.locator('#upload').setInputFiles({ name: 'scene.png', mimeType: 'image/png', buffer: png });
  await context.getByText('scene.png').waitFor();
  await page.locator('#draft').fill('Sharp image preview');
  await page.locator('#draft').press('Enter');
  const preview = page.locator('.post').filter({ hasText: 'Sharp image preview' }).locator('.picture img');
  await preview.waitFor({ timeout: 40000 });
  await page.waitForFunction((img) => img.complete && img.naturalWidth > 512, await preview.elementHandle(), {
    timeout: 40000,
  });
  const size = await preview.evaluate((img) => ({ w: img.naturalWidth, h: img.naturalHeight }));
  assert.deepEqual(size, { w: 1024, h: 512 });
  const box = await preview.boundingBox();
  assert.ok(box && box.width > 480 && box.width <= 560 && box.height <= 421, JSON.stringify(box));
  const frameBox = await preview.locator('..').boundingBox();
  assert.ok(frameBox && frameBox.width <= box.width + 2, `preview frame fits image (${frameBox?.width} vs ${box.width})`);
  lab.step('image preview swaps the 512 px thumbnail for the full-resolution image');

  const previewSrc = await preview.getAttribute('src');
  const refreshed = page.waitForResponse(
    (r) => r.url().endsWith('/api') && r.request().method() === 'POST',
  );
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await refreshed;
  await page.waitForTimeout(500);
  assert.ok(await preview.isVisible(), 'refreshing the snapshot must not hide hydrated media');
  assert.equal(await preview.getAttribute('src'), previewSrc);
  lab.step('media preview stays hydrated across a tab-visibility snapshot refresh');

  await preview.click();
  const dialog = page.locator('[role="dialog"]');
  const modalImg = dialog.locator('img');
  await modalImg.waitFor({ timeout: 40000 });
  await page.waitForFunction(() => {
    const img = document.querySelector('[role="dialog"] img');
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth === 1024;
  });
  const modalBox = await dialog.boundingBox();
  assert.ok(modalBox && modalBox.width >= 800, `media preview dialog is wide (${modalBox?.width})`);
  await dialog.locator('a[download="scene.webp"]').waitFor();
  await dialog.locator('button[aria-label="Close dialog"]').click();
  lab.step('media preview opens in a wide lightbox with download action');
});
