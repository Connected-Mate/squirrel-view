import { places, dist2, autumn, riverDistance, clamp, wrap } from './world.js';
import { Compass } from './map.js';
import { metres } from './text.js';
const $ = (id) => document.getElementById(id);

function text(id, value) {
  const node = $(id);
  if (node.textContent !== String(value)) node.textContent = value;
}
function keys(label, values = []) {
  const el = document.createElement('span');
  el.className = 'keyset';
  for (const key of values) {
    const tag = document.createElement('kbd');
    tag.textContent = key;
    el.append(tag);
  }
  if (label) el.append(document.createTextNode(label));
  return el;
}
export class Interface {
  constructor(player, controls) {
    this.p = player;
    this.controls = controls;
    this.compass = new Compass();
    this.until = 0;
    this.lastHint = '';
  }
  translate(t, lang) {
    this.t = t;
    this.lang = lang;
    document.documentElement.lang = lang;
    document.title = 'Squirrel View — ' + t('tag');
    $('language').textContent = lang === 'fr' ? 'EN' : 'FR';
    $('language').lang = lang === 'fr' ? 'en' : 'fr';
    $('language').setAttribute('aria-label', lang === 'fr' ? 'EN · English' : 'FR · Français');
    for (const node of document.querySelectorAll('[data-i]')) node.textContent = t(node.dataset.i);
    for (const node of document.querySelectorAll('[data-label]')) {
      const label = t(node.dataset.label);
      node.setAttribute('aria-label', label);
      node.title = label;
    }
    const fr = lang === 'fr';
    const bindings = this.controls.touch
      ? [
          ['move', t('stick')],
          ['sprint', t('push')],
          ['look', t('swipe')],
          ['jump', '↑'],
          ['climbOrBranch', '↟'],
          ['sniff', '≋'],
          ['inspect', t('bag')],
        ]
      : [
          ['move', ...(fr ? ['Z', 'Q', 'S', 'D'] : ['W', 'A', 'S', 'D'])],
          ['look', t('mouse'), '← →', 'R C'],
          ['sprint', t('shift')],
          ['jump', t('space')],
          ['climbOrBranch', 'E'],
          ['sniff', 'V'],
          ['inspect', 'G'],
          ['minimal', 'I'],
          ['map', 'M'],
          ['pause', t('esc'), 'P'],
        ];
    $('bindings').replaceChildren(
      ...bindings.map(([label, ...values]) => {
        const row = document.createElement('div');
        row.className = 'keyrow';
        row.textContent = t(label);
        row.append(keys('', values));
        return row;
      }),
    );
    $('shortcuts').replaceChildren(
      keys(t('move'), [fr ? 'ZQSD' : 'WASD']),
      keys(t('shortcutJump'), [t('space')]),
      keys(t('shortcutView'), ['V']),
      keys(t('shortcutMap'), ['M']),
      keys(t('pause'), [t('esc')]),
    );
    this.lastHint = '';
  }
  pause() {
    const t = this.t;
    text(
      'pause-text',
      this.p.found.size +
        '/' +
        places.length +
        ' ' +
        t('pausedInfo') +
        '  ·  ' +
        metres(this.p.distance, this.lang) +
        ' ' +
        t('travelled'),
    );
  }
  toast(message, duration = 2.3) {
    text('toast', message);
    $('toast').classList.add('show');
    this.until = this.p.elapsed + duration;
  }
  event(key, value) {
    const p = this.p,
      t = this.t;
    if (key === 'pickup' && value.rare)
      this.toast(p.gold.size === 6 ? t('allFound') : t('rareDone') + '  ·  ' + p.gold.size + '/6', 3);
    if (key === 'deposit') this.toast(t('saved') + '  +' + value);
    if (key === 'discover') this.toast(value[this.lang]);
    if (key === 'arrive' && p.elapsed >= this.until) this.toast(t('arrive'));
  }
  update() {
    const { p, t, lang } = this;
    const touch = this.controls.touch;
    text('bag', p.bag);
    text('bank', p.stored);
    text('gold', p.gold.size);
    const site = places.find((s) => dist2(p, s) <= s.radius ** 2);
    const region =
      site?.[lang] ?? t(riverDistance(p.x, p.z) < 1 ? 'water' : autumn(p.x, p.z) > 0.65 ? 'amber' : 'away');
    const mission =
      p.inDen() && !p.stored
        ? 'start'
        : p.gold.size === 6
          ? 'allHint'
          : site && site.id !== 'nest' && !p.gold.has(site.id)
            ? site.id === 'ruin'
              ? 'ruinHint'
              : site.id === 'pines'
                ? 'peakHint'
                : site.id === 'ford'
                  ? 'bridgeHint'
                  : 'rareHint'
            : !p.bag && !p.stored && site?.id === 'nest' && p.elapsed < 18
              ? 'nestHint'
              : p.bag > 0 && (!p.stored || site?.id === 'nest')
                ? 'stashHint'
                : 'wildHint';
    text('zone', region);
    text('mission', t(mission));
    const state = p.atTop
      ? 'summit'
      : p.climb
        ? 'climb'
        : p.water
          ? 'swim'
          : p.grounded
            ? p.lastFloor
            : 'air';
    $('inspect').setAttribute('aria-pressed', String(p.keepNut));
    $('hud').classList.toggle(
      'examining',
      p.keepNut || (p.bag > 0 && p.grounded && p.elapsed - p.grabbedAt < 0.68),
    );
    $('sniff').setAttribute('aria-pressed', String(p.scent > 0));
    const trail = p.scent ? p.trail() : null;
    const scent = $('scent');
    scent.hidden = !trail;
    if (trail) {
      const theta = wrap(Math.atan2(trail.x - p.x, p.z - trail.z) - p.yaw);
      const vertical = Math.atan2(p.y + 0.46 - trail.y, Math.sqrt(dist2(p, trail))) - p.pitch;
      const dx = clamp(theta * 0.46, -0.41, 0.41),
        dy = clamp(vertical * 0.72, -0.29, 0.29);
      scent.style.left = 50 + 100 * dx + '%';
      scent.style.top = 50 + 100 * dy + '%';
      const arrow = scent.firstElementChild;
      arrow.textContent = Math.abs(theta) < 0.26 && Math.abs(vertical) < 0.27 ? '◆' : '➤';
      arrow.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
      scent.lastElementChild.textContent = metres(
        Math.sqrt(dist2(p, trail) + (trail.y - p.y - 0.46) ** 2),
        lang,
      );
    }
    if ($('hud').dataset.motion !== state) {
      $('hud').dataset.motion = state;
      if (p.atTop) {
        this.toast(t('summit'), 2);
        this.showSummitUntil = p.elapsed + 5;
      }
    }
    if (this.until < p.elapsed) $('toast').classList.remove('show');
    const resting = p.support?.limb?.crown && !p.brace && p.speed < 0.1;
    if (resting && !this.resting) this.showEdgeUntil = p.elapsed + 4;
    this.resting = resting;
    let hint = '',
      key = '';
    if (p.atTop) {
      if (p.elapsed < this.showSummitUntil) {
        hint = 'stepOut';
        key = 'E';
      }
    } else if (p.climb) {
      if (p.ledge) {
        hint = 'branch';
        key = 'E';
      } else {
        hint = 'upDown';
        key = lang === 'fr' ? 'Z / S' : 'W / S';
      }
    } else if (p.brace) hint = 'release';
    else if (p.nearest && !p.water && p.noGrab <= 0) {
      hint = 'climb';
      key = 'E';
    } else if (resting && p.elapsed < this.showEdgeUntil) {
      hint = 'edge';
      key = t('space');
    } else if (p.support?.limb?.id === 'home-0' && p.z < -14.6 && Math.abs(p.yaw) < 0.81) {
      hint = 'gap';
      key = t('space');
    } else if (p.water && p.speed < 0.5) hint = 'swim';
    else if (touch && p.elapsed < 5) hint = 'tapLook';
    else if (!touch && !this.controls.locked && p.elapsed < 5) hint = 'drag';
    if (hint !== this.lastHint) {
      this.lastHint = hint;
      $('tip').hidden = !hint;
      if (hint) {
        $('tip').replaceChildren(keys(t(hint), key && !touch ? [key] : []));
        if (touch && key) {
          const icon = document
            .querySelector(hint === 'gap' || hint === 'edge' ? '#jump svg' : '#act svg')
            .cloneNode(true);
          $('tip').prepend(icon);
        }
        if (hint === 'stepOut') $('tip').append(keys(t('down'), [touch ? '↓' : 'S']));
      }
    }
    $('shortcuts').hidden = touch || p.elapsed > 26;
    $('act').classList.toggle('near', !!(p.ledge || (!p.climb && p.nearest)));
    this.compass.update(p, t, lang);
  }
}
