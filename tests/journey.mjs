import { chromium } from 'playwright';
import { serveSite } from '../tools/serve.mjs';
import assert from 'node:assert/strict';
// End-to-end playthrough with normal gamepad, mouse and pause input.
// No teleports, edits to the save or internal scene API are needed.
const site = process.env.SITE ? null : await serveSite();
const url = process.env.SITE || site.url;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER === 'chrome' ? 'chrome' : undefined,
    headless: true,
    args: ['--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 1380, height: 824 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message.slice(0, 320));
    console.log('error', errors.at(-1));
  });
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(-340));
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url().split('/').pop()]);
  });
  const route = [
    [0, -4],
    [2.2, -4],
    [2, -10.65],
    [3.12, -17.58],
    [4, -25],
    [-38, -51, 'run'],
    [41, -44, 'run'],
    [52, 32, 'run'],
    [-6, 71, 'run'],
    [-6, 72.4],
    [-6, 74, 'climb'],
    [-5, 69, 'branch'],
    [-41.92, 20, 'run'],
  ];
  for (let i = 0; i < 7; i++)
    route.push([
      -49 + 4.3 * Math.cos((i * 2 * Math.PI) / 9),
      20 + 4.3 * Math.sin((i * 2 * Math.PI) / 9),
      'jump',
    ]);
  route.push([0, -3.35, 'run']);
  // Read the normal browser save to steer, never set the player state.
  // Control the timing of the browser test only. Each frame presents two
  // simulation steps. The test gamepad slows at an approach and jumps on
  // the first step of each stone. Walls and slopes still affect movement.
  await page.addInitScript((recording) => {
    localStorage.setItem('squirrel-view.options.v1', JSON.stringify({ sound: false }));
    const native = window.requestAnimationFrame.bind(window);
    const pad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
      mapping: 'standard',
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    let tick = 0,
      base = 0,
      last = 0,
      frame = 0,
      idx = 0,
      rest = 0,
      finished = false;
    window.requestAnimationFrame = function (fn) {
      return native((ts) => {
        const active =
          document.getElementById('hud')?.hidden === false && !document.getElementById('panel')?.open;
        if (!active || !window.startCircuit || finished) return fn(ts);
        if (!base) {
          base = ts;
          last = ts;
          return fn(base);
        }
        if (last === ts) return fn(base + tick * (1000 / 45 + 0.000001));
        last = ts;
        window.dispatchEvent(new Event('pagehide'));
        const s = JSON.parse(localStorage.getItem('squirrel-view.game.v1'));
        const [x, z, action] = recording[idx] ?? [0, -3.35];
        const dx = x - s.x,
          dz = s.z - z,
          d = Math.hypot(dx, dz);
        const dir = Math.atan2(dx, dz);
        const axis = (x) => (x ? Math.sign(x) * 0.14 + x * 0.86 : 0);
        const branch = action === 'branch',
          climb = action === 'climb';
        if (
          !rest &&
          (branch ? s.gold.includes('pines') : climb ? s.climbing === 'peak' && s.y > 15.85 : d < 0.2)
        ) {
          rest = climb ? 1 : 18;
        }
        const fwd = rest ? 0 : climb || branch ? 1 : Math.min(1, d * 1.52);
        pad.axes[0] = 0;
        pad.axes[1] = -axis(fwd);
        pad.buttons[0].pressed = action === 'jump' && frame === 0;
        pad.buttons[2].pressed = climb && !!rest;
        pad.buttons[7].pressed = action === 'run' && d > 3 && !rest;
        if (!rest && !climb && !branch) {
          const event = new MouseEvent('mousemove', { bubbles: true });
          Object.defineProperty(event, 'movementX', { value: (dir - s.yaw) / 0.00235 });
          document.dispatchEvent(event);
        }
        tick++;
        frame++;
        fn(base + tick * (1000 / 45 + 0.000001));
        if (rest > 0 && --rest === 0) {
          frame = 0;
          idx++;
        }
        if (idx === recording.length || frame > 940 || tick > 6100) {
          finished = true;
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }));
          window.endCircuit = true;
        }
      });
    };
  }, route);
  await page.goto(url);
  await page.waitForSelector('#play:enabled', { timeout: 75000 });
  await page.click('#play');
  await page.waitForFunction(() => document.pointerLockElement?.id === 'world');
  await page.evaluate(() => (window.startCircuit = true));
  for (let i = 1; i <= 6; i++) {
    await page.waitForFunction(
      (n) => window.endCircuit || +document.querySelector('#gold').textContent >= n,
      i,
      { timeout: 150000 },
    );
    assert.ok(+(await page.locator('#gold').textContent()) >= i, 'Missed golden acorn ' + i);
  }
  await page.waitForFunction(() => window.endCircuit, null, { timeout: 155000 });
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('squirrel-view.game.v1')));
  console.log(
    Math.round(save.distance) +
      ' m travelled, ' +
      save.gold.length +
      ' golden acorns, ' +
      save.stored +
      ' acorns stored.',
  );
  assert.equal(save.gold.length, 6);
  assert.equal(save.found.length, 7);
  assert.equal(save.bag, 0);
  assert.ok(save.stored >= 6);
  assert.ok(save.distance > 400);
  await page.reload();
  await page.waitForSelector('#play:enabled', { timeout: 45000 });
  await page.click('#play');
  await page.waitForSelector('#hud:not([hidden])');
  assert.equal(await page.locator('#gold').innerText(), '6');
  assert.equal(+(await page.locator('#bank').innerText()), save.stored);
  await page.keyboard.press('m');
  await page.waitForSelector('#map-panel:not([hidden])');
  assert.equal(await page.locator('#places button use[href$="#star"]').count(), 6);
  assert.deepEqual(errors, []);
  console.log('Continuous play and saved supplies verified');
} finally {
  await browser?.close();
  site?.close();
}
