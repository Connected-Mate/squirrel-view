// Change the render resolution without changing the simulation or UI scale.
// Require a sustained slowdown. A single slow frame while generating a
// new grove or resuming a tab should not reduce image quality.
export class Quality {
  constructor(small, preference = 0) {
    this.small = small;
    this.select(preference);
  }

  select(preference) {
    this.preference = preference;
    this.level = 0;
    this.fast = 0;
    this.resetWindow();
  }

  resetWindow() {
    this.time = 0;
    this.frames = 0;
  }

  get budget() {
    if (this.preference === 1) return 650000;
    if (this.preference === 2) return this.small ? 2050000 : 4300000;
    return (this.small ? [1000000, 710000, 490000] : [3200000, 1810000, 1070000])[this.level];
  }

  measure(dt) {
    if (this.preference !== 0 || !Number.isFinite(dt) || dt <= 0) return false;
    this.time += Math.min(dt, 0.1);
    this.frames++;
    if (this.time < 2.5) return false;
    const fps = this.frames / this.time;
    const level = this.level;
    this.resetWindow();
    this.fast = fps > 51 ? this.fast + 1 : 0;
    if (fps < 28 && level < 2) this.level++;
    if (this.fast >= 6 && level > 0) {
      this.level--;
      this.fast = 0;
    }
    return this.level !== level;
  }
}
