import { spec, assert } from './harness.ts';

await spec('About page shows and copies the build number', async (lab) => {
  const { page } = await lab.open(0);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#rail [data-act="about-page"]').click();
  await page.locator('#about-page').waitFor();
  assert.equal(new URL(page.url()).pathname, '/about');
  const build = (await page.locator('#about-build').innerText()).trim();
  assert.match(build, /^[0-9a-f]{7,} \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/);
  await page.locator('#about-copy-build').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), build);
  assert.match(await page.locator('#about-copy-build').innerText(), /Copied/);
  lab.step('About page shows build and copies it to the clipboard');

  // Direct URL reload keeps the About page; the back button returns to the community.
  await page.reload();
  await page.locator('#about-page').waitFor();
  assert.equal(await page.locator('#about-build').innerText(), build);
  await page.waitForFunction(() => document.title === 'About · Freecord');
  await page.locator('[data-act="about-back"]').first().click();
  await page.locator('#draft').waitFor();
  assert.equal(new URL(page.url()).pathname, '/');
  lab.step('direct reload keeps /about and back returns to the community');
});
