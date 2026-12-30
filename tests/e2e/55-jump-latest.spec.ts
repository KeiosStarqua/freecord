import { spec, assert, channel, send } from './harness.ts';

await spec('jump to latest', async (lab) => {
  const { page: kai } = await lab.open(0);
  const { page: mira } = await lab.open(1);
  await channel(kai, 'general');
  await channel(mira, 'general');
  for (let i = 0; i < 18; i++) await send(mira, `scroll filler ${i}`);
  await kai.locator('#chat').getByText('scroll filler 17', { exact: true }).waitFor();
  const jump = kai.locator('[data-act="jump-latest"]');
  const hidden = () =>
    jump.evaluate((el) => el.closest('[aria-hidden]')?.getAttribute('aria-hidden'));
  await kai.waitForFunction(() => {
    const el = document.querySelector('#chat');
    return !!el && el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
  });
  assert.equal(await hidden(), 'true');

  await kai.locator('#chat').evaluate((el) => {
    el.scrollTop = 0;
  });
  await kai.waitForFunction(
    () => document.querySelector('[data-act="jump-latest"]')?.closest('[aria-hidden]')?.getAttribute('aria-hidden') === 'false',
  );
  assert.match(await jump.innerText(), /Jump to latest/);
  lab.step('scrolling away from the newest message reveals Jump to latest');

  await send(mira, 'ping while scrolled up');
  await kai.waitForFunction(
    () => document.querySelector('[data-act="jump-latest"]')?.textContent?.includes('1 new message'),
  );
  assert.match(await jump.innerText(), /1 new message/);
  assert.equal(await jump.getAttribute('aria-label'), 'Jump to latest, 1 new message');
  assert.ok(
    await kai.locator('#chat').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight > 80),
    'must not follow new messages while scrolled up',
  );
  lab.step('new messages show an unread count without stealing the scroll position');

  await jump.click();
  await kai.waitForFunction(() => {
    const el = document.querySelector('#chat');
    return !!el && el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
  });
  await jump.evaluate((el) => el.closest('[aria-hidden]')?.getAttribute('aria-hidden') === 'true');
  await kai.locator('#chat').getByText('ping while scrolled up', { exact: true }).waitFor();
  assert.equal(await hidden(), 'true');

  await send(mira, 'after jump');
  await kai.locator('#chat').getByText('after jump', { exact: true }).waitFor();
  await kai.waitForFunction(() => {
    const el = document.querySelector('#chat');
    return !!el && el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
  });
  assert.equal(await hidden(), 'true');
  lab.step('Jump to latest returns to the end and resumes following new messages');
});
