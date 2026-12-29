import { spec, assert, click } from './harness.ts'

await spec('Preferences debug details list contract IDs and versions', async (lab) => {
  const { page } = await lab.open(0)
  const room = (await lab.profiles[0].rooms()).find((r: any) => r.name === 'Orbit Studio').owner_key
  const snapshot = await lab.profiles[0].call('snapshot', { room })
  assert.ok(snapshot.topics.length > 0, 'seeded community has loaded contract topics')

  await click(page, 'prefs', '#side')
  const dialog = page.locator('[role="dialog"]')
  await dialog.locator('[name=debug]').waitFor()
  assert.equal(await dialog.locator('[name=debug]').isChecked(), false)
  assert.equal(await dialog.locator('[aria-label="Debug details"]').count(), 0)

  await dialog.locator('[name=debug]').check()
  const details = dialog.locator('[aria-label="Debug details"]')
  await details.waitFor()
  const text = await details.innerText()
  assert.match(text, /Community/)
  assert.match(text, /Community contracts/)
  assert.match(text, /Channels/)
  assert.match(text, /Message storage/)
  assert.match(text, /policy v\d+/)
  for (const topic of snapshot.topics) assert.ok(text.includes(topic.key), 'missing contract ' + topic.key)
  lab.step('enabling Debug shows community, channel and message contract IDs with versions')

  await dialog.locator('[type=submit]').click()
  await dialog.waitFor({ state: 'hidden' })
  await click(page, 'prefs', '#side')
  const reopened = page.locator('[role="dialog"]')
  await reopened.locator('[name=debug]').waitFor()
  assert.equal(await reopened.locator('[name=debug]').isChecked(), true)
  await reopened.locator('[aria-label="Debug details"]').waitFor()
  lab.step('Debug preference persists after saving and reopening Preferences')
})
