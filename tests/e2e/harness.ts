// Shared harness for UI end-to-end specs: isolated Freenet peer, seeded
// "Orbit Studio" lab (Kai, Mira, Atlas, Nova, Sora, Jules), loopback STUN,
// headless Chromium. One lab per spec file; the runner gives each its own port.
import { Client } from '@freecord/sdk';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { loopback } from '../../tools/lab/loopback.mjs';
import { peer } from '../../tools/lab/peer.mjs';
import { seed } from '../../tools/lab/seed.mjs';
import { serve } from '../../tools/dev-server/server.mjs';

export { default as assert } from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

// ---- selectors/actions shared by every spec --------------------------------
export const click = (p, op, scope = '') =>
  p
    .locator(scope + ' [data-act="' + op + '"]')
    .first()
    .click();
export const channel = (p, id) =>
  p
    .locator('[data-act=channel][data-id="' + id + '"]')
    .first()
    .click();
export const submit = (p) => p.locator('[role="dialog"] [type=submit]').click();
export async function send(p, text) {
  await p.locator('#draft').fill(text);
  await p.locator('#draft').press('Enter');
  await p.getByText(text, { exact: true }).first().waitFor();
}

/**
 * Run one spec. `fn(lab)` receives:
 *   lab.profiles            seeded SDK clients (0 Kai/owner, 1 Mira, ...)
 *   lab.dir, lab.port       temp home and peer port
 *   lab.open(i, opts)       new page served for seeded profile i -> { page, origin, server }
 *   lab.fresh(name, opts)   new page for a brand-new empty profile -> { page, origin, server }
 *   lab.step(label)         prints "✓ label" (call after each verified group)
 * Console/page errors fail the spec unless `lab.allowErrors` patterns match.
 */
export async function spec(name, fn, { viewport = { width: 1370, height: 880 } } = {}) {
  const stun = await loopback();
  const dir = mkdtempSync(join(tmpdir(), 'freecord-e2e-'));
  const port = Number(process.env.TEST_PEER_PORT || 18700);
  const node = await peer(dir, port);
  const servers = [];
  const pages = [];
  const errors = [];
  let browser;
  let freshCount = 0;
  const lab = {
    dir,
    port,
    stun,
    pages,
    allowErrors: [],
    step: (label) => console.log('✓ ' + label),
  };
  async function page(server, opts = {}) {
    const p = await lab.browser.newPage({ viewport: opts.viewport || viewport });
    p.setDefaultTimeout(opts.timeout || 12500);
    p.on('pageerror', (e) => errors.push(e));
    p.on('dialog', (d) => d.accept().catch(() => {}));
    pages.push(p);
    const origin = 'http://127.0.0.1:' + server.address().port;
    if (opts.goto !== false) await p.goto(origin + (opts.path || ''));
    return { page: p, origin, server };
  }
  try {
    browser = lab.browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || undefined,
      args: [
        '--allow-loopback-in-peer-connection',
        '--disable-features=WebRtcHideLocalIpsWithMdns',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });
    lab.profiles = await seed(dir, port);
    lab.open = async (i, opts = {}) => {
      const server = await serve({
        client: lab.profiles[i],
        ice: stun.ice,
        mode: 'Local lab',
        port: 0,
      });
      servers.push(server);
      const r = await page(server, opts);
      if (opts.ready !== false) await r.page.locator('#chat .picture img').first().waitFor();
      return r;
    };
    lab.fresh = async (label = 'fresh', opts = {}) => {
      const client = new Client(join(dir, label + freshCount++), port);
      const server = await serve({ client, ice: stun.ice, port: 0 });
      servers.push(server);
      const r = await page(server, opts);
      if (opts.ready !== false) await r.page.locator('[data-act=new]').waitFor();
      return { ...r, client };
    };
    await fn(lab);
    const bad = errors.filter((e) => !lab.allowErrors.some((re) => re.test(String(e?.message || e))));
    if (bad.length) throw Error('Uncaught page errors:\n' + bad.map((e) => e.stack || e).join('\n'));
    console.log('PASS ' + name);
  } catch (e) {
    for (const p of pages) {
      try {
        console.error('--- page', p.url(), '\n' + (await p.innerText('body')).slice(-600));
      } catch {}
    }
    console.error('FAIL ' + name);
    throw e;
  } finally {
    stun.close();
    await browser?.close();
    for (const s of servers) s.close();
    node.kill();
    if (node.exitCode === null && node.signalCode === null) await once(node, 'exit');
    rmSync(dir, { recursive: true, force: true });
  }
}
