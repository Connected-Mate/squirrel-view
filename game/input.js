import { clamp, wrap } from './world.js';

const byId = (id) => document.getElementById(id);
const movement = new Set([
  'KeyW',
  'KeyZ',
  'KeyA',
  'KeyQ',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowRight',
  'ArrowLeft',
  'ShiftRight',
  'ShiftLeft',
  'Space',
  'KeyE',
  'PageUp',
  'PageDown',
  'KeyR',
  'KeyC',
]);
const hotkeys = {
  KeyP: 'pause',
  Escape: 'escape',
  KeyM: 'map',
  KeyV: 'sniff',
  KeyG: 'inspect',
  KeyI: 'minimal',
  KeyF: 'fullscreen',
  KeyH: 'help',
  KeyB: 'audio',
};
const axis = (n) => (Math.abs(n) < 0.14 ? 0 : ((Math.abs(n) - 0.14) / 0.86) * Math.sign(n));

export class Controls {
  constructor(player, command) {
    this.p = player;
    this.command = command;
    this.world = byId('world');
    this.stick = byId('stick');
    this.knob = this.stick.firstElementChild;
    this.keys = new Set();
    this.touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
    this.locked = false;
    this.active = false;
    this.reset();
    document.body.classList.toggle('touch', this.touch);
    window.addEventListener('keydown', (e) => this.down(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.world;
      this.drag = null;
      if (this.locked && !this.active) document.exitPointerLock();
      if (was && !this.locked && this.active) this.command('pause');
    });
    document.addEventListener('mousemove', (e) => {
      if (this.active && this.locked) this.look(e.movementX * 0.00235, e.movementY * 0.00235);
    });
    this.world.addEventListener('mousedown', (e) => {
      if (!this.active || !this.locked) return;
      if (e.button === 0) this.command('inspect');
      if (e.button === 2) this.command('sniff');
    });
    this.world.oncontextmenu = (e) => e.preventDefault();
    this.world.onpointerdown = (e) => {
      if (!this.active || this.locked || this.drag) return;
      this.world.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    };
    this.world.onpointermove = (e) => {
      if (!this.active || this.locked || this.drag?.id !== e.pointerId) return;
      const dx = e.clientX - this.drag.x,
        dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      if (dx || dy) this.drag.moved = true;
      const speed = e.pointerType === 'touch' ? Math.PI / Math.min(530, innerWidth) : 0.0043;
      this.look(dx * speed, dy * speed * 0.79);
    };
    this.world.onpointerup = (e) => {
      if (this.drag?.id !== e.pointerId) return;
      if (!this.drag.moved && e.pointerType === 'mouse' && e.button === 0) this.capture();
      this.drag = null;
    };
    this.world.onlostpointercapture = (e) => {
      if (this.drag?.id === e.pointerId) this.drag = null;
    };
    this.stick.onpointerdown = (e) => {
      if (!this.active || this.stickId !== null) return;
      e.preventDefault();
      this.stickId = e.pointerId;
      this.stick.setPointerCapture(e.pointerId);
      this.steer(e);
    };
    this.stick.onpointermove = (e) => {
      if (e.pointerId === this.stickId) this.steer(e);
    };
    this.stick.onlostpointercapture = (e) => {
      if (e.pointerId === this.stickId) this.stopStick();
    };
    for (const [id, kind] of [
      ['jump', 'jump'],
      ['act', 'action'],
    ]) {
      const button = byId(id);
      button.onpointerdown = (e) => {
        if (!this.active) return;
        e.preventDefault();
        this[kind] = true;
      };
      button.onclick = (e) => {
        if (e.detail === 0) this[kind] = true;
      };
    }
  }

  steer(e) {
    const r = this.stick.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    const d = Math.hypot(x, y),
      range = 0.36 * r.width;
    const k = 1 / Math.max(range, d);
    this.stickX = axis(x * k);
    this.stickY = -axis(y * k);
    this.knob.style.transform = 'translate(' + x * k * range + 'px,' + y * k * range + 'px)';
    this.run = d > range * 1.14;
  }
  stopStick() {
    this.stickX = this.stickY = 0;
    this.stickId = null;
    this.run = false;
    this.knob.style.transform = '';
  }
  reset() {
    this.stopStick();
    this.keys.clear();
    this.drag = null;
    this.jump = this.action = false;
    this.padX = this.padY = this.panX = this.panY = 0;
    this.padRun = false;
  }
  look(dx, dy) {
    this.p.yaw = wrap(this.p.yaw + dx);
    this.p.pitch = clamp(this.p.pitch + dy, -1.532, 1.528);
  }
  capture() {
    if (!this.active || this.locked || this.touch || !this.world.requestPointerLock) return;
    try {
      // Some embedded browsers deny pointer lock. Drag and arrow keys still work.
      this.world.requestPointerLock()?.catch(() => {});
    } catch {}
  }
  set(active) {
    this.reset();
    this.active = active;
    if (active) {
      this.world.focus({ preventScroll: true });
      this.capture();
    } else if (document.pointerLockElement === this.world) document.exitPointerLock();
  }
  down(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const code = e.code;
    const action = hotkeys[code];
    if (action && !e.repeat) {
      if (this.command(action)) e.preventDefault();
      return;
    }
    if (!this.active) return;
    if (!movement.has(code)) return;
    e.preventDefault();
    this.keys.add(code);
    if (!e.repeat && code === 'Space') this.jump = true;
    if (!e.repeat && code === 'KeyE') this.action = true;
  }
  gamepad() {
    let pad;
    try {
      pad = navigator.getGamepads?.()?.find?.((g) => g?.mapping === 'standard');
    } catch {
      return;
    }
    if (!pad) {
      this.lastPad = 0;
      this.padX = this.padY = this.panX = this.panY = 0;
      this.padRun = false;
      return;
    }
    const mask = pad.buttons.slice(0, 12).reduce((bits, b, i) => bits + (b.pressed ? 1 << i : 0), 0);
    const press = mask & ~this.lastPad;
    this.lastPad = mask;
    if (press & (1 << 9)) this.command('pause');
    if (press & (1 << 8)) this.command('map');
    if (!this.active) return;
    this.padX = axis(pad.axes[0]);
    this.padY = -axis(pad.axes[1]);
    this.panX = axis(pad.axes[2]);
    this.panY = axis(pad.axes[3]);
    this.padRun = !!(mask & ((1 << 7) | (1 << 10)));
    if (press & 1) this.jump = true;
    if (press & 4) this.action = true;
    if (press & 8) this.command('sniff');
    if (press & 2) this.command('inspect');
  }
  sample(dt) {
    const key = (...codes) => Number(codes.some((code) => this.keys.has(code)));
    this.look(
      (key('ArrowRight') - key('ArrowLeft') + this.panX) * dt * 2.35,
      (key('PageDown', 'KeyC') - key('PageUp', 'KeyR') + this.panY) * dt * 1.55,
    );
    const forward = clamp(
      key('KeyW', 'KeyZ', 'ArrowUp') - key('KeyS', 'ArrowDown') + this.stickY + this.padY,
      -1,
      1,
    );
    const side = clamp(key('KeyD') - key('KeyA', 'KeyQ') + this.stickX + this.padX, -1, 1);
    const input = {
      forward,
      side,
      sprint: this.run || this.padRun || !!key('ShiftRight', 'ShiftLeft'),
      jump: this.jump,
      action: this.action,
    };
    this.jump = this.action = false;
    return input;
  }
}
