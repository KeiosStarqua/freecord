import { spec, assert, click } from './harness.ts';
import * as H from './40-helpers.ts';

await spec('channel create dialog', async (lab) => {
  const { page: kai } = await lab.open(0);
  await click(kai, 'new-channel', '#side');
  const dialog = H.modal(kai);
  await dialog.waitFor();
  assert.equal(await H.modalTitle(kai), 'Create Channel');
  H.assertIncludes(await dialog.innerText(), 'in Orbit Studio');
  for (const label of ['Text', 'Voice', 'Forum', 'Announcement', 'Stage']) {
    assert.equal(await dialog.getByText(label, { exact: true }).count(), 1, label + ' type option');
  }
  assert.equal(await dialog.locator('[type=submit]').isDisabled(), true, 'submit disabled until named');

  await dialog.locator('#channel-name').fill('release-notes');
  assert.equal(await dialog.locator('[type=submit]').isDisabled(), false);
  await dialog.locator('[aria-label="Insert emoji"]').click();
  await dialog.getByRole('button', { name: 'Insert 🚀' }).click();
  assert.equal(await dialog.locator('#channel-name').inputValue(), 'release-notes🚀');
  await dialog.locator('#channel-name').fill('release-notes');
  await dialog.locator('[type=submit]').click();
  await dialog.waitFor({ state: 'hidden' });
  await kai.locator('#top h2').getByText('release-notes').waitFor();
  lab.step('create dialog validates name, inserts an emoji, creates a text channel');

  await click(kai, 'new-channel', '#side');
  await dialog.locator('label').filter({ hasText: 'Hang out together with voice' }).click();
  await dialog.locator('#channel-name').fill('voice-lab');
  await dialog.locator('[type=submit]').click();
  await dialog.waitFor({ state: 'hidden' });
  await kai.locator('#side').getByText('voice-lab').waitFor();
  lab.step('creates a voice channel from the type picker');

  await click(kai, 'new-channel', '#side');
  await dialog.locator('label').filter({ hasText: 'Create a space for organized discussions' }).click();
  await dialog.locator('#channel-name').fill('design-critique');
  const toggle = dialog.getByRole('switch', { name: 'Private Channel' });
  assert.equal(await toggle.getAttribute('data-state'), 'unchecked');
  await toggle.click();
  assert.equal(await toggle.getAttribute('data-state'), 'checked');
  await dialog.locator('select[name=read]').selectOption('design');
  await dialog.locator('summary').click();
  await dialog.locator('input[name=topic]').fill('Private design reviews');
  await dialog.locator('[type=submit]').click();
  await dialog.waitFor({ state: 'hidden' });
  await kai.locator('#side').getByText('design-critique').waitFor();

  const room = (await lab.profiles[0].rooms()).find((r) => r.name === 'Orbit Studio').owner_key;
  const snap = await lab.profiles[0].call('snapshot', { room });
  const created = snap.space.channels.find((c) => c.name === 'design-critique');
  assert.ok(created, 'private forum channel saved');
  assert.equal(created.type, 'forum');
  assert.equal(created.read, 'design');
  assert.equal(created.topic, 'Private design reviews');

  const { page: mira } = await lab.open(1);
  await mira.locator('#side').getByText('design-critique').waitFor();
  const { page: atlas } = await lab.open(2);
  await atlas.locator('#side .hero').waitFor();
  assert.equal(await atlas.locator('#side').getByText('design-critique').count(), 0);
  lab.step('creates a private forum restricted to one role; hidden from other roles');

  await kai.locator('#side .channel.active').hover();
  await kai.locator('#side .channel.active [data-act=change-channel]').click();
  await dialog.waitFor();
  assert.equal(await H.modalTitle(kai), 'Edit Channel');
  assert.equal(await dialog.locator('#channel-name').inputValue(), 'design-critique');
  assert.equal(await dialog.getByRole('switch', { name: 'Private Channel' }).getAttribute('data-state'), 'checked');
  assert.equal(await dialog.locator('select[name=read]').inputValue(), 'design');
  await H.closeModal(kai);
  lab.step('edit dialog opens with saved type, private toggle and role');
});
