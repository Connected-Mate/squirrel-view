// All sounds are recorded buffers from Sound. Only gains, playback positions
// and playback rates change at runtime. No network services or music.
import { clamp, riverDistance } from './world.js';

export class ForestAudio {
  constructor(enabled) {
    this.enabled = enabled;
    this.active = false;
    this.samples = {};
    this.steps = 0;
  }
  async load(id, sources) {
    for (const src of sources) {
      try {
        const response = await fetch('media/' + src);
        if (!response.ok) continue;
        const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
        this.samples[id] = buffer;
        if (id !== 'actions') {
          const loop = this.ctx.createBufferSource();
          loop.buffer = buffer;
          loop.loop = true;
          loop.loopStart = id === 'creek' ? 2.2 : 0;
          loop.loopEnd = buffer.duration;
          const gain = this.ctx.createGain();
          gain.gain.value = id === 'creek' ? 0 : 0.54;
          loop.connect(gain).connect(this.master);
          loop.start(0, loop.loopStart);
          if (id === 'creek') this.water = gain;
        }
        return;
      } catch {
        /* Try the alternate codec. Playback is optional. */
      }
    }
  }
  set(active) {
    this.active = active;
    if (!this.ctx && this.enabled && active && window.AudioContext) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.ctx.destination);
        const opus = !!new Audio().canPlayType('audio/ogg; codecs="opus"');
        this.load('forest', opus ? ['forest.ogg', 'forest.m4a'] : ['forest.m4a', 'forest.ogg']);
        this.load('actions', ['actions.mp3']);
        this.load('creek', ['creek.mp3']);
      } catch {
        return;
      }
    }
    if (!this.master) return;
    const on = this.enabled && active;
    if (on && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.master.gain.setTargetAtTime(on ? 0.86 : 0, this.ctx.currentTime, 0.065);
    clearTimeout(this.timer);
    if (!on) this.timer = setTimeout(() => this.ctx.suspend().catch(() => {}), 350);
  }
  update(player) {
    if (!this.water) return;
    const d = Math.max(0, riverDistance(player.x, player.z));
    const volume = clamp(1 - d / 14, 0, 1) ** 2;
    this.water.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.28);
  }
  clip(id, at, length, volume, rate = 1) {
    const sample = this.samples[id];
    if (!sample || !this.enabled || !this.active) return;
    const now = this.ctx.currentTime;
    const node = this.ctx.createBufferSource();
    node.buffer = sample;
    node.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.005);
    gain.gain.setValueAtTime(volume, now + (length / rate) * 0.6);
    gain.gain.linearRampToValueAtTime(0, now + length / rate);
    node.connect(gain).connect(this.master);
    node.start(now, at, length);
  }
  play(type, value) {
    const rate = 0.9 + Math.random() * 0.22;
    if (type === 'pickup') this.clip('actions', 6.12, 0.39, 0.42, value.rare ? 1.26 : rate);
    if (type === 'deposit') this.clip('actions', 8.23, 1, 0.46);
    if (type === 'jump') this.clip('actions', 4, 0.94, 0.33, 1.27);
    if (type === 'splash') this.clip('creek', 0.01, 1.9, 0.45, rate);
    if (type === 'land') this.clip('actions', 2.62, 0.35, 0.37 * value, 0.73 * rate);
    if (type === 'grab') this.clip('actions', 0.03, 0.37, 0.38, 0.76 * rate);
    if (type === 'step') {
      const i = this.steps++ % 3;
      if (value === 'water') this.clip('creek', 0.72 + i * 0.32, 0.23, 0.18, rate);
      else if (value === 'ground') this.clip('actions', [2.07, 2.29, 3.13][i], 0.21, 0.17, rate);
      else this.clip('actions', [0.015, 0.255, 0.49][i], 0.21, 0.155, rate);
    }
  }
}
