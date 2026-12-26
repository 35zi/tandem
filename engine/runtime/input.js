const NAMES = { space: 'Space', shift: 'ShiftLeft', ctrl: 'ControlLeft', alt: 'AltLeft', enter: 'Enter', esc: 'Escape', escape: 'Escape', tab: 'Tab', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', mouse: 'Mouse0', mouse0: 'Mouse0', mouse1: 'Mouse1', mouse2: 'Mouse2', backspace: 'Backspace' };
/** 'w' -> 'KeyW', '1' -> 'Digit1', 'space' -> 'Space'. Browser codes and 'pad:0' also work. */
export const code = k => { const l = String(k).toLowerCase(); return NAMES[l] || (/^[a-z]$/.test(l) ? 'Key' + l.toUpperCase() : /^[0-9]$/.test(l) ? 'Digit' + l : k); };

const DEFAULT = { jump: ['space', 'pad:0'], fire: ['mouse0', 'pad:7'], aim: ['mouse2', 'pad:6'], sprint: ['shift', 'pad:10'], dash: ['shift', 'pad:1'], use: ['e', 'pad:2'], pause: ['escape', 'pad:9'] };

export class Input {
  constructor(el, actions = {}) {
    this.el = el; this.actions = { ...DEFAULT, ...actions };
    this._down = new Set(); this._pressed = new Set(); this._released = new Set(); this._held = new Map();
    /** Mouse movement since last frame, in pixels, and wheel steps. */
    this.mouse = { x: 0, y: 0, dx: 0, dy: 0, wheel: 0 };
    this._acc = { dx: 0, dy: 0, wheel: 0 }; this.enabled = true; this.wantLock = false;
    const on = (t, n, f, o) => { t.addEventListener(n, f, o); this._off.push(() => t.removeEventListener(n, f, o)); }; this._off = [];
    const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    on(window, 'keydown', e => { if (!this.enabled || typing(e)) return; if (!e.repeat) this._press(e.code); if (/^(Space|Arrow|Tab)/.test(e.code)) e.preventDefault(); });
    on(window, 'keyup', e => this._release(e.code));
    on(el, 'mousedown', e => { if (!this.enabled) return; if (this.wantLock && document.pointerLockElement !== el) el.requestPointerLock?.()?.catch?.(() => {}); this._press('Mouse' + e.button); });
    on(window, 'mouseup', e => this._release('Mouse' + e.button));
    on(window, 'mousemove', e => { this._acc.dx += e.movementX; this._acc.dy += e.movementY; const r = el.getBoundingClientRect(); this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; this.mouse.y = 1 - ((e.clientY - r.top) / r.height) * 2; });
    on(el, 'wheel', e => { this._acc.wheel += Math.sign(e.deltaY); }, { passive: true });
    on(el, 'contextmenu', e => e.preventDefault());
    on(window, 'blur', () => { for (const k of [...this._down]) this._release(k); });
  }
  _press(c) { if (!this._down.has(c)) { this._down.add(c); this._pressed.add(c); } }
  _release(c) { if (this._down.delete(c)) this._released.add(c); }
  _codes(n) { return (this.actions[n] || [n]).map(code); }
  /** Is it held right now? Takes a key ('w') or an action ('jump'). */
  down(n) { return this._codes(n).some(c => this._down.has(c)); }
  /** Did it go down this frame? Use in update(), not fixedUpdate(). */
  pressed(n) { return this._codes(n).some(c => this._pressed.has(c)); }
  released(n) { return this._codes(n).some(c => this._released.has(c)); }
  /** WASD, arrow keys or left stick. x = right, y = forward, never longer than 1. */
  get move() {
    const k = (a, b) => (this._down.has(a) || this._down.has(b) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    if (this._pad) { const dz = v => (Math.abs(v) < 0.18 ? 0 : v); x += dz(this._pad.axes[0]); y -= dz(this._pad.axes[1]); }
    const l = Math.hypot(x, y); return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  /** Mouse or right stick, for turning the camera. */
  get look() { return { x: this.mouse.dx, y: this.mouse.dy }; }
  /** Hide the mouse and keep it in the game. The browser asks for one click first. */
  lock(on = true) { this.wantLock = on; if (!on && document.pointerLockElement === this.el) document.exitPointerLock(); }
  get locked() { return document.pointerLockElement === this.el; }
  /** Pretend a key is held for some seconds. Used by tests and `tandem key`. */
  hold(n, seconds) { for (const c of [this._codes(n)[0]]) { this._press(c); this._held.set(c, seconds); } }
  _begin(dt) {
    for (const [c, t] of this._held) { if (t - dt <= 0) { this._held.delete(c); this._release(c); } else this._held.set(c, t - dt); }
    this._pad = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected && p.mapping === 'standard');
    if (this._pad) {
      this._pad.buttons.forEach((b, i) => { if (b.pressed) this._press('pad:' + i); else this._release('pad:' + i); });
      const dz = v => (Math.abs(v) < 0.15 ? 0 : v); this._acc.dx += dz(this._pad.axes[2]) * 900 * dt; this._acc.dy += dz(this._pad.axes[3]) * 700 * dt;
    }
    Object.assign(this.mouse, this._acc); this._acc = { dx: 0, dy: 0, wheel: 0 };
  }
  _end() { this._pressed.clear(); this._released.clear(); }
  dispose() { this.lock(false); this._off.forEach(f => f()); }
}
