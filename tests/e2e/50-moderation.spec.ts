import { spec, assert, channel } from './harness.ts';
import * as H from './40-helpers.ts';

await spec('moderation reports filter timeout', async (lab) => {
  const { keys } = await H.context(lab);
  const { page: kai } = await lab.open(0);
  const { page: mira } = await lab.open(1);
  await channel(kai, 'general');
  await channel(mira, 'general');
  const target = 'What are you all working on today? 👀';

  // Non-admin reports a message privately to the owner.
  await H.openPostMenu(mira, target);
  const reportBtn = H.modal(mira).locator('[data-act="report"]');
  assert.equal(await reportBtn.count(), 1);
  await reportBtn.click();
  await H.waitModalOpen(mira);
  await H.poll(async () => (await H.modalTitle(mira)) === 'Report a message', 'report dialog');
  await mira.locator('[role="dialog"] [name="note"]').fill('Spam test reason 9');
  await H.submitAndClose(mira);

  // Owner sees the report, including who sent it and the note.
  await H.reload(kai);
  await H.openManage(kai);
  await H.clickModalAct(kai, 'reports');
  await H.poll(async () => (await H.modalTitle(kai)) === 'Member reports', 'reports dialog');
  const reports = await H.modal(kai).innerText();
  H.assertIncludes(reports, 'Mira');
  H.assertIncludes(reports, 'Spam test reason 9');
  assert.equal(await H.modal(kai).locator('[data-act="jump"]').count(), 1);
  await H.closeModal(kai);

  // Admin message menu does not offer report; member manage menu hides admin entries.
  await H.openPostMenu(kai, target);
  assert.equal(await H.modal(kai).locator('[data-act="report"]').count(), 0);
  await H.closeModal(kai);

  await H.openManage(mira);
  for (const act of [
    'reports',
    'moderation',
    'roles',
    'settings',
    'stickers',
    'new-channel',
    'change-channel',
    'requests',
  ]) {
    assert.equal(await H.modal(mira).locator('[data-act="' + act + '"]').count(), 0, 'member sees ' + act);
  }
  assert.equal(await H.modal(mira).locator('[data-act="rules"]').count(), 1);
  assert.equal(await H.modal(mira).locator('[data-act="leave"]').count(), 1);
  await H.closeModal(mira);
  lab.step('member reports a message; owner sees report; admin actions hidden from member');

  // Owner hides the post: gone for everyone and after reload; report survives.
  await H.openPostMenu(kai, target);
  const hideBtn = H.modal(kai).locator('[data-act="hide"]');
  assert.equal((await hideBtn.innerText()).trim(), 'Hide in Freecord');
  await hideBtn.click();
  await H.waitModalClosed(kai);
  await H.waitNoChat(kai, target);
  await H.reload(mira);
  await H.waitNoChat(mira, target);
  await H.reload(kai);
  await H.waitNoChat(kai, target);
  await H.openManage(kai);
  await H.clickModalAct(kai, 'reports');
  H.assertIncludes(await H.modal(kai).innerText(), 'Spam test reason 9');
  await H.closeModal(kai);
  lab.step('owner hides a post for all members, persisted after reload');

  // Word filter blocks matching posts client-side with a notice.
  await H.openManage(kai);
  await H.clickModalAct(kai, 'roles');
  await H.poll(async () => (await H.modalTitle(kai)) === 'Roles & moderation', 'roles dialog');
  await H.clickModalAct(kai, 'filter');
  await H.poll(async () => (await H.modalTitle(kai)) === 'Filtered words', 'filter dialog');
  await kai.locator('[role="dialog"] [name="words"]').fill('forbiddenword');
  await H.submitAndClose(kai);

  await H.reload(mira);
  await mira.locator('#draft').fill('this has forbiddenword inside');
  await mira.locator('#draft').press('Enter');
  await H.waitNotice(mira, /Filtered word\. Review community rules\./);
  await H.sleep(800);
  assert.ok(!(await H.hasChat(mira, 'forbiddenword')));
  assert.equal(await mira.locator('#draft').inputValue(), 'this has forbiddenword inside');
  await H.sendChat(mira, 'clean message 7');
  await H.reload(kai);
  await H.waitChat(kai, 'clean message 7');
  assert.ok(!(await H.hasChat(kai, 'forbiddenword')));
  lab.step('word filter rejects matching message with notice, clean message passes');

  // Timeout: member cannot post in channels; owner still can; clearing restores posting.
  await H.openPerson(kai, keys[1]);
  await H.modal(kai).locator('[data-act="timeout"]').click();
  await H.waitModalOpen(kai);
  await H.poll(async () => (await H.modalTitle(kai)) === 'Freecord timeout', 'timeout dialog');
  await kai.locator('[role="dialog"] [name="mins"]').selectOption('5');
  await H.submitAndClose(kai);

  await H.reload(mira);
  assert.equal(await mira.locator('#draft').isDisabled(), true);
  H.assertIncludes(await mira.locator('#context').innerText(), 'Posting restricted in this channel');
  assert.equal(await mira.locator('#draft').getAttribute('placeholder'), 'Read only');
  assert.equal(await mira.locator('#write [data-act="send"]').isDisabled(), true);
  await H.sendChat(kai, 'owner during timeout 8');
  await H.poll(() => H.hasChat(mira, 'owner during timeout 8'), 'member receives during timeout');

  await H.openPerson(kai, keys[1]);
  await H.modal(kai).locator('[data-act="timeout"]').click();
  await H.waitModalOpen(kai);
  await kai.locator('[role="dialog"] [name="mins"]').selectOption('0');
  await H.submitAndClose(kai);
  await H.reload(mira);
  assert.equal(await mira.locator('#draft').isDisabled(), false);
  assert.equal(await mira.locator('#draft').getAttribute('placeholder'), 'Message #general');
  await H.sendChat(mira, 'mira after timeout 9');
  await H.reload(kai);
  await H.waitChat(kai, 'mira after timeout 9');
  await H.reload(mira);
  assert.equal(await mira.locator('#draft').isDisabled(), false);
  lab.step('timeout locks member composer in channels; clear restores and persists');
});
