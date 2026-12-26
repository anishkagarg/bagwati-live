// Quality levels and the controller that picks between them from measured frame times.
export const LEVELS = {
  //        moving = pixel ratio while turning, still = one sharper picture once the bag stops
  low:    { moving: 1,    still: 1.75, detail: .33, shadows: false, rich: false, stitches: 'lines', rim: false },
  medium: { moving: 1.25, still: 2,    detail: .56, shadows: false, rich: false, stitches: 'boxes', rim: true },
  high:   { moving: 2,    still: 2,    detail: 1,  shadows: true,  rich: true,  stitches: 'boxes', rim: true }
};
const ORDER = ['low', 'medium', 'high'];

/** First guess from features only. Unknown or touch devices start low; measurement moves them from there. */
export function firstLevel() {
  const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1, mem = navigator.deviceMemory ?? 0, cores = navigator.hardwareConcurrency ?? 0;
  return touch || (mem && mem < 8) || cores < 8 ? 'low' : 'medium';
}
export class Quality {
  constructor(onChange, now = () => performance.now()) {
    this.now = now; this.onChange = onChange; this.auto = true; this.scale = 1; this.level = firstLevel();
    this.top = matchMedia('(pointer:coarse)').matches ? 1 : 2;      // phones: High only by hand, it costs heat and battery
    this.failed = new Set(); this.reset(); this.coolUntil = 0;
  }
  get settings() { return LEVELS[this.level]; }
  reset() { this.last = 0; this.time = 0; this.frames = 0; this.fps ??= 0; }
  set(level) { this.auto = level === 'auto'; this.scale = 1; if (this.auto) { this.failed.clear(); } else this.level = level; this.reset(); this.onChange(); }
  /** Forget the last frame, so waiting, loading or rebuilding is never counted as a slow frame. */
  pause() { this.last = 0; }
  /** Call once per drawn frame, with moving = true only while the user or the opening turn moves the bag. */
  frame(moving) {
    const t = this.now(); if (!moving) { this.last = 0; return; }
    const d = t - this.last; if (this.last && d < 1000) { this.time += d; this.frames++; } this.last = t;
    if (this.time < 2500) return;
    this.fps = this.frames / this.time * 1000; this.time = this.frames = 0;
    if (!this.auto || t < this.coolUntil) return;
    const i = ORDER.indexOf(this.level);
    if (this.fps < 27) {
      this.failed.add(this.level);                                  // never climb back to a level that was too slow
      if (this.scale > .75) this.scale = .75; else if (i > 0) { this.level = ORDER[i - 1]; this.scale = 1; } else return;
    } else if (this.fps > 50 && this.scale === 1 && i < this.top && !this.failed.has(ORDER[i + 1])) this.level = ORDER[i + 1];
    else return;
    this.coolUntil = t + 6000; this.last = 0; this.onChange();
  }
}
