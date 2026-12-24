import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { terrain } from '../game/world.js';
import { serveSite } from '../tools/serve.mjs';

// Start from an old save on the ground, then use only keyboard or touch input.
// Read the same save the player will resume, including after a page reload.
const site = process.env.SITE ? null : await serveSite();
const engine = process.env.BROWSER ?? 'chromium';
const browserType = { chrome: chromium, chromium, firefox, webkit }[engine];
const mobile = !!process.env.MOBILE;
if (mobile && browserType !== chromium) throw new Error('Multi-touch input requires Chrome or Chromium');
let browser;
try {
  browser = await browserType.launch(
    browserType === chromium
      ? {
          channel: engine === 'chrome' ? 'chrome' : undefined,
          args: ['--mute-audio'],
        }
      : {},
  );
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 800 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(-440));
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  await page.addInitScript(
    (start) => {
      localStorage.setItem('squirrel-view.options.v1', JSON.stringify({ sound: false }));
      if (!localStorage.getItem('squirrel-view.game.v1'))
        localStorage.setItem('squirrel-view.game.v1', JSON.stringify(start));
    },
    { version: 1, x: -6, y: terrain(-6, 71.25), z: 71.25, yaw: Math.PI, pitch: 0.035 },
  );
  await page.goto(process.env.SITE || site.url);
  const state = (motion) => page.waitForSelector('#hud:not([hidden])[data-motion="' + motion + '"]');
  const start = async () => {
    await page.waitForSelector('#play:enabled, #retry:not([hidden])', { timeout: 90000 });
    assert.ok(await page.locator('#retry').isHidden(), errors.join('\n') || 'WebGL failed to load');
    if (mobile) await page.tap('#play');
    else await page.click('#play');
  };
  const save = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event('pagehide'));
      return JSON.parse(localStorage.getItem('squirrel-view.game.v1'));
    });
  const pos = (p) => [p.x, p.y, p.z];
  const session = mobile && (await page.context().newCDPSession(page));
  const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const center = async (selector, offset = 0, id = 1) => {
    const rect = await page.locator(selector).boundingBox();
    return { x: rect.x + rect.width * 0.5, y: rect.y + rect.height * (0.5 + offset), id };
  };
  const move = async (up) => {
    if (mobile) return touch('touchStart', [await center('#stick', up ? -0.44 : 0.44)]);
    await page.keyboard.down('Shift');
    await page.keyboard.down(up ? 'z' : 's');
  };
  const stop = async () => {
    if (mobile) return touch('touchEnd', []);
    for (const key of ['z', 's', 'Shift']) await page.keyboard.up(key);
  };

  await start();
  await state('ground');
  await move(true);
  await state('climb');
  await state('summit');
  const top = await save();
  assert.equal(top.climbing, 'peak');
  assert.match(await page.locator('#tip').innerText(), /Descendre/);
  await page.waitForTimeout(1400);
  const still = await save();
  assert.deepEqual(pos(still), pos(top));
  assert.equal(still.distance, top.distance);
  assert.ok(still.pitch > -0.35 && still.pitch < 0);
  await stop();
  if (mobile) {
    await touch('touchStart', [{ x: 220, y: 370, id: 2 }]);
    await touch('touchMove', [{ x: 308, y: 325, id: 2 }]);
    await touch('touchEnd', []);
  } else {
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('r');
    await page.waitForTimeout(340);
    await page.keyboard.up('r');
    await page.keyboard.up('ArrowRight');
  }
  await page.waitForTimeout(200);
  const look = await save();
  assert.deepEqual(pos(look), pos(top));
  assert.ok(Math.abs(look.yaw - still.yaw) > 0.3 && look.pitch < still.pitch - 0.15);
  await page.reload();
  await start();
  await state('summit');
  const saved = await save();
  assert.deepEqual(pos(saved), pos(top));
  assert.ok(Math.abs(saved.yaw - look.yaw) < 1e-6 && saved.pitch === look.pitch);
  await move(false);
  await state('climb');
  await page.waitForTimeout(390);
  await stop();
  assert.ok((await save()).y < top.y - 0.6);
  await move(true);
  await state('summit');
  if (mobile) await touch('touchStart', [await center('#stick', -0.44), await center('#act', 0, 2)]);
  else await page.keyboard.press('e');
  await state('branch');
  const step = await save();
  await page.waitForTimeout(850);
  assert.deepEqual(pos(await save()), pos(step));
  await stop();
  await page.waitForTimeout(125);
  await move(true);
  await page.waitForTimeout(1500);
  await stop();
  const tip = await save();
  assert.ok(step.perch && tip.perch === step.perch && !tip.climbing);
  assert.ok(Math.hypot(tip.x - step.x, tip.z - step.z) > 1);
  if (mobile) await page.tap('#jump');
  else await page.keyboard.press('Space');
  await state('air');
  assert.equal(await page.locator('#hud').getAttribute('data-view'), 'first');
  assert.deepEqual(errors, []);
  console.log(
    engine,
    mobile ? 'Touch' : 'Keyboard',
    'summit, free look, resume, descent, branch edge and jump passed.',
  );
} finally {
  await browser?.close();
  site?.close();
}
