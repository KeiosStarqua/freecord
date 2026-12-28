// Helpers shared by the people/DM/moderation/roles specs (prefix 40-).
import { assert } from './harness.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function poll(fn, label = 'condition', { timeout = 25000, interval = 200 } = {}) {
  const end = Date.now() + timeout;
  let last;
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

export async function context(lab) {
  const rooms = await lab.profiles[0].rooms();
  const room = rooms.find((r) => r.name === 'Orbit Studio').owner_key;
  const keys = [];
  for (let i = 0; i < 6; i++) {
    const rec = (await lab.profiles[i].rooms()).find((r) => r.owner_key === room);
    keys.push(rec.self_member_id);
  }
  return { room, keys };
}

export const modal = (p) => p.locator('#modal');
export const modalTitle = (p) => p.locator('#modal h2').innerText();
export const modalOpen = (p) => p.locator('#modal').evaluate((d) => d.open);
export const modalClosed = (p) => p.locator('#modal').evaluate((d) => !d.open);

export async function waitModalOpen(p) {
  await poll(() => modalOpen(p), 'modal open');
}

export async function waitModalClosed(p) {
  await poll(() => modalClosed(p), 'modal closed');
}

export async function closeModal(p) {
  if (await modalOpen(p)) {
    await p.locator('#modal header [data-act="close"]').click();
    await waitModalClosed(p);
  }
}

export async function pressSubmit(p) {
  await p.locator('#modal [type=submit]').click();
}

export async function submitAndClose(p) {
  await pressSubmit(p);
  await waitModalClosed(p);
}

export async function waitFormError(p, pattern) {
  await poll(async () => {
    const loc = p.locator('#modal .form-error');
    if (!(await loc.count())) return false;
    return pattern.test(await loc.innerText());
  }, 'form error ' + pattern);
}

export async function reload(p) {
  await p.reload();
  await p.locator('#side .me').waitFor();
  await p.locator('#chat .post').first().waitFor();
}

export async function reloadWelcome(p) {
  await p.reload();
  await p.locator('[data-act="new"]').waitFor();
}

export const chatText = (p) => p.locator('#chat').innerText();
export const hasChat = async (p, text) => (await chatText(p)).includes(text);

export async function waitChat(p, text) {
  await poll(() => hasChat(p, text), 'chat contains ' + JSON.stringify(text));
}

export async function waitNoChat(p, text) {
  await poll(async () => !(await hasChat(p, text)), 'chat omits ' + JSON.stringify(text));
}

export async function sendChat(p, text) {
  await p.locator('#draft').fill(text);
  await p.locator('#draft').press('Enter');
  await waitChat(p, text);
}

export async function waitNotice(p, pattern) {
  await poll(async () => {
    const n = p.locator('#notice');
    const cls = await n.getAttribute('class');
    if (!cls || !cls.includes('show')) return false;
    return pattern.test(await n.innerText());
  }, 'notice ' + pattern);
}

export async function openPerson(p, key) {
  await p.locator('#people .name[data-act="person"][data-id="' + key + '"]').click();
  await waitModalOpen(p);
}

export async function openSelfProfile(p) {
  await p.locator('#side .me [data-act="profile"]').first().click();
  await waitModalOpen(p);
}

export async function openManage(p) {
  await p.locator('#side .hero[data-act="manage"]').click();
  await waitModalOpen(p);
}

export async function clickModalAct(p, act, id) {
  const sel =
    '#modal [data-act="' + act + '"]' + (id === undefined ? '' : '[data-id="' + id + '"]');
  await p.locator(sel).first().click();
}

export async function postArticle(p, text) {
  const article = p.locator('#chat article.post').filter({ hasText: text }).first();
  await article.waitFor();
  return article;
}

export async function openPostMenu(p, text) {
  const article = await postArticle(p, text);
  await article.scrollIntoViewIfNeeded();
  await article.hover();
  await article.locator('[data-act="post-menu"]').click();
  await waitModalOpen(p);
}

export async function memberCount(p) {
  return (await p.locator('#people h3 span').innerText()).trim();
}

export async function rosterCaps(p) {
  return (await p.locator('#people .roster .cap').allInnerTexts()).map((s) => s.trim());
}

export async function rosterColor(p, key) {
  return p
    .locator('#people [data-act="person"][data-id="' + key + '"] strong')
    .first()
    .evaluate((el) => getComputedStyle(el).color);
}

export async function selectChannel(p, id) {
  await p.locator('#side [data-act="channel"][data-id="' + id + '"]').first().click();
  await poll(async () => (await p.locator('#side .channel.active [data-act="channel"]').getAttribute('data-id')) === id, 'channel ' + id);
}

export function assertIncludes(haystack, needle, label = '') {
  assert.ok(
    String(haystack).includes(needle),
    (label ? label + ': ' : '') + 'expected to include ' + JSON.stringify(needle) + ' in ' + JSON.stringify(String(haystack).slice(0, 400)),
  );
}
