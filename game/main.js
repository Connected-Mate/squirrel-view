import { Forest, clamp, along } from './world.js';
import { Squirrel } from './player.js';
import { ForestRenderer } from './renderer.js';
import { ForestAudio } from './audio.js';
import { Controls } from './input.js';
import { Atlas } from './map.js';
import { Interface } from './interface.js';
import { translations } from './text.js';
import { Quality } from './quality.js';

const $ = (id) => document.getElementById(id);
const bind = (id, fn) => $(id).addEventListener('click', fn);
const canvas = $('world'),
  panel = $('panel');
const SAVE = 'squirrel-view.game.v1',
  PREF = 'squirrel-view.options.v1';
let storage = true,
  ready = false,
  played = false,
  failed = false;
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function write(key, state) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    storage = false;
  }
}
const options = read(PREF) || {};
let language = options.language === 'en' ? 'en' : 'fr',
  t = translations(language);
let quality = [1, 2].includes(options.quality) ? options.quality : 0;
const audio = new ForestAudio(options.sound !== false);
const forest = new Forest(),
  demo = new Squirrel(forest);
// The title looks along the actual sunlit branch. This separate viewpoint
// never advances the player's simulation or touches a saved position.
const perch = along(
  forest.home.limbs.find((arm) => arm.id === 'home-0'),
  0.059,
);
Object.assign(demo, { x: perch.x, y: perch.y, z: perch.z, base: perch.y });
const saved = read(SAVE);
const p = new Squirrel(
  forest,
  (event, value) => {
    audio.play(event, value);
    ui.event(event, value);
  },
  saved,
);
const controls = new Controls(p, command);
const ui = new Interface(p, controls);
const atlas = new Atlas(p, save);
const small = controls.touch || innerWidth < 740;
const display = new Quality(small, quality);
let renderer,
  minimal = !!options.minimal;
let mode = 'menu',
  from = 'menu';
let lastSaved = p.elapsed,
  lastFrame = 0,
  time = 0,
  accumulator = 0,
  lastHud = -1,
  lastSound = -1;
const step = 1 / 90;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
p.reducedMotion = reduced;

function save() {
  if (!played) return;
  write(SAVE, p.serialize());
  lastSaved = p.elapsed;
}
function settings() {
  write(PREF, { language, quality, sound: audio.enabled, minimal });
  $('hud').classList.toggle('minimal', minimal);
  $('minimal').setAttribute('aria-pressed', String(minimal));
  $('minimal').setAttribute('aria-label', ($('minimal').title = t(minimal ? 'standard' : 'minimal')));
  $('graphics').textContent = t('graphics') + ' · ' + t('qualities')[quality];
  for (const button of document.querySelectorAll('.sound')) {
    button.setAttribute('aria-label', (button.title = t(audio.enabled ? 'soundOff' : 'soundOn')));
    button
      .querySelector('use')
      .setAttribute('href', 'assets/icons.svg#' + (audio.enabled ? 'volume' : 'muted'));
  }
  $('fullscreen').hidden = !document.fullscreenEnabled;
}
function menuLabels() {
  document.querySelector('#play span').textContent = t(played || p.elapsed > 0 ? 'resume' : 'play');
  $('save-note').textContent = t(!storage ? 'unavailable' : played || p.elapsed > 0 ? 'restore' : 'auto');
}
function translate() {
  t = translations(language);
  ui.translate(t, language);
  settings();
  menuLabels();
}
function budget() {
  renderer.economy = quality === 1;
  renderer.pixelBudget = display.budget;
  renderer.extraSamples = quality === 2;
  renderer.reflect = quality !== 1 && display.level === 0;
  renderer.resize();
}
function scene() {
  const isTitle = mode === 'menu' || !played || !$('menu').hidden;
  renderer.draw(isTitle ? demo : p, time, 0.016, isTitle);
}
function resume() {
  if (!ready || failed) return;
  if (panel.open) panel.close();
  mode = 'play';
  played = true;
  $('menu').hidden = true;
  $('hud').hidden = false;
  controls.set(true);
  audio.set(true);
  accumulator = lastFrame = 0;
  display.resetWindow();
  lastHud = lastSound = -1;
  ui.update();
  renderer.lastShadow.set(10000, 0, 0);
  scene();
}
function title() {
  save();
  if (panel.open) panel.close();
  mode = 'menu';
  from = 'menu';
  controls.set(false);
  audio.set(false);
  $('hud').hidden = true;
  $('menu').hidden = false;
  menuLabels();
  scene();
  $('play').focus({ preventScroll: true });
}
function open(screen) {
  if (mode === 'play') {
    save();
    controls.set(false);
    audio.set(false);
  }
  from = mode;
  mode = screen;
  panel.classList.toggle('map', screen === 'map');
  for (const name of ['pause', 'about', 'help', 'map']) $(name + '-panel').hidden = screen !== name;
  $('panel-title').textContent = t(screen);
  if (screen === 'pause') ui.pause();
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  if (screen === 'map') atlas.open(t, language);
  $(screen === 'pause' ? 'continue' : 'back').focus({ preventScroll: true });
}
function back() {
  if (mode === 'pause' || from === 'play') resume();
  else if (from === 'pause') open('pause');
  else {
    mode = 'menu';
    panel.close();
  }
}
function toggleAudio() {
  audio.enabled = !audio.enabled;
  audio.set(mode === 'play');
  settings();
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen();
  } catch {}
}
function command(key) {
  if (!ready || failed) return false;
  if (key === 'minimal') {
    minimal = !minimal;
    settings();
    return true;
  }
  if (key === 'fullscreen') {
    fullscreen();
    return true;
  }
  if (key === 'audio') {
    toggleAudio();
    return true;
  }
  if (mode !== 'play') {
    if (
      (key === 'escape' && panel.open) ||
      (mode === 'map' && key === 'map') ||
      (mode === 'help' && key === 'help') ||
      (mode === 'pause' && key === 'pause')
    ) {
      back();
      return true;
    }
    if ((mode === 'pause' && key === 'map') || ((mode === 'pause' || mode === 'menu') && key === 'help')) {
      open(key);
      return true;
    }
    return false;
  }
  switch (key) {
    case 'sniff':
      p.keepNut = false;
      p.scent = p.scent > 0 ? 0 : 4;
      if (p.scent && !p.trail()) ui.toast(t('none'));
      break;
    case 'inspect':
      if (!p.bag) ui.toast(t('empty'), 1.4);
      else {
        p.keepNut = !p.keepNut;
        if (!p.keepNut) p.grabbedAt = -20;
        p.scent = 0;
      }
      break;
    case 'map':
    case 'help':
      open(key);
      break;
    case 'escape':
    case 'pause':
      open('pause');
      break;
    default:
      return false;
  }
  return true;
}
bind('play', resume);
bind('continue', resume);
bind('back', back);
bind('ready', back);
bind('title-screen', title);
bind('language', () => {
  language = language === 'fr' ? 'en' : 'fr';
  translate();
});
bind('help', () => open('help'));
bind('open-help', () => open('help'));
bind('about', () => open('about'));
bind('open-map', () => open('map'));
for (const key of ['sniff', 'inspect', 'map', 'pause', 'fullscreen', 'minimal'])
  bind(key, () => command(key));
