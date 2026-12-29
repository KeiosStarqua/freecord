import { Client } from '@freecord/sdk';
import { loopback } from '../tools/lab/loopback.mjs';
const stun = await loopback();
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { peer } from '../tools/lab/peer.mjs';
import { seed } from '../tools/lab/seed.mjs';
import { serve } from '../tools/dev-server/server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(join(tmpdir(), 'freecord-ui-')),
  port = Number(process.env.TEST_PEER_PORT || 18700);
const node = await peer(dir, port),
  servers = [],
  pages = [],
  errors = [];
let browser;
const click = (p, op, scope = '') =>
  p
    .locator(scope + ' [data-act="' + op + '"]')
    .first()
    .click();
const channel = (p, id) =>
  p
    .locator('[data-act=channel][data-id="' + id + '"]')
    .first()
    .click();
const submit = (p) => p.locator('[role="dialog"] [type=submit]').click();
const closeDialog = (p) => p.locator('[role="dialog"] button[aria-label="Close dialog"]').click();
async function send(p, text) {
  await p.locator('#draft').fill(text);
  await p.locator('#draft').press('Enter');
  await p.getByText(text, { exact: true }).first().waitFor();
}
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    args: [
      '--allow-loopback-in-peer-connection',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  const profiles = await seed(dir, port);
  for (const client of profiles.slice(0, 2)) {
    const s = await serve({ client, ice: stun.ice, mode: 'Local lab', port: 0 });
    servers.push(s);
    const p = await browser.newPage({ viewport: { width: 1370, height: 880 } });
    pages.push(p);
    p.setDefaultTimeout(12500);
    p.on('pageerror', (e) => {
      console.error(e);
      errors.push(e);
    });
    p.on('response', (r) => {
      if (r.status() >= 400)
        r.text()
          .then(console.error)
          .catch(() => {});
    });
    await p.goto('http://127.0.0.1:' + s.address().port);
    await p.locator('#chat .picture img').first().waitFor();
  }
  const [a, b] = pages;
  await send(a, 'This is a <b>message</b>');
  await b.getByText('This is a <b>message</b>', { exact: true }).waitFor();
  await channel(a, 'design');
  await a.locator('.poll button').first().click();
  await b.bringToFront();
  await channel(b, 'design');
  await b.getByText('1 votes', { exact: false }).waitFor();
  await a.bringToFront();
  await click(a, 'search');
  await a.locator('#panel input').fill('from:Kai message');
  await a.locator('.results [data-act=jump]').first().click();
  await a.locator('#chat .flash').waitFor();
  await click(a, 'invite', '#side');
  await a.locator('[role="dialog"] textarea').waitFor();
  assert.ok((await a.locator('[role="dialog"] textarea').inputValue()).length > 50);
  await closeDialog(a);
  await click(a, 'new-channel', '#side');
  await a.fill('[role="dialog"] [name=name]', 'release-notes');
  await submit(a);
  await a.locator('#top h2').getByText('release-notes').waitFor();
  await b.bringToFront();
  await b.locator('#side').getByText('release-notes').waitFor();
  await b.locator('#people [data-act=person]').filter({ hasText: 'Kai' }).first().click();
  await b.locator('[role="dialog"] [data-act=g-open]').click();
  await b.locator('#g-draft').fill('Private hello');
  await b.locator('#g-draft').press('Enter');
  await b.getByText('Private hello').waitFor();
  await a.bringToFront();
  await click(a, 'home', '#rail');
  await a.locator('#dm-list-items [data-act=g-open]').filter({ hasText: 'Mira' }).click();
  await a.locator('#chat').getByText('Private hello').waitFor();
  assert.match(new URL(a.url()).pathname, /^\/dm\/[A-Za-z0-9_-]+$/);
  await a.reload();
  await a.locator('#g-conversation').getByText('Private hello').waitFor({ timeout: 20000 });
  await click(a, 'room', '#rail');
  await a.locator('#side').getByText('release-notes').waitFor({ timeout: 20000 });
  console.log(
    '✓ Two browsers · literal text escaping, poll, search, navigation, invite, new channel, global DM and reload',
  );
  for (const p of [a, b]) {
    await p.bringToFront();
    await click(p, 'room', '#rail');
    await channel(p, 'lounge');
    await click(p, 'voice');
    await submit(p);
    await p.locator('#call video').first().waitFor();
  }
  await Promise.all(
    pages.map((p) =>
      p.waitForFunction(
        () =>
          [...document.querySelectorAll('figcaption')].some((x) =>
            x.textContent.endsWith('· connected'),
          ),
        null,
        { timeout: 30000 },
      ),
    ),
  );
  for (const p of pages)
    await p.waitForFunction(() =>
      document
        .querySelectorAll('video')[1]
        ?.srcObject?.getAudioTracks()
        .some((t) => !t.muted),
    );
  await click(b, 'camera');
  await a.waitForFunction(() => document.querySelectorAll('video')[1]?.videoWidth > 0);
  await click(b, 'soundboard');
  await click(b, 'tone', '[role="dialog"]');
  await click(b, 'ptt');
  await b.keyboard.down('v');
  await b.locator('.speaking').waitFor();
  await b.keyboard.up('v');
  await click(b, 'ptt');
  await click(b, 'mic');
  await b.getByText('Mira · Muted').waitFor();
  await click(b, 'hangup');
  await click(a, 'hangup');
  console.log('✓ Real RTCPeerConnection · fake microphones, remote video frame, mic toggle, hangup');
  await a.setViewportSize({ width: 390, height: 844 });
  await click(a, 'mobile');
  await channel(a, 'general');
  assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= 390));
  await a
    .locator('#upload')
    .setInputFiles({ name: 'hello.txt', mimeType: 'text/plain', buffer: Buffer.alloc(70000, 42) });
  await a.locator('#context').getByText('hello.txt').waitFor();
  await a.locator('#context').getByText('68 KiB').waitFor();
  await click(a, 'send');
  const card = (page) => page.locator('button.file').filter({ hasText: 'hello.txt' }).first();
  await card(a).waitFor({ timeout: 40000 });
  console.log('✓ Mobile navigation and 70,000-byte FreeMedia v1 attachment upload');
  await b.bringToFront();
  await channel(b, 'general');
  await card(b).waitFor({ timeout: 40000 });
  await card(b).click();
  const download = b.locator('[role="dialog"] a[download="hello.txt"]');
  await download.waitFor({ timeout: 40000 });
  const href = await download.getAttribute('href');
  assert.ok(href && href.startsWith('blob:'));
  const [dl] = await Promise.all([b.waitForEvent('download'), download.click()]);
  const downloaded = readFileSync(await dl.path());
  assert.equal(downloaded.length, 70000);
  assert.ok(downloaded.every((v) => v === 42));
  await closeDialog(b);
  console.log('✓ FreeMedia v1 attachment downloaded and verified byte-identical');
  const clean = [],
    origins = [];
  for (const i of [0, 1]) {
    const s = await serve({ client: new Client(join(dir, 'fresh' + i), port), port: 0, websiteKey: 'testsitekey' });
    servers.push(s);
    const p = await browser.newPage({ viewport: { width: 1300, height: 850 } });
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(e));
    clean.push(p);
    origins.push('http://127.0.0.1:' + s.address().port);
    await p.goto(origins[i]);
    await p.locator('[data-act=new]').waitFor();
  }
  const [owner, guest] = clean;
  await click(owner, 'new');
  await owner.fill('[name=nick]', 'Creator');
  await owner.fill('[name=name]', 'First room');
  await submit(owner);
  await click(owner, 'invite', '#side');
  const code = await owner.locator('[role="dialog"] textarea').inputValue();
  const linkWeb = await owner.locator('[role="dialog"] [name=link-web]').inputValue();
  const linkFreenet = await owner.locator('[role="dialog"] [name=link-freenet]').inputValue();
  assert.equal(linkWeb, 'https://freenet.org/open#testsitekey/?join=' + encodeURIComponent(code));
  assert.equal(
    linkFreenet,
    'http://freenet.localhost/v1/contract/web/testsitekey/#join=' + encodeURIComponent(code)
  );
  await closeDialog(owner);
  await guest.goto(origins[1] + '/?invitation=' + encodeURIComponent(code));
  await guest.locator('[role="dialog"] textarea').waitFor();
  assert.equal(await guest.locator('[role="dialog"] textarea').inputValue(), code);
  assert.equal(await guest.evaluate(() => location.search), '');
  await guest.fill('[name=nick]', 'Guest');
  await submit(guest);
  await guest.locator('#side .hero').getByText('First room').waitFor();
  await send(guest, 'Joined from scratch');
  await owner.bringToFront();
  await owner.getByText('Joined from scratch').waitFor();
  console.log('✓ Fresh onboarding, invite link and first private community message');
  assert.deepEqual(errors, []);
} catch (e) {
  for (const p of pages)
    console.error((await p.innerText('body')).slice(-700), await p.locator('#notice').textContent());
  throw e;
} finally {
  stun.close();
  await browser?.close();
  for (const server of servers) server.close();
  node.kill();
  if (node.exitCode === null && node.signalCode === null) await once(node, 'exit');
  rmSync(dir, { recursive: true, force: true });
}
