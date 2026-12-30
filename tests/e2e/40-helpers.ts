// Helpers shared by the people/profile/moderation e2e specs.
import { assert } from './harness.ts';

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function poll(
  fn: () => Promise<unknown> | unknown,
  label = 'condition',
  { timeout = 25000, interval = 200 } = {},
) {
  const end = Date.now() + timeout;
  let last: any;
  while (Date.now() < end) {
    try {
      if (await fn()) return;
    } catch (e) {
      last = e;
    }
    await sleep(interval);
  }
  throw new Error('Timed out waiting for ' + label + (last ? ' · ' + last.message : ''));
}

export async function context(lab: any) {
  const rooms = await lab.profiles[0].rooms();
  const room = rooms.find((r: any) => r.name === 'Orbit Studio').owner_key;
  const keys: string[] = [];
  for (let i = 0; i < 6; i++) {
    const rec = (await lab.profiles[i].rooms()).find((r: any) => r.owner_key === room);
    keys.push(rec.self_member_id);
  }
  return { room, keys };
}

export const modal = (p: any) => p.locator('[role="dialog"]');
export const modalTitle = (p: any) => p.locator('[role="dialog"] h2').innerText();
export const modalOpen = (p: any) => p.locator('[role="dialog"]').isVisible();

export async function waitModalOpen(p: any) {
  await p.locator('[role="dialog"]').waitFor({ state: 'visible' });
}

export async function waitModalClosed(p: any) {
  await poll(async () => !(await modalOpen(p)), 'modal closed');
}

export async function closeModal(p: any) {
  if (await modalOpen(p)) {
    await p.locator('[role="dialog"] [aria-label="Close dialog"]').click();
    await waitModalClosed(p);
  }
}

export async function submitAndClose(p: any) {
  await p.locator('[role="dialog"] [type=submit]').click();
  await waitModalClosed(p);
}

export async function reload(p: any) {
  await p.reload();
  await p.locator('#side .me').waitFor();
  await p.locator('#chat .post').first().waitFor();
}

export const chatText = (p: any) => p.locator('#chat').innerText();
export const hasChat = async (p: any, text: string) => (await chatText(p)).includes(text);

export async function waitChat(p: any, text: string) {
  await poll(() => hasChat(p, text), 'chat contains ' + JSON.stringify(text));
}

export async function waitNoChat(p: any, text: string) {
  await poll(async () => !(await hasChat(p, text)), 'chat omits ' + JSON.stringify(text));
}

export async function sendChat(p: any, text: string) {
  await p.locator('#draft').fill(text);
  await p.locator('#draft').press('Enter');
  await waitChat(p, text);
}

export async function waitNotice(p: any, pattern: RegExp) {
  await poll(async () => {
    const n = p.locator('#notice');
    const cls = await n.getAttribute('class');
    if (!cls || !cls.includes('show')) return false;
    return pattern.test(await n.innerText());
  }, 'notice ' + pattern);
}

export async function openPerson(p: any, key: string) {
  await p.locator('#people .name[data-act="person"][data-id="' + key + '"]').click();
  await waitModalOpen(p);
}

export async function openSelfProfile(p: any) {
  await p.locator('#side .me [data-act="profile"]').first().click();
  await waitModalOpen(p);
}

export async function openSettings(p: any) {
  if (!(await p.locator('#settings-page').count())) {
    await p.locator('#side [data-act="settings"]').click();
    await p.locator('#settings-page').waitFor();
  }
}

export async function backToCommunity(p: any) {
  if (await p.locator('#settings-page').count()) {
    await p.locator('#side [data-act="settings-back"]').click();
    await p.locator('#chat').waitFor();
  }
}

export async function settingsAction(p: any, act: string) {
  await openSettings(p);
  await p.locator('#side [data-act="' + act + '"]').click();
}

export async function clickModalAct(p: any, act: string, id?: string) {
  const sel =
    '[role="dialog"] [data-act="' + act + '"]' + (id === undefined ? '' : '[data-id="' + id + '"]');
  await p.locator(sel).first().click();
}

export async function openPostMenu(p: any, text: string) {
  const article = p.locator('#chat article.post').filter({ hasText: text }).first();
  await article.waitFor();
  await article.scrollIntoViewIfNeeded();
  await article.hover();
  await article.locator('[data-act="post-menu"]').click();
  await waitModalOpen(p);
}

export async function memberCount(p: any) {
  return (await p.locator('#people h3 span').innerText()).trim();
}

export async function rosterCaps(p: any) {
  return (await p.locator('#people .roster .cap').allInnerTexts()).map((s: string) => s.trim());
}

export async function rosterColor(p: any, key: string) {
  return p
    .locator('#people [data-act="person"][data-id="' + key + '"] strong')
    .first()
    .evaluate((el: Element) => getComputedStyle(el).color);
}

export function assertIncludes(haystack: unknown, needle: string, label = '') {
  assert.ok(
    String(haystack).includes(needle),
    (label ? label + ': ' : '') +
      'expected to include ' +
      JSON.stringify(needle) +
      ' in ' +
      JSON.stringify(String(haystack).slice(0, 400)),
  );
}
