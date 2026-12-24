import { strict as assert } from 'node:assert';
import { chromium, webkit, firefox } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { serveSite } from '../tools/serve.mjs';

const engine = process.env.BROWSER ?? 'chromium';
const small = !!process.env.MOBILE;
const chromiumOptions = { args: ['--mute-audio'], channel: engine === 'chrome' ? 'chrome' : undefined };
const site = process.env.SITE ? null : await serveSite();
const url = process.env.SITE || site.url;
const browserType = { chrome: chromium, chromium, firefox, webkit }[engine];
const errors = [],
  requests = new Set();
let browser;
try {
  browser = await browserType.launch(browserType === chromium ? chromiumOptions : {});
  const context = await browser.newContext({
    viewport: small ? { width: 390, height: 844 } : { width: 1400, height: 875 },
    hasTouch: small,
    isMobile: small && engine !== 'firefox',
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const tap = async (selector) => {
    const loc = page.locator(selector);
    if (small) await loc.tap();
    else await loc.click();
  };
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(-440));
  });
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (response.status() >= 400) errors.push(response.status() + ' ' + path);
    requests.add(path.split('/').pop());
  });
  if (engine !== 'chrome')
    await page.addInitScript(() =>
      localStorage.setItem('squirrel-view.options.v1', JSON.stringify({ sound: false })),
    );
  const playReady = async () => {
    await page.waitForSelector('#play:enabled,#retry:not([hidden])', { timeout: 90000 });
    assert.ok(await page.locator('#retry').isHidden(), errors.join('\n') || 'Could not start WebGL');
  };
  const waitHud = () => page.waitForSelector('#hud:not([hidden])');
  const getSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('squirrel-view.game.v1')));
  const pause = () => (small ? tap('#pause') : page.keyboard.press('p'));
  const resume = () => tap('#continue');
  const started = Date.now();
  if (process.env.LDR === '1')
    await page.addInitScript(() => {
      const query = WebGL2RenderingContext.prototype.getExtension;
      WebGL2RenderingContext.prototype.getExtension = function (name) {
        if (/^EXT_color_buffer_(float|half_float)$/.test(name)) return null;
        return query.call(this, name);
      };
    });
  await page.goto(url);
  await playReady();
  console.log(engine, small ? 'touch' : 'keyboard', 'menu ready in', Date.now() - started, 'ms');
  assert.equal(await page.locator('video').count(), 0);
  for (const name of [
    'oak.bin',
    'forest.bin',
    'paws.bin',
    'flora.bin',
    'agx.bin',
    'trees.bin',
    'sky.webp',
    'heartwood.webp',
    'bedding.webp',
    'veins.webp',
    'game.js',
    'style.css',
  ])
    assert.ok(requests.has(name), 'Missing ' + name);
  if (process.env.AUDIT) {
    const scan = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      [],
    );
  }
  await tap('#language');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await tap('#language');
  await tap('#help');
  await tap('#ready');
  await tap('#play');
  await waitHud();
  assert.equal(await page.locator('#hud').getAttribute('data-motion'), 'nest');
  // Sample the frame actually presented by the browser. The opening
  // should retain a bright view outside and admit light to the right,
  // even without floating point colour attachments.
  const snapshot = await page.screenshot({ type: 'jpeg', quality: 90 });
  const photometry = await page.evaluate(async (jpeg) => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + jpeg;
    await image.decode();
    const meter = document.createElement('canvas');
    meter.width = 128;
    meter.height = 72;
    const ctx = meter.getContext('2d');
    ctx.drawImage(image, 0, 0, 128, 72);
    const mean = (x, y, w, h) => {
      const { data } = ctx.getImageData(x, y, w, h);
      let value = 0;
      for (let i = 0; i < data.length; i += 4)
        value += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      return Math.round(value / (w * h));
    };
    return { left: mean(6, 27, 17, 14), opening: mean(64, 24, 11, 11), right: mean(105, 27, 17, 14) };
  }, snapshot.toString('base64'));
  console.log('Hollow light', photometry);
  assert.ok(photometry.opening > photometry.left + 80, 'The aperture must open onto daylight');
  if (!small) assert.ok(photometry.right > photometry.left + 22, 'The shaft should fall on the right wall');
  if (small) {
    const stick = await page.locator('#stick').boundingBox();
    if (browserType === chromium) {
      const session = await context.newCDPSession(page);
      const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
      await touch('touchStart', [{ x: stick.x + stick.width / 2, y: stick.y + 18 }]);
      await page.waitForFunction(() => +document.getElementById('bag').textContent > 0);
      await touch('touchEnd', []);
      await session.detach();
    } else {
      // WebKit's Playwright client exposes taps, but no multi-touch drags.
      await page.mouse.move(stick.x + stick.width * 0.5, stick.y + 21);
      await page.mouse.down();
      await page.waitForFunction(() => +document.getElementById('bag').textContent > 0);
      await page.mouse.up();
    }
    await tap('#jump');
  } else {
    await page.keyboard.down('z');
    await page.waitForFunction(() => +document.getElementById('bag').textContent > 0);
    await page.keyboard.up('z');
    await page.keyboard.press('Space');
  }
  await page.waitForSelector('#hud[data-motion="air"]');
  await page.waitForFunction(() => document.getElementById('hud').dataset.motion !== 'air');
  await (small ? tap('#inspect') : page.keyboard.press('g'));
  await page.waitForSelector('#inspect[aria-pressed=true]', { state: 'attached' });
  assert.equal(await page.locator('#objective').isHidden(), true);
  assert.equal(await page.locator('#tip').isHidden(), true);
  await (small ? tap('#sniff') : page.keyboard.press('v'));
  await page.waitForSelector('#scent:not([hidden])');
  await (small ? tap('#map') : page.keyboard.press('m'));
  await page.waitForSelector('#map-panel:not([hidden])');
  const before = await getSave();
  assert.ok(before.distance > 2.5);
  assert.equal(await page.locator('#places button').count(), 7);
  await tap('#enlarge');
  await tap('#reduce');
  await page.locator('#places button').nth(3).click();
  assert.equal((await getSave()).waypoint.id, 'mushrooms');
  await tap('#back');
  await waitHud();
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(280);
  await page.keyboard.up('ArrowLeft');
  await pause();
  await page.waitForSelector('#pause-panel:not([hidden])');
  const saved = await getSave();
  assert.notEqual(saved.yaw, before.yaw);
  assert.ok(saved.bag > 0);
  assert.equal(await page.locator('#hud').getAttribute('data-view'), 'first');
  if (engine === 'chrome') {
    for (const src of ['creek.mp3', 'actions.mp3']) assert.ok(requests.has(src));
    assert.ok(requests.has('forest.ogg') || requests.has('forest.m4a'));
  }
  await tap('#open-help');
  await tap('#ready');
  await tap('#graphics');
  await tap('#graphics');
  await tap('#graphics');
  await tap('#minimal');
  await resume();
  assert.ok(await page.locator('#objective').isHidden());
  await pause();
  await tap('#minimal');
  await tap('#title-screen');
  await page.reload();
  await playReady();
  assert.match(await page.locator('#play').textContent(), /Reprendre/);
  await tap('#play');
  await waitHud();
  assert.equal(Number(await page.locator('#bag').textContent()), saved.bag);
  assert.match(await page.locator('#distance').textContent(), /amanites/);
  await pause();
  await tap('#return');
  await page.waitForFunction(() => +document.getElementById('bank').textContent > 0);
  assert.equal(await page.locator('#hud').getAttribute('data-motion'), 'nest');
  await pause();
  assert.equal((await getSave()).bag, 0);
  assert.deepEqual([...new Set(errors)], []);
  console.log('Movement, jump, inspection, scent, map, save, reload, nest and sound policy passed.');
} finally {
  await browser?.close();
  site?.close();
}
