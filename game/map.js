import { WATER, TAU, clamp, grid, terrain, dist2, random, places, wrap, noise } from './world.js';
import { metres } from './text.js';

const byId = (id) => document.getElementById(id);
const { abs, atan2, cos, sin, sqrt, min, max } = Math;
const GOLD = '#ffdb82',
  PAPER = '#fff7e2',
  INK = '#203628';
const circle = (ctx, x, y, r, fill) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
};
function star(ctx, x, y, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8,
      d = r * (i % 2 ? 0.34 : 1);
    ctx.lineTo(x + sin(a) * d, y + cos(a) * d);
  }
  ctx.fillStyle = fill;
  ctx.fill();
}
function house(ctx, x, y, size, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(-1, -0.05);
  ctx.lineTo(0, -1);
  ctx.lineTo(1, -0.05);
  ctx.lineTo(0.73, -0.05);
  ctx.lineTo(0.73, 0.82);
  ctx.lineTo(0.2, 0.82);
  ctx.lineTo(0.2, 0.17);
  ctx.lineTo(-0.2, 0.17);
  ctx.lineTo(-0.2, 0.82);
  ctx.lineTo(-0.73, 0.82);
  ctx.lineTo(-0.73, -0.05);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}
export class Compass {
  constructor() {
    this.ctx = byId('compass').getContext('2d');
    this.distance = byId('distance');
  }
  update(p, t, lang) {
    const g = this.ctx;
    const dest = p.waypoint || places[0];
    const d = sqrt(dist2(p, dest));
    const a = wrap(atan2(dest.x - p.x, p.z - dest.z) - p.yaw);
    const x = clamp(a * 201, -272, 272);
    g.clearRect(0, 0, 600, 82);
    g.save();
    g.translate(300, 0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#172b21';
    g.shadowBlur = 6;
    g.shadowOffsetY = 2;
    g.font = 'bold 27px "DM Sans", sans-serif';
    const letters = ['N', 'E', 'S', lang === 'fr' ? 'O' : 'W'];
    for (let i = 0; i < 32; i++) {
      const dx = wrap((i * TAU) / 32 - p.yaw) * 201;
      if (abs(dx) > 291) continue;
      g.globalAlpha = clamp((290 - abs(dx)) / 100, 0, 1);
      g.fillStyle = PAPER;
      if (i % 8 === 0) g.fillText(letters[i / 8], dx, 24);
      g.fillRect(dx - 1, i % 4 === 0 ? 45 : 50, i % 4 === 0 ? 3 : 2, i % 4 === 0 ? 12 : 7);
    }
    g.globalAlpha = 1;
    g.beginPath();
    g.moveTo(-7, 1);
    g.lineTo(7, 1);
    g.lineTo(0, 9);
    g.fillStyle = GOLD;
    g.fill();
    g.fillStyle = PAPER;
    g.fillRect(-2, 43, 4, 22);
    if (p.waypoint || d > 6) {
      circle(g, x, 59, 17, INK);
      if (!p.waypoint || dest.id === 'nest') house(g, x, 59, 11, GOLD);
      else star(g, x, 59, 13, GOLD);
      if (abs(a) > 1.36) {
        const s = Math.sign(a);
        g.beginPath();
        g.moveTo(x + s * 19, 52);
        g.lineTo(x + s * 27, 59);
        g.lineTo(x + s * 19, 66);
        g.fillStyle = GOLD;
        g.fill();
      }
    }
    g.restore();
    const label = dest.id === 'nest' ? t('home') : dest[lang] || t('pin');
    const caption = d <= 6 && !p.waypoint ? '' : label + ' · ' + metres(d, lang);
    if (this.distance.textContent !== caption) this.distance.textContent = caption;
  }
}

// Draw from the same world data as the running game. The small relief cache
// is independent of the WebGL renderer, so panning doesn't move the player.
export class Atlas {
  constructor(player, save) {
    this.p = player;
    this.save = save;
    this.map = byId('atlas');
    this.g = this.map.getContext('2d');
    this.relief = document.createElement('canvas');
    byId('enlarge').onclick = () => this.zoom(1.45);
    byId('reduce').onclick = () => this.zoom(1 / 1.45);
    byId('clear-pin').onclick = () => this.set(null);
    this.map.onwheel = (e) => {
      e.preventDefault();
      this.zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18);
    };
    let drag;
    this.map.onpointerdown = (e) => {
      if (drag || e.button !== 0) return;
      this.map.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: this.x, cz: this.z, moved: false };
    };
    this.map.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.moved && dx * dx + dy * dy < 25) return;
      drag.moved = true;
      this.x = drag.cx - dx / this.scale;
      this.z = drag.cz - dy / this.scale;
      this.queue();
    };
    this.map.onpointerup = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (!drag.moved) {
        const b = this.map.getBoundingClientRect();
        const point = {
          x: (e.clientX - b.left - this.w / 2) / this.scale + this.x,
          z: (e.clientY - b.top - this.h / 2) / this.scale + this.z,
        };
        const site = places.find((s) => dist2(s, point) * this.scale ** 2 < 20 ** 2);
        this.set(site || point);
      }
      drag = null;
    };
    this.map.onlostpointercapture = () => {
      drag = null;
    };
  }
  open(t, lang) {
    this.t = t;
    this.lang = lang;
    const close = Math.hypot(this.p.x, this.p.z) < 105;
    this.x = close ? this.p.x * 0.25 : this.p.x;
    this.z = close ? 9 + this.p.z * 0.21 : this.p.z;
    this.span = close ? 179 : 125;
    this.resize();
    this.list();
  }
  resize() {
    const { width: w, height: h } = this.map.getBoundingClientRect();
    if (!w || !h) return;
    const dpr = min(devicePixelRatio, 2);
    this.w = w;
    this.h = h;
    this.map.width = Math.round(w * dpr);
    this.map.height = Math.round(h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }
  set(dest, center = false) {
    this.p.waypoint = dest ? { x: dest.x, z: dest.z, id: dest.id, fr: dest.fr, en: dest.en } : null;
    if (dest && center) {
      const inFrame =
        abs(dest.x - this.x) * this.scale < this.w / 2 - 18 &&
        abs(dest.z - this.z) * this.scale < this.h / 2 - 18;
      if (!inFrame) {
        this.x = dest.x;
        this.z = dest.z;
      }
    }
    this.save();
    this.list();
    this.draw(false);
  }
  list() {
    const p = this.p,
      t = this.t,
      target = p.waypoint,
      lang = this.lang;
    const list = byId('places');
    const caption = target
      ? t('marked') + ' · ' + (target[lang] || metres(sqrt(dist2(target, p)), lang))
      : t('choose');
    byId('map-caption').textContent = caption;
    byId('clear-pin').hidden = !target;
    list.replaceChildren();
    for (const s of places) {
      const b = document.createElement('button');
      const active = target?.id === s.id,
        done = p.gold.has(s.id);
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      const icon = s.id === 'nest' ? 'home' : done ? 'star' : 'pin';
      b.innerHTML =
        '<svg aria-hidden="true"><use href="assets/icons.svg#' + icon + '"/></svg><span></span><b></b>';
      b.querySelector('span').textContent = s[lang];
      b.querySelector('b').textContent = metres(sqrt(dist2(p, s)), lang);
      if (done || p.found.has(s.id)) b.title = done ? t('rareDone') : t('visited');
      b.onclick = () => {
        this.set(s, true);
        list.children[places.indexOf(s)].focus({ preventScroll: true });
      };
      list.append(b);
    }
  }
  zoom(factor) {
    this.span = clamp(this.span / factor, 38, 580);
    this.queue();
  }
  queue() {
    if (this.next) return;
    this.next = requestAnimationFrame(() => {
      this.next = 0;
      if (!byId('map-panel').hidden) this.draw();
    });
  }
  ground() {
    const canvas = this.relief;
    const scale = clamp(335 / max(this.w, this.h), 0.43, 1);
    const w = (canvas.width = Math.ceil(this.w * scale)),
      h = (canvas.height = Math.ceil(this.h * scale));
    const g = canvas.getContext('2d'),
      img = g.createImageData(w, h);
    const grain = random(1494);
    const row = new Float32Array(w);
    const dz = this.h / (this.scale * h),
      dx = this.w / (this.scale * w);
    for (let j = 0; j < h; j++) {
      const z = this.z + (j - h / 2) * dz;
      let prev = 0;
      for (let i = 0; i < w; i++) {
        const x = this.x + (i - w / 2) * dx,
          y = terrain(x, z);
        const n = (j * w + i) * 4;
        const shade = clamp((((i ? y - prev : 0) + (j ? y - row[i] : 0)) * 20) / dx, -32, 34);
        const tone =
          (grain() - 0.5) * 12 + shade + clamp(y * 3, -9, 30) + noise(x * 0.044, z * 0.044, 73) * 32;
        const contour = y > WATER + 0.23 && Math.floor(y / 2) !== Math.floor(prev / 2) && i > 0 ? 14 : 0;
        const edge = y < WATER + 0.29;
        const rgb = y < WATER ? [66, 133, 138] : edge ? [219, 193, 128] : [137, 159, 107];
        for (let k = 0; k < 3; k++) img.data[n + k] = rgb[k] + tone - contour;
        img.data[n + 3] = 255;
        prev = y;
        row[i] = y;
      }
    }
    g.putImageData(img, 0, 0);
  }
  draw(refresh = true) {
    const { g, w, h, x, z, p } = this;
    const scale = (this.scale = min(w, h) / this.span);
    const X = (a) => w * 0.5 + (a - x) * scale,
      Z = (b) => h * 0.5 + (b - z) * scale;
    if (refresh) this.ground();
    g.drawImage(this.relief, 0, 0, w, h);
    if (scale > 0.95) {
      const left = grid(x - w / 2 / scale),
        top = grid(z - h / 2 / scale);
      for (let i = left; i <= grid(x + w / 2 / scale); i++)
        for (let j = top; j <= grid(z + h / 2 / scale); j++) {
          // A far-away map view should never populate the streaming cache indefinitely.
          const key = i + ':' + j;
          const cached = p.forest.tiles.has(key);
          const tile = p.forest.tile(i, j);
          for (const t of tile.trees) {
            const r = clamp(scale * (1.55 + t.r), 2, 18);
            circle(g, X(t.x) + 0.29 * r, Z(t.z) + 0.37 * r, r, '#31553845');
            circle(g, X(t.x), Z(t.z), r, '#42694080');
            circle(g, X(t.x) - 0.24 * r, Z(t.z) - 0.23 * r, r * 0.69, '#60834899');
          }
          for (const l of tile.limbs)
            if (!l.tree) {
              g.strokeStyle = '#5e4d32';
              g.lineWidth = max(scale * 0.9, 2);
              g.beginPath();
              for (const pt of l.points) g.lineTo(X(pt.x), Z(pt.z));
              g.stroke();
            }
          for (const s of tile.rocks) circle(g, X(s.x), Z(s.z), scale * s.r, '#716953b0');
          if (!cached && (abs(i - grid(p.x)) > 7 || abs(j - grid(p.z)) > 7)) p.forest.tiles.delete(key);
        }
    }
    g.textAlign = 'center';
    g.font = '600 12px "DM Sans", sans-serif';
    g.lineJoin = 'round';
    for (const s of places) {
      const u = X(s.x),
        v = Z(s.z);
      const done = p.gold.has(s.id);
      circle(g, u, v, 13, PAPER);
      circle(g, u, v, 11.5, done ? '#99632b' : INK);
      if (s.id === 'nest') house(g, u, v, 7.5, PAPER);
      else star(g, u, v, 8.5, done ? GOLD : p.found.has(s.id) ? PAPER : '#bbcc9e');
      if (w > 410 && scale > 1.92) {
        const title = s[this.lang];
        const radius = g.measureText(title).width / 2;
        const tx = clamp(u, radius + 4, w - radius - 4);
        if (u >= 0 && u < w && v > 0 && v < h) {
          g.lineWidth = 3.5;
          g.strokeStyle = '#183221dd';
          g.strokeText(title, tx, v - 17);
          g.fillStyle = PAPER;
          g.fillText(title, tx, v - 17);
        }
      }
    }
    if (p.waypoint) {
      const u = X(p.waypoint.x),
        v = Z(p.waypoint.z);
      g.beginPath();
      g.moveTo(X(p.x), Z(p.z));
      g.lineTo(u, v);
      g.setLineDash([6, 6]);
      g.lineWidth = 2;
      g.strokeStyle = INK;
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(u, v, 17, 0, TAU);
      g.lineWidth = 4;
      g.strokeStyle = '#ffcb55';
      g.stroke();
      if (!p.waypoint.id) {
        circle(g, u, v, 10, INK);
        star(g, u, v, 9, GOLD);
      }
    }
    g.save();
    g.translate(X(p.x), Z(p.z));
    g.rotate(p.yaw);
    g.beginPath();
    g.moveTo(0, -16);
    g.lineTo(10, 11);
    g.lineTo(0, 7);
    g.lineTo(-10, 11);
    g.closePath();
    g.lineWidth = 3.5;
    g.strokeStyle = PAPER;
    g.stroke();
    g.fillStyle = '#be4c23';
    g.fill();
    g.restore();
    g.fillStyle = INK;
    g.font = 'bold 13px "DM Sans", sans-serif';
    g.fillText('N', 23, 22);
    g.beginPath();
    g.moveTo(23, 26);
    g.lineTo(29, 46);
    g.lineTo(23, 42);
    g.lineTo(17, 46);
    g.fill();
    const size = [1, 2, 5, 10, 20, 50, 100].find((l) => l * scale >= 40) ?? 100;
    g.fillRect(18, h - 20, size * scale, 2);
    g.fillRect(18, h - 24, 2, 6);
    g.fillRect(18 + size * scale - 2, h - 24, 2, 6);
    g.fillText(size + ' m', 18 + (size * scale) / 2, h - 28);
  }
}
