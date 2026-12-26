// Quality levels, and the controller that picks between them from how fast this device really draws the bag.
export const LEVELS = {
  //        moving = pixel ratio while turning, still = one sharper picture once the bag stops
  low:    { moving: 1,    still: 2, detail: .33, shadows: false, rich: false, stitches: 'lines', rim: false },
  medium: { moving: 1.25, still: 2,    detail: .56, shadows: false, rich: false, stitches: 'boxes', rim: true },
  high:   { moving: 2,    still: 2,    detail: 1,  shadows: true,  rich: true,  stitches: 'boxes', rim: true }
};
const ORDER = ['low', 'medium', 'high'];

// Milliseconds to draw one frame. Under ROOM there is power to spare, so the next level is tried. Over LIMIT the level is too heavy.
const ROOM = { low: 9, medium: 7 }, LIMIT = { medium: 22, high: 22 };

/** Everyone starts on the small files, so the bag shows at once; the first measurement moves strong devices up within a moment. */
export class Quality {
  constructor(onChange, now = () => performance.now()) {
    this.now = now; this.onChange = onChange; this.measure = () => 0; this.auto = true; this.scale = 1; this.level = 'low';
    const mem = navigator.deviceMemory ?? 8; this.top = mem < 3 ? 1 : 2;      // under 3 GB the largest pictures may not fit
    this.ms = {}; this.failed = new Set(); this.checked = new Set(); this.reset(); this.coolUntil = 0;
  }
  get settings() { return LEVELS[this.level]; }
  reset() { this.last = 0; this.time = 0; this.frames = 0; this.fps ??= 0; }
  set(level) { this.auto = level === 'auto'; this.scale = 1; if (this.auto) { this.failed.clear(); this.checked.clear(); this.level = 'low'; } else this.level = level; this.reset(); this.onChange(); }
  /** Time the level now on screen, once its leather has loaded, and move up or down one level. Runs again after each move, so it settles by itself. */
  check(again = false) {
    if (!this.auto || (this.checked.has(this.level) && !again)) return;
    const l = this.level, i = ORDER.indexOf(l), ms = this.measure(); if (!ms) return; this.ms[l] = ms; this.checked.add(l);
    if (ms > LIMIT[l]) { this.failed.add(l); this.level = ORDER[i - 1]; }
    else if (i < this.top && this.scale === 1 && ms < ROOM[l] && !this.failed.has(ORDER[i + 1])) this.level = ORDER[i + 1];
    else return;
    this.reset(); this.onChange();
  }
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
    } else { if (this.fps > 50 && i < this.top) { this.coolUntil = t + 6000; this.last = 0; this.check(true); } return; }   // awake and smooth: measure once more
    this.coolUntil = t + 6000; this.last = 0; this.onChange();
  }
}