for (const button of document.querySelectorAll('.sound')) button.onclick = toggleAudio;
bind('graphics', () => {
  quality = (quality + 1) % 3;
  display.select(quality);
  settings();
  budget();
  scene();
});
bind('return', () => {
  p.spawn();
  p.waypoint = null;
  save();
  resume();
});
bind('retry', () => location.reload());
panel.addEventListener('cancel', (e) => {
  e.preventDefault();
  back();
});
panel.addEventListener('click', (e) => {
  if (e.target !== panel) return;
  const r = panel.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) back();
});
window.addEventListener('resize', () => {
  if (renderer) renderer.resize();
  if (ready && !failed) scene();
  if (mode === 'map') atlas.resize();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play') open('pause');
  lastFrame = 0;
});
window.addEventListener('pagehide', save);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && mode === 'menu' && document.activeElement === document.body && ready) resume();
});

function fail(message) {
  failed = true;
  save();
  audio.set(false);
  controls.set(false);
  if (panel.open) panel.close();
  $('splash').hidden = false;
  $('loading').textContent = t(message);
  $('retry').hidden = false;
  $('progress').hidden = true;
}
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  fail('context');
});
let menuFrame = 0;
function frame(stamp) {
  if (failed) return;
  requestAnimationFrame(frame);
  const delta = lastFrame ? clamp((stamp - lastFrame) / 1000, 0, 0.1) : 0;
  lastFrame = stamp;
  if (document.hidden) return;
  if (mode === 'menu') {
    if (reduced || stamp - menuFrame < 1000 / 30 - 1) return;
    const dt = clamp((stamp - menuFrame) / 1000, 0, 0.08);
    menuFrame = stamp;
    time += dt;
    renderer.draw(demo, time, dt, true);
    return;
  }
  controls.gamepad();
  if (mode !== 'play') return;
  if (display.measure(delta)) budget();
  accumulator += delta;
  while (accumulator >= step) {
    p.tick(step, controls.sample(step));
    accumulator -= step;
  }
  time += delta;
  renderer.draw(p, time, delta);
  if (p.elapsed - lastHud >= 1 / 30) {
    ui.update();
    lastHud = p.elapsed;
  }
  if (p.elapsed - lastSound >= 0.15) {
    audio.update(p);
    lastSound = p.elapsed;
  }
  if (p.elapsed - lastSaved >= 4) save();
}

async function start() {
  translate();
  $('menu').inert = true;
  try {
    renderer = new ForestRenderer(canvas, forest, small);
    budget();
    await renderer.load(demo, (v) => {
      $('progress').value = 0.18 + v * 0.78;
    });
    if (failed) return;
    $('progress').value = 1;
    ready = true;
    $('menu').inert = false;
    $('play').disabled = false;
    $('splash').hidden = true;
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    fail('error');
  }
}
start();
